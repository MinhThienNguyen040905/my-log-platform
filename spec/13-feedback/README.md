# 13 — Phản hồi

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

Người dùng gửi phản hồi; quản trị xem và xử lý.

- **Module backend:** `com.mylog.feedback`
- **API gốc:** —
- **Web:** [`features/feedback`](../../front-end/my-app-web/features/feedback)
- **Mobile:** [`src/features/feedback`](../../front-end/my-app-mobile/src/features/feedback) (UC-21)
- **Migration:** `V14` (trong [`db/migration`](../../backend/src/main/resources/db/migration))
- **Tài liệu bổ trợ:** —

## 1. Mục tiêu và phạm vi

<!-- cần điền: mục tiêu; trong phạm vi; ngoài phạm vi -->

## 2. Use case

- [UC-21 — Gửi phản hồi về nội dung hoặc gợi ý](UC-21-send-feedback.md)
- [UC-26 — Xem và xử lý phản hồi người dùng](UC-26-review-feedback.md)

## 3. Business rule và phân quyền

<!-- cần điền: quy tắc nghiệp vụ, ai được làm gì -->

## 4. API contract

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| | | | | |

## 5. Dữ liệu

<!-- cần điền: bảng, cột chính, migration liên quan -->

## 6. Safety, quyền riêng tư và consent

<!-- cần điền: dữ liệu nhạy cảm, consent cần có, hành vi khi có dấu hiệu nguy cơ -->

## 7. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | chưa điền | <!-- cần điền: chưa làm / đang làm / xong / đã kiểm chứng --> |
| Web | chưa điền | |
| Mobile | đang làm | UC-21 trong màn Cài đặt (chưa gọi API thật); UC-26 chỉ dành cho quản trị web |

## 8. Câu hỏi mở

<!-- cần điền: điểm chưa thống nhất -->
