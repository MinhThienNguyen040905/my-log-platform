# UC-24 — Quản lý trạng thái tài khoản người dùng

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** điền từ code ngày 2026-12-02, **chờ xác nhận**.

- **Feature:** [Quản trị](README.md)
- **Catalog:** UC-24 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

- Xem metadata: người có quyền `users:read-metadata` (seed `V12`: `SYSTEM_ADMIN`, `SUPPORT_AGENT`).
- Tìm bằng email: người có quyền `users:read-metadata`.
- Đình chỉ và khôi phục: người có quyền `users:suspend` (seed `V12`: chỉ `SYSTEM_ADMIN`).
- Xem lịch sử thao tác: người có quyền `audit:read` (seed `V12`: `AUDITOR`; `V29`: thêm `SYSTEM_ADMIN`).

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập, có quyền tương ứng. Tài khoản đích tồn tại và chưa bị xóa.
- **Hậu điều kiện:**
  - Đình chỉ: tài khoản ở `SUSPENDED`, mọi phiên đăng nhập bị thu hồi (`revoke_reason = ADMIN_SUSPEND`), có audit `USER_SUSPENDED` kèm mã lý do.
  - Khôi phục: tài khoản về `ACTIVE`, có audit `USER_RESTORED` kèm mã lý do. Phiên cũ **không** được khôi phục; người dùng đăng nhập lại.

## 3. Luồng chính

**Tra cứu**

1. Quản trị mở `/admin/users`.
2. Client gọi `GET /admin/users?limit=20`. Backend trả metadata tối thiểu (`id`, `status`, `createdAt`, `lastLoginAt`, `version`) của tài khoản chưa xóa, sắp theo `id` giảm dần, kèm `nextCursor`.
3. Quản trị bấm "Chi tiết" để mở drawer; client gọi `GET /admin/users/{id}/metadata` để lấy bản mới nhất.

**Tìm bằng email**

- Quản trị nhập email đầy đủ. Client gọi `POST /admin/users:lookup {email}`; email nằm trong thân request, không nằm trong URL.
- Backend chuẩn hóa email như lúc đăng nhập, so khớp chính xác qua mã băm, ghi audit rồi trả metadata của đúng một tài khoản, hoặc `404`.
- Web hiện tài khoản tìm được trong bảng, dùng được các thao tác như bình thường; "Hiện tất cả" quay lại danh sách.

**Lịch sử thao tác**

- Trong chi tiết tài khoản, client gọi `GET /admin/users/{id}/actions?limit=20`. Backend trả các thao tác quản trị trên tài khoản đó, mới nhất trước.

**Đình chỉ**

4. Với tài khoản `ACTIVE`, quản trị bấm đình chỉ, chọn mã lý do trong modal và xác nhận.
5. Client gọi `POST /admin/users/{id}:suspend {reasonCode}`.
6. Backend kiểm mã lý do, chặn tự đình chỉ, chuyển `ACTIVE` → `SUSPENDED` (tăng `row_version`), thu hồi mọi phiên chưa thu hồi, ghi audit và trả metadata mới.
7. Từ lúc này mọi access token và refresh token của tài khoản bị từ chối (`401`), kể cả token đã cấp trước đó. Đăng nhập, quên mật khẩu, đặt lại mật khẩu đều không thành công.

**Khôi phục**

8. Với tài khoản `SUSPENDED`, quản trị chọn mã lý do khôi phục và xác nhận. Client gọi `POST /admin/users/{id}:restore {reasonCode}`.
9. Backend chuyển `SUSPENDED` → `ACTIVE`, ghi audit và trả metadata mới.

## 4. Luồng phụ và ngoại lệ

- Chưa đăng nhập: `401`. Thiếu quyền: `403`.
- `limit` ngoài 1–100: `400`.
- Xem metadata hoặc lịch sử của tài khoản không tồn tại hoặc đã xóa: `404`.
- Tìm bằng email: sai định dạng `400`; không có tài khoản nào `404` (vẫn ghi audit); quá 30 lần trong một giờ `429`. Đăng ký chưa xác minh email chưa phải tài khoản nên trả `404`.
- `reasonCode` không khớp `[A-Z0-9_]{3,60}`: `400`.
- Tự đình chỉ chính mình: `409`.
- Đình chỉ tài khoản không ở `ACTIVE` (đã đình chỉ, `DELETION_PENDING`...), hoặc khôi phục tài khoản không ở `SUSPENDED`: `409`. Tài khoản không tồn tại cũng trả `409` ở hai thao tác này.

