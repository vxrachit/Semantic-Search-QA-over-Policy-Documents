import json
import logging
import re
import ssl
from dataclasses import dataclass
from functools import cached_property
from itertools import batched
from threading import Lock
from typing import Literal

import httpx

from . import config
from .embeddings import embed
from .ingestion import stable_id

RRF_K = 60
MAX_CANDIDATES = 200
MAX_RRF_K = 1000
DENSE_FIELDS = ["id", "namespace", "document_id", "doc_name", "page", "chunk_index", "text"]
SearchMode = Literal["hybrid", "dense", "bm25"]
logger = logging.getLogger(__name__)


class SearchUnavailable(RuntimeError):
    pass


def candidate_window(top_k: int) -> int:
    return max(20, top_k * 4)


@dataclass(frozen=True)
class RetrievalOptions:
    top_k: int
    search_mode: SearchMode = "hybrid"
    dense_k: int | None = None
    bm25_k: int | None = None
    rrf_k: int | None = None

    @property
    def dense_limit(self) -> int | None:
        return None if self.search_mode == "bm25" else self.dense_k or candidate_window(self.top_k)

    @property
    def bm25_limit(self) -> int | None:
        return None if self.search_mode == "dense" else self.bm25_k or candidate_window(self.top_k)

    @property
    def fusion_constant(self) -> int | None:
        return (self.rrf_k or RRF_K) if self.search_mode == "hybrid" else None


def reciprocal_rank_fusion(*rankings, k=RRF_K):
    scores = {}
    for ranking in rankings:
        for rank, chunk_id in enumerate(dict.fromkeys(ranking), 1):
            scores[chunk_id] = scores.get(chunk_id, 0) + 1 / (k + rank)
    return sorted(scores.items(), key=lambda hit: (-hit[1], hit[0]))


