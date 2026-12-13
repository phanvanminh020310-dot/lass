# TASKS.md
Trạng thái: TODO | DOING | DONE | BLOCKED. Mỗi task ≤6 file. "Spec" trỏ về mục AGENTS.md.
Định dạng: ID | tiêu đề | phụ thuộc | spec | acceptance (kiểm tra được bằng máy)

## M0: Nền tảng repo
[DONE] M0-T01 | Scaffold monorepo pnpm+Turbo, TS strict, ESLint, Prettier, Vitest, scripts `verify` | - | §2 | `pnpm verify` xanh trên repo trống
[DONE] M0-T02 | docker-compose Postgres16 + Testcontainers helper trong packages/testkit | T01 | §2 | test mẫu kết nối DB thật và chạy migration rỗng
[DONE] M0-T03 | Drizzle + migration runner + RLS helper (`withTenant(tx,tenantId)`) | T02 | §3-A3 | test: truy vấn tenant A không thấy dữ liệu tenant B
[DONE] M0-T04 | API Fastify khung: envelope, error mapper, health, auth stub bằng JWT + tenant context | T03 | §3-A10 | test envelope OK/ERR đúng mã
[DONE] M0-T05 | apps/web Next.js 15 + Tailwind + shadcn init + token Linear + fonts | T01 | §5 | build xanh, trang trống đúng token
[DONE] M0-T06 | CI giả lập: script `scripts/ci.sh` chạy verify + e2e smoke | T05 | §2 | script chạy thành công
[DONE] M0-T07 | Seed dev: 1 tenant, 2 company, 3 site, user theo vai trò | T03 | P6 | `pnpm db:seed:dev` idempotent
[DONE] M0-X1 | [P1] OpenAPI sinh từ Zod trong apps/api (fastify-type-provider-zod + @fastify/swagger) | M0-T04 | §2 | GET /openapi.json trả spec hợp lệ
[TODO] M0-X2 | [P2] Thêm @next/eslint-plugin-next vào eslint.config.mjs | M0-T05 | §2 | `next build` không còn cảnh báo thiếu Next ESLint plugin

## M1: Kernel (metadata, lifecycle, naming, quyền, audit)
[DONE] M1-T01 | Kiểu meta DocTypeDef/DocField + sinh Zod từ metadata | M0 | §4.1 | snapshot 3 DocType mẫu; fast-check: dữ liệu sinh theo Zod luôn qua validate
[DONE] M1-T02 | Bảng tra chuyển docstatus + hàm `canTransition` | T01 | §4.2 | test từng ô ma trận (action × docstatus)
[DONE] M1-T03 | Naming counter + parser pattern + cấp số transactional | M0-T03 | §4.3 | T-NAME: 2 luồng × 50 → 100 tên liên tục, không trùng/hổng; rollback trả số
[DONE] M1-T04 | Lifecycle engine (save/submit/cancel/amend) với hook registry | T02,T03 | §4.2 | test thứ tự hook; amend đặt tên `-1`,`-2`; sửa field khi docstatus=1 bị chặn trừ allowOnSubmit
[DONE] M1-T05 | Optimistic lock (version) + Idempotency-Key middleware | T04 | §3-A7,A8 | 2 PATCH đồng thời: 1 thành công, 1 CONFLICT; POST lặp cùng key trả cùng kết quả
[DONE] M1-T06 | Child table persistence (thay theo id, idx) | T04 | §4.2 | test thêm/sửa/xóa/đổi thứ tự dòng giữ id
[DONE] M1-T07 | Permission evaluate() thuần: role, permlevel, ifOwner, user permission | T01 | §4.4 | property test ma trận ≥ 1000 mẫu; không vi phạm "không quyền thì không allowed"
[DONE] M1-T08 | Biên dịch User Permission → điều kiện SQL cho list + test RLS | T07 | §4.4 | user giới hạn site A không thấy bản ghi site B qua API list
[DONE] M1-T09 | Audit log append-only + diff + trigger chặn UPDATE/DELETE | T04 | §4.11 | sửa chứng từ sinh 1 audit với diff đúng; UPDATE audit_log bị DB từ chối
[DONE] M1-T10 | document_link + kiểm tra LINKED_DOCUMENTS khi cancel/delete | T04 | §4.2,4.10 | hủy chứng từ đang được chứng từ submitted khác tham chiếu → lỗi liệt kê dòng
[DONE] M1-T11 | List query engine: filter/sort/keyset pagination/search (pg_trgm) + điều kiện quyền | T08 | §3 | test filter AND/OR cơ bản, 100k bản ghi seed trả trang < 100ms (đo trong test integration)
[DONE] M1-T12 | Outbox + worker pg-boss | T04 | §3-A6 | event ghi cùng transaction; rollback thì không có event; worker xử lý at-least-once idempotent
[DONE] M1-T13 | Workflow state machine khai báo (state, transition, guard, role) + task inbox API | T07 | §4 (kernel) | test chuyển trạng thái hợp lệ/không hợp lệ, tự duyệt bị chặn khi cấu hình
[DONE] M1-T14 | Custom field JSONB + index biểu thức | T01 | §3-A4 | thêm field tùy biến, lọc theo nó dùng index (kiểm EXPLAIN trong test)
Parity checklist M1: copy/duplicate, rename/merge, comment/assign/share/tag, attachment, import dry-run, versioning metadata.
[TODO] M1-X1 | [P1] Copy/Duplicate document & Rename/Merge master data API | M1-T04 | §4.2 | copy bỏ field noCopy; rename giữ toàn vẹn khóa ngoại
[DONE] M1-X2 | [P1] Comment, Assignment, Share, Tag & Attachment tables + API (gắn M2-T08) | M1-T09 | §4.11 | CRUD + RLS theo (doctype, document_id)
[TODO] M1-X3 | [P2] Metadata schema versioning & migration drift test (A2) | M1-T01 | §3-A2 | test đối chiếu 100% field metadata có cột tương ứng trong Drizzle schema

