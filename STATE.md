# STATE.md

## Hiện trạng
- Milestone hiện tại: **M0: Nền tảng repo**
- Task vừa xong: **M0-T02** (`pnpm verify` XANH)
- Task kế tiếp: **M0-T03**

## Kết quả `pnpm verify` gần nhất (M0-T02)
```text
@lass/core:test:  ✓ src/decimal.test.ts (3 tests) 13ms
@lass/testkit:test:  ✓ src/postgres.test.ts (2 tests) 145ms
Tasks:    2 successful, 2 total (test)
@lass/core:build: > tsc -p tsconfig.build.json
@lass/testkit:build: > tsc -p tsconfig.build.json
Tasks:    2 successful, 2 total (build)
```

## Tự phản biện L7 (M0-T02)
- [ĐẠT] Kết nối PostgreSQL 16 thật (server_version_num >= 160000), kiểm extension `ltree`, `pg_trgm`, `uuid-ossp`.
- [ĐẠT] Chạy migration rỗng an toàn và idempotent.
- [ĐẠT] Cấp role non-superuser `lass_app` (`NOSUPERUSER NOBYPASSRLS`) cho test RLS thực sự.
- [ĐẠT] Hỗ trợ Testcontainers (`postgres:16-alpine`) + fallback `TEST_DATABASE_URL` / Postgres 16 cục bộ (ADR-001).
- [ĐẠT] Không `any`/`@ts-ignore`, mọi file ≤ 300 dòng.

## Câu hỏi cho người
- Sandbox không có Docker daemon; đang chạy test trên PostgreSQL 16.6 thật cục bộ (ADR-001). Khi chạy trên máy/CI có Docker, `@lass/testkit` tự dùng Testcontainers `postgres:16-alpine`.
