#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> [CI] Step 1/2: pnpm verify (typecheck + lint + test + build)"
pnpm verify

echo "==> [CI] Step 2/2: pnpm test:e2e (Playwright smoke)"
pnpm test:e2e

echo "==> [CI] Tất cả bước kiểm tra đã XANH."
