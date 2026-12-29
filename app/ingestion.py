import json
from hashlib import sha256


def stable_id(*parts: str | int) -> str:
    return sha256(json.dumps(parts, ensure_ascii=False).encode("utf-8")).hexdigest()


def pdf_document_id(user_id: str, filename: str, contents: bytes) -> str:
    return stable_id(user_id, filename, sha256(contents).hexdigest())


def chunk_record(user_id, document_id, doc_name, page, chunk_index, text):
    return {
        "id": stable_id(document_id, page, chunk_index, text),
        "namespace": stable_id(user_id),
        "document_id": document_id,
        "doc_name": doc_name,
        "page": page,
        "chunk_index": chunk_index,
        "text": text,
    }
