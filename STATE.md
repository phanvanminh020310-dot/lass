# STATE.md

## Hiện trạng
- Milestone vừa hoàn tất: **M4: Thuế, hóa đơn bán/mua (9/9 task DONE)**
- Task kế tiếp: **M5: Thanh toán (`M5-T01` → `M5-T08`)**
- Trạng thái CI (`bash scripts/ci.sh`): **XANH** (`pnpm verify` + 6/6 Playwright E2E full-stack)

## Báo cáo Kiểm toán Milestone M4 (§9 K1–K6)
### 1. Đã hoàn thành (9/9 task M4)
- **M4-T01:** Tax Engine thuần (`packages/core/src/tax/engine.ts`) chuẩn §4.6 (`ON_NET_TOTAL`, `ON_PREVIOUS_ROW_AMOUNT`, `ON_PREVIOUS_ROW_TOTAL`, `ACTUAL`, inclusive, `DEDUCT`, chiết khấu dòng & tổng, `ROUND_HALF_UP`). Test vector **T-TAX-1 = 289.83**, **T-TAX-2 inclusive = 100.00 + 10.00 = 110.00**, property test **1000 mẫu** (độc lập thứ tự dòng hàng, `Σ phân bổ thuế theo dòng = tổng dòng thuế`).
- **M4-T02..M4-T04:** Migration `0014_commercial_invoicing.sql` (14 bảng đều bật `ENABLE + FORCE RLS`): `tax_templates`, `uoms`, `uom_conversions`, `item_groups` (`ltree`), `items`, `price_lists`, `item_prices`, `customers`, `suppliers`, `addresses`, `contacts`. Quy đổi UoM chính xác bằng `MoneyDecimal`, tra giá theo `price_list` + ngày hiệu lực.
- **M4-T05..M4-T07:** `createInvoice` / `submitInvoice` / `cancelInvoice` (Sales & Purchase + Credit/Debit Note): server tính toàn bộ thuế & tổng, submit sinh GL cân đối đúng **T-TAX-1 (`Dr 131 = 289.83 / Cr 511 = 250.50 / Cr 3331 = 39.33`)**, Credit Note đảo GL và giảm `outstanding_amount` hóa đơn gốc trong cùng transaction.
- **M4-T08:** Pricing Rule engine thuần (`packages/core/src/pricing/rules.ts`) deterministic theo độ ưu tiên + trả danh sách `explanations` chi tiết tiếng Việt.
- **M4-T09:** API `/api/v1/invoicing/*` (kèm `POST /preview-tax` tính thuế từ server) + UI Linear `/invoicing` + Playwright E2E tạo hóa đơn nhiều dòng, xác minh preview thuế server (`250.50 + 25.05 = 275.55`), ghi sổ GL.

### 2. Phát sinh kiểm toán (0 P0, 1 P1, 1 P2)
- `M4-X1` [P1]: Payment Terms schedule & e-invoice webhook adapter.
- `M4-X2` [P2]: Deferred Revenue/Expense & Dunning nhắc nợ.

### 3. Bước kế tiếp
- Toàn bộ **M0 → M4** đã XANH và push lên `origin/main`. Sẵn sàng đi tiếp **M5 (Thanh toán: `payment_ledger_entry`, phân bổ tự động `T-PAY-1`, Payment Entry + GL, tạm ứng/unreconcile, chênh lệch tỷ giá, AR/AP Aging, sao kê ngân hàng CSV, UI + E2E)**.
