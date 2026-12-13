# STATE.md

## Hiện trạng
- Milestone vừa hoàn tất: **M0: Nền tảng repo** (7/7 task DONE — **CHỜ NGƯỜI DUYỆT** theo §7)
- Task kế tiếp sau khi duyệt: **M1-T01** (hoặc **M0-X1** nếu duyệt làm P1 trước M1)
- Trạng thái CI (`bash scripts/ci.sh`): **XANH** (`pnpm verify` + `pnpm test:e2e`)

## Báo cáo Kiểm toán Milestone M0 (§9 K1–K6)
### 1. Đã làm (7/7 task M0 DONE)
- **M0-T01:** Monorepo pnpm 10 + Turborepo, TS 5 strict + `noUncheckedIndexedAccess`, ESLint cấm `any`/`@ts-ignore`/thư viện cấm & cô lập `@lass/core`, Prettier, Vitest + fast-check, đầy đủ scripts `verify`, `test:e2e`, `db:migrate`, `db:seed:dev`, `dev`.
- **M0-T02:** `docker-compose.yml` (Postgres 16) + `@lass/testkit` hỗ trợ Testcontainers và fallback PostgreSQL 16 thật cục bộ (ADR-001), cấp role non-superuser `lass_app` (`NOSUPERUSER NOBYPASSRLS`) + extensions `ltree`, `pg_trgm`, `uuid-ossp`.
- **M0-T03:** `@lass/db` Drizzle ORM + migration runner SQL + bảng nền (`tenants`, `companies`, `sites`, `users`) bật `ENABLE + FORCE ROW LEVEL SECURITY` + `withTenant(tx, tenantId)` & `inTenantTransaction`. Test RLS chéo tenant pass trên PG 16 thật.
- **M0-T04:** `@lass/api` Fastify 5 + Zod + JWT (`jose`, ADR-002): envelope `ok/data/meta` & `ok:false/error{code,message,fields}`, đủ 12 mã lỗi §3-A10 tiếng Việt, `/health`, `/api/v1/me`, `/api/v1/companies` cô lập RLS qua JWT.
- **M0-T05:** `@lass/ui` (shadcn new-york/zinc, token Linear §5 light+dark, `Button`, `StatusDot`, `EmptyState`) + `@lass/web` (Next.js 15, React 19, Tailwind, Inter `cv11`/`ss03` + Geist Mono).
- **M0-T06:** `scripts/ci.sh` chạy `pnpm verify` + Playwright Chromium E2E smoke (xác minh computed CSS tokens `#ffffff`, `#5e6ad2`, `13px`, `48px`, 0 console/page error).
- **M0-T07:** `packages/db/seed/dev.ts` (đúng đường dẫn P6): 1 tenant, 2 công ty, 3 chi nhánh, 5 user theo vai trò, `pnpm db:seed:dev` idempotent, chặn chạy production.

### 2. Kiểm tra K1–K3
- **K1 (Parity & Structure):** 6/7 workspace đã tạo (`packages/meta` theo lộ trình ở `M1-T01`); 0 file vượt 300 dòng (dài nhất 189 dòng); 0 `TODO`/placeholder/`any`/`@ts-ignore`/thẻ HTML thô trong `apps/web`.
- **K2 (UI):** Trang trống M0 đạt chuẩn Linear §5 (mật độ cao, không viền thừa, không bóng nặng, tiếng Việt có dấu).
- **K3 (Property test):** Đã nâng `packages/core/src/decimal.test.ts` lên 1000 mẫu ngẫu nhiên (giao hoán + lũy đẳng `roundHalfUp`).

### 3. Chưa làm / Phát sinh kiểm toán (0 P0, 1 P1, 1 P2)
- `M0-X1` [P1]: OpenAPI sinh từ Zod trong `apps/api` (`fastify-type-provider-zod` + `@fastify/swagger`).
- `M0-X2` [P2]: Thêm `@next/eslint-plugin-next` vào `eslint.config.mjs` để bỏ cảnh báo build Next.js.

### 4. Rủi ro & Quyết định cần người (Câu hỏi cho người)
1. **Rủi ro môi trường:** Sandbox không có Docker daemon; đang chạy test trên PostgreSQL 16.6 thật cục bộ (ADR-001). Trên máy/CI có Docker sẽ tự chạy Testcontainers `postgres:16-alpine`.
2. **Quyết định:** Anh có duyệt kết thúc **M0** để chuyển sang **M1 (Kernel)** không? Có cần làm `M0-X1` (OpenAPI từ Zod) ngay trước khi vào M1 không?
