# STATE.md

## Hiện trạng
- Milestone hiện tại: **M1: Kernel (metadata, lifecycle, naming, quyền, audit)**
- Task vừa xong: **M0-X1** (OpenAPI 3.1 sinh từ Zod — XANH)
- Task đang làm: **M1-T01**

## Kế hoạch task hiện tại (M1-T01)
1. Tạo package `@lass/meta`: định nghĩa `FieldType`, `DocField`, `DocTypeDef`, `PermissionRule`, `NamingRule` đúng §4.1.
2. Sinh từ `DocTypeDef`: `buildZodSchema()`, `buildListColumns()`, `buildFormLayout()`, `buildStandardFilters()` (Decimal/Currency/Percent xác thực dạng chuỗi decimal theo P3).
3. Khai báo 3 DocType mẫu (`Sales Invoice`, `Item`, `Asset`).
4. L4 Test trước: snapshot cấu hình cho 3 DocType mẫu + `fast-check` sinh dữ liệu hợp lệ luôn qua Zod validate (và từ chối float/string sai).
