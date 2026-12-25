# UC-19 — Lưu và xem lại những tiến bộ nhỏ

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** viết theo kế hoạch người dùng đã duyệt ngày 2026-12-25, cả hai giai đoạn đã có code trên backend, web và mobile. Giai đoạn 2 đổi theo quyết định của người dùng cùng ngày: AI **hiện thẳng tiến bộ nhỏ**, không phải gợi ý chờ xác nhận. AI chưa được duyệt để chạy ngoài máy local. Các mục ghi "đề xuất" là phần còn chờ xác nhận.

- **Feature:** [Hộp lưu giữ](README.md)
- **Catalog:** UC-19 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập. Riêng phần từ nhật ký: người dùng đã bật, bài được safety cho phép và `contentVersion` còn khớp.
- **Hậu điều kiện:** điều người dùng tự viết được lưu lại. Câu lấy từ nhật ký chỉ tồn tại khi bài gốc còn nguyên và người dùng còn bật.

## 3. Luồng chính

**Giai đoạn 1: tự ghi**

1. Người dùng ghi một việc nhỏ có ý nghĩa với mình, chọn ngày (mặc định hôm nay).
2. Có thể gắn với một bài nhật ký của mình, chọn trong 20 bài gần nhất.
3. Xem, sửa, xóa trong Hộp lưu giữ; thẻ Lời nhắn hiện từng điều một.

**Giai đoạn 2: hiện từ nhật ký**

1. Người dùng bật "Hiện tiến bộ nhỏ từ nhật ký" trong ngăn Tiến bộ nhỏ (mặc định tắt).
2. Hệ thống đọc các bài đủ điều kiện trong 30 ngày gần nhất và bài mới viết sau đó, mỗi bài lấy tối đa **một câu có thật trong bài**.
3. Câu đó hiện ngay trong danh sách và thẻ Lời nhắn, có nhãn "Từ nhật ký" và đường dẫn tới bài. Ngày là ngày của bài. Không có bước Lưu hay Bỏ qua.
4. Người dùng sửa thì nó thành điều họ tự ghi. Xóa thì bài đó không được đọc lại cho phần này.

## 4. Luồng phụ và ngoại lệ

- Không tìm được câu phù hợp: không hiện gì.
- Bài đã sửa: câu cũ ẩn ngay, bài được đọc lại.
- Bài bị xóa hoặc safety không còn cho phép: câu lấy từ bài đó ẩn ngay rồi bị xóa.
- Tắt phần này, hoặc thu hồi consent `AI_PROCESSING`: các câu từ nhật ký ẩn ngay rồi bị xóa; điều tự ghi hoặc đã sửa vẫn còn. Bật lại thì đọc lại.
- Nhà cung cấp AI lỗi: thử lại tối đa 5 lần cho mỗi phiên bản bài, giãn cách tăng dần; không báo lỗi cho người dùng.
- Máy chủ chưa cấu hình AI cho phần này: không hiện công tắc.
- Xóa bài đã gắn với điều tự ghi: tiến bộ nhỏ vẫn còn, liên kết trở về rỗng ngay (đề xuất).
- Lưu lỗi: giữ nguyên phần đang viết để thử lại.

## 5. Business rule

- Nội dung 1–500 ký tự, tối đa 1.000 mục mỗi người (đề xuất). Ngày không ở tương lai, tính theo múi giờ hồ sơ.
- Câu từ nhật ký phải khớp nguyên văn. Backend kiểm tra lại, luôn lấy **trọn câu** chứa đoạn AI chọn để cắt chữ không làm đổi nghĩa, và loại nếu không khớp hoặc dài quá 300 ký tự. AI không thêm lời, không gắn nhãn "chiến thắng".
- Cần cả consent `AI_PROCESSING` và consent riêng `SMALL_WINS`; kiểm tra trước khi gọi AI và trước khi lưu.
- Câu từ nhật ký không tính vào [thành tựu](UC-33-achievements.md) cho tới khi người dùng sửa thành của mình.
- AI không đọc những điều người dùng tự ghi.
- Bài có kết quả an toàn không cho phép phản hồi AI thì không được trích.
- Không chạy trên staging hoặc production (backend từ chối khởi động nếu cấu hình) cho tới khi bộ phân loại và policy safety được duyệt.
- Không hiện tổng số, chuỗi ngày hay điểm.
- `sentiment`, `emotions`, `topics` không đủ để suy ra tiến bộ nhỏ.

## 6. API liên quan

Nhóm `/keepsakes/wins` trong [README mục 4](README.md#4-api-contract). Bật/tắt bằng `PUT /me/consents/SMALL_WINS`. Việc đọc bài chạy nền, không có endpoint riêng.

## 7. Giao diện web và mobile

- **Web:** ngăn Tiến bộ nhỏ trong Hộp lưu giữ; thẻ Lời nhắn; công tắc "Hiện tiến bộ nhỏ từ nhật ký" ở đầu danh sách. Cài đặt liệt kê quyền này và cho thu hồi.
- **Mobile:** ngăn Tiến bộ nhỏ, ghi và sửa trong pop-up, gắn được với một trong 20 bài gần nhất; cùng công tắc và nhãn "Từ nhật ký" như web. Lời nhắn chưa có.

## 8. Tiêu chí chấp nhận

- [x] Tạo, sửa, xóa thủ công; chỉ gắn được bài của chính mình; người khác nhận `404`.
- [x] Có trong export; bị xóa khi xóa tài khoản và "Bắt đầu lại".
- [x] (Giai đoạn 2) Có tập đánh giá synthetic; câu không có trong bài luôn bị loại.
- [x] (Giai đoạn 2) Không đọc bài khi thiếu một trong hai consent; tắt đi thì các câu ẩn ngay.
- [x] (Giai đoạn 2) Câu đã xóa không quay lại, kể cả khi bài được sửa.
- [x] (Giai đoạn 2) Chạy tập đánh giá với model thật (2026-12-25, `gpt-6.1-terra` qua modelapi.vn, một lượt): tìm đúng 8/8, 0 câu sai, 0 lỗi gọi. Tập nhỏ và prompt được viết cùng lúc với tập, nên chưa đủ để kết luận về bài viết thật.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | Giai đoạn 1: `SmallWinService`, `KeepsakeController`, `V35`; `KeepsakeIntegrationTest`, `M7IntegrationTest`, `DataResetIntegrationTest`. Giai đoạn 2: `JournalWinService`, `SmallWinReadingService`, `V37`; `JournalWinIntegrationTest` với bộ đọc giả, `SmallWinQuotesTest`, `OpenAiSmallWinReaderTest`. Mặc định tắt (`MYLOG_SMALL_WINS_READER_PROVIDER=none`), đo với model thật một lượt (mục 8). `V35`, `V37` chưa áp dụng lên database đang cấu hình |
| Web | đã kiểm chứng | Ngăn Tiến bộ nhỏ với công tắc và nhãn "Từ nhật ký", thẻ Lời nhắn; Playwright `keepsakes.spec.ts` với API giả lập |
| Mobile | đang làm | Ngăn Tiến bộ nhỏ với công tắc và nhãn "Từ nhật ký". Kiểm tra trên Expo web với API giả lập; chưa thử với API thật và điện thoại thật. Thẻ Lời nhắn chưa có trên mobile |

## 10. Câu hỏi mở

- Giai đoạn 2: ngưỡng chất lượng trên tập đánh giá synthetic (`small-wins/eval-v1.jsonl`, 22 bài) để được bật ngoài máy local. Đề xuất: không có câu sai nào, tìm được ít nhất 6 trên 8 câu đúng.
