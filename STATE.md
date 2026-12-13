# STATE.md

## Hiện trạng
- Milestone hiện tại: **M0: Nền tảng repo**
- Task vừa xong: **M0-T01** (`pnpm verify` XANH)
- Task kế tiếp: **M0-T02**

## Kết quả `pnpm verify` gần nhất (M0-T01)
```text
@lass/core:test:  ✓ src/decimal.test.ts (3 tests) 11ms
@lass/core:test:  Test Files  1 passed (1)
@lass/core:test:       Tests  3 passed (3)
Tasks:    1 successful, 1 total (test)
@lass/core:build: > tsc -p tsconfig.build.json
Tasks:    1 successful, 1 total (build)
```

## Tự phản biện L7 (M0-T01)
- [ĐẠT] TS strict + `noUncheckedIndexedAccess` + cấm `any`/`@ts-ignore` qua ESLint.
- [ĐẠT] `packages/core` cấm import DB/HTTP/React qua ESLint `no-restricted-imports`.
- [ĐẠT] Không file > 300 dòng, không placeholder, không secret.
- [ĐẠT] Có đủ lệnh bắt buộc `verify`, `test:e2e`, `db:migrate`, `db:seed:dev`, `dev`.

## Câu hỏi cho người
- Sandbox không có Docker daemon; đã dựng PostgreSQL 16.6 cục bộ (`/home/user/.local/pg16`) để chạy test DB thật. Ở M0-T02 sẽ hỗ trợ cả Testcontainers (khi có Docker) và fallback `TEST_DATABASE_URL` sang Postgres 16 thật (ghi ADR-001).
