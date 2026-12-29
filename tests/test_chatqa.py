import json
import math
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import pymupdf
import httpx
from fastapi.testclient import TestClient
from pydantic import ValidationError
from starlette.datastructures import UploadFile

from app import config, main, rag
from app.demo_limits import LIMITS
from app.embeddings import check_embedding_dependencies, check_model_files, embed, EmbeddingUnavailable, model_files
from app.ingestion import chunk_record, pdf_document_id
from app.rag import Answer
from app.vectorstore import HybridSearch, RetrievalOptions, SearchUnavailable, reciprocal_rank_fusion
from scripts import index_bonsai
from scripts.migrate_faiss import legacy_records, match_pdf_ids


class SearchTests(unittest.TestCase):
    def setUp(self):
        backend = patch.object(config, "KEYWORD_BACKEND", "elasticsearch")
        backend.start()
        self.addCleanup(backend.stop)
        self.store = HybridSearch()
        self.addCleanup(self.store.close)
        self.first = chunk_record("alice", "policy", "policy.pdf", 2, 0, "Refunds after 30 days.")
        self.second = chunk_record("alice", "policy", "policy.pdf", 3, 0, "Refund eligibility.")

    def use_transport(self, service, handler):
        client = httpx.Client(base_url=f"https://{service}.test", transport=httpx.MockTransport(handler))
        setattr(self.store, f"{service}_client", client)

    def test_hybrid_fuses_per_tenant_rankings(self):
        namespace = self.first["namespace"]
        first, second = self.first["id"], self.second["id"]

        def milvus(request):
            body = json.loads(request.content)
            self.assertEqual(body["filter"], f'namespace == "{namespace}"')
            self.assertEqual(body["consistencyLevel"], "Strong")
            self.assertEqual(body["limit"], options.dense_limit)
            return httpx.Response(200, json={"code": 0, "data": [{"id": first}, {"id": second}, {"id": "orphan"}]})

        def elastic(request):
            body = json.loads(request.content)
            path = request.url.path
            if path.endswith("/_count"):
                self.assertEqual(body["query"], {"term": {"namespace": namespace}})
                payload = {"count": 2}
            elif path.endswith("/_search"):
                self.assertEqual(body["size"], options.bm25_limit)
                self.assertEqual(body["query"]["bool"]["filter"], [{"term": {"namespace": namespace}}])
                self.assertEqual(body["query"]["bool"]["must"], [{"match": {"text": "refund"}}])
                payload = {"hits": {"hits": [{"_id": second, "_source": self.second}]}}
            else:
                self.assertEqual(body["ids"], [first, "orphan"])
                payload = {"docs": [
                    {"_id": first, "_source": self.first, "found": True},
                    {"_id": "orphan", "found": False},
                ]}
            headers = {"X-Elastic-Product": "Elasticsearch"} if config.KEYWORD_BACKEND == "elasticsearch" else {}
            return httpx.Response(200, headers=headers, json=payload)

        self.use_transport("vector", milvus)
        self.use_transport("elastic", elastic)
        for backend in ("elasticsearch", "opensearch"):
            for options in (RetrievalOptions(5), RetrievalOptions(2, dense_k=11, bm25_k=7, rrf_k=15)):
                with (self.subTest(backend=backend, options=options), patch.object(config, "KEYWORD_BACKEND", backend),
                      patch.object(self.store, "_embed", return_value=[[0.1] * 384])):
                    hits = self.store.search("alice", "refund", options)
                    self.assertEqual([row["id"] for _, row in hits], [second, first])
                    k = options.fusion_constant
                    self.assertAlmostEqual(hits[0][0], (1 / (k + 2) + 1 / (k + 1)) / (2 / (k + 1)))

    def test_dense_only_skips_keyword_service_and_returns_cosine(self):
        foreign = self.second | {"namespace": "different-namespace"}

        def milvus(request):
            self.assertTrue(request.url.path.endswith("/entities/search"))
            body = json.loads(request.content)
            self.assertEqual(body["filter"], f'namespace == "{self.first["namespace"]}"')
            self.assertEqual(body["limit"], 7)
            self.assertIn("text", body["outputFields"])
            return httpx.Response(200, json={"code": 0, "data": [
                foreign | {"distance": 1},
                self.first | {"page": "2", "chunk_index": "0", "distance": 0.78},
            ]})

        self.use_transport("vector", milvus)
        with (patch.object(self.store, "_elastic", side_effect=AssertionError("Keyword service was used")),
              patch.object(self.store, "_embed", return_value=[[0.1] * 384])):
            hits = self.store.search("alice", "refund", RetrievalOptions(5, "dense", dense_k=7))
        self.assertEqual(hits, [(0.78, self.first)])

    def test_bm25_only_skips_vector_service_and_returns_native_score(self):
        def elastic(request):
            body = json.loads(request.content)
            user_filter = {"term": {"namespace": self.first["namespace"]}}
            if request.url.path.endswith("/_count"):
                self.assertEqual(body["query"], user_filter)
                result = {"count": 1}
            else:
                self.assertTrue(request.url.path.endswith("/_search"))
                self.assertEqual(body["query"]["bool"]["filter"], [user_filter])
                self.assertEqual(body["size"], 8)
                result = {"hits": {"hits": [{"_source": self.first, "_score": 4.18}]}}
            return httpx.Response(200, headers={"X-Elastic-Product": "Elasticsearch"}, json=result)

        self.use_transport("elastic", elastic)
        with (patch.object(self.store, "_vector", side_effect=AssertionError("Vector service was used")),
              patch.object(self.store, "_embed", side_effect=AssertionError("Question was embedded"))):
            hits = self.store.search("alice", "refund", RetrievalOptions(5, "bm25", bm25_k=8))
        self.assertEqual(hits, [(4.18, self.first)])

    def test_bonsai_connection_and_index_readiness(self):
        def bonsai(request):
            self.assertEqual(request.method, "HEAD")
            self.assertEqual(request.url.path, f"/{config.ELASTICSEARCH_INDEX}")
            self.assertEqual(request.headers["Authorization"], "Basic dXNlcjp0ZXN0")
            self.assertFalse(request.url.userinfo)
            return httpx.Response(200)

        client_factory = httpx.Client
        with (patch.object(config, "KEYWORD_BACKEND", "opensearch"),
              patch.object(config, "BONSAI_URL", "https://user:test@cluster.test"),
              patch("app.vectorstore.httpx.Client",
                    side_effect=lambda **kwargs: client_factory(transport=httpx.MockTransport(bonsai), **kwargs))):
            self.store.check_keyword()

    def test_elasticsearch_still_requires_the_product_header(self):
        self.use_transport("elastic", lambda request: httpx.Response(200, json={"status": "green"}))
        with self.assertRaisesRegex(SearchUnavailable, "product header"):
            self.store.check_keyword()

    def test_bonsai_copy_reads_only_metadata_and_does_not_embed(self):
        def milvus(request):
            self.assertTrue(request.url.path.endswith("/entities/query"))
            body = json.loads(request.content)
            self.assertEqual(body["filter"], f'namespace == "{self.first["namespace"]}"')
            if body["outputFields"] == ["count(*)"]:
                data = [{"count(*)": "2"}]
            else:
                self.assertEqual(body["outputFields"], index_bonsai.FIELDS)
                row = [self.first, self.second][body["offset"]]
                data = [row | {"page": str(row["page"]), "chunk_index": str(row["chunk_index"])}]
            return httpx.Response(200, json={"code": 0, "data": data})

        indexed = []

        def bonsai(request):
            if request.method == "HEAD":
                return httpx.Response(404)
            if request.method == "PUT":
                return httpx.Response(200)
            self.assertTrue(request.url.path.endswith("/_bulk"))
            records = [json.loads(line) for line in request.content.splitlines()]
            self.assertEqual(records[0]["index"]["_id"], self.first["id"])
            indexed.extend(records[1::2])
            return httpx.Response(200, json={"errors": False, "items": [{}, {}]})

        self.use_transport("vector", milvus)
        self.use_transport("elastic", bonsai)
        with (patch.object(config, "KEYWORD_BACKEND", "opensearch"), patch.object(index_bonsai, "PAGE_SIZE", 1),
              patch.object(self.store, "_embed", side_effect=AssertionError("Embeddings should not run"))):
            self.assertEqual(self.store.index_keywords(index_bonsai.existing_chunks(self.store, "alice")), 2)
        self.assertEqual(indexed, [self.first, self.second])

    def test_bonsai_copy_defaults_to_offline_plan(self):
        with (patch.object(sys, "argv", ["index_bonsai", "--user-id", "alice"]),
              patch.object(index_bonsai, "HybridSearch", side_effect=AssertionError("Network is disabled")),
              patch("builtins.print") as output):
            index_bonsai.main()
        output.assert_called_once()

    def test_rrf_deduplicates_and_breaks_ties(self):
        scores = reciprocal_rank_fusion(["b", "b", "a"], ["a", "b"])
        self.assertEqual(scores[0][0], "a")
        self.assertAlmostEqual(scores[0][1], 1 / 61 + 1 / 62)

    def test_bulk_failure_and_retry_use_same_ids(self):
        self.store._keyword_initialized = True
        self.store._vector_initialized = True
        batches = []

        def milvus(request):
            data = json.loads(request.content)["data"]
            batches.append([row["id"] for row in data])
            return httpx.Response(200, json={"code": 0, "data": {"upsertCount": len(data)}})

        def elastic(request):
            self.assertEqual(request.url.params["refresh"], "wait_for")
            actions = [json.loads(line) for line in request.content.splitlines()]
            self.assertEqual(actions[0]["index"]["_id"], self.first["id"])
            return httpx.Response(200, headers={"X-Elastic-Product": "Elasticsearch"},
                                  json={"errors": len(batches) == 1, "items": [{}]})

        self.use_transport("vector", milvus)
        self.use_transport("elastic", elastic)
        with patch.object(self.store, "_embed", return_value=[[0.1] * 384]):
            with self.assertRaises(SearchUnavailable):
                self.store.add([self.first])
            self.assertEqual(self.store.add([self.first]), 1)
        self.assertEqual(batches, [[self.first["id"]], [self.first["id"]]])

    def test_initializes_persistent_indexes(self):
        def milvus(request):
            if request.url.path.endswith("/has"):
                return httpx.Response(200, json={"code": 0, "data": {"has": False}})
            self.assertTrue(request.url.path.endswith("/create"))
            body = json.loads(request.content)
            self.assertEqual(body["collectionName"], config.ZILLIZ_COLLECTION)
            self.assertEqual(body["schema"]["fields"][-1]["elementTypeParams"]["dim"], "384")
            self.assertEqual(body["indexParams"][0]["metricType"], "COSINE")
            return httpx.Response(200, json={"code": 0, "data": {}})

        def elastic(request):
            headers = {"X-Elastic-Product": "Elasticsearch"}
            self.assertEqual(request.url.path, f"/{config.ELASTICSEARCH_INDEX}")
            if request.method == "HEAD":
                return httpx.Response(404, headers=headers)
            self.assertEqual(request.method, "PUT")
            body = json.loads(request.content)
            self.assertEqual(body["mappings"]["properties"]["text"]["similarity"], "BM25")
            self.assertEqual(body["settings"]["number_of_replicas"], 0)
            return httpx.Response(200, headers=headers, json={"acknowledged": True})

        self.use_transport("vector", milvus)
        self.use_transport("elastic", elastic)
        self.store.initialize()

    def test_milvus_only_upsert_uses_the_original_vector_and_metadata(self):
        vector = [0.5] * 384
        self.store._vector_initialized = True
        record = self.first | {"legacy_id": 0, "preview": "Legacy preview"}

        def milvus(request):
            self.assertTrue(request.url.path.endswith("/upsert"))
            row, = json.loads(request.content)["data"]
            self.assertEqual(row, record | {"embedding": vector})
            return httpx.Response(200, json={"code": 0, "data": {"upsertCount": 1}})

        self.use_transport("vector", milvus)
        with patch.object(self.store, "initialize", side_effect=AssertionError("Elasticsearch was used")):
            self.assertEqual(self.store.add([record], vectors=[vector], vector_only=True), 1)

    def test_legacy_metadata_preserves_source_and_reuses_id(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "metadata.json"
            path.write_text(json.dumps([self.first]), encoding="utf-8")
            row, = legacy_records(path, "alice")
            self.assertEqual((row["doc_name"], row["page"], row["text"]),
                             ("policy.pdf", 2, self.first["text"]))
            self.assertEqual(list(legacy_records(path, "alice"))[0]["id"], row["id"])
            self.assertNotEqual(list(legacy_records(path, "bob"))[0]["namespace"], row["namespace"])

    def test_matching_original_pdf_prevents_duplicate_ids_on_upload(self):
        with tempfile.TemporaryDirectory() as directory, pymupdf.open() as document:
            directory = Path(directory)
            document.new_page().insert_text((72, 72), "Refund policy allows 30 days.")
            pdf = document.tobytes()
            (directory / "policy.pdf").write_bytes(pdf)
            legacy_file = directory / "metadata.json"
            legacy_file.write_text(json.dumps([{
                "id": 0, "doc_name": "policy.pdf", "page": 1, "text": "Refund policy allows 30 days.",
            }]), encoding="utf-8")
            rows = list(legacy_records(legacy_file, "alice"))
            match_pdf_ids(rows, directory, "alice")
            expected = chunk_record(
                "alice", pdf_document_id("alice", "policy.pdf", pdf), "policy.pdf", 1, 0,
                "Refund policy allows 30 days.",
            )
            self.assertEqual(rows, [expected | {"legacy_id": 0}])


class AnswerTests(unittest.TestCase):
    def test_answer_mode_matches_generation_and_fallback(self):
        snippets = [{"citation": 1, "doc_name": "policy.pdf", "page": 2, "text": "Apply within 30 days."}]
        self.assertEqual(rag.ask_llm("How long?", []).mode, "no_context")
        with patch.object(rag, "GOOGLE_API_KEY", None):
            fallback = rag.ask_llm("How long?", snippets)
            self.assertEqual((fallback.mode, fallback.model), ("extractive", None))
            self.assertIn("Apply within 30 days.", fallback.text)

        response = Mock()
        response.json.return_value = {"candidates": [{"content": {"parts": [{"text": "**30 days** [1]"}]}}]}
        with patch.object(rag, "GOOGLE_API_KEY", "test"), patch.object(rag.httpx, "post", return_value=response):
            answer = rag.ask_llm("How long?", snippets, "test-model")
            self.assertEqual(answer, Answer("**30 days** [1]", "generated", "test-model"))


class GeminiKeyTests(unittest.TestCase):
    key = "test-personal-key"
    question = {"question": "How long?", "user_id": "demo"}
    model = "gemini-3.8-flash"

    def setup_client(self, scheme="https"):
        return TestClient(main.app, base_url=f"{scheme}://testserver", client=("192.0.2.30", 12345))

    def test_gemini_key_is_request_scoped_and_explicit_model_is_allowlisted(self):
        client = self.setup_client()
        provider = Mock()
        provider.json.return_value = {"candidates": [{"content": {"parts": [{"text": f"30 days [1] {self.key}"}]}}]}
        chunk = chunk_record("demo", "policy", "policy.pdf", 2, 0, "Apply within 30 days.")
        with (
            patch.object(main.store, "search", return_value=[(0.9, chunk)]),
            patch.object(rag, "GOOGLE_API_KEY", "test-server-key"),
            patch.object(rag.httpx, "post", return_value=provider) as request,
        ):
            response = client.post("/query", json=self.question | {"gemini_model": self.model},
                                   headers={rag.GEMINI_KEY_HEADER: self.key})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["pipeline"]["answer_model"], self.model)
            self.assertNotIn(self.key, response.text)
            request_args = request.call_args
            self.assertTrue(request_args.args[0].endswith(f"/{self.model}:generateContent"))
            self.assertEqual(request_args.kwargs["headers"]["x-goog-api-key"], self.key)
            self.assertNotIn(self.key, str(request_args.kwargs["json"]))
            self.assertFalse(request_args.kwargs["follow_redirects"])

            response = client.post("/query", json=self.question, headers={rag.GEMINI_KEY_HEADER: self.key})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["pipeline"]["answer_model"], config.GEMINI_MODEL)
            self.assertEqual(request.call_args.kwargs["headers"]["x-goog-api-key"], self.key)

            provider.json.return_value = {"candidates": [{"content": {"parts": [{"text": "30 days [1]"}]}}]}
            response = client.post("/query", json=self.question)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(request.call_args.kwargs["headers"]["x-goog-api-key"], "test-server-key")
            self.assertEqual(request.call_count, 3)

    def test_gemini_failure_returns_cited_excerpts_without_secret_or_retry(self):
        client = self.setup_client()
        upstream_request = httpx.Request("POST", "https://gemini.test")
        failed = httpx.Response(403, text=self.key, request=upstream_request)
        provider_error = httpx.HTTPStatusError(f"Provider echoed {self.key}", request=upstream_request, response=failed)
        chunk = chunk_record("demo", "policy", "policy.pdf", 2, 0, "Apply within 30 days.")
        with (
            patch.object(main.store, "search", return_value=[(0.9, chunk)]),
            patch.object(rag, "GOOGLE_API_KEY", "test-server-key"),
            patch.object(rag.httpx, "post", side_effect=provider_error) as send,
            self.assertLogs(rag.logger, level="WARNING") as logs,
        ):
            response = client.post("/query", json=self.question, headers={rag.GEMINI_KEY_HEADER: self.key})
        self.assertEqual(response.status_code, 200)
        self.assertIn("The Gemini request with your API key failed.", response.json()["answer"])
        self.assertIn("[1] policy.pdf", response.json()["answer"])
        self.assertEqual(response.json()["pipeline"]["answer_mode"], "extractive")
        self.assertNotIn(self.key, response.text + "\n".join(logs.output))
        send.assert_called_once()
        self.assertEqual(send.call_args.kwargs["headers"]["x-goog-api-key"], self.key)

    def test_gemini_models_and_key_validation(self):
        client = self.setup_client()
        self.assertEqual({model["id"] for model in client.get("/gemini/models").json()["models"]},
                         {"gemini-3.5-flash-lite", "gemini-3.8-flash"})
        with patch.object(main.store, "search") as search:
            without_key = client.post("/query", json=self.question | {"gemini_model": self.model})
            invalid_model = client.post("/query", json=self.question | {"gemini_model": self.key},
                                        headers={rag.GEMINI_KEY_HEADER: self.key})
            bad_body = client.post("/query", json=self.question | {"gemini_model": {"bad": self.key}},
                                   headers={rag.GEMINI_KEY_HEADER: self.key})
            invalid_key = client.post("/query", json=self.question, headers=[
                (rag.GEMINI_KEY_HEADER, self.key), (rag.GEMINI_KEY_HEADER, self.key),
            ])
        search.assert_not_called()
        self.assertEqual([r.status_code for r in (without_key, invalid_model, bad_body, invalid_key)], [422, 422, 422, 400])
        for response in (without_key, invalid_model, bad_body, invalid_key):
            self.assertNotIn(self.key, response.text)

    def test_gemini_transport_requires_https_and_accepts_render_edge(self):
        client = self.setup_client("http")
        headers = {rag.GEMINI_KEY_HEADER: self.key, "X-Forwarded-Proto": "https"}
        with patch.object(config, "ON_RENDER", False), patch.object(main.store, "search") as search:
            rejected = client.post("/query", json=self.question, headers=headers)
        self.assertEqual(rejected.status_code, 400)
        self.assertNotIn(self.key, rejected.text)
        search.assert_not_called()

        with patch.object(config, "ON_RENDER", True), patch.object(main.store, "search", return_value=[]):
            accepted = client.post("/query", json=self.question, headers=headers)
        self.assertEqual(accepted.status_code, 200)

    def test_cors_allows_gemini_key_header_on_query(self):
        self.assertTrue(config.CORS_ORIGINS)
        response = self.setup_client().options("/query", headers={
            "Origin": config.CORS_ORIGINS[0], "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-gemini-api-key",
        })
        self.assertEqual(response.status_code, 200)
        self.assertIn("x-gemini-api-key", response.headers["access-control-allow-headers"].lower())


