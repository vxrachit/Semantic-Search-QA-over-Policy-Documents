import argparse

from app import config
from app.ingestion import stable_id
from app.vectorstore import HybridSearch, SearchUnavailable

FIELDS = ["id", "namespace", "document_id", "doc_name", "page", "chunk_index", "text"]
QUERY_LIMIT = 16_384
PAGE_SIZE = 64


def existing_chunks(store, user_id):
    namespace = stable_id(user_id)
    query = {"filter": f'namespace == "{namespace}"', "consistencyLevel": "Strong"}
    count, = store._vector("entities/query", {**query, "outputFields": ["count(*)"]})
    total = int(count["count(*)"])
    if not 0 < total <= QUERY_LIMIT:
        raise SearchUnavailable(f"Expected 1 to {QUERY_LIMIT} chunks for this user ID, found {total}")

    seen = set()
    for offset in range(0, total, PAGE_SIZE):
        limit = min(PAGE_SIZE, total - offset)
        rows = store._vector("entities/query", {
            **query, "outputFields": FIELDS, "limit": limit, "offset": offset,
        })
        if len(rows) != limit:
            raise SearchUnavailable("Zilliz chunks changed during the copy. Retry with uploads paused.")
        for row in rows:
            if row["namespace"] != namespace or row["id"] in seen:
                raise SearchUnavailable("Unexpected or duplicate Zilliz chunk. Retry with uploads paused.")
            seen.add(row["id"])
            record = {field: row[field] for field in FIELDS}
            record["page"] = int(record["page"])
            record["chunk_index"] = int(record["chunk_index"])
            yield record


def main():
    parser = argparse.ArgumentParser(description="Copy existing Zilliz chunk metadata to the Bonsai BM25 index.")
    parser.add_argument("--user-id", required=True)
    parser.add_argument("--apply", action="store_true", help="read Zilliz and write Bonsai")
    args = parser.parse_args()
    if not args.user_id.strip() or len(args.user_id) > 256:
        parser.error("--user-id must be the exact ID used when indexing the chunks")
    if not args.apply:
        print("Plan only: read chunk metadata from Zilliz and upsert into Bonsai. No services contacted.")
        return
    if config.KEYWORD_BACKEND != "opensearch":
        parser.error("Set KEYWORD_BACKEND=opensearch and BONSAI_URL before applying")

    store = HybridSearch()
    try:
        count = store.index_keywords(existing_chunks(store, args.user_id))
    except (SearchUnavailable, KeyError, TypeError, ValueError) as exc:
        parser.exit(1, f"Bonsai indexing failed: {exc}\n")
    finally:
        store.close()
    print(f"Indexed {count} chunks into {config.ELASTICSEARCH_INDEX}.")


if __name__ == "__main__":
    main()
