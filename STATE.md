# STATE.md

## Hiện trạng
- **HOÀN TẤT TOÀN BỘ LỘ TRÌNH M0 → M10 (84/84 task cốt lõi DONE)!**
- Trạng thái CI (`bash scripts/ci.sh`): **XANH** (`pnpm verify` + **85/85 unit+integration tests** trên PostgreSQL 16.6 thật + **11/11 Playwright E2E full-stack**)
- Số migration SQL: **20/20** (`0001` → `0020`), 100% bảng nghiệp vụ kiểm chứng tự động có `ENABLE + FORCE ROW LEVEL SECURITY` qua `pg_class` audit!

## Báo cáo Kiểm toán M9 & M10 (§9)
### M9 (5/5 DONE)
- **M9-T01:** P&L, Balance Sheet (cân tuyệt đối `Assets === Liabilities + Equity + Net Profit`), Cash Flow (Operating/Investing/Financing) đọc từ `account_balance` projection.
- **M9-T02:** `saved_report_views` (RLS) lưu/tải cấu hình cột, bộ lọc, group by.
- **M9-T03:** `GET /api/v1/print/invoice/:id` HTML letterhead theo công ty + kiểm chứng xuất PDF thật (`%PDF-`) bằng Playwright Chromium.
- **M9-T04:** `importItemsCsvBatch` (dry-run báo lỗi từng dòng + PostgreSQL `UNNEST` batch) nhập **50.000 dòng trong 1.24 giây** (< 60s), dòng lỗi không làm hỏng dòng hợp lệ.
- **M9-T05:** API `/api/v1/dashboard` + UI Linear `/dashboard` (8 thẻ số liệu + 3 báo cáo tài chính, 0 mock data).

### M10 (8/8 DONE)
- **M10-T01:** TOTP 2FA (RFC 6238), `api_keys` (SHA-256 hash + RLS), Sliding-Window Rate Limiter (`429 RATE_LIMITED`), Webhook HMAC-SHA256 timing-safe verifier.
- **M10-T02:** `notifications` (RLS) + parser `@mention` + API `/api/v1/notifications`.
- **M10-T03:** Global Search `tsvector` + GIN index trên `documents`, API `GET /api/v1/search?q=` ép cả tenant RLS lẫn `compileUserPermissionSql` (không lộ bản ghi ngoài quyền site).
- **M10-T04:** AI Copilot chỉ đọc (`POST /api/v1/copilot/assist`): giải thích 12 mã lỗi §3-A10 & dịch câu hỏi tiếng Việt → bộ lọc cấu trúc, tuyệt đối không gọi mutation.
- **M10-T05:** `/health/ready` đo độ trễ DB thật, `login_audit` (RLS), `scripts/backup.sh` & `scripts/restore.sh`.
- **M10-T06:** Localization VN (`packages/core/src/localization/vn.ts`: `validateVnTaxId`, `formatVnd`, `EInvoiceAdapter` — `[CẦN KẾ TOÁN XÁC NHẬN]`).
- **M10-T07:** Kịch bản tải `scripts/load-test.k6.js` (100 VUs, ngưỡng p95 list < 300ms, post < 200ms).
- **M10-T08:** Test kiểm toán bảo mật tự động xác minh **100% bảng nghiệp vụ bật `ENABLE + FORCE RLS`** + fuzz SQLi/JWT/HMAC.