class HybridSearch:
    def __init__(self):
        self._setup_lock = Lock()
        self._vector_setup_lock = Lock()
        self._keyword_initialized = False
        self._vector_initialized = False

    @cached_property
    def vector_client(self):
        if not config.ZILLIZ_URI.startswith("https://") or not config.ZILLIZ_TOKEN:
            raise SearchUnavailable("Set the HTTPS Zilliz cluster endpoint and token")
        return httpx.Client(base_url=config.ZILLIZ_URI, headers={
            "Authorization": f"Bearer {config.ZILLIZ_TOKEN}",
        }, timeout=20, limits=httpx.Limits(max_connections=8))

    @cached_property
    def elastic_client(self):
        if config.KEYWORD_BACKEND == "opensearch":
            try:
                url = httpx.URL(config.BONSAI_URL)
                if url.scheme != "https" or not url.host or not url.username or not url.password:
                    raise ValueError("Missing HTTPS endpoint or basic-auth credentials")
                return httpx.Client(base_url=url.copy_with(username=None, password=None),
                                    auth=(url.username, url.password), timeout=20,
                                    limits=httpx.Limits(max_connections=4))
            except (ValueError, httpx.InvalidURL) as exc:
                raise SearchUnavailable("Set BONSAI_URL to the credentialed HTTPS URL from Bonsai") from exc
        if config.KEYWORD_BACKEND != "elasticsearch":
            raise SearchUnavailable("KEYWORD_BACKEND must be elasticsearch or opensearch")
        headers = {}
        auth = None
        if config.ELASTICSEARCH_API_KEY:
            headers["Authorization"] = f"ApiKey {config.ELASTICSEARCH_API_KEY}"
        elif config.ELASTICSEARCH_USERNAME:
            auth = (config.ELASTICSEARCH_USERNAME, config.ELASTICSEARCH_PASSWORD or "")
        try:
            verify = ssl.create_default_context(cafile=config.ELASTICSEARCH_CA_CERT) if config.ELASTICSEARCH_CA_CERT else True
            return httpx.Client(base_url=config.ELASTICSEARCH_URL, headers=headers, auth=auth,
                                verify=verify, timeout=20, limits=httpx.Limits(max_connections=8))
        except (OSError, ValueError, httpx.InvalidURL) as exc:
            raise SearchUnavailable("Elasticsearch client configuration is invalid") from exc

    def close(self):
        for name in ("vector_client", "elastic_client"):
            if client := self.__dict__.pop(name, None):
                client.close()

    @staticmethod
    def _request(client, service, method, path, allowed=(), **kwargs):
        try:
            response = client.request(method, path, **kwargs)
            if response.status_code not in allowed:
                response.raise_for_status()
            return response
        except httpx.HTTPStatusError as exc:
            raise SearchUnavailable(f"{service} returned HTTP {exc.response.status_code}") from exc
        except (httpx.HTTPError, httpx.InvalidURL) as exc:
            raise SearchUnavailable(f"{service} request failed ({type(exc).__name__})") from exc

    @staticmethod
    def _json(response, service):
        try:
            result = response.json()
            if isinstance(result, dict):
                return result
        except ValueError:
            pass
        raise SearchUnavailable(f"{service} returned an invalid response")

    def _vector(self, operation, fields=None, timeout=20):
        response = self._request(
            self.vector_client, "Zilliz", "POST", f"/v2/vectordb/{operation}",
            json={"collectionName": config.ZILLIZ_COLLECTION, **(fields or {})}, timeout=timeout,
        )
        payload = self._json(response, "Zilliz")
        if payload.get("code") != 0:
            raise SearchUnavailable(f"Zilliz {operation} failed (code {payload.get('code')})")
        return payload.get("data")

    def _elastic(self, method, path, **kwargs):
        response = self._request(self.elastic_client, "Keyword search", method, path, **kwargs)
        if config.KEYWORD_BACKEND == "elasticsearch" and response.headers.get("X-Elastic-Product") != "Elasticsearch":
            raise SearchUnavailable("Elasticsearch product header is missing")
        return response

    def check_vector(self):
        state = self._vector("collections/get_load_state", timeout=5)
        if not state or state.get("loadState") != "LoadStateLoaded":
            raise SearchUnavailable("Zilliz collection is loading or unavailable")

    def check_keyword(self):
        if config.KEYWORD_BACKEND == "opensearch":
            self._elastic("HEAD", f"/{config.ELASTICSEARCH_INDEX}", timeout=5)
            return
        response = self._elastic("GET", f"/_cluster/health/{config.ELASTICSEARCH_INDEX}", timeout=5)
        if self._json(response, "Elasticsearch").get("status") not in {"yellow", "green"}:
            raise SearchUnavailable("Elasticsearch cluster is unavailable")

    def initialize_vector(self):
        if self._vector_initialized:
            return
        with self._vector_setup_lock:
            if self._vector_initialized:
                return
            if not re.fullmatch(r"[A-Za-z_][A-Za-z_0-9]{0,254}", config.ZILLIZ_COLLECTION):
                raise SearchUnavailable("Invalid Zilliz collection name")

            if not self._vector("collections/has")["has"]:
                self._vector("collections/create", {
                    "params": {"consistencyLevel": "Strong"},
                    "schema": {
                        "autoID": False,
                        "enableDynamicField": False,
                        "fields": [
                            {"fieldName": "id", "dataType": "VarChar", "isPrimary": True,
                             "elementTypeParams": {"max_length": "64"}},
                            {"fieldName": "namespace", "dataType": "VarChar",
                             "elementTypeParams": {"max_length": "64"}},
                            {"fieldName": "document_id", "dataType": "VarChar",
                             "elementTypeParams": {"max_length": "64"}},
                            {"fieldName": "doc_name", "dataType": "VarChar",
                             "elementTypeParams": {"max_length": "1024"}},
                            {"fieldName": "page", "dataType": "Int64"},
                            {"fieldName": "chunk_index", "dataType": "Int64"},
                            {"fieldName": "text", "dataType": "VarChar",
                             "elementTypeParams": {"max_length": "65535"}},
                            {"fieldName": "preview", "dataType": "VarChar",
                             "elementTypeParams": {"max_length": "4096"}},
                            {"fieldName": "legacy_id", "dataType": "Int64", "nullable": True},
                            {"fieldName": "embedding", "dataType": "FloatVector",
                             "elementTypeParams": {"dim": str(config.EMBED_DIM)}},
                        ],
                    },
                    "indexParams": [
                        {"fieldName": "embedding", "indexName": "embedding",
                         "metricType": "COSINE", "params": {"index_type": "AUTOINDEX"}},
                    ],
                })
            self._vector_initialized = True

    def initialize(self):
        self.initialize_keyword()
        self.initialize_vector()

    def initialize_keyword(self):
        if self._keyword_initialized:
            return
        with self._setup_lock:
            if self._keyword_initialized:
                return
            if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,254}", config.ELASTICSEARCH_INDEX):
                raise SearchUnavailable("Invalid Elasticsearch index name")
            path = f"/{config.ELASTICSEARCH_INDEX}"
            if self._elastic("HEAD", path, allowed=(404,)).status_code == 404:
                response = self._elastic("PUT", path, allowed=(400,), json={
                    "settings": {"number_of_shards": 1, "number_of_replicas": 0},
                    "mappings": {"dynamic": "strict", "properties": {
                        "id": {"type": "keyword"},
                        "namespace": {"type": "keyword"},
                        "document_id": {"type": "keyword"},
                        "doc_name": {"type": "keyword", "index": False},
                        "page": {"type": "integer"},
                        "chunk_index": {"type": "integer"},
                        "text": {"type": "text", "similarity": "BM25"},
                    }},
                })
                if response.status_code == 400:
                    error = self._json(response, "Keyword search").get("error", {})
                    if error.get("type") != "resource_already_exists_exception":
                        raise SearchUnavailable("Keyword index creation failed")
            self._keyword_initialized = True

    @staticmethod
    def _embed(texts):
        try:
            return embed(texts)
        except Exception as exc:
            logger.error("MiniLM inference failed (%s)", type(exc).__name__, exc_info=True)
            raise SearchUnavailable("MiniLM embedding failed") from exc

    def upsert_vectors(self, records, vectors):
        result = self._vector("entities/upsert", {"data": [
            {**record, "preview": record.get("preview", record["text"][:220]), "embedding": vector}
            for record, vector in zip(records, vectors, strict=True)
        ]})
        if not result or result.get("upsertCount") != len(records):
            raise SearchUnavailable("Zilliz did not acknowledge every chunk")

    def index_keywords(self, records) -> int:
        total = 0
        for batch in batched(records, config.INDEX_BATCH_SIZE):
            self.initialize_keyword()
            lines = []
            for record in batch:
                source = {key: value for key, value in record.items() if key not in {"preview", "legacy_id"}}
                lines.extend((json.dumps({"index": {"_id": record["id"]}}), json.dumps(source)))
            response = self._elastic("POST", f"/{config.ELASTICSEARCH_INDEX}/_bulk",
                                     params={"refresh": "wait_for"},
                                     headers={"Content-Type": "application/x-ndjson"},
                                     content=("\n".join(lines) + "\n").encode("utf-8"))
            result = self._json(response, "Keyword search")
            if result.get("errors") is not False or len(result.get("items", ())) != len(batch):
                raise SearchUnavailable("Keyword index did not acknowledge every chunk")
            total += len(batch)
        return total

    def add(self, records, *, vectors=None, vector_only=False) -> int:
        entries = ((record, None) for record in records) if vectors is None else zip(records, vectors, strict=True)
        total = 0
        for batch in batched(entries, config.INDEX_BATCH_SIZE):
            if vector_only:
                self.initialize_vector()
            else:
                self.initialize()
            unique = {record["id"]: (record, vector) for record, vector in batch}
            chunk_rows, embeddings = zip(*unique.values(), strict=True)
            if vectors is None:
                embeddings = self._embed([record["text"] for record in chunk_rows])
            self.upsert_vectors(chunk_rows, embeddings)
            total += len(batch)
            if not vector_only:
                self.index_keywords(chunk_rows)
        return total

    def _search_keywords(self, path, user_filter, question, limit):
        response = self._elastic("POST", f"{path}/_search",
                                 params={"allow_partial_search_results": "false"}, json={
            "size": limit,
            "query": {"bool": {"filter": [user_filter], "must": [{"match": {"text": question}}]}},
            "sort": ["_score", "id"],
        })
        result = self._json(response, "Elasticsearch")
        if result.get("timed_out"):
            raise SearchUnavailable("Elasticsearch search timed out")
        return result["hits"]["hits"]

    def _search_vectors(self, namespace, question, limit, output_fields):
        return self._vector("entities/search", {
            "data": self._embed([question]),
            "annsField": "embedding",
            "filter": f'namespace == "{namespace}"',
            "limit": limit,
            "outputFields": output_fields,
            "consistencyLevel": "Strong",
        })

    def search(self, user_id, question, options: RetrievalOptions):
        namespace = stable_id(user_id)
        top_k = options.top_k
        if options.search_mode == "dense":
            vector_hits = self._search_vectors(namespace, question, options.dense_limit, DENSE_FIELDS)
            dense = []
            for hit in vector_hits:
                if hit.get("namespace") == namespace:
                    record = {field: hit[field] for field in DENSE_FIELDS}
                    record["page"] = int(record["page"])
                    record["chunk_index"] = int(record["chunk_index"])
                    dense.append((float(hit["distance"]), record))
            return dense[:top_k] or None

        path = f"/{config.ELASTICSEARCH_INDEX}"
        user_filter = {"term": {"namespace": namespace}}
        response = self._elastic("POST", f"{path}/_count", allowed=(404,), json={"query": user_filter})
        if response.status_code == 404 or self._json(response, "Elasticsearch")["count"] == 0:
            return None

        keyword_hits = self._search_keywords(path, user_filter, question, options.bm25_limit)
        if options.search_mode == "bm25":
            ranked = [(float(hit["_score"]), hit["_source"]) for hit in keyword_hits
                      if hit["_source"].get("namespace") == namespace]
            return ranked[:top_k]

        vector_hits = self._search_vectors(namespace, question, options.dense_limit, ["id"])
        records = {hit["_id"]: hit["_source"] for hit in keyword_hits}
        missing = [hit["id"] for hit in vector_hits if hit["id"] not in records]
        if missing:
            response = self._elastic("POST", f"{path}/_mget", json={"ids": missing})
            for hit in self._json(response, "Elasticsearch")["docs"]:
                if "error" in hit:
                    raise SearchUnavailable("Elasticsearch chunk lookup failed")
                if hit.get("found") and hit["_source"]["namespace"] == namespace:
                    records[hit["_id"]] = hit["_source"]

        # The keyword index is the visibility boundary after a partial dual write.
        k = options.fusion_constant
        ranked = reciprocal_rank_fusion(
            (hit["id"] for hit in vector_hits if hit["id"] in records),
            (hit["_id"] for hit in keyword_hits),
            k=k,
        )
        max_score = 2 / (k + 1)
        return [(score / max_score, records[chunk_id]) for chunk_id, score in ranked[:top_k]]
