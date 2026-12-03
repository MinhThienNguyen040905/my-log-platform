# 13 — Phản hồi

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** điền từ code ngày 2026-12-01, **chờ xác nhận**.

Người dùng gửi phản hồi; quản trị xem và xử lý.

- **Module backend:** `com.mylog.feedback`
- **API gốc:** `/api/v1/feedback` (người dùng), `/api/v1/admin/feedback` (quản trị)
- **Web:** [`features/feedback`](../../front-end/my-app-web/features/feedback) (`UserFeedbackCard`, tab "Góp ý" trong Cài đặt); [`AdminFeedbackTable`](../../front-end/my-app-web/features/admin/components/AdminFeedbackTable.tsx) (tab "Góp Ý Người Dùng" ở `/admin`)
- **Mobile:** [`src/features/feedback`](../../front-end/my-app-mobile/src/features/feedback) (UC-21, màn Cài đặt)
- **Migration:** `V14` (trong [`db/migration`](../../backend/src/main/resources/db/migration))
- **Tài liệu bổ trợ:** —

## 1. Mục tiêu và phạm vi

- **Mục tiêu:** người dùng báo lỗi hoặc đề xuất cải tiến sản phẩm; đội hỗ trợ có hàng đợi để phân loại và xử lý.
- **Trong phạm vi:**
  - Người dùng: gửi góp ý theo loại `BUG`/`IDEA`/`OTHER`, xem lại góp ý của mình và trạng thái.
  - Quản trị: xem danh sách theo trạng thái, đổi trạng thái, giao người phụ trách.
  - Ghi audit mỗi lần quản trị đọc hoặc sửa.
- **Ngoài phạm vi:**
  - Đánh giá từng gợi ý hoặc phân tích AI (like/dislike); catalog UC-21 có nhắc nhưng chưa làm (quyết định 2026-12-02: giữ phạm vi góp ý sản phẩm chung).
  - Trả lời người dùng hoặc gửi thông báo.
  - Đính kèm tệp.

## 2. Use case

- [UC-21 — Gửi phản hồi về nội dung hoặc gợi ý](UC-21-send-feedback.md)
- [UC-26 — Xem và xử lý phản hồi người dùng](UC-26-review-feedback.md)

## 3. Business rule và phân quyền

- Người dùng đã đăng nhập gửi và xem góp ý **của chính mình**. Xem góp ý của người khác trả `404`.
- Quyền quản trị (seed ở `V14` cho vai trò `SYSTEM_ADMIN` và `SUPPORT_AGENT`):
  - `feedback:read`: xem danh sách và chi tiết.
  - `feedback:manage`: đổi trạng thái và người phụ trách.
- Người phụ trách phải là tài khoản `ACTIVE` có vai trò `SUPPORT_AGENT` hoặc `SYSTEM_ADMIN` còn hiệu lực.
- Mỗi người dùng gửi tối đa **10 góp ý / giờ** (`checkWriteQuota` hành động `feedback`, quyết định 2026-12-02); quá thì `429`.
- Góp ý tự xóa sau 180 ngày kể từ lúc gửi.
- Chi tiết ở từng UC.

## 4. API contract

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| POST | `/api/v1/feedback` | `{category: "BUG"\|"IDEA"\|"OTHER", message}` | `202` `{id}` | 400 loại sai, nội dung rỗng hoặc > 4000 ký tự; 429 quá 10 lần/giờ |
| GET | `/api/v1/feedback?limit=20` | — | `FeedbackResponse[]` mới nhất trước, tối đa 50 | — |
| GET | `/api/v1/feedback/{id}` | — | `FeedbackResponse` | 404 không tồn tại hoặc của người khác |
| GET | `/api/v1/admin/feedback?status&limit=50` | — | `FeedbackResponse[]` mới nhất trước | 400 status sai hoặc limit ngoài 1–50; 403 thiếu `feedback:read` |
| GET | `/api/v1/admin/feedback/{id}` | — | `FeedbackResponse` | 403; 404 |
| PATCH | `/api/v1/admin/feedback/{id}` | header `If-Match: <version>`; `{status, assignedTo?}` | `FeedbackResponse` | 400 status hoặc người phụ trách không hợp lệ; 403 thiếu `feedback:manage`; 409 version lệch |

`FeedbackResponse = {id, userId, category, status, message, assignedTo, createdAt, updatedAt, resolvedAt, version}`. Trạng thái: `OPEN` → `IN_PROGRESS` → `RESOLVED` / `CLOSED`. Backend không ràng buộc thứ tự chuyển.

## 5. Dữ liệu

Bảng `feedback` (`V14`):

- `user_id`: `ON DELETE CASCADE`.
- `category`, `status`.
- Nội dung mã hóa: `encrypted_message`, `message_iv`, `message_wrapped_key`, `message_key_version`.
- `assigned_to`: `ON DELETE SET NULL`.
- `created_at`, `updated_at`, `resolved_at` (đặt khi `RESOLVED`/`CLOSED`), `expires_at` (+180 ngày), `row_version`.
- Index `(status, created_at DESC)` và `(expires_at)`.

Quyền `feedback:read` / `feedback:manage` được seed trong `permissions` và `role_permissions`. Audit ghi vào `audit_logs` với `FEEDBACK_READ` / `FEEDBACK_UPDATED`.

## 6. Safety, quyền riêng tư và consent

- Nội dung góp ý có thể chứa thông tin nhạy cảm:
  - Mã hóa phong bì (`feedback.message`).
  - Web nhắc "Đừng dán nội dung nhật ký riêng tư vào đây".
- Quản trị đọc được nội dung đã giải mã. Mỗi lần đọc (kể cả từng dòng trong danh sách) đều ghi `FEEDBACK_READ` vào audit.
- Góp ý nằm trong bản xuất dữ liệu (UC-22) và bị xóa cùng tài khoản (UC-23).
- Không cần consent riêng. Nội dung góp ý không đi qua sàng lọc safety và không gửi tới AI.

## 7. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `M7IntegrationTest.feedbackEncryptedAndAdminReadRequiresPermission` |
| Web | đã kiểm chứng | Playwright (API mock) `selfcare-and-missing-features.spec.ts`: KT-04 gửi góp ý; KT-04/06/07 và test `SUPPORT_AGENT` cho tab góp ý trong admin |
| Mobile | đang làm | UC-21 trong màn Cài đặt (chưa gọi API thật); UC-26 chỉ dành cho quản trị web |

## 8. Câu hỏi mở

- ~~Có cần chặn spam khi gửi góp ý không?~~ Đã chốt 2026-12-02: tối đa 10 góp ý / người dùng / giờ (xem [UC-21](UC-21-send-feedback.md)).
- Người dùng có thể viết nội dung nguy cơ vào góp ý. Có cần chạy safety screening không?
- Có chấp nhận việc nhân viên hỗ trợ đọc được nội dung góp ý kèm `userId` không?
- Xem thêm câu hỏi ở từng UC.