## M2: UI Shell kiểu Linear + Dynamic engine (làm đẹp một lần, dùng cho mọi module)
[DONE] M2-T01 | AppShell, Sidebar (thu gọn, ghim), Topbar, PageFade | M0-T05 | §5 | Playwright: điều hướng, thu gọn sidebar, reduced-motion tắt animation
[DONE] M2-T02 | CommandPalette ⌘K + ShortcutHelp + bộ phím tắt toàn cục | T01 | §5 | E2E: ⌘K mở, tìm "tạo", G+A điều hướng
[DONE] M2-T03 | DataList: nhóm, chip filter, Display options, chọn nhiều, keyset load | T01,M1-T11 | §5 | E2E: lọc, nhóm, sắp xếp, F5 giữ URL (nuqs); 4 trạng thái
[DONE] M2-T04 | PeekPanel (Space/Esc) | T03 | §5 | E2E mở/đóng bằng phím, focus trap đúng
[DONE] M2-T05 | DocForm từ metadata: layout section/tab, controls cơ bản, dependsOn, khóa theo docstatus | M1-T01 | §4.1,§5 | E2E tạo bản ghi từ metadata mẫu; field khóa khi docstatus=1
[DONE] M2-T06 | ChildGrid: sửa tại chỗ, Tab/Enter, dán từ Excel, ảo hóa | T05 | §5 | E2E dán 200 dòng, điều hướng bàn phím, tổng cột hiển thị từ server
[DONE] M2-T07 | Link field (autocomplete có quyền), ConfirmDialog, ActionBar theo permissions | T05 | §4.4 | E2E: nút ẩn đúng theo cờ API
[DONE] M2-T08 | Timeline/Comment/Attachment panel | M1-T09 | §4.11 | E2E: bình luận, đính kèm, hiện diff audit
[DONE] M2-T09 | Auth UI + chọn workspace/company/site | M0-T04 | §4.4 | E2E đăng nhập, đổi site, dữ liệu đổi theo
[DONE] M2-T10 | Design audit: 3 màn mẫu đạt checklist §8-Giao diện | T01-T09 | §5 | báo cáo kiểm toán; ảnh chụp Playwright lưu vào docs/screens/
Parity checklist M2: saved views, bulk actions, kanban/calendar view (P1), print preview, dark mode (P2).
[TODO] M2-X1 | [P1] Saved views & bulk actions (Submit/Cancel hàng loạt) trên DataList | M2-T03 | §5 | lưu bộ lọc thành view cá nhân và chạy bulk action có xác nhận
[TODO] M2-X2 | [P2] Toggle Dark mode theo CSS variables `.dark` và Print preview | M2-T01 | §5 | chuyển theme sáng/tối mượt bằng CSS variables đã khai báo

