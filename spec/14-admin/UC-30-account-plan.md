# UC-30 — Quản lý gói tài khoản (Free/Pro)

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** viết theo quyết định của người phụ trách ngày 2026-12-20, **Đã xác nhận**.

- **Feature:** [Quản trị](README.md); phần người dùng tự xem gói nằm trong `GET /me` ([02-profile-consent](../02-profile-consent/README.md)).
- **Catalog:** chưa có trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md).

## 1. Tác nhân

- Đổi gói: người có quyền `users:manage-plan` (vai trò `ADMIN`).
- Xem gói của mọi tài khoản: người có quyền `users:read-metadata` (gói nằm trong `AdminUser`).
- Xem gói của chính mình: mọi người dùng đã đăng nhập.

## 2. Phạm vi giai đoạn này (quyết định 2026-12-20)

- Hai gói: `FREE` và `PRO`. Mọi tài khoản, kể cả tài khoản đã có trước V27, mặc định là `FREE`.
- Lên Pro **chỉ do quản trị cấp tay** trên `/admin`. Chưa có thanh toán hay tự nâng cấp.
- Gói **chỉ là nhãn**: chưa khóa hay mở thêm tính năng, quota nào. Backend không được dùng gói để chặn feature cho đến khi spec này ghi rõ quyền lợi.
- Người dùng xem gói của mình trên web (Cài đặt → Hồ sơ) và mobile (Tài khoản và dữ liệu). Chưa có trang so sánh gói.

## 3. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** quản trị đã đăng nhập, có `users:manage-plan`. Tài khoản đích tồn tại, chưa xóa, không ở `DELETION_PENDING`/`DELETED`, và không phải chính quản trị.
- **Hậu điều kiện:** `users.plan_tier` và `users.plan_expires_at` mang giá trị mới, `row_version` tăng 1, có audit `USER_PLAN_SET_PRO` hoặc `USER_PLAN_SET_FREE` kèm mã lý do.

## 4. Luồng chính

1. Quản trị mở `/admin/users`. Bảng có cột "Gói" hiển thị gói đang hiệu lực.
2. Quản trị bấm "Chi tiết". Drawer hiện gói đã lưu, ngày hết hạn và gói đang hiệu lực.
3. Với quyền `users:manage-plan`, drawer có form đổi gói: chọn `FREE` hoặc `PRO`; với `PRO`, chọn ngày hết hạn hoặc để trống (không thời hạn); chọn mã lý do.
4. Client gọi `PUT /admin/users/{id}/plan {plan, expiresAt, reasonCode}`.
5. Backend kiểm dữ liệu, cập nhật có điều kiện, ghi audit và trả `AdminUser` mới.
6. Lần sau người dùng tải `GET /me`, trang cài đặt hiện gói mới.

## 5. Luồng phụ và ngoại lệ

- Chưa đăng nhập `401`; thiếu `users:manage-plan` `403`.
- `plan` khác `FREE`/`PRO`, `reasonCode` không khớp `[A-Z0-9_]{3,60}`, `expiresAt` không ở tương lai, hoặc `FREE` mà có `expiresAt`: `400`.
- Tài khoản không tồn tại hoặc đã xóa: `404`.
- Tự đổi gói của mình, hoặc tài khoản ở `DELETION_PENDING`/`DELETED`: `409`.
- Đặt lại cùng gói được phép (ví dụ gia hạn Pro); vẫn tăng `row_version` và ghi audit.

## 6. Business rule

- **Gói đang hiệu lực** (`effectivePlan`) là `PRO` khi `plan_tier = PRO` và (`plan_expires_at` rỗng hoặc sau thời điểm hiện tại); ngược lại là `FREE`. Tính lúc đọc, không có job hạ gói: hết hạn thì tự về `FREE`, giá trị đã lưu vẫn là `PRO` để quản trị thấy "đã hết hạn".
- Database bảo đảm `plan_tier ∈ {FREE, PRO}` và `FREE` thì `plan_expires_at` rỗng.
- Đổi gói không thu hồi phiên, không đổi trạng thái tài khoản. Đình chỉ không đổi gói.
- "Bắt đầu lại" (UC-29) giữ nguyên gói vì giữ tài khoản. Xóa tài khoản (UC-23) xóa gói cùng tài khoản.
- Audit: `actor_type = ADMIN`, `target_type = USER`, `reason_code`; action cho biết gói mới. Ngày hết hạn không ghi vào audit.
- Mã lý do do client chọn; backend chỉ kiểm định dạng.

## 7. API liên quan

