# UC-18 — Viết thư cho chính mình trong tương lai

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** viết theo kế hoạch người dùng đã duyệt ngày 2026-12-25, đã có code trên backend, web và mobile. Các mục ghi "đề xuất" là phần còn chờ xác nhận.

- **Feature:** [Hộp lưu giữ](README.md)
- **Catalog:** UC-18 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập.
- **Hậu điều kiện:** lá thư được lưu mã hóa, chỉ người viết mở được.

## 3. Luồng chính

1. Người dùng mở Hộp lưu giữ, ngăn Thư, và viết thư.
2. Chọn **ngày mở** hoặc **"Mở lúc nào cũng được"**, rồi cất thư.
3. Thư hiện dưới dạng phong bì, có tiêu đề và ngày mở, không lộ nội dung.
4. Đến ngày, ứng dụng hiện một thẻ nhỏ "Bạn có một lá thư đã đến ngày mở". Thẻ đóng được và không hiện lại cho lá thư đó.
5. Người dùng mở thư trong Hộp lưu giữ hoặc trong thẻ Lời nhắn của Công cụ dịu.

## 4. Luồng phụ và ngoại lệ

- **Mở sớm:** chỉ làm được trong Hộp lưu giữ, sau khi xác nhận "Thư này bạn định mở ngày …, vẫn mở bây giờ chứ?".
- **Tắt thẻ báo:** người dùng tắt được hẳn; thư vẫn nằm trong Hộp lưu giữ.
- **Thư có dấu hiệu nguy cơ** (ví dụ thư từ biệt): vẫn lưu, và hiện nguồn hỗ trợ ngay sau khi lưu. Khi mở lại lá thư đó, nguồn hỗ trợ cũng hiện.
- **Kiểm tra bị lỗi:** vẫn lưu và vẫn hiện nguồn hỗ trợ.
- **Lưu lỗi:** giữ nguyên phần đang viết để thử lại.

## 5. Business rule

- Nội dung 1–5.000 ký tự, tiêu đề tối đa 100 ký tự, tối đa 200 thư mỗi người (đề xuất).
- Ngày mở phải sau hôm nay và không quá 10 năm (đề xuất).
- Thư chưa mở: đổi được tiêu đề và ngày mở; muốn sửa nội dung thì phải mở thư. Xóa được bất cứ lúc nào, có xác nhận.
- Danh sách và thẻ báo không bao giờ trả nội dung thư. Nội dung chỉ được trả sau thao tác mở.
- Không gửi email hay thông báo đẩy.
- AI không viết, không đọc và không phân tích thư. Kiểm tra nguy cơ dùng bộ quy tắc có sẵn của backend ([08-safety](../08-safety/README.md)), chỉ phần so khớp cụm từ, không gọi bộ phân loại, không gửi nội dung đi đâu và không lưu kết quả kiểm tra.
- Bộ quy tắc chỉ bắt các cụm từ rõ ràng và có thể bỏ sót lời từ biệt viết nhẹ nhàng, nên trang viết thư luôn có liên kết "Nguồn hỗ trợ" (đề xuất).
- Lá thư không thay thế hoặc trì hoãn hướng dẫn an toàn ([UC-14](../08-safety/UC-14-risk-guidance.md)).

## 6. API liên quan

Nhóm `/keepsakes/letters` và `/keepsakes/preferences` trong [README mục 4](README.md#4-api-contract).

## 7. Giao diện web và mobile

- **Web:** ngăn Thư trong Hộp lưu giữ; thẻ Lời nhắn trong Công cụ dịu; thẻ báo nhỏ trên Tổng quan.
- **Mobile:** ngăn Thư trong Hộp lưu giữ, viết và đọc thư trong pop-up; thẻ báo nhỏ trên Tổng quan. Nội dung thư chỉ nằm trong pop-up đang đọc. Mở sớm và xóa đều hỏi lại. Thẻ Lời nhắn mở thư ngay trong Công cụ dịu; đóng bảng là bỏ nội dung khỏi bộ nhớ.

## 8. Tiêu chí chấp nhận

- [x] Tạo, đổi ngày, mở, mở sớm có xác nhận và xóa; người khác nhận `404`.
- [x] Danh sách không chứa nội dung thư; thư chưa đến ngày không có trong thẻ Lời nhắn.
- [x] Thẻ báo hiện đúng ngày theo múi giờ hồ sơ, đóng và tắt hẳn được.
- [x] Thư synthetic có dấu hiệu nguy cơ vẫn lưu và hiện nguồn hỗ trợ.
- [ ] Bộ kiểm tra bị lỗi thì vẫn lưu và hiện nguồn hỗ trợ (đã có code, chưa có test).
- [x] Có trong export; bị xóa khi xóa tài khoản và "Bắt đầu lại".

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `FutureLetterService`, `KeepsakeController`, `V34` (chưa áp dụng lên database đang cấu hình); `KeepsakeIntegrationTest`, `M7IntegrationTest`, `DataResetIntegrationTest` |
| Web | đã kiểm chứng | `features/keepsakes`, thẻ Lời nhắn trong `CalmingToolsPanel`; Playwright `keepsakes.spec.ts` với API giả lập |
| Mobile | đang làm | Thẻ Lời nhắn. Ngăn Thư, thẻ báo ở Tổng quan, công tắc thẻ báo. Kiểm tra trên Expo web với API giả lập; chưa thử với API thật và điện thoại thật. |

## 10. Câu hỏi mở

Không có, ngoài các giới hạn ghi "đề xuất" ở mục 5.
