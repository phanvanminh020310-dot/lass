# STATE.md

## Hiện trạng
- Milestone hiện tại: **M0: Nền tảng repo**
- Task vừa xong: **M0-T04** (`pnpm verify` XANH)
- Task kế tiếp: **M0-T05** (và **M0-T07** có phụ thuộc T03 đã DONE)

## Kết quả `pnpm verify` gần nhất (M0-T04)
```text
@lass/core:test:    ✓ src/decimal.test.ts (3 tests) 13ms
@lass/testkit:test: ✓ src/postgres.test.ts (2 tests) 145ms
@lass/db:test:      ✓ src/rls.test.ts (2 tests) 135ms
@lass/api:test:     ✓ src/app.test.ts (4 tests) 629ms
Tasks:    7 successful, 7 total (test)
Tasks:    4 successful, 4 total (build)
```

## Tự phản biện L7 (M0-T04)
- [ĐẠT] Envelope `ok/data/meta` và `ok:false/error{code,message,fields}` đúng đủ 12 mã §3-A10.
- [ĐẠT] Error mapper chuyển `ZodError` → `VALIDATION` kèm `fields`, thông báo tiếng Việt, không rò rỉ stack trace.
- [ĐẠT] Auth JWT (HS256, `jose`) gắn `request.auth` (`userId`, `tenantId`, `role`, `email`) và kiểm cô lập tenant qua RLS trên `/api/v1/companies`.
- [ĐẠT] Không `any`/`@ts-ignore`, mọi file ≤ 300 dòng, không hardcode secret cho production.

## Câu hỏi cho người
- Sandbox không có Docker daemon; đang chạy test trên PostgreSQL 16.6 thật cục bộ (ADR-001).
