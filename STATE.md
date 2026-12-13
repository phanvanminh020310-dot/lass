# STATE.md

## Hiện trạng
- Milestone vừa hoàn tất: **M1: Kernel (14/14 task DONE)** + **M0-X1 DONE**
- Task kế tiếp: **M2: UI Shell kiểu Linear + Dynamic engine (`M2-T01` → `M2-T10`)** (hoặc P1 `M1-X1`/`M1-X2`)
- Trạng thái CI (`bash scripts/ci.sh`): **XANH** (`pnpm verify` + `pnpm test:e2e`)

## Báo cáo Kiểm toán Milestone M1 (§9 K1–K6)
### 1. Đã hoàn thành (14/14 task M1 + M0-X1)
- **M0-X1:** OpenAPI 3.1 sinh trực tiếp từ Zod (`@fastify/swagger` + `fastify-type-provider-zod`, `GET /openapi.json`, ADR-004).
- **M1-T01:** `@lass/meta`: `DocTypeDef`/`DocField`, `buildZodSchema` (chuỗi decimal theo P3), `buildListColumns`, `buildFormLayout`, `buildStandardFilters`, snapshot 3 DocType mẫu + 1000-run `fast-check`.
- **M1-T02:** Bảng tra chuyển trạng thái `DOCSTATUS_TRANSITIONS` + `canTransition` test đủ ma trận `(docstatus × action × isSubmittable)`.
- **M1-T03:** Parser token (`{YYYY}`, `{YY}`, `{MM}`, `{#####}`, `{COMPANY_ABBR}`) + `naming_counter` transactional; **T-NAME** 2 luồng × 50 → 100 tên liên tục `00001..00100`, rollback trả số, cô lập RLS.
- **M1-T04:** `LifecycleEngine` (thứ tự hook §4.2, `allowOnSubmit` chặn sửa bằng `DOCSTATUS_INVALID`, `amend` sinh `-1`/`-2` bỏ `noCopy`, `LINKED_DOCUMENTS`).
- **M1-T05:** Optimistic lock (`If-Match` / `version`, 2 PATCH đồng thời → 1×200 + 1×409 `CONFLICT`) + `Idempotency-Key` transactional 24h TTL.
- **M1-T06:** `syncChildRows` giữ nguyên `id` và `created_at` khi sửa/đổi thứ tự `idx`, chặn chiếm dụng dòng của chứng từ khác.
- **M1-T07:** `evaluate()` 4 lớp (Role, User Permission, `ifOwner`, `permlevel`), `computeDocumentPermissions`, property test **1500 mẫu**.
- **M1-T08:** `user_permissions` + `compileUserPermissionSql` gắn vào `GET /api/v1/docs/:doctype` (user giới hạn Site A không thấy Site B, tôn trọng `applyToEmpty`).
- **M1-T09:** `audit_log` append-only + `computeFieldDiff` + trigger PostgreSQL chặn `UPDATE`/`DELETE`.
- **M1-T10:** `document_link` + `assertNoActiveLinkedDocuments` chặn hủy chứng từ đang có chứng từ `docstatus=1` tham chiếu.
- **M1-T11:** `queryDocumentsList` (AND/OR, `pg_trgm`, keyset cursor chính xác từng microsecond, User Permission); **100k bản ghi trả trang < 100ms**.
- **M1-T12:** Transactional `outbox` + `pg-boss` dispatcher + `consumeOutboxIdempotently` (rollback = 0 event, redelivery chạy đúng 1 lần).
- **M1-T13:** Workflow state machine khai báo (state/transition/guard/role/chặn tự duyệt) + `GET /api/v1/inbox/tasks` RLS.
- **M1-T14:** Custom fields JSONB + `jsonb_custom_text` (`LEAKPROOF plpgsql`, ADR-005) + expression index xác minh dùng Index Scan qua `EXPLAIN (FORMAT JSON)` dưới RLS.

### 2. Kiểm toán K1–K3
- **K1 (Parity M1):** Lõi kernel đầy đủ (10 SQL migration chạy sạch trên PG 16.6); 52 file nguồn đều ≤ 244 dòng; 0 `any`/`@ts-ignore`/`TODO`/placeholder.
- **K1 (Parity bổ sung, 0 P0 / 2 P1 / 1 P2):** `M1-X1` [P1] Copy/Duplicate & Rename/Merge; `M1-X2` [P1] Comment/Assign/Share/Tag/Attachment (sẽ nối M2-T08); `M1-X3` [P2] Metadata schema drift test (A2). Import dry-run đã nằm ở M9-T04.
- **K3 (Property tests):** Tất cả property test (`decimal`, `meta`, `permissions`) đều chạy ≥ 1000 mẫu ngẫu nhiên.

### 3. Chờ quyết định / Bước kế tiếp
- Toàn bộ **M0** và **M1** đã XANH và push lên `origin/main`. Sẵn sàng đi tiếp **M2 (UI Shell kiểu Linear + Dynamic engine)** khi anh xác nhận.
