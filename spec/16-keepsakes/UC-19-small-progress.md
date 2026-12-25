# UC-19 — Lưu và xem lại những tiến bộ nhỏ

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** viết theo kế hoạch người dùng đã duyệt ngày 2026-12-25, giai đoạn 1 đã có code trên backend và web, giai đoạn 2 **chưa có code**. Các mục ghi "đề xuất" là phần còn chờ xác nhận.

- **Feature:** [Hộp lưu giữ](README.md)
- **Catalog:** UC-19 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập. Riêng gợi ý bằng AI: người dùng đã bật, bài được safety cho phép và `contentVersion` còn khớp.
- **Hậu điều kiện:** tiến bộ nhỏ chỉ được lưu khi người dùng tự viết hoặc tự xác nhận.

## 3. Luồng chính

**Giai đoạn 1: tự ghi**

1. Người dùng ghi một việc nhỏ có ý nghĩa với mình, chọn ngày (mặc định hôm nay).
2. Có thể gắn với một bài nhật ký của mình, chọn trong 20 bài gần nhất.
3. Xem, sửa, xóa trong Hộp lưu giữ; thẻ Lời nhắn hiện từng điều một.

**Giai đoạn 2: gợi ý từ nhật ký**

1. Người dùng bật "Gợi ý tiến bộ nhỏ" (mặc định tắt).
2. Sau khi bài được lưu và đủ điều kiện, hệ thống có thể trích **một câu có thật trong bài**.
3. Người dùng xem câu gốc, sửa, rồi chọn Lưu hoặc Bỏ qua. Bỏ qua thì không gợi ý lại câu đó.

## 4. Luồng phụ và ngoại lệ

- Không tìm được câu phù hợp: không hiện gì.
- Bài đã sửa sau khi trích: bỏ gợi ý cũ.
- Tắt gợi ý: xóa các gợi ý đang chờ, giữ những điều đã lưu.
- Xóa bài đã gắn: tiến bộ nhỏ vẫn còn, liên kết trở về rỗng ngay (đề xuất).
- Lưu lỗi: giữ nguyên phần đang viết để thử lại.

## 5. Business rule

- Nội dung 1–500 ký tự, tối đa 1.000 mục mỗi người (đề xuất). Ngày không ở tương lai, tính theo múi giờ hồ sơ.
- Gợi ý phải khớp nguyên văn một đoạn trong bài; backend kiểm tra lại và loại nếu không khớp. AI không thêm thành tích, không gắn nhãn "chiến thắng".
- Gợi ý cần cả consent `AI_PROCESSING` và một consent riêng cho tính năng này.
- Bài có kết quả an toàn không cho phép phản hồi AI thì không được trích.
- Không gợi ý trên production cho tới khi bộ phân loại và policy safety được duyệt.
- Không hiện tổng số, chuỗi ngày hay điểm.
- `sentiment`, `emotions`, `topics` không đủ để suy ra tiến bộ nhỏ.

## 6. API liên quan

Nhóm `/keepsakes/wins` trong [README mục 4](README.md#4-api-contract). API gợi ý thiết kế ở giai đoạn 2.

## 7. Giao diện web và mobile

- **Web:** ngăn Tiến bộ nhỏ trong Hộp lưu giữ; thẻ Lời nhắn; ở giai đoạn 2 có thẻ gợi ý sau khi lưu bài và công tắc trong Cài đặt.
- **Mobile:** làm sau web.

## 8. Tiêu chí chấp nhận

- [x] Tạo, sửa, xóa thủ công; chỉ gắn được bài của chính mình; người khác nhận `404`.
- [x] Có trong export; bị xóa khi xóa tài khoản và "Bắt đầu lại".
- [ ] (Giai đoạn 2) Có tập đánh giá synthetic; câu không có trong bài luôn bị loại.
- [ ] (Giai đoạn 2) Không có đường nào lưu gợi ý mà thiếu thao tác xác nhận.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đang làm | Giai đoạn 1 đã kiểm chứng: `SmallWinService`, `KeepsakeController`, `V35` (chưa áp dụng lên database đang cấu hình); `KeepsakeIntegrationTest`, `M7IntegrationTest`, `DataResetIntegrationTest` |
| Web | đang làm | Giai đoạn 1 đã kiểm chứng: ngăn Tiến bộ nhỏ, thẻ Lời nhắn; Playwright `keepsakes.spec.ts` với API giả lập |
| Mobile | chưa làm | Làm sau web |

## 10. Câu hỏi mở

- Giai đoạn 2: ngưỡng chất lượng trên tập đánh giá synthetic để được bật.
