import argparse
import json
from collections import defaultdict
from itertools import batched
from pathlib import Path

from app import config
from app.chunking import chunk_pages
from app.ingestion import chunk_record, pdf_document_id, stable_id
from app.pdf_utils import extract_pages
from app.vectorstore import HybridSearch, SearchUnavailable


def legacy_records(path: Path, user_id: str):
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(rows, list) or not rows:
        raise ValueError("Expected a nonempty legacy metadata.json array")

    counts = defaultdict(int)
    for number, row in enumerate(rows, 1):
        try:
            name, page, text = row["doc_name"], row["page"], row["text"]
            if not isinstance(name, str) or not name.strip() or len(name) > 255:
                raise ValueError("Invalid document name")
            if type(page) is not int or page < 1 or not isinstance(text, str) or not text.strip():
                raise ValueError("Invalid page or chunk text")
            document_id = stable_id("legacy-faiss", user_id, name)
            ordinal = counts[name, page]
            counts[name, page] += 1
            record = chunk_record(user_id, document_id, name, page, ordinal, text)
            if type(row.get("id")) is int:
                record["legacy_id"] = row["id"]
            if isinstance(row.get("preview"), str):
                record["preview"] = row["preview"]
            yield record
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"Invalid legacy metadata in row {number}") from exc


def match_pdf_ids(records, pdf_dir, user_id):
    by_name = defaultdict(list)
    for record in records:
        by_name[record["doc_name"]].append(record)

    for name, rows in by_name.items():
        if Path(name).name != name or "/" in name or "\\" in name:
            raise ValueError("Legacy document name is not a filename")
        data = (pdf_dir / name).read_bytes()
        chunks = chunk_pages(extract_pages(data, max_pages=None, max_text=None),
                             config.CHUNK_SIZE_WORDS, config.CHUNK_OVERLAP_WORDS)
        expected = [(chunk["page"], chunk["chunk_id"], chunk["text"]) for chunk in chunks]
        actual = [(record["page"], record["chunk_index"], record["text"]) for record in rows]
        if expected != actual:
            raise ValueError(f"Legacy chunks do not match the supplied PDF: {name}")
        document_id = pdf_document_id(user_id, name, data)
        for record in rows:
            record.update(chunk_record(user_id, document_id, name, record["page"], record["chunk_index"], record["text"]))


def original_vectors(path, records):
    try:
        import faiss
    except ImportError as exc:
        raise ValueError("Install the migration-only faiss-cpu package to read --faiss-index") from exc
    import numpy as np

    index = faiss.read_index(str(path))
    ids = [record.get("legacy_id") for record in records]
    if index.d != config.EMBED_DIM or index.ntotal != len(records) or None in ids or set(ids) != set(range(index.ntotal)):
        raise ValueError("FAISS index dimension, row count, or row IDs do not match the legacy metadata")
    vectors = np.stack([index.reconstruct(legacy_id) for legacy_id in ids])
    if not np.isfinite(vectors).all() or (np.linalg.norm(vectors, axis=1) == 0).any():
        raise ValueError("The FAISS index contains invalid vectors")
    return vectors.tolist()


def verify_milvus(store, records, vectors):
    description = store._vector("collections/describe")
    fields = {field["name"]: field for field in description["fields"]}
    dimensions = {param["key"]: param["value"] for param in fields["embedding"]["params"]}
    if int(dimensions["dim"]) != config.EMBED_DIM or not any(
        index["fieldName"] == "embedding" and index["metricType"] == "COSINE"
        for index in description["indexes"]
    ):
        raise SearchUnavailable("Milvus collection does not have the expected dimension and cosine index")
    namespace_filter = f'namespace == "{records[0]["namespace"]}"'
    for batch in batched(records, 32):
        row_ids = json.dumps([record["id"] for record in batch])
        result = store._vector("entities/query", {
            "filter": f"{namespace_filter} and id in {row_ids}",
            "outputFields": ["count(*)"],
            "consistencyLevel": "Strong",
        })
        if len(result) != 1 or int(result[0]["count(*)"]) != len(batch):
            raise SearchUnavailable("Milvus row count does not match the expected unique chunk IDs")

    record = records[0]
    embedding = vectors[0] if vectors is not None else store._embed([record["text"]])[0]
    hits = store._vector("entities/search", {
        "data": [embedding],
        "annsField": "embedding",
        "filter": f'{namespace_filter} and id == "{record["id"]}"',
        "limit": 1,
        "outputFields": ["doc_name", "page", "text", "preview"],
        "consistencyLevel": "Strong",
    })
    if len(hits) != 1 or hits[0]["id"] != record["id"] or hits[0]["distance"] < 0.99 or (
        hits[0]["doc_name"], int(hits[0]["page"]), hits[0]["text"], hits[0]["preview"]
    ) != (record["doc_name"], record["page"], record["text"], record.get("preview", record["text"][:220])):
        raise SearchUnavailable("Milvus vector retrieval did not return the expected source metadata")


def main():
    parser = argparse.ArgumentParser(description="Migrate legacy FAISS chunks and verify Milvus retrieval.")
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--user-id", required=True)
    parser.add_argument("--faiss-index", type=Path, help="reuse vectors from this trusted FAISS file")
    parser.add_argument("--pdf-dir", type=Path, help="match the original PDFs so re-uploads reuse the same IDs")
    parser.add_argument("--milvus-only", action="store_true", help="write to Milvus without touching Elasticsearch")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true", help="write to the configured indexes")
    mode.add_argument("--dry-run", action="store_true", help="validate locally (the default)")
    args = parser.parse_args()
    if not args.user_id.strip() or len(args.user_id) > 256:
        parser.error("--user-id must match the ID used in the original API")

    try:
        records = list(legacy_records(args.metadata, args.user_id))
        if args.pdf_dir:
            match_pdf_ids(records, args.pdf_dir, args.user_id)
        vectors = original_vectors(args.faiss_index, records) if args.faiss_index else None
        if not args.apply:
            print(f"Validated {len(records)} legacy chunks. No indexes were modified.")
            return
        store = HybridSearch()
        try:
            total = store.add(records, vectors=vectors, vector_only=args.milvus_only)
            verify_milvus(store, records, vectors)
            print(f"Migrated and verified {total} chunks in {config.ZILLIZ_COLLECTION}.")
        finally:
            store.close()
    except (OSError, ValueError, RuntimeError) as exc:
        parser.exit(1, f"Migration failed: {exc}\n")


if __name__ == "__main__":
    main()