## 5. Business rule

- Quản trị chỉ thấy metadata tối thiểu. Không có API nào cho quản trị xem email, hồ sơ, nhật ký, check-in hay kết quả phân tích của người dùng.
- Tìm bằng email chỉ khớp chính xác, không gợi ý, không tìm theo một phần. Email không có trong phản hồi, URL hay audit. Mỗi lần tìm ghi `USER_LOOKED_UP`; khi không thấy thì `target_id` là `null`.
- Lịch sử chỉ gồm thao tác của quản trị (`actor_type = ADMIN`, `target_type = USER`), không gồm hoạt động của chính người dùng. Việc chạy lại job không nằm ở đây vì audit gắn với job. Lịch sử bị xóa cùng tài khoản.
- Chỉ hai chuyển trạng thái: `ACTIVE` → `SUSPENDED` và `SUSPENDED` → `ACTIVE`. Quản trị không đưa tài khoản đang xóa (`DELETION_PENDING`/`DELETED`) về `ACTIVE`.
- Chuyển trạng thái là cập nhật có điều kiện trên trạng thái hiện tại, nên hai quản trị thao tác cùng lúc chỉ một người thành công.
- Mã lý do do client chọn; backend chỉ kiểm định dạng, không có danh mục cố định.
- Audit: `actor_type = ADMIN`, `target_type = USER`, `reason_code`; không ghi nội dung.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| GET | `/api/v1/admin/users` | `cursor?` (UUID), `limit` (mặc định 20, 1–100) | `200 {items: AdminUser[], nextCursor}` | 400, 401, 403 |
| GET | `/api/v1/admin/users/{userId}/metadata` | — | `200 AdminUser` | 401, 403, 404 |
| POST | `/api/v1/admin/users:lookup` | `{email}` | `200 AdminUser` | 400, 401, 403, 404, 429 |
| GET | `/api/v1/admin/users/{userId}/actions` | `cursor?` (UUID), `limit` (mặc định 20, 1–100) | `200 {items: [{id, actorUserId, action, reasonCode, occurredAt}], nextCursor}` | 400, 401, 403, 404 |
| POST | `/api/v1/admin/users/{userId}:suspend` | `{reasonCode}` | `200 AdminUser` | 400, 401, 403, 409 |
| POST | `/api/v1/admin/users/{userId}:restore` | `{reasonCode}` | `200 AdminUser` | 400, 401, 403, 409 |

`AdminUser = {id, status, createdAt, lastLoginAt, version}`. `nextCursor` có giá trị khi trang đủ `limit` phần tử.

## 7. Giao diện web và mobile

