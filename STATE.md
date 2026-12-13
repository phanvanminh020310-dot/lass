# STATE.md

## Hiện trạng
- Milestone hiện tại: **M0: Nền tảng repo**
- Task vừa xong: **M0-T03** (`pnpm verify` XANH, `pnpm db:migrate` idempotent)
- Task kế tiếp: **M0-T04**

## Kết quả `pnpm verify` gần nhất (M0-T03)
```text
@lass/core:test:    ✓ src/decimal.test.ts (3 tests) 13ms
@lass/testkit:test: ✓ src/postgres.test.ts (2 tests) 145ms
@lass/db:test:      ✓ src/rls.test.ts (2 tests) 135ms
Tasks:    4 successful, 4 total (test)
Tasks:    3 successful, 3 total (build)
pnpm db:migrate: Đã áp dụng 1 migration: 0001_init_rls_foundation.sql (lần 2: không có migration mới)
```

## Tự phản biện L7 (M0-T03)
- [ĐẠT] Mọi bảng (`tenants`, `companies`, `sites`, `users`) bật `ENABLE + FORCE ROW LEVEL SECURITY`.
- [ĐẠT] Test cô lập tenant A/B trên PG 16 thật với role non-superuser `lass_app`: chặn SELECT/INSERT/UPDATE chéo tenant, fail-closed khi thiếu tenant, từ chối UUID không hợp lệ.
- [ĐẠT] `withTenant(tx, tenantId)` dùng `set_config('app.tenant_id', $1, true)` (transaction-local).
- [ĐẠT] Không `any`/`@ts-ignore`, mọi file ≤ 300 dòng.

## Câu hỏi cho người
- Sandbox không có Docker daemon; đang chạy test trên PostgreSQL 16.6 thật cục bộ (ADR-001).
