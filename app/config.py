import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

EMBED_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
EMBED_DIM = 384
EMBED_DIR = Path(os.getenv("EMBED_DIR") or BASE_DIR / ".models" / "all-MiniLM-L6-v2")
EMBED_BATCH_SIZE = 2
INDEX_BATCH_SIZE = 8
TOP_K = 5
MAX_TOP_K = 50
CHUNK_SIZE_WORDS = 180
CHUNK_OVERLAP_WORDS = 40
MAX_PDF_BYTES = int(os.getenv("MAX_PDF_MB", "3")) * 1024 * 1024
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_MB", "5")) * 1024 * 1024
MAX_PDF_FILES = 3
MAX_PDF_PAGES = int(os.getenv("MAX_PDF_PAGES", "20"))
MAX_PDF_TEXT = 100_000
MAX_INGEST_CHUNKS = 48
TRUST_RENDER_CLIENT_IP = os.getenv("TRUST_RENDER_CLIENT_IP", "").lower() == "true"
ON_RENDER = os.getenv("RENDER") == "true"

ZILLIZ_URI = os.getenv("ZILLIZ_URI", "").rstrip("/")
ZILLIZ_TOKEN = os.getenv("ZILLIZ_TOKEN", "")
ZILLIZ_COLLECTION = os.getenv("ZILLIZ_COLLECTION", "chatqa_chunks_v1")
KEYWORD_BACKEND = os.getenv("KEYWORD_BACKEND", "elasticsearch").strip().lower()
BONSAI_URL = os.getenv("BONSAI_URL", "")
ELASTICSEARCH_URL = os.getenv("ELASTICSEARCH_URL", "http://127.0.0.1:9200").rstrip("/")
ELASTICSEARCH_INDEX = os.getenv("ELASTICSEARCH_INDEX", "chatqa-chunks-v1")
ELASTICSEARCH_API_KEY = os.getenv("ELASTICSEARCH_API_KEY") or None
ELASTICSEARCH_USERNAME = os.getenv("ELASTICSEARCH_USERNAME") or None
ELASTICSEARCH_PASSWORD = os.getenv("ELASTICSEARCH_PASSWORD") or None
ELASTICSEARCH_CA_CERT = os.getenv("ELASTICSEARCH_CA_CERT") or None

GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY") or None
GEMINI_MODEL = os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite"
CORS_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if origin.strip()
]
