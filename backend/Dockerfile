# StructScan measurement API as one long-lived container (Render, Hugging Face Spaces, or any Docker host).
FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.5 /uv /usr/local/bin/uv
# MALLOC_*: return large image buffers to the system after each photo instead of keeping them
# (glibc's growing mmap threshold otherwise holds hundreds of MB on the 512 MB free plan).
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1 \
    STRUCTSCAN_DATA_DIR=/data \
    STRUCTSCAN_MAX_INPUT_SIDE=3000 STRUCTSCAN_MAX_OUTPUT_SIDE=3600 STRUCTSCAN_MAX_OUTPUT_PIXELS=4500000 \
    MALLOC_MMAP_THRESHOLD_=131072 MALLOC_TRIM_THRESHOLD_=131072 MALLOC_ARENA_MAX=2

WORKDIR /app
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --frozen --no-install-project
COPY . .
RUN mkdir -p /data && chmod 777 /data

# The host's disk is temporary: seed the demo buildings on every start (the seed skips if data exists).
CMD ["sh", "-c", "uv run --frozen python -m tools.seed_demo || true; exec .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
