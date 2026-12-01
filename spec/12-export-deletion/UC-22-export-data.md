# UC-22 — Xuất dữ liệu cá nhân

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

- **Feature:** [Xuất dữ liệu và xóa tài khoản](README.md)
- **Catalog:** UC-22 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

<!-- cần điền: ai thực hiện -->

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** <!-- cần điền:  -->
- **Hậu điều kiện:** <!-- cần điền:  -->

## 3. Luồng chính

1. <!-- cần điền: bước -->

## 4. Luồng phụ và ngoại lệ

- <!-- cần điền: trường hợp khác, lỗi -->

## 5. Business rule

- <!-- cần điền:  -->

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| | | | | |

## 7. Giao diện web và mobile

- **Web:** <!-- cần điền:  -->
- **Mobile:** `(app)/settings.tsx` (mở từ tab Tôi), API ở `src/features/user/export-api.ts`: nút "Tạo bản CSV"/"Tạo bản PDF", nhớ mã bản xuất gần nhất theo người dùng, "Cập nhật trạng thái", khi `READY` thì nhập mật khẩu để tải về và mở chia sẻ hệ thống (`expo-sharing`); `FAILED`/`EXPIRED` thì cho tạo bản mới. (Điền từ code 2026-12-01, chờ xác nhận.)

## 8. Tiêu chí chấp nhận

- [ ] <!-- cần điền:  -->

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | chưa điền | <!-- cần điền: chưa làm / đang làm / xong / đã kiểm chứng --> |
| Web | chưa điền | |
| Mobile | đang làm | Tạo bản CSV có trong smoke API và Playwright trên Expo web; chưa kiểm chứng tải và chia sẻ tệp trên thiết bị thật |

## 10. Câu hỏi mở

<!-- cần điền:  -->