class ApiTests(unittest.TestCase):
    def test_readiness_rejects_unreadable_or_empty_model_files(self):
        with tempfile.TemporaryDirectory() as directory:
            model_file = Path(directory) / "model.onnx"
            model_file.touch()
            with patch("app.embeddings.model_files", return_value=(model_file,)):
                with self.assertRaisesRegex(EmbeddingUnavailable, "empty, or unreadable: model.onnx"):
                    check_model_files()
                with patch.object(main, "store") as store:
                    response = TestClient(main.app).get("/ready")
                    self.assertEqual(response.status_code, 503)
                    store.check_vector.assert_not_called()
                model_file.write_bytes(b"model")
                check_model_files()
                with patch.object(Path, "open", side_effect=PermissionError):
                    with self.assertRaises(EmbeddingUnavailable):
                        check_model_files()

    def test_readiness_rejects_incompatible_numpy_wheel(self):
        check_embedding_dependencies.cache_clear()
        self.addCleanup(check_embedding_dependencies.cache_clear)
        with (
            patch.object(main, "check_model_files"),
            patch("app.embeddings.import_module", side_effect=ImportError("incompatible NumPy wheel")) as load,
            patch.object(main, "store") as store,
        ):
            response = TestClient(main.app).get("/ready")
            self.assertEqual(response.status_code, 503)
            load.assert_called_once_with("numpy")
            store.check_vector.assert_not_called()

    def test_pdf_ingest_and_citations_keep_api_shape(self):
        store = Mock()
        client = TestClient(main.app, client=("192.0.2.1", 12345))
        with pymupdf.open() as document:
            document.new_page().insert_text((72, 72), "Refunds are available for 30 days.")
            pdf = document.tobytes()
        rows = []

        def collect(records):
            batch = list(records)
            rows.extend(batch)
            return len(batch)

        store.add.side_effect = collect
        with (
            patch.object(main, "store", store),
            patch.object(main, "ask_llm", return_value=Answer("30 days [1]", "generated", "test-model")),
        ):
            result = client.post("/ingest", data={"user_id": "alice"},
                                 files={"files": ("policy.pdf", pdf, "application/pdf")})
            self.assertEqual(result.status_code, 200, result.text)
            self.assertEqual(result.json(), {"status": "ingested", "chunks": 1})
            retry = client.post("/ingest", data={"user_id": "alice"},
                                files={"files": ("policy.pdf", pdf, "application/pdf")})
            self.assertEqual(retry.status_code, 200, retry.text)
            self.assertEqual(rows[0]["id"], rows[1]["id"])
            store.search.return_value = [(1, rows[0])]
            result = client.post("/query", json={"user_id": "alice", "question": "How long?"})
            self.assertEqual(result.status_code, 200, result.text)
            source, = result.json()["sources"]
            self.assertEqual((source["doc_name"], source["page"], source["citation"]), ("policy.pdf", 1, 1))
            self.assertIn("30 days", source["preview"])
            pipeline = result.json()["pipeline"]
            self.assertEqual((pipeline["top_k"], pipeline["rrf_k"], pipeline["candidates_per_retriever"]),
                             (5, 60, 20))
            self.assertEqual((pipeline["answer_mode"], pipeline["answer_model"], pipeline["passages_returned"]),
                             ("generated", "test-model", 1))
            self.assertGreaterEqual(pipeline["retrieval_ms"], 0)
            self.assertEqual(result.json()["answer"], "30 days [1]")
            self.assertEqual(pipeline["search_mode"], "hybrid")
            store.search.assert_called_once_with("alice", "How long?", RetrievalOptions(5))

    def test_query_limits_and_modes(self):
        base = {"user_id": "public", "question": "What is the policy?"}
        for override in ({"search_mode": "other"}, {"dense_k": 0}, {"dense_k": 201},
                         {"bm25_k": 3.5}, {"bm25_k": 201}, {"rrf_k": 0}, {"rrf_k": 1001}):
            with self.subTest(override=override), self.assertRaises(ValidationError):
                main.QueryIn.model_validate(base | override)
        legacy = main.QueryIn.model_validate(base | {"top_k": 50})
        self.assertEqual(legacy.top_k, 50)
        self.assertEqual(RetrievalOptions(legacy.top_k).dense_limit, 200)

        client = TestClient(main.app, client=("192.0.2.6", 12345))
        with (patch.object(main, "store") as store, patch.object(main, "ask_llm", return_value=Answer("No context", "no_context"))):
            store.search.return_value = []
            response = client.post("/query", json=base | {"top_k": 3, "search_mode": "bm25", "bm25_k": 14, "rrf_k": 6})
            self.assertEqual(response.status_code, 200)
            pipeline = response.json()["pipeline"]
            self.assertEqual((pipeline["bm25_k"], pipeline["top_k"], pipeline["score_type"]), (14, 3, "bm25"))
            for unused in ("dense_k", "embedding_model", "vector_store", "rrf_k", "fusion"):
                self.assertIsNone(pipeline[unused])

    def test_upload_files_close_after_indexing_fails(self):
        with pymupdf.open() as document:
            document.new_page().insert_text((72, 72), "Public policy excerpt.")
            pdf = document.tobytes()
        client = TestClient(main.app, client=("192.0.2.2", 12345))
        closed = []
        close = UploadFile.close

        async def tracked_close(upload):
            await close(upload)
            closed.append((upload.filename, upload.file.closed))

        with patch.object(UploadFile, "close", tracked_close), patch.object(main, "store") as store:
            store.add.side_effect = SearchUnavailable("Failed to index")
            response = client.post("/ingest", data={"user_id": "alice"}, files=[
                ("files", ("first.pdf", pdf, "application/pdf")),
                ("files", ("second.pdf", pdf, "application/pdf")),
            ])
            self.assertEqual(response.status_code, 503)
        self.assertCountEqual(closed, [("first.pdf", True), ("second.pdf", True)])

    def test_request_limits_cover_chunked_uploads_and_client_quota(self):
        client = TestClient(main.app, client=("192.0.2.3", 12345))
        with patch.dict(LIMITS, {"/ingest": (1, 6, 1, 5)}):
            response = client.post("/ingest", content=iter((b"123", b"456")),
                                   headers={"Origin": "http://localhost:5173"})
            self.assertEqual(response.status_code, 413)
            if "http://localhost:5173" in config.CORS_ORIGINS:
                self.assertEqual(response.headers["Access-Control-Allow-Origin"], "http://localhost:5173")
            response = client.post("/ingest", content=b"hi", headers={"X-Forwarded-For": "192.0.2.44"})
            self.assertEqual(response.status_code, 429)
            self.assertIn("Retry-After", response.headers)
        self.assertEqual(client.get("/health").status_code, 200)

    def test_query_is_rate_limited_across_client_addresses(self):
        first = TestClient(main.app, client=("192.0.2.4", 12345))
        second = TestClient(main.app, client=("192.0.2.5", 12345))
        body = {"user_id": "public", "question": "What is the policy?"}
        with (patch("app.demo_limits.monotonic", return_value=1_000_000_000),
              patch.dict(LIMITS, {"/query": (15, 1, 2, 64 * 1024)}), patch.object(main, "store") as store):
            store.search.return_value = None
            self.assertEqual(first.post("/query", json=body).status_code, 404)
            self.assertEqual(second.post("/query", json=body).status_code, 429)
            store.search.assert_called_once()

    def test_liveness_readiness_and_query_errors(self):
        client = TestClient(main.app)
        with patch.object(main, "store") as store:
            store.check_vector.side_effect = SearchUnavailable("internal")
            self.assertEqual(client.get("/health").json(), {"status": "ok"})
            ready = client.get("/ready")
            self.assertEqual(ready.status_code, 503)
            self.assertEqual(ready.json(), {"status": "unavailable"})
            body = {"user_id": "unknown", "question": "Refunds?"}
            store.search.return_value = None
            self.assertEqual(client.post("/query", json=body).status_code, 404)
            store.search.side_effect = SearchUnavailable("internal")
            response = client.post("/query", json=body)
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("internal", response.text)

    @unittest.skipUnless(all(path.is_file() for path in model_files()), "MiniLM files not downloaded")
    def test_real_minilm_returns_normalized_vectors(self):
        vectors = embed(["Refunds are available.", "The refund policy.", "A galaxy contains stars."])
        self.assertEqual([len(vector) for vector in vectors], [384, 384, 384])
        for vector in vectors:
            self.assertTrue(math.isclose(sum(value * value for value in vector), 1, abs_tol=1e-5))
        similar, unrelated = [sum(a * b for a, b in zip(vectors[0], other)) for other in vectors[1:]]
        self.assertGreater(similar, unrelated)


if __name__ == "__main__":
    unittest.main()
