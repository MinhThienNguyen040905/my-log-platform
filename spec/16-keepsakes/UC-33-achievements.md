# UC-33 — Xem thành tựu và nhìn lại động lực

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** viết theo kế hoạch người dùng đã duyệt ngày 2026-12-25, đã có code trên backend, web và mobile. Các mục ghi "đề xuất" là phần còn chờ xác nhận.

- **Feature:** [Hộp lưu giữ](README.md)
- **Catalog:** UC-33 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập.
- **Hậu điều kiện:** thành tựu mới đạt được ghi lại và không mất đi.

## 3. Luồng chính

1. Người dùng mở ngăn Thành tựu trong Hộp lưu giữ.
2. Hệ thống tính từ dữ liệu đã có, ghi lại những thành tựu mới đạt.
3. Trang chỉ hiện **những gì đã đạt được**, kèm ngày đạt. Ngày đạt là ngày chạm ngưỡng (ví dụ ngày viết thứ 7), không phải ngày mở trang.
4. Phần **Nhìn lại động lực** hiện câu "Vì sao mình bắt đầu" do người dùng tự viết, ngày viết bài đầu tiên và các con số cộng dồn: số ngày đã viết, số lần hoàn thành thói quen, số tiến bộ nhỏ. Con số bằng 0 thì ẩn.
5. Thẻ Lời nhắn hiện ba thành tựu gần nhất đã được ghi nhận. Mở thẻ này không ghi nhận thêm, để lời chúc mừng không bị mất.

**Danh sách thành tựu**

| Nhóm | Mã | Điều kiện |
|---|---|---|
| Bắt đầu | `FIRST_ENTRY`, `FIRST_CHECKIN`, `FIRST_LETTER` | Bài viết, check-in, lá thư đầu tiên |
| Bền bỉ | `DAYS_7`, `DAYS_30`, `DAYS_100`, `DAYS_365` | Tổng số ngày có viết, **cộng dồn**, không cần liên tục |
| Quay lại | `CAME_BACK` | Viết lại sau ít nhất 14 ngày nghỉ |
| Chăm sóc mình | `GOAL_DONE`, `HABIT_10`, `HABIT_50` | Hoàn thành một mục tiêu; tổng số lần hoàn thành thói quen |
| Ghi nhận | `WINS_5`, `WINS_20` | Số tiến bộ nhỏ người dùng tự ghi hoặc đã sửa; không tính câu AI lấy từ nhật ký |

## 4. Luồng phụ và ngoại lệ

- **Lần mở đầu tiên** với dữ liệu cũ: gộp thành một lời chúc mừng, không bật nhiều thông báo.
- **Mở lại ngăn:** thành tựu đã báo thì không báo lần nữa.
- **Câu động lực đã sửa ở nơi khác:** giữ chữ đang viết, lưu lần nữa thì dùng bản này.
- **Chưa đạt gì:** hiện một câu chào và phần động lực, không hiện danh sách còn thiếu.
- **Xóa bài hoặc nghỉ viết:** thành tựu đã đạt vẫn giữ.
- **Bắt đầu lại:** xóa toàn bộ thành tựu và câu động lực.

## 5. Business rule

- Câu "Vì sao mình bắt đầu" tối đa 500 ký tự (đề xuất).
- Bài, thư, mục tiêu, thói quen hoặc tiến bộ nhỏ đã xóa trước lần tính thì không được tính.
- Chỉ hiện thành tựu đã đạt, ở mọi nơi. Không có ô khóa, thanh tiến độ hay câu "còn N ngày nữa".
- Không điểm, không xếp hạng, không so sánh, không cảnh báo "sắp mất chuỗi".
- Không dựa trên điểm tâm trạng, nội dung bài viết hay kết quả AI.
- Lời ghi nhận nói về sự cố gắng, không nói người dùng "đã khỏe hơn".
- Tính lại nhiều lần không tạo bản ghi trùng.

## 6. API liên quan

`/keepsakes/achievements`, `/keepsakes/achievements:refresh` và `/keepsakes/motivation` trong [README mục 4](README.md#4-api-contract).

## 7. Giao diện web và mobile

- **Web:** ngăn Thành tựu trong Hộp lưu giữ; phần rút gọn trong thẻ Lời nhắn. Mỗi thành tựu dùng icon huy chương (`Medal` của lucide).
- **Mobile:** ngăn Thành tựu với icon huy chương và phần "Nhìn lại động lực". Thành tựu mới chỉ được ghi nhận và báo khi người dùng mở ngăn. Thẻ Lời nhắn hiện ba thành tựu gần nhất.

## 8. Tiêu chí chấp nhận

- [x] Mỗi mã có test ở ngay dưới và đúng ngưỡng, theo múi giờ hồ sơ.
- [x] API và giao diện không lộ thành tựu chưa đạt.
- [x] Xóa bài không làm mất thành tựu; gọi song song không tạo trùng.
- [x] Lần đầu có nhiều thành tựu chỉ hiện một lời chúc mừng.
- [x] Có trong export; bị xóa khi xóa tài khoản và "Bắt đầu lại".

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `Achievement`, `AchievementService`, `KeepsakeController`, `V36` (chưa áp dụng lên database đang cấu hình); `AchievementTest`, `KeepsakeIntegrationTest`, `M7IntegrationTest`, `DataResetIntegrationTest` |
| Web | đã kiểm chứng | Ngăn Thành tựu, thẻ Lời nhắn; Playwright `keepsakes.spec.ts` với API giả lập |
| Mobile | đang làm | Thẻ Lời nhắn. Ngăn Thành tựu và "Nhìn lại động lực". Kiểm tra trên Expo web với API giả lập; chưa thử với API thật và điện thoại thật. |

## 10. Câu hỏi mở

Không có.
