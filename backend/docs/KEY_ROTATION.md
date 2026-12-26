# Đổi khóa mã hóa dữ liệu

Dành cho người vận hành backend. Công cụ `KeyRotationTool` chuyển toàn bộ dữ liệu đã mã hóa từ bộ khóa đang dùng sang bộ khóa mới, không mất nội dung. Dùng khi khóa có thể đã lộ, hoặc khi database đang dùng khóa phát triển mặc định nằm trong mã nguồn.

Nếu chỉ cần đổi khóa AES định kỳ và không nghi lộ khóa, có thể dùng `MYLOG_IDENTITY_PREVIOUS_KEYS`: dữ liệu mới dùng khóa mới, dữ liệu cũ vẫn mở bằng khóa cũ. Cách đó không đổi được `MYLOG_IDENTITY_LOOKUP_KEY`.

## Điều gì thay đổi

| Dữ liệu | Sau khi đổi |
|---|---|
| Nội dung đã mã hóa (email, hồ sơ, nhật ký, thẻ, thư, phân tích...) | Giữ nguyên; chỉ khóa riêng của từng giá trị được gói lại bằng khóa mới ([ADR-0002](adr/0002-application-envelope-encryption.md)) |
| Hash để tìm theo email, thẻ, chủ đề; hash của người dùng trong `safety_events`, `deletion_requests` | Tính lại bằng khóa mới |
| Phiên đăng nhập, mã đặt lại mật khẩu, đăng ký chưa xác minh | Xóa. **Mọi người phải đăng nhập lại**; ai đang đăng ký dở phải đăng ký lại |
| Mã khôi phục của quản trị viên | Xóa. Ứng dụng xác thực vẫn dùng được; quản trị viên phải **tạo lại mã khôi phục** |
| Bộ đếm giới hạn lượt gọi, khóa chống gửi trùng | Xóa, tự tạo lại khi dùng |
| Mật khẩu | Không đổi (BCrypt, không phụ thuộc khóa này) |
| Hash trong `safety_events`, `deletion_requests` của tài khoản đã xóa | Giữ nguyên vì không còn mã người dùng để tính lại |

**Giới hạn:** bản sao database chụp trước khi đổi vẫn mở được bằng khóa cũ. Ai có cả bản sao đó lẫn khóa cũ thì vẫn đọc được những giá trị chưa sửa kể từ lúc chụp, kể cả trong database mới. Hãy xóa bản sao cũ khi không còn cần.

## Các bước

1. **Dừng mọi backend và worker** đang dùng database này, trên mọi máy. Backend còn chạy bằng khóa cũ sẽ không tìm thấy tài khoản và có thể ghi thêm dữ liệu bằng khóa cũ.
2. **Sao lưu database**, rồi thử phục hồi bản sao vào một database Docker và chạy các bước 4–7 trên đó trước.
3. Tạo hai khóa khác nhau, mỗi khóa chạy `openssl rand -base64 32` một lần. Cất một bản trong trình quản lý mật khẩu: **mất khóa là mất dữ liệu**. Đặt vào môi trường hoặc `backend/.env`, và giữ nguyên các biến `MYLOG_IDENTITY_*` hiện có vì công cụ cần khóa cũ:

   ```dotenv
   MYLOG_ROTATION_NEW_KEY_VERSION=v2
   MYLOG_ROTATION_NEW_MASTER_KEY=<khóa thứ nhất>
   MYLOG_ROTATION_NEW_LOOKUP_KEY=<khóa thứ hai>
   ```

4. **Chạy thử** từ thư mục `backend`. Giao dịch ở chế độ chỉ đọc nên không ghi được gì. Kiểm tra dòng `Database:` đúng nơi cần đổi:

   ```powershell
   .\mvnw.cmd -q spring-boot:run "-Dspring-boot.run.main-class=com.mylog.platform.crypto.KeyRotationTool"
   ```

5. **Chạy thật** khi bước 4 báo `DRY RUN`:

   ```powershell
   .\mvnw.cmd -q spring-boot:run "-Dspring-boot.run.main-class=com.mylog.platform.crypto.KeyRotationTool" "-Dspring-boot.run.arguments=--apply"
   ```

6. Khi thấy `DONE`, chuyển ba giá trị mới sang `MYLOG_IDENTITY_KEY_VERSION`, `MYLOG_IDENTITY_MASTER_KEY`, `MYLOG_IDENTITY_LOOKUP_KEY` và xóa các biến `MYLOG_ROTATION_*`. Không đưa khóa cũ vào `MYLOG_IDENTITY_PREVIOUS_KEYS`.
7. Khởi động backend, đăng nhập, mở vài bài cũ và tìm theo thẻ. Nếu sai, dừng backend, phục hồi bản sao lưu và đặt lại khóa cũ.

## Khi công cụ dừng

Mọi thay đổi nằm trong một giao dịch. Trước khi lưu, công cụ đọc lại và giải mã toàn bộ bằng khóa mới; sai một giá trị là hủy hết.

| Thông báo | Ý nghĩa |
|---|---|
| `A value does not match the configured keys: <cột>` | Khóa hiện tại không đúng, hoặc database đã được đổi khóa rồi. Không có gì bị đổi |
| `Columns unknown to the key rotation: [...]` | Có cột nhị phân mới mà công cụ chưa biết. Thêm vào danh sách trong `KeyRotation.java`. Không có gì bị đổi |
| `canceling statement due to lock timeout` | Còn tiến trình đang giữ database. Dừng backend rồi chạy lại. Không có gì bị đổi |
| `Connection lost while saving` | Mất mạng đúng lúc lưu nên chưa biết kết quả. Chạy thử lại bằng khóa cũ: chạy được nghĩa là chưa đổi gì; báo không khớp khóa nghĩa là đã đổi xong |

## Khi thêm cột mã hóa hoặc hash mới

Thêm cột vào danh sách trong `KeyRotation.java`. `KeyRotationIntegrationTest` hỏng khi migration thêm cột `BYTEA` mà công cụ chưa biết.
