import logging
from contextlib import asynccontextmanager
from pathlib import PurePosixPath
from time import perf_counter
from typing import Annotated

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StringConstraints

from . import config
from .chunking import chunk_pages
from .demo_limits import DemoLimits
from .embeddings import EmbeddingUnavailable, check_embedding_dependencies, check_model_files
from .ingestion import chunk_record, pdf_document_id
from .pdf_utils import InvalidPDF, extract_pages
from .rag import GEMINI_KEY_HEADER, GEMINI_USER_MODELS, ask_llm
from .vectorstore import MAX_CANDIDATES, MAX_RRF_K, HybridSearch, RetrievalOptions, SearchMode, SearchUnavailable

logger = logging.getLogger(__name__)
store = HybridSearch()


@asynccontextmanager
async def lifespan(_app):
    yield
    store.close()


app = FastAPI(title="ChatQA", version="2.0", lifespan=lifespan)
app.add_middleware(DemoLimits)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", GEMINI_KEY_HEADER],
    expose_headers=["Retry-After"],
)

UserID = Annotated[str, StringConstraints(min_length=1, max_length=256)]


@app.exception_handler(SearchUnavailable)
def search_error(_request: Request, exc: SearchUnavailable):
    logger.warning("%s", exc)
    return JSONResponse(status_code=503, content={"detail": "Search is temporarily unavailable."})


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    if request.url.path == "/query" and GEMINI_KEY_HEADER in request.headers:
        return JSONResponse(status_code=422, content={"detail": "Invalid query parameters."})
    return await request_validation_exception_handler(request, exc)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def readiness():
    try:
        check_model_files()
        check_embedding_dependencies()
        store.check_vector()
        store.check_keyword()
    except (EmbeddingUnavailable, SearchUnavailable) as exc:
        logger.warning("%s", exc)
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return {"status": "ok"}


def _pdf_records(user_id, filename, contents):
    try:
        pages = extract_pages(contents)
    except InvalidPDF as exc:
        raise HTTPException(400, f"{filename}: {exc}") from exc
    chunks = chunk_pages(pages, config.CHUNK_SIZE_WORDS, config.CHUNK_OVERLAP_WORDS)
    if any(len(chunk["text"].encode("utf-8")) > 65_535 for chunk in chunks):
        raise HTTPException(413, f"A text passage is too large to index: {filename}")
    if not chunks:
        return []
    document_id = pdf_document_id(user_id, filename, contents)
    return [
        chunk_record(user_id, document_id, filename, chunk["page"], chunk["chunk_id"], chunk["text"])
        for chunk in chunks
    ]


@app.post("/ingest")
def ingest(
    user_id: Annotated[UserID, Form()],
    files: Annotated[list[UploadFile], File()],
):
    if not user_id.strip():
        raise HTTPException(422, "user_id is required.")
    if len(files) > config.MAX_PDF_FILES:
        raise HTTPException(413, f"Upload at most {config.MAX_PDF_FILES} PDFs per request.")

    filenames = []
    total_bytes = 0
    for upload in files:
        filename = PurePosixPath((upload.filename or "").replace("\\", "/")).name
        if not filename.lower().endswith(".pdf") or len(filename) > 255:
            raise HTTPException(400, "Provide PDF files with valid filenames.")
        if upload.size is not None:
            if upload.size > config.MAX_PDF_BYTES:
                raise HTTPException(413, f"PDF exceeds the per-file limit: {filename}")
            total_bytes += upload.size
        filenames.append(filename)
    if total_bytes > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Files exceed the upload limit.")

    # FastAPI closes files that have not yet been read if validation or indexing fails.
    records = []
    total_bytes = 0
    for upload, filename in zip(files, filenames, strict=True):
        try:
            contents = upload.file.read(config.MAX_PDF_BYTES + 1)
        finally:
            upload.file.close()
        if len(contents) > config.MAX_PDF_BYTES:
            raise HTTPException(413, f"PDF exceeds the per-file limit: {filename}")
        total_bytes += len(contents)
        if total_bytes > config.MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Files exceed the upload limit.")
        records.extend(_pdf_records(user_id, filename, contents))
        del contents
        if len(records) > config.MAX_INGEST_CHUNKS:
            raise HTTPException(413, "Too much text in one upload. Split the PDFs and try again.")
    if not records:
        raise HTTPException(400, "No text extracted from PDFs.")
    return {"status": "ingested", "chunks": store.add(records)}


