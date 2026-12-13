#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "Cách dùng: $0 <path-to-dump-file>" >&2
  exit 1
fi

DUMP_FILE="$1"
DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:5432/lass_dev}"

echo "==> Đang khôi phục $DUMP_FILE vào $DATABASE_URL ..."
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$DATABASE_URL" "$DUMP_FILE"
echo "==> Khôi phục hoàn tất."
