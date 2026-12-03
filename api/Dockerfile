# Cyber Suraksha API: FastAPI + Tesseract OCR (English, Hindi, Marathi) + pdftotext.
FROM python:3.12-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      tesseract-ocr tesseract-ocr-hin tesseract-ocr-mar poppler-utils \
 && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.12.5 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY app ./app
COPY scripts ./scripts
COPY data ./data
COPY db ./db
COPY ai_cache.json ./ai_cache.json

RUN useradd --create-home app \
 && mkdir -p /data/uploads \
 && cp ai_cache.json /data/ai_cache.json \
 && chown -R app /data
USER app

ENV PATH=/app/.venv/bin:$PATH \
    EVIDENCE_STORAGE_DIR=/data/uploads \
    AI_CACHE_PATH=/data/ai_cache.json
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