class QueryIn(BaseModel):
    user_id: UserID
    question: str = Field(min_length=1, max_length=4000)
    top_k: int | None = Field(default=None, ge=0, le=config.MAX_TOP_K)
    search_mode: SearchMode | None = None
    dense_k: int | None = Field(default=None, strict=True, ge=1, le=MAX_CANDIDATES)
    bm25_k: int | None = Field(default=None, strict=True, ge=1, le=MAX_CANDIDATES)
    rrf_k: int | None = Field(default=None, strict=True, ge=1, le=MAX_RRF_K)
    gemini_model: str | None = None


@app.get("/gemini/models")
def gemini_models():
    return {"models": [{"id": model, "label": label} for model, label in GEMINI_USER_MODELS.items()]}


def gemini_user_key(request: Request) -> str | None:
    values = request.headers.getlist(GEMINI_KEY_HEADER)
    if not values:
        return None
    # Render terminates TLS at its own edge. Outside Render, rely on the ASGI scheme.
    if request.url.scheme != "https" and not (
        config.ON_RENDER and request.headers.getlist("x-forwarded-proto") == ["https"]
    ):
        raise HTTPException(400, "A Gemini API key can only be used over HTTPS.")
    if len(values) != 1 or not 1 <= len(values[0]) <= 512 or any(
        not 33 <= ord(character) <= 126 or character == "," for character in values[0]
    ):
        raise HTTPException(400, "Invalid Gemini API key header.")
    return values[0]


@app.post("/query")
def query(body: QueryIn, request: Request):
    if not body.question.strip() or not body.user_id.strip():
        raise HTTPException(422, "A user_id and question are required.")
    user_api_key = gemini_user_key(request)
    if body.gemini_model is not None:
        if not user_api_key:
            raise HTTPException(422, "Selecting a Gemini model requires a Gemini API key.")
        if body.gemini_model not in GEMINI_USER_MODELS:
            raise HTTPException(422, "Unsupported Gemini model.")
    options = RetrievalOptions(
        top_k=body.top_k or config.TOP_K,
        search_mode=body.search_mode or "hybrid",
        dense_k=body.dense_k,
        bm25_k=body.bm25_k,
        rrf_k=body.rrf_k,
    )
    started = perf_counter()
    hits = store.search(body.user_id, body.question, options)
    retrieval_ms = round((perf_counter() - started) * 1000)
    if hits is None:
        detail = "No index for this browser. Ingest first." if user_api_key else f"No index for user_id={body.user_id}. Ingest first."
        raise HTTPException(404, detail)

    snippets = [
        chunk | {"score": round(score, 4), "citation": citation}
        for citation, (score, chunk) in enumerate(hits, 1)
    ]
    started = perf_counter()
    if user_api_key:
        answer = ask_llm(body.question, snippets, body.gemini_model or config.GEMINI_MODEL, user_api_key=user_api_key)
    else:
        answer = ask_llm(body.question, snippets)

    def hide_key(text: str) -> str:
        return text.replace(user_api_key, "[redacted]") if user_api_key else text

    def preview(text: str) -> str:
        safe = hide_key(text)
        return safe[:160] + ("..." if len(safe) > 160 else "")

    return {
        "answer": hide_key(answer.text),
        "sources": [
            {
                "doc_name": hide_key(source["doc_name"]),
                "page": source["page"],
                "score": source["score"],
                "preview": preview(source["text"]),
                "citation": source["citation"],
                "document_id": source["document_id"],
                "chunk_id": source["id"],
                "chunk_index": source["chunk_index"],
            }
            for source in snippets
        ],
        "pipeline": {
            "search_mode": options.search_mode,
            "embedding_model": config.EMBED_MODEL if options.dense_limit else None,
            "embedding_dimensions": config.EMBED_DIM if options.dense_limit else None,
            "vector_store": "Zilliz Cloud" if options.dense_limit else None,
            "vector_metric": "COSINE" if options.dense_limit else None,
            "keyword_backend": config.KEYWORD_BACKEND if options.bm25_limit else None,
            "keyword_algorithm": "BM25" if options.bm25_limit else None,
            "dense_k": options.dense_limit,
            "bm25_k": options.bm25_limit,
            "candidates_per_retriever": options.dense_limit if options.dense_limit == options.bm25_limit else None,
            "fusion": "Reciprocal Rank Fusion" if options.fusion_constant else None,
            "rrf_k": options.fusion_constant,
            "score_type": {"hybrid": "rrf", "dense": "cosine", "bm25": "bm25"}[options.search_mode],
            "top_k": options.top_k,
            "passages_returned": len(snippets),
            "retrieval_ms": retrieval_ms,
            "answer_mode": answer.mode,
            "answer_model": hide_key(answer.model) if answer.model else answer.model,
            "answer_ms": round((perf_counter() - started) * 1000),
        },
    }
