FROM python:3.12-alpine AS python-base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1 \
    VIRTUAL_ENV=/opt/venv \
    PATH="/opt/venv/bin:$PATH"

FROM python-base AS builder-base

WORKDIR /build

RUN python -m venv "$VIRTUAL_ENV"

FROM builder-base AS deps-prod

COPY requirements.prod.txt .
RUN pip install --no-compile -r requirements.prod.txt && \
    find "$VIRTUAL_ENV" -type d -name '__pycache__' -prune -exec rm -rf {} + && \
    find "$VIRTUAL_ENV" -type f \( -name '*.pyc' -o -name '*.pyo' \) -delete && \
    find "$VIRTUAL_ENV" -type d \( -name 'tests' -o -name 'test' \) -prune -exec rm -rf {} + && \
    rm -rf \
        "$VIRTUAL_ENV"/bin/pip* \
        "$VIRTUAL_ENV"/lib/python3.12/site-packages/pip* \
        "$VIRTUAL_ENV"/lib/python3.12/site-packages/setuptools* \
        "$VIRTUAL_ENV"/lib/python3.12/site-packages/wheel*

FROM builder-base AS deps-develop

COPY requirements.prod.txt requirements.txt ./
RUN pip install -r requirements.txt

FROM node:22-alpine AS frontend-builder

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci --legacy-peer-deps
COPY frontend/ ./
RUN npm run build

FROM python-base AS app-base

# libarchive-tools（bsdtar）用于统一解压 RAR / 7z，无需重型 py7zr C 扩展
RUN apk add --no-cache libarchive-tools

RUN addgroup -g 1000 -S appgroup && \
    adduser -u 1000 -S -D -h /home/appuser -s /sbin/nologin -G appgroup appuser

WORKDIR /app

COPY app ./app

RUN mkdir -p /app/storage && chown -R appuser:appgroup /app

EXPOSE 8000

# 轻量单容器一体化镜像（含前端静态资源，不含 ffmpeg/alass，原生支持 amd64 & arm64）
FROM app-base AS standalone

COPY --from=deps-prod /opt/venv /opt/venv
COPY --from=frontend-builder /frontend/dist /app/static

USER appuser

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

# 全功能镜像基底（含 ffmpeg + x86_64 alass 音轨对齐工具；ARM64 自动跳过 x86_64 二进制）
FROM app-base AS runtime-base

ARG TARGETARCH

RUN apk add --no-cache ffmpeg

COPY docker/binaries/alass /tmp/alass-amd64
RUN if [ "${TARGETARCH:-amd64}" = "amd64" ]; then \
        mv /tmp/alass-amd64 /usr/local/bin/alass && chmod +x /usr/local/bin/alass; \
    else \
        rm -f /tmp/alass-amd64; \
    fi

FROM runtime-base AS runtime

COPY --from=deps-prod /opt/venv /opt/venv

USER appuser

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

FROM runtime-base AS develop

COPY --from=deps-develop /opt/venv /opt/venv

USER appuser

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]