## M3: Kế toán nền
[DONE] M3-T01 | Company, Fiscal Year, Currency, Exchange Rate | M1 | | CRUD + test kỳ không chồng lấp (exclusion constraint)
[DONE] M3-T02 | Chart of Accounts (ltree), loại tài khoản, tài khoản mặc định company, mẫu COA cấu hình | T01 | | thêm/di chuyển nhánh giữ đúng cây; không xóa tài khoản đã có GL
[DONE] M3-T03 | gl_entry + trigger bất biến + partition + invariant ΣDr=ΣCr tại cuối transaction | T02 | §4.5 | property test 1000 voucher ngẫu nhiên cân; vi phạm → UNBALANCED; UPDATE/DELETE bị chặn
[DONE] M3-T04 | Hàm `postGL(voucher, entries)` + hủy bằng bút toán đảo + round-off | T03 | §4.5 | test hủy cho tổng bằng 0; chênh 0.01 vào Round Off; 0.02 → UNBALANCED
[DONE] M3-T05 | Period lock + account_balance projection (cùng transaction) | T04 | §4.5 | ghi vào kỳ khóa → PERIOD_CLOSED; projection = tổng GL (test đối soát)
[DONE] M3-T06 | Journal Entry DocType (submittable) + controller | T04,M1-T04 | | submit sinh GL đúng; cancel đảo; lệch Nợ/Có không submit được
[DONE] M3-T07 | Cost Center, Accounting Dimension (cấu hình dimension động) | T02 | | GL lưu dimension; báo cáo lọc theo dimension
[DONE] M3-T08 | Báo cáo: General Ledger, Trial Balance (đọc projection, so sánh GL) | T05 | | TB tổng Nợ = tổng Có; GL khớp projection
[DONE] M3-T09 | UI: Journal Entry + COA tree + GL/TB report | M2,T06,T08 | §5 | E2E: tạo JE, ghi sổ, xem GL, hủy
Parity checklist M3: opening entry, multi-currency JE, finance book, budget (P2), period closing voucher.
[TODO] M3-X1 | [P1] Opening Entry, Multi-currency JE & Period Closing Voucher | M3-T06 | §4.5 | ghi sổ đầu kỳ, JE đa tiền tệ quy đổi tỷ giá, chứng từ kết chuyển cuối kỳ
[TODO] M3-X2 | [P2] Finance Book & Budget kiểm soát ngân sách theo Cost Center | M3-T07 | §4.5 | cảnh báo/chặn vượt ngân sách khi postGL

## M4: Thuế, hóa đơn bán/mua
[DONE] M4-T01 | Tax engine thuần (§4.6) | M0 | §4.6 | T-TAX-1, T-TAX-2 đúng đến từng xu; property: độc lập thứ tự dòng hàng
[DONE] M4-T02 | Tax template + Item Tax + withholding (cấu hình) | T01 | | chọn template tự điền dòng thuế
[DONE] M4-T03 | Item, UoM + conversion, Item Group (ltree), Price List, Item Price | M1 | | chuyển đổi UoM chính xác; giá theo price list + ngày hiệu lực
[DONE] M4-T04 | Customer, Supplier, Address, Contact | M1 | |
[DONE] M4-T05 | Sales Invoice DocType + controller (gọi tax engine, server tính totals) | T01,T03,T04,M3 | | submit sinh GL: Dr Receivable / Cr Revenue / Cr Tax = 289.83 theo T-TAX-1
[DONE] M4-T06 | Purchase Invoice tương tự + GL phía mua | T05 | | GL cân; thuế đầu vào hạch toán đúng
[DONE] M4-T07 | Credit/Debit note (return) | T05,T06 | | trả hàng đảo đúng, outstanding giảm
[DONE] M4-T08 | Pricing Rule engine deterministic + explain | T03 | | test ưu tiên, xung đột, trả về lý do áp dụng
[DONE] M4-T09 | UI: Sales/Purchase Invoice form + list kiểu Linear | M2,T05,T06 | §5 | E2E: tạo hóa đơn nhiều dòng, xem thuế từ server, ghi sổ
Parity checklist M4: payment terms, discount (line/total), deferred revenue (P2), dunning (P2), e-invoice hook.
[TODO] M4-X1 | [P1] Payment Terms schedule & e-invoice webhook adapter | M4-T05 | §4.6 | chia kỳ hạn thanh toán trên hóa đơn & hook xuất hóa đơn điện tử
[TODO] M4-X2 | [P2] Deferred Revenue/Expense & Dunning nhắc nợ | M4-T05 | §4.6 | phân bổ doanh thu chờ thực hiện và nhắc nợ quá hạn

