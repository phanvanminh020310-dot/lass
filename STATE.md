# STATE.md

## Hiện trạng
- Milestone vừa hoàn tất: **M7: Mua/Bán đầy đủ + mapping (8/8 task DONE)**
- Task kế tiếp: **M8: Tài sản (`M8-T01` → `M8-T08`)** — hoàn thiện MVP `M0–M8`!
- Trạng thái CI (`bash scripts/ci.sh`): **XANH** (`pnpm verify` + 9/9 Playwright E2E full-stack)

## Báo cáo Kiểm toán Milestone M7 (§9 K1–K6)
### 1. Đã hoàn thành (8/8 task M7)
- **M7-T01:** Pure `mapDocument()`, `assertWithinAllowance()` (chặn vượt `allowance%`), `computeProgressPercent()` (`per_delivered`/`per_received`/`per_billed`).
- **M7-T02..M7-T04:** Migration `0017_orders_fulfillment.sql` (`commercial_orders`, `commercial_order_lines`, RLS), chuyển đổi `Quotation → SO`, `RFQ → PO`, thực hiện kho `fulfillOrderStock` (`DN`/`PR` từng phần) và xuất hóa đơn `billCommercialOrder` (`SI`/`PI`) đồng bộ `document_link` trong cùng transaction.
- **M7-T05 & M7-T06:** Kiểm tra `credit_limit` khách hàng chặn SO vượt hạn mức; `buildPurchaseOrderApprovalWorkflow(threshold)` chặn ghi sổ trực tiếp khi PO > ngưỡng và chặn tự phê duyệt (`disallowSelfApproval: true`).
- **M7-T07 & M7-T08:** API `/api/v1/orders/*` + UI Linear `/orders` (nút `"Tạo từ…"`, tiến độ `%`, số liên kết) + **kịch bản đầu-cuối** (Integration test + Playwright E2E): mua `10@100` → nhập kho → bán `6@180` → thu tiền `1080` → đối chiếu giá vốn `600`, lãi gộp `480`, tồn kho `4@400`, công nợ `0`, Trial Balance cân đối tuyệt đối!

### 2. Bước kế tiếp
- Toàn bộ **M0 → M7** đã XANH và push lên `origin/main`. Sẵn sàng triển khai **M8 (Tài sản: Asset Category/Asset lifecycle, Depreciation Engine `T-DEP-1/2/3`, Depreciation Schedule & idempotent job post JE, Asset Movement, Maintenance/Repair/Value Adjustment, Thanh lý + lãi/lỗ, Phiếu bàn giao tài sản, UI Tài sản & Kiểm kê + E2E)**!
