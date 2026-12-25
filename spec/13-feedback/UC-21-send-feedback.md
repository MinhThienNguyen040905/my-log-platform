# UC-21 — Gửi phản hồi về nội dung hoặc gợi ý

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** đã xác nhận ngày 2026-12-02 (điền từ `FeedbackController`, `FeedbackService`, `UserFeedbackCard`; gộp chi tiết từ PR #40 và PR #51).

- **Feature:** [Phản hồi](README.md)
- **Catalog:** UC-21 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập, gửi và xem góp ý của chính mình.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập (access token hợp lệ, tài khoản `ACTIVE`).
- **Hậu điều kiện:** một bản ghi `feedback` trạng thái `OPEN`, nội dung được mã hóa, tự xóa sau 180 ngày; người dùng thấy góp ý trong danh sách của mình.

## 3. Luồng chính

1. Người dùng mở cài đặt (web: tab "Góp ý"; mobile: màn Cài đặt), chọn loại góp ý: "Đề xuất cải tiến" (`IDEA`, mặc định), "Báo lỗi" (`BUG`) hoặc "Góp ý khác" (`OTHER`).
2. Người dùng nhập nội dung (tối đa 4000 ký tự, có bộ đếm) và gửi. Client gọi `POST /feedback {category, message}`.
3. Backend kiểm tra loại và nội dung, cắt khoảng trắng hai đầu, mã hóa và lưu với trạng thái `OPEN`, `expires_at` = lúc gửi + 180 ngày (`FeedbackService.java`). Trả `202 {id}`.
4. Client xóa ô nội dung, báo đã gửi thành công và tải lại danh sách "Góp ý của bạn".
5. Danh sách (`GET /feedback?limit=20`) hiện loại, ngày gửi, trạng thái bằng tiếng Việt (Mới tiếp nhận / Đang xử lý / Đã giải quyết / Đã đóng) và tối đa 3 dòng nội dung. Không hiện mã góp ý.

## 4. Luồng phụ và ngoại lệ

- Nội dung rỗng: client chặn trước khi gửi ("Vui lòng nhập nội dung góp ý."); backend cũng trả `400`.
- Loại không thuộc `BUG`, `IDEA`, `OTHER`, hoặc nội dung > 4000 ký tự: `400`.
- Gửi quá 10 góp ý trong 1 giờ: `429`; client báo người dùng thử lại sau.
- Gửi lỗi: client hiện thông báo lỗi và giữ nguyên nội dung để thử lại.
- Không tải được danh sách: hiện lỗi và nút thử lại; form gửi vẫn dùng được.
- Xem góp ý của người khác (`GET /feedback/{id}`): `404`. Chưa đăng nhập: `401`.

## 5. Business rule

- Người dùng chỉ thấy góp ý của chính mình, mới nhất trước. `limit` bị kẹp trong khoảng 1–50 (mặc định 20; giá trị ngoài khoảng không báo lỗi).
- Góp ý mới luôn ở `OPEN`; người dùng không sửa hay xóa được góp ý đã gửi.
- Chống spam: mỗi người dùng gửi tối đa 10 góp ý / 1 giờ (`checkWriteQuota` hành động `feedback`, quyết định 2026-12-02). Lần gửi bị từ chối vẫn được đếm.
- Nội dung được mã hóa; chỉ chủ sở hữu và nhân viên có `feedback:read` đọc được.
- Không gắn với bài nhật ký hay mục nội dung nào; không tự đưa nguyên văn nhật ký vào. Giao diện nhắc người dùng không dán nội dung nhật ký riêng tư.
- Nội dung không đi qua sàng lọc safety và không gửi tới AI.
- Góp ý tự xóa sau 180 ngày (job dọn dẹp chạy mỗi ngày, không chạy ở profile `api`), và bị xóa khi "bắt đầu lại" hoặc xóa tài khoản.
- **Ngoài phạm vi (quyết định 2026-12-02):** đánh giá "hữu ích / có vấn đề" gắn với một phản chiếu AI, gợi ý hay bài kiến thức cụ thể. Catalog có mô tả nhưng UC-21 chỉ gồm góp ý sản phẩm chung.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| POST | `/api/v1/feedback` | `category`, `message` | `202 {id}` | 400, 401, 429 |
| GET | `/api/v1/feedback` | `limit?` | `200 [Feedback]` | 401 |
| GET | `/api/v1/feedback/{id}` | — | `200 Feedback` | 401, 404 |

`Feedback`: `id`, `userId`, `category`, `status`, `message`, `assignedTo`, `createdAt`, `updatedAt`, `resolvedAt`, `version` (xem [README](README.md#4-api-contract)).

## 7. Giao diện web và mobile

- **Web:** `UserFeedbackCard` ([`features/feedback`](../../front-end/my-app-web/features/feedback)) trong tab "Góp ý" của Cài đặt (`SettingsView`); đếm ký tự `x/4000`; danh sách góp ý đã gửi kèm nhãn trạng thái.
- **Mobile:** `features/feedback/feedback-card.tsx` trong màn Cài đặt (chọn loại bằng `SegmentedControl`, đếm ký tự /4000, danh sách góp ý đã gửi tải lại mỗi lần mở màn).

## 8. Tiêu chí chấp nhận

- [x] Nội dung được mã hóa; người khác không đọc được (`404`); danh sách chỉ chứa góp ý của chính mình, mới nhất trước; quản trị cần quyền `feedback:read` (`M7IntegrationTest.feedbackEncryptedAndAdminReadRequiresPermission`).
- [x] Gửi góp ý thứ 11 trong 1 giờ trả `429`, người khác không bị ảnh hưởng (`M7IntegrationTest.feedbackSubmissionsAreRateLimitedPerUser`, CI 2026-12-03).
- [x] Góp ý hết hạn bị xóa bởi job dọn dẹp.
- [ ] Test `400` cho loại sai và nội dung quá dài.
- [x] Web: gửi góp ý và thấy nó trong "Góp ý của bạn" kèm trạng thái (`tests/selfcare-and-missing-features.spec.ts`, KT-04, API giả lập).
- [ ] Mobile: gửi và xem góp ý với backend thật (chưa chạy).

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `M7IntegrationTest`, gồm giới hạn 10/giờ |
| Web | đã kiểm chứng | Playwright KT-04 với API giả lập |
| Mobile | đang làm | Gửi và xem lại góp ý: Expo web với API giả lập ở 360 và 390 px (2026-12-25); chưa thử điện thoại thật và API thật từ UI |

## 10. Câu hỏi mở

- Đã chốt 2026-12-02: giới hạn 10 góp ý / giờ; giữ phạm vi góp ý sản phẩm chung (xem mục 5).
- Có cần chạy safety screening cho nội dung góp ý không? Người dùng có thể viết nội dung nguy cơ vào đây.
- Người dùng có cần nhận thông báo khi góp ý được xử lý không, hay chỉ xem trạng thái trong danh sách?
- Thời hạn lưu 180 ngày đã được duyệt chưa? Người dùng hiện không được báo về thời hạn này.