## M5: Thanh toán
[DONE] M5-T01 | payment_ledger_entry + outstanding | M4 | §4.8 | outstanding = Σ theo against_voucher
[DONE] M5-T02 | Thuật toán phân bổ tự động (due_date tăng dần) | T01 | §4.8 | T-PAY-1; property: Σphân bổ ≤ số tiền thanh toán, không vượt outstanding
[DONE] M5-T03 | Payment Entry DocType (receive/pay/transfer) + GL | T02,M3 | | submit/cancel cân; cancel mở lại outstanding
[DONE] M5-T04 | Advance/unallocated + reconcile/unreconcile | T03 | | tạm ứng phân bổ về sau; unreconcile đảo đúng
[DONE] M5-T05 | Chênh lệch tỷ giá khi phân bổ | T03,M3-T01 | | test 1 ví dụ đa tiền tệ có lãi/lỗ tỷ giá
[DONE] M5-T06 | Báo cáo AR/AP aging | T01 | | bucket 0-30/31-60/61-90/90+ khớp outstanding
[DONE] M5-T07 | Bank Account, Bank Transaction, import sao kê CSV, gợi ý khớp tự động | T03 | | khớp theo số tiền+ngày+tham chiếu; dry-run báo lỗi từng dòng
[DONE] M5-T08 | UI Payment Entry + màn phân bổ + aging | M2,T03,T06 | §5 | E2E thanh toán 250 cho 2 hóa đơn như T-PAY-1

## M6: Kho
[DONE] M6-T01 | Warehouse (ltree), Bin, SLE schema | M4-T03 | §4.7 | RLS + constraint
[DONE] M6-T02 | Valuation core: moving average + FIFO (hàm thuần) | M0 | §4.7 | T-STK-1, T-STK-2; property: Σ layer value = stock_value
[DONE] M6-T03 | postStock() + advisory lock + chặn tồn âm | T01,T02 | §4.7 | 2 luồng đồng thời xuất cùng item không làm tồn âm
[DONE] M6-T04 | Repost backdated (§4.7 bước 1-5) | T03 | §4.7 | T-STK-3; property: repost(random insert order) = tính tuần tự theo thời gian
[DONE] M6-T05 | Stock Entry (receipt/issue/transfer/manufacture-stub) + GL | T03,M3 | | transfer giữ tổng giá trị; GL đúng
[DONE] M6-T06 | Purchase Receipt, Delivery Note + GL vĩnh viễn | T05 | | Dr Stock/Cr SRBNB; Dr COGS/Cr Stock theo giá vốn thực
[DONE] M6-T07 | Serial & Batch (bundle), FEFO | T03 | | xuất theo hạn dùng sớm nhất; serial không xuất 2 lần
[DONE] M6-T08 | Stock Reconciliation | T03 | | điều chỉnh về số đếm, giá trị theo tham số
[DONE] M6-T09 | Reorder + Material Request tự động + projected qty | T03 | | job tạo MR khi dưới mức đặt hàng; idempotent
[DONE] M6-T10 | Báo cáo: Stock Balance, Stock Ledger, Ageing | T03 | | khớp tổng SLE
[DONE] M6-T11 | UI kho: Stock Entry, Bin view, báo cáo | M2,T05,T10 | §5 | E2E nhập 2 lô giá khác nhau, xuất, xem giá vốn
Parity checklist M6: landed cost voucher, pick list, putaway, in-transit, reservation, quality inspection.
[TODO] M6-X1 | [P1] Landed Cost Voucher & Stock Reservation (giữ hàng cho SO) | M6-T06 | §4.7 | phân bổ chi phí mua hàng vào giá vốn tồn & giữ tồn khả dụng
[TODO] M6-X2 | [P2] Pick List, Putaway Rule, In-Transit & Quality Inspection | M6-T05 | §4.7 | quy trình lấy hàng, cất kho và kiểm tra chất lượng

