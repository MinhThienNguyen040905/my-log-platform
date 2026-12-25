# UC-34 — Chơi dịu

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** viết theo kế hoạch người dùng đã duyệt ngày 2026-12-25, **chưa có code**. Các mục ghi "đề xuất" là phần còn chờ xác nhận.

- **Feature:** [Tự chăm sóc](README.md)
- **Catalog:** UC-34 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đang mở bảng Công cụ dịu trong trang viết.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** không cần consent, không cần mạng sau khi trang đã tải.
- **Hậu điều kiện:** không lưu gì. Bài đang viết giữ nguyên.

## 3. Luồng chính

1. Người dùng mở Công cụ dịu, chọn thẻ **Chơi dịu**. Bảng có bốn thẻ: Thở chậm, Nhạc dịu, Chơi dịu, Lời nhắn.
2. Chọn một trong hai trò:
   - **Bong bóng:** bong bóng trôi chậm, chạm thì vỡ nhẹ.
   - **Cục tức:** nhân vật bằng gối, đập thì lún và nảy lại. Người dùng đặt tên cho nó được, ví dụ "Deadline".
3. Có thể mở toàn màn hình, bật âm thanh.
4. Bấm Xong thì có câu hỏi tùy chọn "Bạn thấy dịu hơn chút nào chưa?", bỏ qua được. Câu trả lời không được lưu.

## 4. Luồng phụ và ngoại lệ

- **Cục tức xẹp:** sau khoảng một phút hoặc 60 lần đập, nó xẹp và mời thở chậm. Người dùng chọn Thở chậm hoặc Phồng lại.
- **Trả lời "Chưa":** nói nhẹ nhàng rằng không sao, nhắc có thể thở chậm hoặc quay lại viết.
- **Thiết bị giảm chuyển động:** bong bóng đứng yên, cục tức chỉ lún nhẹ.
- **Bàn phím:** cả hai trò đều dùng được bằng phím.

## 5. Business rule

- Chuyển động chậm, màu dịu. Không điểm số, không thời gian đếm, không thắng thua.
- Âm thanh mặc định tắt.
- Tên đặt cho cục tức chỉ ở trong trang đang mở: không lưu, không gửi đi, không ghi log.
- Không cho tải ảnh người thật, không máu, không vũ khí.
- Gọi là "nghỉ tay một chút". Không hứa giảm lo âu hay có tác dụng điều trị.
- Companion không tự gợi ý Chơi dịu dựa trên tâm trạng.
- Dùng Canvas và SVG có sẵn của trình duyệt, không thêm thư viện nặng; chỉ tải khi mở thẻ.

## 6. API liên quan

Không có. Không có bảng dữ liệu.

## 7. Giao diện web và mobile

- **Web:** trong `features/journal/components/calming-tools`.
- **Mobile:** làm sau web.

## 8. Tiêu chí chấp nhận

- [ ] Hai trò chạy được bằng chuột, cảm ứng và bàn phím.
- [ ] Không có request nào chứa tên cục tức hay câu trả lời.
- [ ] Mở, đóng, toàn màn hình không làm mất chữ đang viết.
- [ ] Tôn trọng chế độ giảm chuyển động; rời thẻ thì ngừng vẽ.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | chưa làm | |
| Web | chưa làm | |
| Mobile | chưa làm | Làm sau web |

## 10. Câu hỏi mở

- Chốt tốc độ của hai trò khi người dùng thử bản chạy thật.
