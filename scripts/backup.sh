#!/usr/bin/env bash
set -euo pipefail

DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:5432/lass_dev}"
OUT_DIR="${1:-./backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="$OUT_DIR/lass_${STAMP}.dump"

echo "==> Đang sao lưu cơ sở dữ liệu vào $OUT_FILE ..."
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" --file="$OUT_FILE"
echo "==> Sao lưu hoàn tất: $OUT_FILE ($(du -h "$OUT_FILE" | cut -f1))"
