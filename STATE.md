# STATE.md

## Hiện trạng
- Milestone hiện tại: **M0: Nền tảng repo**
- Task vừa xong: **M0-T06** (`bash scripts/ci.sh` XANH toàn bộ)
- Task đang làm: **M0-T07**

## Kế hoạch task hiện tại (M0-T07)
1. Đặt toàn bộ seed trong `packages/db/seed/` theo đúng P6 (`dev.ts`, `dev-cli.ts`, `dev.test.ts`) và thêm `tsconfig.seed.json`.
2. L4 Test trước: viết `packages/db/seed/dev.test.ts` chạy `seedDev` 2 lần liên tiếp trên PG 16 thật (role `lass_app` có RLS) và xác nhận đúng 1 tenant, 2 company, 3 site, 5 user theo vai trò, không trùng lặp.
3. L5 Cài đặt: `seedDev(db)` chạy trong 1 `inTenantTransaction`, dùng upsert `onConflictDoUpdate`, chặn chạy khi `NODE_ENV=production`.
4. Kiểm thử `pnpm db:seed:dev` chạy 2 lần liên tiếp trên `lass_dev` + `pnpm verify`.

## Kết quả `bash scripts/ci.sh` gần nhất (M0-T06)
```text
@lass/core:test:    ✓ src/decimal.test.ts (3 tests)
@lass/ui:test:      ✓ src/tokens.test.ts (2 tests)
@lass/testkit:test: ✓ src/postgres.test.ts (2 tests)
@lass/db:test:      ✓ src/rls.test.ts (2 tests)
@lass/api:test:     ✓ src/app.test.ts (4 tests)
@lass/web:build:    ✓ Compiled successfully (Next.js 15.5.29)
@lass/web:test:e2e: ✓ [chromium] e2e/smoke.spec.ts (258ms) — 1 passed
==> [CI] Tất cả bước kiểm tra đã XANH.
```

## Tự phản biện L7 (M0-T06)
- [ĐẠT] `scripts/ci.sh` chạy đầy đủ `pnpm verify` + `pnpm test:e2e` với `set -euo pipefail`.
- [ĐẠT] Playwright E2E chạy Chromium thật, xác minh computed CSS tokens Linear (§5) và 0 lỗi console/runtime.
- [ĐẠT] Không `any`/`@ts-ignore`, mọi file ≤ 300 dòng.

## Câu hỏi cho người
- Sandbox không có Docker daemon; đang chạy test trên PostgreSQL 16.6 thật cục bộ (ADR-001).
