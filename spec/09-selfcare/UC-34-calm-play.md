# UC-34 — Chơi dịu

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** viết theo kế hoạch người dùng đã duyệt ngày 2026-12-25, đã có code trên web và mobile. Các mục ghi "đề xuất" là phần còn chờ xác nhận.

- **Feature:** [Tự chăm sóc](README.md)
- **Catalog:** UC-34 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đang mở bảng Công cụ dịu trong trang viết.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** không cần consent, không gọi API nào. Trên web chỉ cần mạng để tải mã trò chơi lần đầu mở thẻ; trên mobile trò chơi nằm sẵn trong app.
- **Hậu điều kiện:** không lưu gì. Bài đang viết giữ nguyên.

## 3. Luồng chính

1. Người dùng mở Công cụ dịu, chọn thẻ **Chơi dịu**. Bảng có bốn thẻ: Thở chậm, Nhạc dịu, Chơi dịu, Lời nhắn.
2. Chọn một trong hai trò:
   - **Bong bóng:** bong bóng trôi chậm, chạm thì vỡ nhẹ.
   - **Cục tức:** nhân vật bằng gối, đập thì lún và nảy lại. Người dùng đặt tên cho nó được, ví dụ "Deadline".
3. Có thể mở toàn màn hình, bật âm thanh. Phóng to hay thu nhỏ không làm trò chơi bắt đầu lại.
4. Bấm Xong thì có câu hỏi tùy chọn "Bạn thấy dịu hơn chút nào chưa?", bỏ qua được. Câu trả lời không được lưu.

## 4. Luồng phụ và ngoại lệ

- **Cục tức xẹp:** sau khoảng một phút hoặc 60 lần đập, nó xẹp và mời thở chậm. Người dùng chọn Thở chậm hoặc Phồng lại.
- **Trả lời "Chưa":** nói nhẹ nhàng rằng không sao, nhắc có thể thở chậm hoặc quay lại viết.
- **Trả lời "Có":** một câu mừng ngắn và nút quay lại viết.
- **Phím Escape:** đang toàn màn hình thì chỉ thu nhỏ; nhấn lần nữa mới đóng bảng.
- **Không tải được trò chơi:** báo ngay trong thẻ và cho thử lại; bài đang viết không bị ảnh hưởng.
- **Đổi thẻ hoặc đóng bảng:** trò chơi dừng, tên đã đặt mất.
- **Thiết bị giảm chuyển động:** bong bóng đứng yên, cục tức chỉ lún nhẹ.
- **Bàn phím (web):** cả hai trò đều dùng được bằng phím. **Trình đọc màn hình (mobile):** mỗi trò là một nút, kích hoạt thì vỡ một quả hoặc đập một lần.
- **Nút quay lại của điện thoại:** đang toàn màn hình thì chỉ thu nhỏ.

## 5. Business rule

- Chuyển động chậm, màu dịu. Không điểm số, không thời gian đếm, không thắng thua.
- Âm thanh mặc định tắt.
- Tên đặt cho cục tức chỉ ở trong trang đang mở: không lưu, không gửi đi, không ghi log; tắt kiểm tra chính tả của trình duyệt ở ô này. Tối đa 18 ký tự.
- Không cho tải ảnh người thật, không máu, không vũ khí.
- Gọi là "nghỉ tay một chút". Không hứa giảm lo âu hay có tác dụng điều trị.
- Companion không tự gợi ý Chơi dịu dựa trên tâm trạng.
- Dùng Canvas và SVG có sẵn của trình duyệt, không thêm thư viện nặng; chỉ tải khi mở thẻ. Mobile dùng các thư viện app đã có.

## 6. API liên quan

Không có. Không có bảng dữ liệu.

## 7. Giao diện web và mobile

- **Web:** trong `features/journal/components/calming-tools`.
- **Mobile:** trong `src/features/calming` (`calm-play`, `bubble-field`, `angry-lump`), mở từ nút công cụ của trang viết. Khác web: rung nhẹ khi bong bóng vỡ và khi đập, theo cài đặt rung của máy; câu hỏi cuối và lời mời thở nằm dưới khung chơi, không che trò; nhận được nhiều ngón tay. Bốn thẻ có tên ngắn: Thở, Nhạc, Chơi dịu, Lời nhắn. "Viết xả ra trang" chỉ hiện ở thẻ Thở và Nhạc.

## 8. Tiêu chí chấp nhận

- [x] Hai trò chạy được bằng chuột, cảm ứng và bàn phím.
- [x] Không có request nào chứa tên cục tức hay câu trả lời.
- [x] Mở, đóng, toàn màn hình không làm mất chữ đang viết.
- [x] Tôn trọng chế độ giảm chuyển động; rời thẻ thì ngừng vẽ.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | không cần | Không có API hay dữ liệu |
| Web | đã kiểm chứng | `CalmPlay`, `BubbleField`, `AngryLump`; Playwright `calm-play.spec.ts` với API giả lập, máy tính và điện thoại |
| Mobile | đang làm | Hai trò, âm thanh, rung, toàn màn hình. Kiểm tra trên Expo web với API giả lập, gồm giảm chuyển động; chưa thử rung, âm thanh và độ mượt trên điện thoại thật |

## 10. Câu hỏi mở

- Chốt tốc độ của hai trò khi người dùng thử bản chạy thật.
