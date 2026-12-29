FROM python:3.12-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 EMBED_DIR=/opt/minilm \
    OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false
RUN groupadd --system chatqa && useradd --system --gid chatqa chatqa \
    && install -d -o chatqa -g chatqa /opt/minilm
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY scripts ./scripts
USER chatqa
RUN python -m scripts.download_model \
    && python -c "from app.embeddings import embed; embed(['ChatQA model build check'])"

EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --no-proxy-headers"]
