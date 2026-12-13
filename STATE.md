# STATE.md

## Hiện trạng
- Milestone vừa hoàn tất: **M3: Kế toán nền (9/9 task DONE)**
- Task kế tiếp: **M4: Thuế, hóa đơn bán/mua (`M4-T01` → `M4-T09`)**
- Trạng thái CI (`bash scripts/ci.sh`): **XANH** (`pnpm verify` + 5/5 Playwright E2E full-stack)

## Báo cáo Kiểm toán Milestone M3 (§9 K1–K6)
### 1. Đã hoàn thành (9/9 task M3)
- **M3-T01:** `currencies`, `exchange_rates`, `fiscal_years` với PostgreSQL `EXCLUDE USING gist` (`btree_gist`) chặn kỳ kế toán chồng lấp trên cùng công ty.
- **M3-T02:** `accounts` (`ltree` + GiST index), `company_default_accounts`, `seedStandardCoa` (21 tài khoản chuẩn), `moveAccountSubtree` cập nhật nguyên nhánh con, chặn xóa tài khoản đã có GL (`LINKED_DOCUMENTS`).
- **M3-T03:** `gl_entry` partition theo năm (`2025..2028 + default`), CHECK `debit XOR credit`, trigger bất biến chặn `UPDATE`/`DELETE`, `CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED` ép `ΣDr = ΣCr` tại cuối transaction + property test **1000 voucher ngẫu nhiên**.
- **M3-T04:** `postGL()` + tự động làm tròn `≤ 0.01` vào Round Off (`8119`) và từ chối `≥ 0.02` bằng `UNBALANCED`; `reverseGL()` ghi bút toán đảo + đánh dấu hủy qua bảng phụ `gl_entry_status` (không chạm `gl_entry`).
- **M3-T05:** `period_locks` chặn ghi vào kỳ khóa (`PERIOD_CLOSED`) + projection `account_balance` (`YYYY-MM`) cập nhật cùng transaction, đối soát khớp 100% `SUM(gl_entry)`.
- **M3-T06:** `Journal Entry` submittable (`createJournalEntry` / `submitJournalEntry` / `cancelJournalEntry`) tích hợp `postGL`/`reverseGL` & `audit_log`.
- **M3-T07 & M3-T08:** `cost_centers` (`ltree`), `accounting_dimensions` động lưu trong `gl_entry.dimensions`, báo cáo General Ledger (lọc theo Cost Center & Dimension) & Trial Balance (đọc `account_balance`, `ΣDr = ΣCr`).
- **M3-T09:** API `/api/v1/accounting/*` + 3 màn UI Linear (`/accounting/coa`, `/accounting/journal-entries`, `/accounting/reports`) + Playwright E2E tạo JE → ghi sổ → xem GL/TB → hủy.

### 2. Phát sinh kiểm toán (0 P0, 1 P1, 1 P2)
- `M3-X1` [P1]: Opening Entry, Multi-currency JE & Period Closing Voucher.
- `M3-X2` [P2]: Finance Book & Budget theo Cost Center.

### 3. Bước kế tiếp
- Toàn bộ **M0, M1, M2, M3** đã XANH và push lên `origin/main`. Sẵn sàng đi tiếp **M4 (Thuế, hóa đơn bán/mua)** — bắt đầu từ Tax Engine thuần `M4-T01` (T-TAX-1, T-TAX-2) khi anh xác nhận.