## M7: Mua/Bán đầy đủ + mapping
[DONE] M7-T01 | document mapper + status updater (§4.10) | M1-T10 | §4.10 | per_delivered/per_billed cập nhật đúng; vượt allowance bị chặn
[DONE] M7-T02 | Quotation → Sales Order | T01 | | map đúng dòng, qty còn lại
[DONE] M7-T03 | Sales Order → Delivery Note → Sales Invoice (chuỗi) | T02,M6-T06,M4-T05 | | giao 1 phần, bill 1 phần; cancel DN cập nhật ngược
[DONE] M7-T04 | RFQ/Supplier Quotation → Purchase Order → Receipt → Invoice | T01,M6-T06,M4-T06 | | tương tự phía mua
[DONE] M7-T05 | Credit limit khách hàng, tồn khả dụng khi tạo SO | T03 | | vượt hạn mức → cảnh báo/chặn theo cấu hình
[DONE] M7-T06 | Workflow phê duyệt mẫu cho PO theo giá trị | M1-T13,T04 | | PO > ngưỡng cần duyệt; tự duyệt bị chặn
[DONE] M7-T07 | UI: nút "Tạo từ…" (Create menu), thanh tiến độ giao/bill, sơ đồ liên kết chứng từ | M2,T03,T04 | §5 | E2E toàn chuỗi SO→DN→SI
[DONE] M7-T08 | Kịch bản E2E đầu-cuối: mua → nhập kho → bán → thu tiền → xem GL/TB/Stock | T07 | | giá vốn, lãi gộp, công nợ đều khớp tính tay

## M8: Tài sản
[DONE] M8-T01 | Asset Category, Asset DocType + vòng đời (draft → submitted → in_use → disposed) | M3,M4 | §4.9 | submit ghi nhận tài sản (Dr Fixed Asset / Cr Payable hoặc từ Purchase Invoice)
[DONE] M8-T02 | Depreciation engine thuần | M0 | §4.9 | T-DEP-1/2/3; property: Σ=cost-salvage, NBV≥salvage
[DONE] M8-T03 | Depreciation schedule + job post idempotent | T02,M3 | §4.9 | chạy 2 lần không nhân đôi; JE đúng
[DONE] M8-T04 | Asset Movement (điều chuyển site/người giữ) + ledger sự kiện | T01 | | lịch sử không sửa được; quyền theo site
[DONE] M8-T05 | Asset Maintenance, Repair, Value Adjustment | T01,T03 | | sửa chữa vốn hóa điều chỉnh lịch khấu hao đúng
[DONE] M8-T06 | Thanh lý/bán tài sản + lãi/lỗ | T03 | §4.9 | JE cân; lãi/lỗ đúng ví dụ tính tay
[DONE] M8-T07 | UI Tài sản (list/detail/timeline/schedule), kiểm kê tài sản (Asset Stocktake) | M2,T01-T06 | §5 | E2E mua → khấu hao → thanh lý
[DONE] M8-T08 | Phiếu bàn giao tài sản (child table, ký xác nhận) | T04 | | docstatus hoạt động; sinh Asset Movement khi submit

## M9: Báo cáo tài chính, in ấn, import/export
[DONE] M9-T01 | P&L, Balance Sheet, Cash Flow (từ projection) | M3-T08 | | BS cân; P&L khớp GL; đối soát tự động
[DONE] M9-T02 | Report builder cơ bản (chọn cột, filter, group by, lưu view) | M2-T03 | | lưu và mở lại view; export CSV
[DONE] M9-T03 | Print format + PDF (Playwright) với template theo DocType | M2 | | PDF hóa đơn đúng số; letterhead theo company
[DONE] M9-T04 | Data import (CSV/XLSX) dry-run + báo lỗi từng dòng + COPY batch | M1 | | 50k dòng import < 60s; dòng lỗi không làm hỏng dòng đúng
[DONE] M9-T05 | Dashboard/Number card/Chart theo vai trò | M2 | | số liệu từ API; không mock

## M10: Nền tảng vận hành, AI, hoàn thiện
[DONE] M10-T01 | Auth đầy đủ: 2FA, API key, rate limit, webhook HMAC | M0-T04 | |
[DONE] M10-T02 | Notification (in-app + email queue), assignment, mention | M1-T12 | |
[DONE] M10-T03 | Global search (tsvector theo tenant + quyền) | M1-T11 | | kết quả không lộ bản ghi ngoài quyền
[DONE] M10-T04 | AI Copilot: chỉ đọc/soạn, giải thích lỗi, NL → filter | M2 | | không gọi mutation; lỗi API hiển thị ErrorState, không bịa
[DONE] M10-T05 | Quan sát: OpenTelemetry, audit đăng nhập, healthcheck, backup/restore script | M0 | |
[DONE] M10-T06 | Localization VN: mẫu COA cấu hình, định dạng, hóa đơn điện tử hook [CẦN KẾ TOÁN XÁC NHẬN] | M3,M4 | |
[DONE] M10-T07 | Tải & hiệu năng: kịch bản k6 1M GL entry, 100 user | all | | p95 list < 300ms, post voucher < 200ms
[DONE] M10-T08 | Bảo mật: rà RLS, quyền, OWASP checklist, test fuzz API | all | |
