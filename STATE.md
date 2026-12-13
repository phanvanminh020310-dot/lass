# STATE.md

## Hiện trạng
- **ĐẠT MỐC MVP DỰ ÁN (`M0 → M8` DONE — AGENTS.md §10)!**
- Milestone vừa hoàn tất: **M8: Tài sản (8/8 task DONE)**
- Milestone mở rộng kế tiếp (hậu MVP): **M9 (Báo cáo tài chính P&L/BS/CF, Report Builder, PDF Print, Import 50k COPY, Dashboard)** & **M10 (Auth 2FA/API key/Rate Limit, Notification, Global Search, AI Copilot, Observability, VN Localization, k6 & Security)**
- Trạng thái CI (`bash scripts/ci.sh`): **XANH** (`pnpm verify` + **78/78 unit+integration tests** trên PostgreSQL 16.6 thật + **10/10 Playwright E2E full-stack**)

## Báo cáo Kiểm toán Milestone M8 (§9 K1–K6)
### 1. Đã hoàn thành (8/8 task M8)
- **M8-T01:** Migration `0018_assets.sql` (8 bảng bật `ENABLE + FORCE RLS`): `asset_categories`, `assets` (`draft → submitted → in_use → disposed`), submit ghi nhận `Dr Fixed Asset (211) / Cr Payable (331)` và tự sinh lịch khấu hao trong 1 transaction.
- **M8-T02:** **Depreciation Engine thuần** (`packages/core/src/depreciation/engine.ts`): **T-DEP-1** (`300,000 × 36 = 10,800,000`), **T-DEP-2** (`333.33, 333.33, 333.34`), **T-DEP-3** (`2000, 1600, 1280...`), property test **1000 mẫu** (`Σ = cost - salvage`, `NBV ≥ salvage`).
- **M8-T03:** `asset_depreciation_schedules` + `postDueDepreciations()` idempotent (atomic `WHERE status='pending'`), post `Dr 6424 / Cr 214`; chạy 2 lần liên tiếp không nhân đôi.
- **M8-T04 & M8-T08:** `asset_movements` bất biến (trigger chặn `UPDATE`/`DELETE`), `asset_handovers` + `asset_handover_items` (Phiếu bàn giao tài sản ký xác nhận tự sinh `asset_movements` khi submit).
- **M8-T05 & M8-T06:** `capitalizeAssetRepair` tăng nguyên giá (`Dr 211 / Cr 331`) và tính lại lịch khấu hao kỳ còn lại; `disposeAsset` hủy lịch chờ và ghi bút toán thanh lý cân đối (`Dr 214 + Dr 112 / Cr 211 / Lãi-Lỗ 711`).
- **M8-T07:** API `/api/v1/assets/*` + UI Linear `/assets` (tạo/ghi sổ tài sản, chạy khấu hao, kiểm kê `asset_stocktakes`, thanh lý) + Playwright E2E mua → khấu hao `300,000` → kiểm kê → thanh lý → Trial Balance cân đối.

### 2. Tổng kết MVP M0–M8
- **18/18 SQL migration** chạy sạch trên PostgreSQL 16.6 thật với `FORCE ROW LEVEL SECURITY` trên mọi bảng nghiệp vụ.
- **0 thẻ HTML thô** trong `apps/web/src`, **0 mock data**, **0 `any`/`@ts-ignore`/`TODO`**.
- **Bước kế tiếp:** Anh xác nhận để em đi tiếp **M9 (Báo cáo tài chính P&L / Balance Sheet / Cash Flow, Report Builder, Print PDF, Data Import, Dashboard)** & **M10 (Vận hành, Bảo mật, AI Copilot, Tải & Hiệu năng)** nhé!
