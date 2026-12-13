# STATE.md

## Hiện trạng
- Milestone vừa hoàn tất: **M2: UI Shell kiểu Linear + Dynamic engine (10/10 task DONE)** + **M1-X2 DONE**
- Task kế tiếp: **M3: Kế toán nền (`M3-T01` → `M3-T09`)**
- Trạng thái CI (`bash scripts/ci.sh`): **XANH** (`pnpm verify` + 4/4 Playwright E2E full-stack)

## Báo cáo Kiểm toán Milestone M2 (§9 K1–K6 & M2-T10)
### 1. Đã hoàn thành (10/10 task M2 + M1-X2)
- **M1-X2:** Migration `0011_comments_attachments.sql` (`document_comments`, `document_attachments`, `lookup_tenant_id_by_slug`), API Login/Context, Link autocomplete có quyền, CRUD + Submit/Cancel/Amend + Server Totals (`MoneyDecimal`).
- **M2-T01:** `AppShell`, `Sidebar` (232px/56px thu gọn, ghim nhóm), `Topbar` (48px), `PageFade`/`SlidePanel`/`DialogFade` (tôn trọng `prefers-reduced-motion`).
- **M2-T02:** `CommandPalette` (`cmdk` + `⌘K`), `ShortcutHelp` (`?`), `useGlobalShortcuts` (`G+A`, `G+S`, `G+I`, `C`, `/`).
- **M2-T03 & M2-T04:** `DataList` (nhóm theo trạng thái/ngày, chip filter, Display popover, mật độ 36px/28px, chọn nhiều, J/K/Space/Enter, giữ URL qua `nuqs`, đủ 4 trạng thái) + `PeekPanel` (Radix Dialog focus trap, Space/Esc).
- **M2-T05 & M2-T06:** `DocForm` sinh động từ `DocTypeDef` (`@lass/meta`, section gập, `dependsOn`, khóa read-only khi `docstatus=1` trừ `allowOnSubmit`, autosave nháp 1.5s) + `ChildGrid` (dán 200 dòng TSV Excel, ảo hóa `@tanstack/react-virtual`, hiển thị tổng từ server).
- **M2-T07 & M2-T08:** `LinkField` autocomplete có quyền, `ConfirmDialog`, `ActionBar` ẩn-hiện nút hoàn toàn theo cờ `permissions` từ API, `TimelinePanel` (bình luận + tệp đính kèm + diff `audit_log` thật).
- **M2-T09 & M2-T10:** Trang `/login`, bộ chuyển đổi Công ty/Chi nhánh lọc dữ liệu thật, kiểm toán giao diện 3 màn mẫu lưu tại `docs/screens/` (`01-login.png`, `02-asset-list.png`, `03-invoice-detail.png`).

### 2. Kiểm toán §8-Giao diện & Kỹ thuật
- **0 thẻ HTML thô** (`<button>`, `<input>`, `<table>`, `<select>`, `<textarea>`) trong `apps/web/src` — 100% dùng `@lass/ui`.
- **0 CSS file mới / CSS module**, **0 mock data**, **0 `any`/`@ts-ignore`/`TODO`**, mọi file nguồn đều **≤ 300 dòng**.
- **Ảnh chụp kiểm toán (`docs/screens/`):** 3 màn đạt chuẩn thẩm mỹ Linear (phẳng, mật độ cao, chấm trạng thái 8px, Inter + Geist Mono, tiếng Việt có dấu).

### 3. Phát sinh kiểm toán (0 P0, 1 P1, 1 P2)
- `M2-X1` [P1]: Saved views & bulk actions trên DataList.
- `M2-X2` [P2]: Toggle Dark mode theo CSS variables `.dark` & Print preview (M9-T03).

### 4. Bước kế tiếp
- Toàn bộ **M0, M1, M2** đã XANH trên PostgreSQL 16.6 thật + Playwright Chromium và push lên `origin/main`. Sẵn sàng đi tiếp **M3 (Kế toán nền)** khi anh xác nhận.
