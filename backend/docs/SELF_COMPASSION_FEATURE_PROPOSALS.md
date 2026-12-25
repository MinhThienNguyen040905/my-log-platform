# Đề xuất tính năng: kết nối với chính mình trong quá khứ

Trạng thái: **đề xuất sản phẩm, chưa triển khai**. Tài liệu này mô tả trải nghiệm mong muốn, không xác nhận API, bảng dữ liệu, model hay nội dung hỗ trợ đã được xây dựng hoặc phê duyệt. mylog hỗ trợ self-reflection và chăm sóc bản thân; không chẩn đoán, điều trị hoặc thay thế chuyên gia.

Hành vi đã chốt nằm trong [`spec/16-keepsakes`](../../spec/16-keepsakes/README.md); khi khác tài liệu này thì theo spec.

## 1. Thư gửi tương lai

**Nhu cầu:** Người dùng muốn tự chuẩn bị một lời nhắn để đọc lại vào ngày khó khăn. Lời nhắn do chính họ viết; AI không viết thay và không diễn giải nó thành lời khuyên lâm sàng.

**Trải nghiệm đề xuất:** Người dùng chủ động tạo, sửa, xóa lời nhắn và chọn cách mở lại. Đến ngày đã chọn, ứng dụng chỉ hiện một thẻ nhỏ, tắt được. Không mời đọc dựa trên check-in hay bài viết, không gửi push notification. Điểm số thấp không đồng nghĩa với tình huống khủng hoảng.

**Ranh giới:** Safety screening hiện hành vẫn chạy độc lập trên bài viết. Nếu kết quả là `SAFETY_FLOW`, nguồn hỗ trợ và phản hồi an toàn đã duyệt được ưu tiên; lá thư không thay thế hoặc trì hoãn luồng đó. Nếu classifier không khả dụng, không dùng lá thư làm cách vượt policy gate. Cần đánh giá với người dùng xem việc đọc lời nhắn cũ có thể gây khó chịu trong tình huống nào.

## 2. Điểm sáng nhỏ (Micro-Wins Vault)

**Nhu cầu:** Giữ lại những việc nhỏ người dùng thấy có ý nghĩa để họ tự xem lại, không buộc mọi bài viết phải có mặt tích cực.

**Trải nghiệm đề xuất:** Người dùng có thể tự lưu một điểm sáng. Sau khi bài đã lưu và đủ điều kiện phân tích, hệ thống *có thể* đề xuất một đoạn ngắn có nguồn từ bài viết hiện tại. Giao diện cho xem câu gốc/ngữ cảnh phù hợp, sửa, chấp nhận hoặc bỏ qua trước khi lưu. Không tự thêm vào vault, không tạo thành tích không có trong bài và không gắn nhãn “chiến thắng” cho một câu mơ hồ. Có thể xem, sửa và xóa các mục đã lưu; không nhắc lại ngoài ngữ cảnh người dùng chọn.

**Ranh giới AI:** Trích xuất là một tác vụ riêng cần đánh giá chất lượng và safety; `sentiment`, `emotions` hoặc `topics` hiện có không đủ để suy ra micro-win. Chỉ phân tích khi consent còn hiệu lực, safety cho phép và `contentVersion` còn khớp. Có thể bắt đầu bằng nhập thủ công trước khi thêm AI. Văn bản trích xuất là dữ liệu nhạy cảm, cần mã hóa, owner-scope và nằm trong export/deletion khi thiết kế persistence.

## 3. Thứ tự khám phá và tiêu chí trước khi triển khai

1. **Micro-Wins Vault:** thử luồng nhập thủ công và quyền sửa/xóa; chỉ thêm trích xuất AI sau khi có tập đánh giá synthetic và bước xác nhận của người dùng.
2. **Thư gửi tương lai:** thử cách tạo, mở và tắt gợi ý với người dùng; kiểm tra riêng tình huống người dùng không muốn nhận nhắc lại.

Trước khi chuyển bất kỳ mục nào thành công việc triển khai, cần chốt acceptance criteria, consent và retention, API/error contract, quyền sở hữu, migration mới nếu cần, kiểm thử safety/privacy và cách đo giá trị từ phản hồi tự nguyện của người dùng. Không coi tần suất sử dụng, streak hoặc điểm cảm xúc là bằng chứng sức khỏe tinh thần đã cải thiện.
