# STATE.md

## Hiện trạng
- Milestone vừa hoàn tất: **M5: Thanh toán (8/8 task DONE)**
- Task kế tiếp: **M6: Kho (`M6-T01` → `M6-T11`)**
- Trạng thái CI (`bash scripts/ci.sh`): **XANH** (`pnpm verify` + 7/7 Playwright E2E full-stack)

## Báo cáo Kiểm toán Milestone M5 (§9 K1–K6)
### 1. Đã hoàn thành (8/8 task M5)
- **M5-T01:** `payment_ledger_entry` append-only (trigger PostgreSQL chặn `UPDATE`/`DELETE`, RLS) gắn đồng bộ với `submitInvoice`/`cancelInvoice`; `getInvoiceOutstanding()` = `Σ amount` theo `against_voucher_id`.
- **M5-T02:** `allocatePaymentAutomatically()` sắp theo `due_date` tăng dần → `posting_date`; đạt **T-PAY-1** (`A=100, B=150 còn 50`) + property test **1000 mẫu** (`Σ phân bổ ≤ số tiền thanh toán`, không vượt outstanding).
- **M5-T03 & M5-T04:** `createAndSubmitPayment` (`RECEIVE`/`PAY`/`TRANSFER`) + GL cân + PLE cùng transaction; `cancelPaymentEntry` đảo cả GL lẫn PLE mở lại outstanding; `reconcileAdvancePayment` / `unreconcilePaymentAllocation` xử lý tạm ứng & hoàn phân bổ từng phần.
- **M5-T05:** `calculateExchangeGainLoss` + ghi nhận lãi/lỗ tỷ giá vào TK `515` (`Exchange Gain/Loss`) trên hóa đơn đa tiền tệ (100 USD @ 25,000 → thanh toán @ 25,400 = lãi 40,000 VND, TB cân đối).
- **M5-T06:** `getAgingReport` phân loại bucket `0-30 / 31-60 / 61-90 / 90+` khớp tuyệt đối PLE outstanding.
- **M5-T07:** `bank_accounts`, `bank_transactions`, `parseBankStatementCsv` (dry-run báo lỗi từng dòng), `suggestBankMatches` (chấm điểm theo số tiền + ngày + tham chiếu), API `POST /api/v1/payments/bank-csv/dry-run`.
- **M5-T08:** API `/api/v1/payments/*` + UI Linear `/payments` (Payment Entry + phân bổ tự động + thẻ tuổi nợ AR/AP) + Playwright E2E chạy trọn vẹn kịch bản **T-PAY-1**.

### 2. Bước kế tiếp
- Toàn bộ **M0 → M5** đã XANH trên PostgreSQL 16.6 thật + Playwright Chromium và push lên `origin/main`. Sẵn sàng đi tiếp **M6 (Kho: Warehouse `ltree`, Bin, SLE, Valuation Moving Average & FIFO `T-STK-1`/`T-STK-2`, `postStock` + advisory lock chặn tồn âm, Backdated Repost `T-STK-3`, Stock Entry / Purchase Receipt / Delivery Note + GL vĩnh viễn, Serial & Batch FEFO, Stock Reconciliation, Reorder MR, UI Kho + E2E)**.