- **Web:** `AdminUserLookup`, `AdminUserActions`, `AdminUserTable`, `AdminUserMetadataDrawer`, `AdminUserActionModal` trong [`features/admin`](../../front-end/my-app-web/features/admin) (`/admin/users`).
  - Mã lý do chọn từ danh sách cố định trên web:
    - Đình chỉ: `SECURITY_VIOLATION`, `SUSPICIOUS_LOGIN_BURST`, `USER_ACCOUNT_LOCKED_REQUEST`, `MALICIOUS_INPUT_PATTERN`.
    - Khôi phục: `APPEAL_APPROVED`, `VERIFICATION_COMPLETED`, `MISTAKEN_SUSPENSION_RESOLVED`.
  - Trạng thái hiện bằng tiếng Việt: `ACTIVE` Hoạt động, `SUSPENDED` Đình chỉ, `PENDING` Chờ xác minh, `DELETION_PENDING` Đang xóa, `DELETED` Đã xóa; trạng thái lạ hiện nguyên mã. Nút đình chỉ chỉ hiện với `ACTIVE`, nút khôi phục chỉ hiện với `SUSPENDED`.
  - Mỗi lần tải 20 tài khoản; nút "Tải thêm" dùng `nextCursor`. Ô "Tìm trong danh sách đã tải" chỉ lọc phần đã tải (theo id, trạng thái, gói), không gọi backend, và giao diện ghi rõ điều này.
  - Lịch sử thao tác chỉ hiện và chỉ gọi API khi có `audit:read`. Mã thao tác và lý do hiện bằng tiếng Việt; mã lạ hiện nguyên mã.
  - Thao tác lỗi hiện lý do backend trả về (ví dụ không thể tự đình chỉ); gặp `409` thì tải lại danh sách.
  - Trang người dùng hiện khi có `users:read-metadata`; nút đình chỉ/khôi phục chỉ hiện khi có `users:suspend` (xem [README](README.md#trang-admin-hiển-thị-theo-quyền)). Như vậy `SUPPORT_AGENT` xem được danh sách và metadata nhưng không thấy nút đình chỉ.
- **Mobile:** không áp dụng (chỉ dành cho quản trị trên web).

## 8. Tiêu chí chấp nhận

- [x] Chưa đăng nhập `401`, người dùng thường `403`, có `users:read-metadata` thì xem được danh sách (`M6IntegrationTest.workflowRetrievalCitationAndAdminPermissionMatrix`).
- [x] Có `users:suspend` thì đình chỉ và khôi phục được (cùng test).
- [x] Tài khoản `SUSPENDED` không dùng được access token, refresh token, không đăng nhập được (`IdentityFlowIntegrationTest.pendingAndSuspendedAccountsCannotGetTokens`).
- [x] Web: mở drawer metadata và lấy bản mới (Playwright KT-07, API mock).
- [x] Tự đình chỉ `409`, mã lý do sai `400`, audit `USER_SUSPENDED`/`USER_RESTORED` kèm mã lý do (`AdminOperationsIntegrationTest`).
- [x] Tìm bằng email: khớp chính xác, không trả email, audit cả khi không thấy và không ghi email, tài khoản đã xóa `404`, giới hạn 30 lần mỗi giờ cho mỗi quản trị (`AdminOperationsIntegrationTest`).
- [x] Lịch sử chỉ gồm thao tác quản trị trên đúng tài khoản, có phân trang, cần `audit:read` (`AdminOperationsIntegrationTest`).
- [x] Web: tìm, không thấy, quá giới hạn, thao tác trên tài khoản tìm được; email không xuất hiện trong URL; lịch sử ẩn khi thiếu quyền (Playwright `admin-console.spec.ts`, API mock).
- [x] Web: phân trang danh sách người dùng; trạng thái khác `ACTIVE`/`SUSPENDED` không có nút thao tác; khôi phục gửi đúng mã lý do của khôi phục (Playwright `admin-console.spec.ts`, API mock).
- [x] Web: người chỉ có `users:read-metadata` vào được trang người dùng và không thấy nút đình chỉ/khôi phục (Playwright, API mock).

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `M6IntegrationTest`, `IdentityFlowIntegrationTest`, `AdminOperationsIntegrationTest`. `V29` chưa áp dụng lên database đang cấu hình |
| Web | đã kiểm chứng | Playwright cho tìm bằng email, lịch sử thao tác, drawer metadata, hiển thị theo quyền, trạng thái, phân trang, đình chỉ/khôi phục (API mock) |
| Mobile | không áp dụng | Chỉ dành cho quản trị trên web |

## 10. Câu hỏi mở

- Danh mục mã lý do nằm cứng ở web, backend chấp nhận mọi mã đúng định dạng. Có cần danh mục do backend quản lý không?
- ~~Tìm tài khoản theo email?~~ Quyết định 2026-12-24: cho tìm bằng email chính xác, không trả email, có audit; đã làm ([14-admin](README.md#quyết-định-ngày-2026-12-24)).
- Người dùng bị đình chỉ không được báo lý do; đăng nhập chỉ trả lỗi chung. Có cần thông báo hoặc kênh khiếu nại không?
- Đình chỉ hay khôi phục tài khoản không tồn tại trả `409` thay vì `404`.
- Chưa có giới hạn quản trị đình chỉ quản trị khác (chỉ chặn tự đình chỉ).
