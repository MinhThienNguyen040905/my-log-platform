# UC-21 — Gửi phản hồi về nội dung hoặc gợi ý

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** đã xác nhận ngày 2026-12-02 (điền từ `FeedbackController`, `FeedbackService`, `UserFeedbackCard`; gộp thêm chi tiết từ bản ngày 2026-11-25 của PR #40).

- **Feature:** [Phản hồi](README.md)
- **Catalog:** UC-21 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập.
- **Hậu điều kiện:** một bản ghi `feedback` trạng thái `OPEN`, nội dung được mã hóa, hết hạn sau 180 ngày; người dùng thấy góp ý trong danh sách của mình.

## 3. Luồng chính

1. Người dùng mở cài đặt (web: tab "Phản hồi" của `SettingsView`; mobile: màn Cài đặt), chọn loại góp ý (Đề xuất `IDEA` / Báo lỗi `BUG` / Khác `OTHER`) và nhập nội dung.
2. Client gửi `POST /feedback {category, message}`. Backend kiểm tra, cắt khoảng trắng hai đầu, mã hóa, lưu (`FeedbackService.java`). Trả `202 {id}`.
3. Client tải lại `GET /feedback?limit=20` và hiển thị loại, ngày, trạng thái (Mới tiếp nhận / Đang xử lý / Đã giải quyết / Đã đóng), tối đa 3 dòng nội dung.

## 4. Luồng phụ và ngoại lệ

- Loại không thuộc `BUG`, `IDEA`, `OTHER`; nội dung rỗng hoặc > 4000 ký tự: `400`.
- Gửi quá 10 góp ý trong 1 giờ: `429`; client báo người dùng thử lại sau.
- Xem góp ý của người khác (`GET /feedback/{id}`): `404`.
- Không tải được danh sách: hiện lỗi và nút thử lại; form gửi vẫn dùng được.

## 5. Business rule

- Người dùng chỉ thấy góp ý của chính mình, mới nhất trước; `limit` tối đa 50 (mặc định 20).
- Không hiển thị mã góp ý cho người dùng.
- Chống spam: mỗi người dùng gửi tối đa 10 góp ý / 1 giờ (`checkWriteQuota` hành động `feedback`, quyết định 2026-12-02). Lần gửi bị từ chối vẫn được đếm.
- Giao diện nhắc người dùng không dán nội dung nhật ký riêng tư.
- Nội dung được mã hóa; chỉ chủ sở hữu và nhân viên có `feedback:read` đọc được.
- Không gắn với bài nhật ký hay mục nội dung nào; không tự đưa nguyên văn nhật ký vào.
- Góp ý tự xóa sau 180 ngày (`expires_at`), và bị xóa khi "bắt đầu lại" hoặc xóa tài khoản.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| POST | `/api/v1/feedback` | `category`, `message` | `202 {id}` | 400, 401, 429 |
| GET | `/api/v1/feedback` | `limit?` | `200 [Feedback]` | 401 |
| GET | `/api/v1/feedback/{id}` | — | `200 Feedback` | 404 |

`Feedback`: `id`, `userId`, `category`, `status`, `message`, `assignedTo`, `createdAt`, `updatedAt`, `resolvedAt`, `version`.

## 7. Giao diện web và mobile

- **Web:** `features/feedback/components/UserFeedbackCard.tsx` trong tab "Phản hồi" của `SettingsView`; đếm ký tự `x/4000`; danh sách góp ý đã gửi kèm nhãn trạng thái.
- **Mobile:** `features/feedback/feedback-card.tsx` trong màn Cài đặt (chọn loại bằng `SegmentedControl`, đếm ký tự /4000, danh sách góp ý đã gửi tải lại mỗi lần mở màn).

## 8. Tiêu chí chấp nhận

- [x] Nội dung được mã hóa; người khác không đọc được; quản trị cần quyền `feedback:read` (`M7IntegrationTest.feedbackEncryptedAndAdminReadRequiresPermission`).
- [ ] Gửi góp ý thứ 11 trong 1 giờ trả `429`, người khác không bị ảnh hưởng (`M7IntegrationTest.feedbackSubmissionsAreRateLimitedPerUser`).
- [x] Góp ý hết hạn bị xóa bởi job dọn dẹp.
- [ ] Test `400` cho loại sai và nội dung quá dài.
- [x] Web: gửi góp ý từ cài đặt (`tests/selfcare-and-missing-features.spec.ts`, KT-04, API giả lập).
- [ ] Mobile: gửi và xem góp ý với backend thật (chưa chạy).

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đang làm | `M7IntegrationTest`; giới hạn 10/giờ thêm 2026-12-02 |
| Web | đã kiểm chứng | Playwright KT-04 với API giả lập |
| Mobile | đang làm | 2026-12-02: mới qua `tsc`, lint, bundle Android; chưa gọi API thật |

## 10. Câu hỏi mở

- Đã chốt 2026-12-02: giới hạn 10 góp ý / giờ.
- Tên UC và catalog nói "phản hồi về nội dung hoặc gợi ý", nhưng code chỉ có phản hồi chung (xem [README](README.md)).
- Chưa có safety screening cho nội dung góp ý (xem [README](README.md)).