| Method | Path | Quyền | Request | Response | Lỗi |
|---|---|---|---|---|---|
| PUT | `/api/v1/admin/users/{userId}/plan` | `users:manage-plan` | `{plan: "FREE"\|"PRO", expiresAt: ISO-8601 \| null, reasonCode}` | `200 AdminUser` | 400, 401, 403, 404, 409 |
| GET | `/api/v1/admin/users`, `/api/v1/admin/users/{userId}/metadata` | `users:read-metadata` | — | `AdminUser` có thêm trường gói | (như UC-24) |
| GET | `/api/v1/me` | đăng nhập | — | `ProfileResponse` có thêm `plan`, `planExpiresAt` | (như 02) |

- `AdminUser = {id, status, createdAt, lastLoginAt, version, plan, planExpiresAt, effectivePlan}`; `plan`/`planExpiresAt` là giá trị đã lưu.
- Trong `ProfileResponse`: `plan` là gói đang hiệu lực; `planExpiresAt` chỉ có khi `plan = PRO` và có ngày hết hạn, còn lại `null`.

## 8. Dữ liệu

- `V27`: thêm `users.plan_tier VARCHAR(16) NOT NULL DEFAULT 'FREE'` và `users.plan_expires_at TIMESTAMPTZ`, kèm CHECK; seed quyền `users:manage-plan` (nay thuộc vai trò `ADMIN`). Bảng `users` đã bật RLS và thu hồi grant từ V15, không cần lặp lại.

## 9. Giao diện web và mobile

- **Web quản trị:** cột "Gói" trong `AdminUserTable`; phần gói và form đổi gói trong `AdminUserMetadataDrawer` (form chỉ hiện khi có `users:manage-plan`).
  - Mã lý do cố định trên web. Cấp Pro: `PROMOTION`, `SUPPORT_COMPENSATION`, `BETA_TESTER`, `MANUAL_PAYMENT`. Về Free: `PLAN_ENDED`, `MISTAKEN_GRANT`, `USER_REQUEST`.
  - Ngày hết hạn chọn theo ngày; client gửi cuối ngày đó theo giờ máy quản trị.
- **Web người dùng:** thẻ "Gói tài khoản" trong tab Hồ sơ của Cài đặt.
- **Mobile:** thẻ "Gói tài khoản" trên màn hình Tài khoản và dữ liệu.
- Giao diện không hứa hẹn quyền lợi Pro nào vì gói hiện chỉ là nhãn.

## 10. Tiêu chí chấp nhận

- [x] Quản trị có `users:manage-plan` cấp Pro có/không hạn và hạ về Free; `AdminUser` và `GET /me` phản ánh đúng (`AccountPlanIntegrationTest`).
- [x] Pro đã hết hạn: `effectivePlan` và `GET /me` trả `FREE`, `plan` đã lưu vẫn `PRO` (`AccountPlanIntegrationTest`, `AccountPlanTest`).
- [x] Thiếu quyền `403`; dữ liệu sai `400`; tự đổi gói `409`; tài khoản không tồn tại `404`; tài khoản đang xóa `409` (`AccountPlanIntegrationTest`).
- [x] Có audit `USER_PLAN_SET_PRO`/`USER_PLAN_SET_FREE` kèm mã lý do (`AccountPlanIntegrationTest`).
- [x] Web: đổi gói qua form trong drawer; form ẩn khi thiếu `users:manage-plan` hoặc tài khoản đang xóa/đã xóa (Playwright `admin-console.spec.ts`, API mock).
- [x] BFF của web cho phép `PUT admin/users/{id}/plan` (Playwright gọi thẳng proxy thật).

## 11. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | V27, `PUT /admin/users/{id}/plan`, trường gói trong `AdminUser` và `GET /me`. Ngày 2026-12-20: `AccountPlanIntegrationTest` (PostgreSQL Testcontainers), `AccountPlanTest`, `AdminAccessTest`, `M6IntegrationTest`, `IdentityFlowIntegrationTest` đều qua. V27 đã áp dụng lên database đang cấu hình ngày 2026-12-24 |
| Web | đang kiểm chứng | Cột gói và form đổi gói: đã kiểm chứng bằng Playwright (API mock), sau khi sửa BFF thiếu route đổi gói (trước đó luôn `404`). Thẻ gói trong Cài đặt → Hồ sơ và huy hiệu gói ở Navbar: mới qua `tsc` và ESLint |
| Mobile | xong, chưa kiểm chứng trên thiết bị | Thẻ gói trên màn hình Tài khoản và dữ liệu. Mới qua `tsc` và ESLint |

## 12. Câu hỏi mở

- Pro mở thêm quyền lợi gì, và feature nào kiểm gói ở backend?
- Khi nào làm thanh toán, qua cổng nào (web, App Store, Google Play)? Khi đó cần bảng lịch sử gói/hóa đơn riêng thay cho hai cột trên `users`.
- Có báo cho người dùng khi Pro sắp hết hạn hoặc đã hết hạn không?
- Bản xuất dữ liệu (UC-22) có cần kèm gói không?
