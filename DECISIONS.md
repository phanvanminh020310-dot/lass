# DECISIONS.md

Ghi nhận các Architecture Decision Records (ADR) phát sinh trong quá trình triển khai theo AGENTS.md (P8, P10).

## ADR-001: Chạy PostgreSQL 16 thật qua Testcontainers hoặc `TEST_DATABASE_URL` (M0-T02)
- **Bối cảnh:** AGENTS.md §2 yêu cầu test nghiệp vụ chạy trên PostgreSQL 16 thật bằng Testcontainers, cấm SQLite và mock DB. Môi trường sandbox hiện tại không có Docker daemon, nhưng chạy được PostgreSQL 16.6 thật cục bộ (có đủ `ltree`, `pg_trgm`, `uuid-ossp`, RLS, advisory lock).
- **Quyết định:**
  1. `docker-compose.yml` dùng ảnh `postgres:16-alpine` với cấu hình chuẩn cho môi trường có Docker.
  2. `packages/testkit` mặc định dùng `@testcontainers/postgresql` (`postgres:16-alpine`) khi không truyền `TEST_DATABASE_URL`. Khi có `TEST_DATABASE_URL` (hoặc khi phát hiện không có Docker nhưng Postgres 16 cục bộ sẵn sàng tại `postgresql://postgres:postgres@127.0.0.1:5432/postgres`), testkit tự tạo một database độc lập `lass_test_<uuid>` trên PostgreSQL 16 thật cho mỗi test suite và `DROP DATABASE` khi teardown.
- **Hệ quả:** 100% test vẫn chạy trên PostgreSQL 16 thật (không mock, không SQLite), chạy tốt cả trên CI/máy cá nhân có Docker lẫn sandbox không có Docker.

## ADR-002: Driver Postgres `pg` và thư viện JWT `jose` (M0-T02, M0-T04)
- **Bối cảnh:** AGENTS.md §2 chọn Drizzle ORM + Postgres 16 + Fastify 5 + Zod + JWT auth stub, nhưng không nêu đích danh tên npm package cho driver Postgres và thư viện JWT.
- **Quyết định:**
  - Dùng `pg` (+ `@types/pg`) làm Postgres driver chính thức cho `drizzle-orm/node-postgres` và `packages/testkit` (tương thích hoàn toàn với `pg-boss` ở M1-T12).
  - Dùng `jose` (chuẩn WebCrypto, zero-dependency, ESM chuẩn) cho JWT ở `apps/api` (M0-T04).
- **Hệ quả:** Nhất quán driver giữa Drizzle, testkit và pg-boss; ít dependency thừa.

## ADR-003: Thư viện nền của shadcn/ui và Tailwind CSS v3.4 (M0-T05)
- **Bối cảnh:** AGENTS.md §2 yêu cầu `packages/ui` dùng `shadcn/ui (new-york, zinc)` + Tailwind + `lucide-react` cùng Next.js 15.
- **Quyết định:** Cài các peer/core helper chuẩn của shadcn/ui (`@radix-ui/react-slot`, `class-variance-authority`, `clsx`, `tailwind-merge`) trong `packages/ui` và `tailwindcss@3.4` + `postcss` + `autoprefixer` trong `apps/web`.
- **Hệ quả:** Tương thích ổn định giữa monorepo workspace `packages/ui` và Next.js 15 App Router.

## ADR-004: Sinh OpenAPI 3.1 từ Zod trong Fastify 5 (M0-X1)
- **Bối cảnh:** AGENTS.md §2 yêu cầu `apps/api` dùng `Fastify 5 + Zod (REST, OpenAPI sinh từ Zod)`.
- **Quyết định:** Dùng `@fastify/swagger` + `fastify-type-provider-zod` để biên dịch trực tiếp Zod route schema sang OpenAPI 3.1 JSON tại `GET /openapi.json`.
- **Hệ quả:** Route validation và tài liệu OpenAPI dùng chung 1 nguồn sự thật (Zod schema), không lệch nhau.

## ADR-005: Hàm `jsonb_custom_text` (`LEAKPROOF plpgsql`) cho expression index JSONB dưới RLS (M1-T14)
- **Bối cảnh:** Trong PostgreSQL 16, toán tử `jsonb ->> text` (`jsonb_object_field_text`) có `proleakproof = false`, nên trên bảng bật `FORCE ROW LEVEL SECURITY` cho role non-superuser (`lass_app`), planner chặn không đẩy biểu thức `(custom ->> 'key')` xuống B-tree expression index và ép Seq Scan.
- **Quyết định:** Tạo hàm `jsonb_custom_text(doc jsonb, key text) RETURNS text LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE LEAKPROOF` (không dùng `LANGUAGE sql` vì PostgreSQL inline hàm SQL làm mất cờ `LEAKPROOF`) và đánh expression index trên `(tenant_id, doctype, jsonb_custom_text(custom, '<fieldname>'))`.
- **Hệ quả:** Giữ nguyên bảo mật RLS (trích khóa JSONB chỉ trả text hoặc NULL, không bao giờ ném lỗi rò rỉ dữ liệu) đồng thời cho phép PostgreSQL dùng Index Scan thực sự trên custom field (xác minh bằng `EXPLAIN (FORMAT JSON)`).

## ADR-006: Ảo hóa ChildGrid bằng `@tanstack/react-virtual` và Radix UI primitives cho shadcn/ui (M2)
- **Bối cảnh:** AGENTS.md §5 yêu cầu ChildGrid ảo hóa khi > 100 dòng và dùng shadcn/ui (new-york, zinc) cùng TanStack Table + Query, react-hook-form + zod, nuqs, cmdk, sonner, framer-motion, date-fns.
- **Quyết định:** Dùng `@tanstack/react-virtual` (cùng hệ sinh thái TanStack) cho ảo hóa ChildGrid, `@hookform/resolvers` cho kết nối `react-hook-form` + `zod`, và `@radix-ui/react-dialog` cho focus-trap chuẩn WAI-ARIA trong PeekPanel / CommandPalette / ConfirmDialog / ShortcutHelp.
- **Hệ quả:** Focus trap, bàn phím và hiệu năng > 200 dòng đạt chuẩn accessibility và Linear UX.
