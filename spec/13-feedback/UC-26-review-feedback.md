# UC-26 — Xem và xử lý phản hồi người dùng

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** điền từ code ngày 2026-12-02, **chờ xác nhận**.

- **Feature:** [Phản hồi](README.md)
- **Catalog:** UC-26 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Nhân viên hỗ trợ hoặc quản trị viên có quyền `feedback:read` (xem) và `feedback:manage` (cập nhật). Trong seed `V14`, cả hai quyền thuộc vai trò `SUPPORT_AGENT` và `SYSTEM_ADMIN`.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập, có quyền tương ứng.
- **Hậu điều kiện:**
  - Xem: mỗi góp ý được trả về (trong danh sách hoặc chi tiết) có một dòng audit `FEEDBACK_READ`.
  - Cập nhật: góp ý có trạng thái và (tùy chọn) người phụ trách mới, `version` tăng 1, có một dòng audit `FEEDBACK_UPDATED`.

## 3. Luồng chính

1. Quản trị mở `/admin/feedback`.
2. Client gọi `GET /admin/feedback?limit=50` (kèm `status` nếu đang lọc). Backend trả tối đa 50 góp ý mới nhất trước, nội dung đã giải mã, và ghi `FEEDBACK_READ` cho từng dòng.
3. Bảng hiện mã rút gọn, loại, trạng thái và ngày gửi, không hiện nội dung. Có bộ lọc trạng thái (tất cả, `OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`) và nút "Làm mới".
4. Quản trị bấm "Mở góp ý" trên một dòng. Client gọi `GET /admin/feedback/{id}` để lấy bản mới nhất (ghi thêm `FEEDBACK_READ`) và hiện toàn bộ nội dung, mã góp ý, loại, trạng thái, lúc gửi và mã người gửi rút gọn.
5. Quản trị chọn trạng thái mới rồi bấm "Lưu cập nhật".
6. Client gọi `PATCH /admin/feedback/{id}` với `If-Match: "<version>"` và `{status, assignedTo: null}` (giữ nguyên người phụ trách).
7. Backend kiểm trạng thái, người phụ trách và phiên bản, cập nhật, đặt `resolved_at` khi trạng thái là `RESOLVED`/`CLOSED` (xóa về `null` với trạng thái khác), ghi audit và trả bản mới.
8. Web báo "Đã cập nhật góp ý" và tải lại danh sách.

## 4. Luồng phụ và ngoại lệ

- Thiếu `feedback:read`: `403`. Thiếu `feedback:manage` khi cập nhật: `403`.
- `status` lọc sai hoặc `limit` ngoài 1–50: `400`.
- Trạng thái mới ngoài 4 giá trị: `400`.
- Người phụ trách không phải tài khoản `ACTIVE` có vai trò `SUPPORT_AGENT`/`SYSTEM_ADMIN` còn hiệu lực: `400`.
- `If-Match` không phải số: `400`. Phiên bản lệch (người khác vừa sửa): `409`.
- Góp ý không tồn tại: `404`.
- Lỗi cập nhật: web báo "Cập nhật thất bại", giữ nguyên form; gặp `409` thì tải lại bản mới nhất.
- Lấy chi tiết lỗi: web giữ dữ liệu của dòng trong bảng.

## 5. Business rule

- Quyền xem nội dung góp ý là quyền riêng (`feedback:read`), không tự có từ quyền quản trị chung.
- Mỗi lần trả nội dung cho quản trị đều ghi audit (`actor_type = USER`, `target_type = FEEDBACK`). Audit không chứa nội dung.
- Backend không ràng buộc thứ tự chuyển trạng thái; có thể mở lại góp ý đã đóng.
- `assignedTo = null` hoặc bỏ trống nghĩa là **giữ nguyên** người phụ trách hiện tại; hiện không có cách bỏ giao.
- Khi tài khoản người phụ trách bị xóa, `assigned_to` về `null`.
- Không có trả lời cho người dùng và không gửi thông báo.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| GET | `/api/v1/admin/feedback` | `status?`, `limit` (mặc định 50) | `200 FeedbackResponse[]` | 400, 401, 403 |
| GET | `/api/v1/admin/feedback/{id}` | — | `200 FeedbackResponse` | 401, 403, 404 |
| PATCH | `/api/v1/admin/feedback/{id}` | header `If-Match`; `{status, assignedTo?}` | `200 FeedbackResponse` | 400, 401, 403, 404, 409 |

## 7. Giao diện web và mobile

- **Web:** [`AdminFeedbackView`](../../front-end/my-app-web/features/admin/components/AdminFeedbackView.tsx) và `AdminFeedbackDrawer` (`/admin/feedback`). Trạng thái hiện bằng tiếng Việt. Danh sách trên web không hiện nội dung; nội dung chỉ hiện khi mở chi tiết. API danh sách vẫn trả nội dung và ghi audit từng dòng như mục 5. Web không có ô người phụ trách, vì chỉ có một admin (quyết định 2026-12-24); API vẫn nhận `assignedTo`.
  - Trang góp ý hiện khi có `feedback:read`; form cập nhật chỉ hiện khi có `feedback:manage`, nếu không thì chi tiết chỉ để xem (xem [14-admin](../14-admin/README.md#trang-admin-hiển-thị-theo-quyền)). Như vậy `SUPPORT_AGENT` dùng được trang này.
- **Mobile:** không áp dụng (chỉ dành cho quản trị trên web).

## 8. Tiêu chí chấp nhận

- [x] Không có `feedback:read` thì không xem được; có quyền thì thấy nội dung đã giải mã (`M7IntegrationTest`).
- [x] Mỗi lần xem (chi tiết và từng dòng danh sách) ghi `FEEDBACK_READ`.
- [x] Chỉ `feedback:manage` mới cập nhật được; giao cho `SUPPORT_AGENT` hợp lệ; `If-Match` cũ trả `409`.
- [x] Web: lọc, xem chi tiết và chuyển sang `RESOLVED` (Playwright KT-04 admin, API mock).
- [x] `SUPPORT_AGENT` (không có `admin:dashboard`) mở `/admin` và thấy mục góp ý; dashboard không được gọi (Playwright, API mock).
- [ ] Playwright cho người chỉ có `feedback:read` (không thấy form cập nhật). Code đã xử lý, chưa có test riêng.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `M7IntegrationTest.feedbackEncryptedAndAdminReadRequiresPermission` |
| Web | đã kiểm chứng | Playwright KT-04/06/07 và test `SUPPORT_AGENT` (API mock) |
| Mobile | không áp dụng | Chỉ dành cho quản trị trên web |

## 10. Câu hỏi mở

- **Danh sách ghi audit cho mọi dòng** kể cả khi quản trị chỉ lướt. Có nên chỉ trả đoạn trích/không trả nội dung trong danh sách và chỉ ghi audit khi mở chi tiết không?
- Không bỏ giao người phụ trách được (`assignedTo = null` giữ nguyên). Có cần không?
- Có cần ghi chú xử lý nội bộ hoặc lịch sử thay đổi trạng thái không? Hiện chỉ có audit.
- Có cần ràng buộc thứ tự trạng thái (ví dụ không mở lại `CLOSED`) không?
