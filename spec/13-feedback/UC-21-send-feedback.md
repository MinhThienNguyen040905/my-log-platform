# UC-21 — Gửi phản hồi về nội dung hoặc gợi ý

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** điền từ code ngày 2026-12-02, **chờ xác nhận**.

- **Feature:** [Phản hồi](README.md)
- **Catalog:** UC-21 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập, gửi và xem góp ý của chính mình.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập (access token hợp lệ, tài khoản `ACTIVE`).
- **Hậu điều kiện:** có một bản ghi `feedback` trạng thái `OPEN`, nội dung đã mã hóa, tự xóa sau 180 ngày. Người dùng thấy góp ý trong danh sách của mình.

## 3. Luồng chính

1. Người dùng mở Cài đặt, tab "Góp ý".
2. Chọn loại: "Đề xuất cải tiến" (`IDEA`, mặc định), "Báo lỗi" (`BUG`) hoặc "Góp ý khác" (`OTHER`).
3. Nhập nội dung (tối đa 4000 ký tự, có bộ đếm) và bấm "Gửi góp ý".
4. Client gọi `POST /feedback {category, message}`.
5. Backend kiểm loại và nội dung, cắt khoảng trắng đầu/cuối, mã hóa nội dung và lưu với trạng thái `OPEN`, `expires_at` = lúc gửi + 180 ngày. Trả `202 {id}`.
6. Web xóa ô nội dung, báo "Đã gửi góp ý thành công" và tải lại danh sách "Góp ý của bạn".
7. Danh sách (`GET /feedback?limit=20`) hiện loại, ngày gửi, trạng thái bằng tiếng Việt ("Mới tiếp nhận", "Đang xử lý", "Đã giải quyết", "Đã đóng") và 3 dòng đầu nội dung. Không hiện mã phiếu.

## 4. Luồng phụ và ngoại lệ

- Nội dung rỗng: web chặn trước khi gửi ("Vui lòng nhập nội dung góp ý."). Backend cũng trả `400`.
- Loại ngoài `BUG`/`IDEA`/`OTHER` hoặc nội dung > 4000 ký tự: `400`.
- Gửi lỗi: web hiện thông báo lỗi và giữ nguyên nội dung để thử lại.
- Tải danh sách lỗi: web hiện "Không tải được góp ý đã gửi" kèm nút "Thử lại".
- Xem góp ý của người khác (`GET /feedback/{id}`): `404`.
- Chưa đăng nhập: `401`.

## 5. Business rule

- Người dùng chỉ thấy góp ý của chính mình.
- `limit` của danh sách bị kẹp trong khoảng 1–50 (giá trị ngoài khoảng không báo lỗi). Sắp mới nhất trước.
- Góp ý mới luôn ở `OPEN`; người dùng không sửa hay xóa được góp ý đã gửi.
- Góp ý tự xóa sau 180 ngày (job dọn dẹp chạy mỗi ngày, không chạy ở profile `api`).
- Không có giới hạn số lần gửi.
- Nội dung không đi qua sàng lọc safety và không gửi tới AI.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| POST | `/api/v1/feedback` | `{category, message}` | `202 {id}` | 400, 401 |
| GET | `/api/v1/feedback` | `limit` (mặc định 20, tối đa 50) | `200 FeedbackResponse[]` | 401 |
| GET | `/api/v1/feedback/{id}` | — | `200 FeedbackResponse` | 401, 404 |

`FeedbackResponse` xem [README](README.md#4-api-contract).

## 7. Giao diện web và mobile

- **Web:** `UserFeedbackCard` ([`features/feedback`](../../front-end/my-app-web/features/feedback)) trong tab "Góp ý" của Cài đặt. Có câu nhắc "Đừng dán nội dung nhật ký riêng tư vào đây".
- **Mobile:** chưa có.

## 8. Tiêu chí chấp nhận

- [x] Nội dung lưu trong DB được mã hóa (`M7IntegrationTest.feedbackEncryptedAndAdminReadRequiresPermission`).
- [x] Người khác xem góp ý trả `404`; danh sách chỉ chứa góp ý của chính mình, mới nhất trước.
- [x] Web: gửi góp ý và thấy nó trong "Góp ý của bạn" kèm trạng thái (Playwright KT-04, API mock).
- [ ] Mobile: gửi và xem góp ý.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `M7IntegrationTest.feedbackEncryptedAndAdminReadRequiresPermission` |
| Web | đã kiểm chứng | Playwright `selfcare-and-missing-features.spec.ts` KT-04 (API mock) |
| Mobile | chưa làm | |

**Ngoài phạm vi hiện tại (chưa làm, quyết định 2026-12-02):** đánh giá "hữu ích / có vấn đề" gắn với một phản chiếu AI, gợi ý hay bài kiến thức cụ thể. Catalog có mô tả nhưng UC-21 hiện chỉ gồm góp ý sản phẩm chung.

## 10. Câu hỏi mở

- Có cần giới hạn số lần gửi để chặn spam không?
- Người dùng có cần nhận thông báo khi góp ý được xử lý không, hay chỉ xem trạng thái trong danh sách?
- 180 ngày lưu trữ đã được duyệt chưa? Người dùng hiện không được báo về thời hạn này.
