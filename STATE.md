# STATE.md

## Hiện trạng
- Milestone hiện tại: **M0: Nền tảng repo**
- Task vừa xong: **M0-T05** (`pnpm verify` XANH, `next build` XANH)
- Task kế tiếp: **M0-T06** (CI script + Playwright E2E smoke) và **M0-T07** (Seed dev)

## Kết quả `pnpm verify` gần nhất (M0-T05)
```text
@lass/core:test:    ✓ src/decimal.test.ts (3 tests) 63ms
@lass/ui:test:      ✓ src/tokens.test.ts (2 tests) 79ms
@lass/testkit:test: ✓ src/postgres.test.ts (2 tests) 220ms
@lass/db:test:      ✓ src/rls.test.ts (2 tests) 255ms
@lass/api:test:     ✓ src/app.test.ts (4 tests) 620ms
@lass/web:build:    ✓ Compiled successfully in 12.7s (Next.js 15.5.29, Route / 123 B)
Tasks:    6 successful, 6 total (build)
```

## Tự phản biện L7 (M0-T05)
- [ĐẠT] Khóa cứng đầy đủ token Linear §5 (light mặc định + dark CSS variables), có test xác minh tự động.
- [ĐẠT] Font Inter (`cv11`, `ss03`) + Geist Mono qua `next/font/google`, cỡ nền 13px, radius 6px/10px.
- [ĐẠT] Component dùng chung đặt trong `@lass/ui` (`Button`, `StatusDot`, `EmptyState`, `components.json` new-york/zinc); 0 thẻ input/button/table thô, 0 CSS module, 0 mock data.
- [ĐẠT] Không `any`/`@ts-ignore`, mọi file ≤ 300 dòng.

## Câu hỏi cho người
- Sandbox không có Docker daemon; đang chạy test trên PostgreSQL 16.6 thật cục bộ (ADR-001).
