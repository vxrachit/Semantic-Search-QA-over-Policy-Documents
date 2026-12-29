# ChatQA

ChatQA answers questions about public PDFs and cites the relevant document pages. The React workspace connects to a FastAPI backend. The recommended hosted setup uses a Render Free Docker service, a static frontend, Zilliz Cloud Free for vector search, and a Bonsai Free OpenSearch Sandbox for BM25. The hosted app runs independently of your computer.

**Public demo. Upload only public documents.** ChatQA has no login. The browser ID groups uploads and queries, and anyone with that ID can query its indexed text. The API discards original PDFs after processing. Extracted passages and source metadata persist in the configured search services.

[Local setup](#run-locally) · [Render deployment](#deploy-manually-on-render-free) · [Workspace](#workspace-and-browser-storage) · [Migration](#migrate-existing-data) · [API reference](#api-reference) · [Troubleshooting](#troubleshooting)

## How retrieval works

- **Ingestion** extracts selectable text by page and indexes passages with the filename, page number, document ID, and chunk ID. Identical files uploaded with the same filename and browser ID reuse their chunk IDs. If a write fails partway through, earlier batches may already be searchable.
- **Dense retrieval** uses the SentenceTransformers all-MiniLM-L6-v2 model through CPU-only ONNX Runtime. It produces 384-dimensional embeddings and searches the Zilliz collection with COSINE similarity.
- **Keyword retrieval** runs BM25 against OpenSearch or Elasticsearch. Hybrid mode filters both searches by `user_id` and combines their rankings with Reciprocal Rank Fusion (RRF). Dense and BM25 modes each run their selected retriever and apply the same user filter.
- **Answers** use Gemini when a server or personal key is available. Without a key or after a Gemini error, the API returns cited excerpts. Gemini receives the question and retrieved passages when it is used.

The API uses one worker in the Docker image, loads MiniLM on demand, and uses one inference thread with small embedding batches. Supabase, a Cloudflare Tunnel, and a persistent backend disk are unnecessary.

## Configure the search services

1. **Zilliz Cloud**. Use the serving endpoint of your Free cluster as `ZILLIZ_URI` and provide an authorized `ZILLIZ_TOKEN` in the backend environment. Keep `ZILLIZ_COLLECTION` pointed at the collection that holds your existing chunks. For a new collection, the app creates the 384-dimensional COSINE schema during index initialization or ingestion. [Zilliz Cloud Free](https://zilliz.com/pricing) · [Connect to a serving cluster](https://docs.zilliz.com/docs/connect-to-serving-cluster)
2. **Bonsai**. Select the **Free OpenSearch Sandbox** and set `KEYWORD_BACKEND` to `opensearch`. Copy the full HTTPS connection URL from the Bonsai dashboard into `BONSAI_URL` in the backend environment. Bonsai can remove inactive sandbox clusters. [Bonsai Free Sandbox](https://bonsai.io/ai-powered-search) · [Connection guide](https://bonsai.io/docs/get-started/quickstart/) · [Inactive cluster policy](https://bonsai.io/docs/cluster-management/optimization/periodic-cluster-cleanup/)
3. **Existing documents**. If they are already indexed in Zilliz, follow [Copy existing Zilliz chunks to Bonsai](#copy-existing-zilliz-chunks-to-bonsai). For a fresh installation, initialize the indexes explicitly or upload a public PDF to create them on first use.

### Environment variables

Use the ignored root `.env` for local backend development and the Render backend's environment settings for hosting. The tracked [.env.example](.env.example) lists the variable names with safe defaults. Put search credentials and the optional server Gemini key only in backend settings. Frontend `VITE_*` values are included in the public build.

| Backend variable | Purpose |
| --- | --- |
| `ZILLIZ_URI`, `ZILLIZ_TOKEN` | Zilliz serving endpoint and server-side token |
| `ZILLIZ_COLLECTION` | Default `chatqa_chunks_v1` |
| `KEYWORD_BACKEND` | `opensearch` for Bonsai, or `elasticsearch` for Elasticsearch. The app default is `elasticsearch`. |
| `BONSAI_URL` | Full HTTPS connection URL for the Bonsai cluster |
| `ELASTICSEARCH_INDEX` | Keyword index name for either engine. Default `chatqa-chunks-v1`. |
| `ELASTICSEARCH_URL` | Elasticsearch endpoint. Local default `http://127.0.0.1:9200`. |
| `ELASTICSEARCH_USERNAME`, `ELASTICSEARCH_PASSWORD` | Elasticsearch basic authentication |
| `ELASTICSEARCH_API_KEY`, `ELASTICSEARCH_CA_CERT` | Optional Elasticsearch API-key authentication and a private CA file path. The API key takes precedence over basic authentication. |
| `CORS_ORIGINS` | Comma-separated frontend origins, with schemes and ports where applicable. Enter exact origins without trailing slashes. The default allows Vite on localhost and 127.0.0.1 at port 5173. |
| `TRUST_RENDER_CLIENT_IP` | Set to `true` on Render behind its public edge. Leave it unset or false locally. |
| `GOOGLE_API_KEY`, `GEMINI_MODEL` | Optional server-side Gemini generation. The default model is `gemini-3.5-flash-lite`. Leave the server key empty to use cited excerpts by default. For optional free-tier generation, use an eligible Gemini project with billing disabled. |
| `EMBED_DIR` | Optional local model directory. Leave unset on Render to use the model bundled in the image. |
| `MAX_PDF_MB`, `MAX_UPLOAD_MB`, `MAX_PDF_PAGES` | Per-file MiB, combined MiB, and pages per PDF. Defaults are 3, 5, and 20. |

The static frontend uses only `VITE_API_URL` for the public API origin in this setup. See [frontend/.env.example](frontend/.env.example).

## Run locally

Use Python 3.12 and Node.js 22.18 or newer in the 22.x line. Create your root `.env` from [.env.example](.env.example) if you do not already have one. Configure Zilliz and your keyword engine as described above.

From the repository root, create and activate a virtual environment. On Windows, make sure `py -3.12` selects Python 3.12.

~~~powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
~~~

On macOS or Linux, activate the environment with these commands.

~~~sh
python3.12 -m venv .venv
source .venv/bin/activate
~~~

Install backend dependencies, download the model, and start the API.

~~~sh
python -m pip install -r requirements.txt
python -m scripts.download_model
python -m uvicorn app.main:app --port 8000
~~~

In a second terminal, create `frontend/.env` from the frontend example if needed, set `VITE_API_URL` to `http://localhost:8000` in that file, and start Vite.

~~~sh
cd frontend
npm ci
npm run dev
~~~

Open `http://localhost:5173/workspace`. Swagger UI is at `http://localhost:8000/docs`. On a fresh cluster, `/ready` can return 503 until the indexes exist. To create them before the first upload, run `python -m scripts.init_indexes` from the repository root. That command writes to the configured search services.

### Use local Elasticsearch instead of Bonsai

Set `KEYWORD_BACKEND` to `elasticsearch` and set the Elasticsearch authentication variables in the backend environment. For the bundled local instance, use the Elasticsearch username documented in [.env.example](.env.example) and choose your own local `ELASTICSEARCH_PASSWORD`. Docker Compose can expose Elasticsearch on loopback while you run FastAPI and Vite separately.

~~~sh
docker compose -f compose.yaml -f compose.local.yaml up -d --wait elasticsearch
~~~

For the full local stack with Elasticsearch, run `docker compose up -d --build --wait` and open `http://localhost:8080`. Both Compose setups still use your configured Zilliz cluster. The Elasticsearch data volume persists the keyword index. PDF uploads do not use a volume. On Linux or WSL, consult Elastic's `vm.max_map_count` guidance if the container reports a bootstrap error. [Elastic Docker setup](https://www.elastic.co/docs/deploy-manage/deploy/self-managed/install-elasticsearch-docker-basic)

## Deploy manually on Render Free

[render.yaml](render.yaml) describes the Docker API and a static site. You can use a different static host with the same build settings.

1. Create a Render **Web Service** with the **Docker** runtime and **Free** plan. Use the repo root as the build context, `./Dockerfile` as the Dockerfile, and `/health` as the health-check path. Leave the Docker command at its default. The image runs one worker on `0.0.0.0:$PORT`, includes the ONNX model, and smoke-tests inference at build time. The API needs no persistent disk. [Render web services](https://render.com/docs/web-services) · [Health checks](https://render.com/docs/health-checks)
2. Enter the backend variables in Render. Use `KEYWORD_BACKEND` set to `opensearch`, set `TRUST_RENDER_CLIENT_IP` to `true`, and enter the Zilliz and Bonsai connection settings. Use the same collection and keyword index names as your migration. Set `CORS_ORIGINS` to the public frontend origin when known. Leave `EMBED_DIR` unset.
3. Create the static frontend with root directory `frontend`, Node `22.22.0`, build command `npm ci && npm run build`, and publish directory `dist`. Set `VITE_API_URL` to the public backend HTTPS origin before building. Add a rewrite from `/*` to `/index.html` so refreshing `/workspace` or another client-side route works. If the frontend origin changed, update `CORS_ORIGINS` on the API. [Render static sites](https://render.com/docs/static-sites)
4. Check `/health` and `/ready`. If the search indexes are new, initialize them or upload a small, selectable-text public PDF. Ask a question from the same browser and open the answer's citations and **Pipeline** tab.

Render Free web services can spin down after 15 minutes idle, so the first request may be slow. The backend filesystem is ephemeral. Search data persists in Zilliz and Bonsai subject to their retention and usage limits. Consult Render's current Free limits for instance hours and outbound traffic. [Render Free limits](https://render.com/docs/free)

## Workspace and browser storage

- Open **Workspace** from the landing page to upload and ask questions. On its first visit the frontend generates a random ID with `crypto.randomUUID()` and stores it under `chatqa.user_id` in `localStorage`. Use HTTPS or localhost. Uploads and queries reuse that ID.
- The current answer opens automatically. Older answers appear as compact previews and expand to show the Markdown answer, citations, **Pipeline** settings and timings, and copyable **Raw JSON**. The browser stores chat threads locally. Each new question searches the documents independently of previous turns.
- The **Settings** gear lets you select Hybrid, Dense only, or BM25 only; choose Top K from 1 to 10; and optionally set advanced retrieval values. **Save** applies the draft, **Cancel** discards edits, and **Reset to defaults** prepares defaults for saving. Blank advanced values use API defaults.
- If local storage is unavailable, browser state can last in memory until reload. Clearing site data, switching browsers, or changing the frontend origin can give you a new document namespace. Deleting a chat or clearing site data leaves remote indexed passages in place. Legacy documents uploaded with a manually entered ID can still be accessed through the API using that exact ID.
- The site also provides About, Contact, Privacy Policy, and Usage Policy at `/about`, `/contact`, `/privacy`, and `/usage-policy`.

### Optional Gemini key

Open **Settings → Gemini**. The masked key field is editable on HTTPS and on HTTP loopback pages such as localhost. Only when the API URL is HTTPS does the frontend send a saved key on `POST /query` as `X-Gemini-Api-Key`. A local HTTP API supports saving the key for the session while queries use the normal server-key or cited-excerpt flow.

The key passes through the ChatQA server to Google for that request. It is kept in `sessionStorage` with an in-memory fallback and stays out of saved chats. **Remove key** clears the saved key immediately. The backend uses a personal key per request and keeps it out of responses and logs.

With a key entered, choose **Default** for the server's configured model or select an allowlisted override. The current choices are Gemini 3.5 Flash-Lite and Gemini 3.8 Flash. If a request to Gemini fails with your key, ChatQA reports the failure in the answer and returns cited excerpts. [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) · [Gemini 3.8 Flash](https://aistudio.google.com/docs/models/gemini-3.8-flash)

For a local BYOK test with an existing trusted certificate, start the API with HTTPS, set `VITE_API_URL` to `https://localhost:8000`, and restart Vite. The frontend can stay on `http://localhost:5173`.

~~~sh
python -m uvicorn app.main:app --port 8000 --ssl-certfile path/to/cert.pem --ssl-keyfile path/to/key.pem
~~~

## Migrate existing data

### Copy existing Zilliz chunks to Bonsai

Run from the repository root with the backend dependencies installed. Configure `KEYWORD_BACKEND` as `opensearch` and use the same collection and keyword index names as the backend. Use the exact ID that originally indexed the documents.

~~~sh
python -m scripts.index_bonsai --user-id YOUR_EXISTING_ID
python -m scripts.index_bonsai --user-id YOUR_EXISTING_ID --apply
~~~

The first invocation shows the plan offline. `--apply` reads up to 16,384 chunks for that ID and upserts their text and metadata into Bonsai using the same chunk IDs. Zilliz vectors stay in place, so the copy needs neither a model download nor the original PDFs. Pause uploads for that ID during the copy, repeat per public namespace, and retry with the same settings if interrupted.

### Migrate legacy FAISS data

Use this path for public documents that still exist only in the legacy index. Run offline validation first.

~~~sh
python -m scripts.migrate_faiss --user-id YOUR_EXISTING_ID --metadata path/to/metadata.json
~~~

- Add `--apply` to write to the configured stores and verify Milvus retrieval. Use `--apply --milvus-only` to write and verify only Zilliz.
- To reuse original embeddings, install the migration-only `faiss-cpu` package locally and add `--faiss-index path/to/index.faiss` for a trusted file. Without it, the script embeds the legacy passages with the same MiniLM model.
- Add `--pdf-dir path/to/original-pdfs` with unchanged original PDFs to match normal upload IDs. Use the Bonsai copy script for documents that are already in Zilliz.

## API reference

| Route | Request and response |
| --- | --- |
| `GET /health` | Liveness. Returns `{"status":"ok"}` while the API is running. |
| `GET /ready` | Checks model files, embedding dependencies, and both search indexes. Returns 503 if a dependency is unavailable. |
| `GET /docs` | Interactive OpenAPI reference. |
| `GET /gemini/models` | Public list of allowlisted model IDs and labels. |
| `POST /ingest` | Multipart `user_id` and one or more `files` fields. Returns `status` and `chunks`. |
| `POST /query` | JSON `user_id` and `question` with optional fields below. Returns `answer`, `sources`, and `pipeline`. |

A minimal query body uses the same ID as the upload.

~~~json
{
  "user_id": "public-demo",
  "question": "What is the main policy described in the document?"
}
~~~

| Optional query field | Behavior |
| --- | --- |
| `search_mode` | `hybrid` (default), `dense`, or `bm25` |
| `top_k` | Maximum of 50 in the API. Omitted, null, or zero uses 5. The workspace control supports 1–10. |
| `dense_k`, `bm25_k` | Integer candidates from 1–200 per active retriever. Default `max(20, 4 * top_k)`. A candidate cap below Top K can reduce the number of returned passages. |
| `rrf_k` | Integer fusion constant from 1–1000. Default 60 in Hybrid mode. |
| `gemini_model` | Optional allowlisted override. Requires a personal Gemini key in the `X-Gemini-Api-Key` header over HTTPS. Omit to use the server's configured model. |

Sources include the citation number, filename, page, preview, document and chunk IDs, and score. The pipeline identifies effective settings, skipped stages, timings, and answer mode. Compare scores within the same mode. Hybrid scores are normalized RRF scores, Dense scores are cosine similarities, and BM25 scores are native BM25 scores.

### Upload and request limits

- One request accepts up to 3 selectable-text PDFs, 3 MiB per PDF, 5 MiB total, 20 pages and 100,000 extracted characters per PDF, and 48 chunks in total. Image-only scans need OCR before upload.
- Per client, the worker allows 3 uploads and 15 queries per minute. The aggregate worker limits are 6 uploads and 40 queries per minute, with up to one upload and two queries in flight. HTTP 429 includes `Retry-After`. Counters reset when the worker restarts.
- HTTP 413 indicates a size or chunk limit. A query for an ID with no indexed documents can return 404. HTTP 503 indicates unavailable embedding or search dependencies.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Frontend cannot reach the API | Verify the built `VITE_API_URL`, backend CORS origins, and `/health`. Rebuild the frontend after changing `VITE_API_URL`. |
| `/workspace` returns 404 on refresh | Configure the static host's catch-all rewrite to `/index.html`. |
| `/health` works but `/ready` returns 503 | Check backend logs, model files, connectivity, and the collection and keyword index names. Initialize empty indexes before using readiness as a diagnostic. |
| Upload returns `MiniLM embedding failed` | For local Python, check imports in the same environment and run `python -m scripts.download_model`. For Render, verify the Docker runtime and leave `EMBED_DIR` unset. |
| Private Gemini key has no effect locally | Check that the API URL is HTTPS and the certificate is trusted. An HTTP API uses the normal server-key or excerpt flow. |

If Windows logs show Python 3.12 loading NumPy binaries tagged `cp311`, reinstall NumPy using the same Python interpreter that starts Uvicorn, then restart the backend.

~~~powershell
.\.venv\Scripts\python.exe -m pip install --only-binary=:all: --force-reinstall --no-deps numpy
~~~

## Local verification

Run the backend suite from the repository root. The search tests use mocked HTTP responses, and the MiniLM inference test uses the real model when it is present locally.

~~~sh
python -m unittest discover -s tests -v
~~~

From `frontend/`, install dependencies and run the tests and production build.

~~~sh
npm ci
npm test
npm run build
~~~

## License

[MIT](LICENSE)
