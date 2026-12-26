# UC-23 — Xóa tài khoản

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** thiết kế ngày 2026-11-25, đã xác nhận ngày 2026-12-26. Backend, web và mobile đã làm theo spec này.

- **Feature:** [Xuất dữ liệu, bắt đầu lại và xóa tài khoản](README.md)
- **Catalog:** UC-23 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

- Người dùng đã đăng nhập, tài khoản `ACTIVE` (tạo yêu cầu).
- Người dùng có tài khoản đang chờ xóa (hủy bằng cách đăng nhập lại).
- Worker hệ thống (thực hiện xóa).

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** chức năng đang bật (`mylog.deletion.enabled=true`); đã đăng nhập; xác nhận lại danh tính; chưa có yêu cầu xóa đang hoạt động.
- **Hậu điều kiện:**
  - Ngay khi yêu cầu: tài khoản `DELETION_PENDING`, mọi phiên bị thu hồi, người dùng nhận email xác nhận kèm ngày sẽ xóa.
  - Sau 7 ngày nếu không đăng nhập lại: ảnh bị xóa khỏi kho lưu trữ, mọi dữ liệu của người dùng trong DB bị xóa, người dùng nhận email "đã xóa xong".
  - Nếu đăng nhập lại trong 7 ngày: yêu cầu bị hủy, tài khoản `ACTIVE`, người dùng vào app bình thường và thấy thông báo đã hủy.

## 3. Luồng chính

### Yêu cầu xóa

1. Người dùng mở "Xóa tài khoản" trong cài đặt, đánh dấu đã hiểu, gõ cụm từ xác nhận và xác nhận danh tính:
   - tài khoản có mật khẩu: nhập mật khẩu (tối đa 5 lần sai / 15 phút);
   - tài khoản chỉ Google: phiên hiện tại phải được tạo trong vòng 10 phút.
2. `POST /account-deletion-requests` → `202`, `status = GRACE_PERIOD`, `scheduledFor = requestedAt + 7 ngày`.
3. Backend chuyển tài khoản sang `DELETION_PENDING`, thu hồi mọi phiên (lý do `ACCOUNT_DELETION`) và gửi email xác nhận, ghi ngày giờ xóa theo múi giờ của người dùng.
4. Client đăng xuất, dọn dữ liệu của người dùng trên máy và hiện: tài khoản sẽ bị xóa vào ngày `scheduledFor`; đăng nhập lại trước ngày đó để hủy.

### Hủy bằng cách đăng nhập lại

5. Trong thời gian chờ, người dùng đăng nhập bằng mật khẩu hoặc Google như bình thường.
6. Nếu tài khoản `DELETION_PENDING` và yêu cầu còn ở `GRACE_PERIOD` với `scheduledFor` chưa tới: backend hủy yêu cầu (`CANCELLED`), chuyển tài khoản về `ACTIVE`, ghi audit `ACCOUNT_DELETION_CANCELLED`, cấp phiên như đăng nhập thường và trả thêm `deletionCancelled: true`.
7. Client hiện thông báo "Yêu cầu xóa tài khoản đã được hủy".

### Worker xóa

8. Hết 7 ngày, worker nhận yêu cầu (`FOR UPDATE SKIP LOCKED`, lease 5 phút), chuyển `PROCESSING`.
9. Xóa ảnh đại diện, đọc và giải mã email để gửi thư sau cùng (không đọc được thì bỏ qua thư, vẫn xóa). Sau đó, trong **một** transaction:
   1. đưa mọi ảnh của người dùng vào hàng đợi xóa file (`asset_deletion_queue`, xem [README](README.md) mục 5);
   2. purge DB: outbox của bài nhật ký, bản ghi chi phí AI, sự kiện safety, audit do chính người dùng thực hiện, dòng `users` và mọi bảng `ON DELETE CASCADE`;
   3. đánh dấu yêu cầu `COMPLETED`, set `user_id = NULL`.
10. Sau commit, gửi email "đã xóa xong" tới địa chỉ đã đọc ở bước 9. Email không có nội dung nhật ký.
11. Job hàng đợi xóa file trên Cloudinary/local và thử lại cho tới khi thành công.

## 4. Luồng phụ và ngoại lệ

- Chức năng **bật mặc định**; khi tắt (`mylog.deletion.enabled=false`, biến `MYLOG_DELETION_ENABLED`): endpoint trả `404`, worker không chạy, client ẩn thẻ. Yêu cầu tạo trước khi tắt vẫn hủy được bằng đăng nhập.
- Sai mật khẩu: `403 PASSWORD_INCORRECT`; quá 5 lần sai: `429`. Tài khoản Google chưa đăng nhập lại trong 10 phút: `403 RECENT_LOGIN_REQUIRED`.
- Admin cuối cùng còn hoạt động không tự xóa được tài khoản: `409 LAST_ADMIN`, cần có một admin khác trước. Chỉ tính admin `ACTIVE`; hai admin cuối cùng gửi yêu cầu cùng lúc thì chỉ một người được nhận.
- Đã có yêu cầu đang hoạt động: `409`.
- Đăng nhập khi yêu cầu đã `PROCESSING`/`FAILED` hoặc đã quá `scheduledFor`: `401` như tài khoản không hoạt động; không hủy được nữa.
- Worker lỗi DB: rollback, yêu cầu `FAILED`, retry với backoff 60 giây × 2^lần thử (tối đa 24 giờ). Từ lần thử thứ 10 vẫn lỗi: `lastErrorCode = DELETION_STUCK`, vẫn thử lại mỗi ngày. Màn hình vận hành ([UC-25](../14-admin/UC-25-operations-failed-jobs.md)) báo kẹt từ 5 lần.
- Gửi email lỗi: không chặn việc xóa; chỉ ghi log (không ghi địa chỉ email).
- Xóa file lỗi: không ảnh hưởng yêu cầu xóa; hàng đợi tự thử lại.

## 5. Business rule

- Thời gian chờ 7 ngày; mỗi người dùng tối đa một yêu cầu `GRACE_PERIOD`/`PROCESSING`/`FAILED`.
- Audit: xóa audit có `actor_user_id` = người dùng và `actor_type = USER`. **Giữ** audit do admin hoặc hệ thống thực hiện trên tài khoản (ví dụ `USER_SUSPENDED`); `target_id` còn lại chỉ là một UUID không còn trỏ tới ai.
- Dòng `deletion_requests` giữ lại với `user_id = NULL` và `subject_hash`, xóa sau 365 ngày.
- Không có cache nào cần xóa: backend không dùng Redis cho dữ liệu người dùng.
- Dữ liệu đã gửi provider AI: không có API xóa trong code. Provider chỉ được duyệt khi không lưu dữ liệu (zero retention) hoặc có cơ chế xóa (xem [05-ai-analysis](../05-ai-analysis.md)).
- Không có endpoint xem hay hủy yêu cầu: hủy bằng cách đăng nhập.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| POST | `/api/v1/account-deletion-requests` | bearer, `{password?}` | `202 {id, status, requestedAt, scheduledFor, completedAt}` | 401, 403, 404 khi tắt, 409, 429 |
| POST | `/api/v1/auth/login`, `/api/v1/auth/google` | như [UC-02](../01-identity-auth/UC-02-login-logout.md) | thêm `deletionCancelled: boolean` | như UC-02 |
| GET | `/api/v1/me` | bearer | thêm `accountDeletionEnabled: boolean` | như [UC-04](../02-profile-consent/UC-04-onboarding-profile.md) |

## 7. Giao diện web và mobile

- **Web:** thẻ "Xóa tài khoản" trong tab "Dữ liệu" của cài đặt, theo mẫu `StartOverCard.tsx` (đánh dấu đã hiểu, gõ cụm từ, mật khẩu hoặc yêu cầu đăng nhập lại với Google). Chỉ hiện khi backend bật chức năng. Sau khi gửi: đăng xuất, về trang đăng nhập và hiện ngày xóa ở đó. Sau khi đăng nhập với `deletionCancelled: true`: hiện thông báo đã hủy.
- **Mobile:** cùng luồng trong Cài đặt (`src/features/user/delete-account-card.tsx`), chỉ hiện khi backend bật chức năng. Gửi xong thì xóa phiên và bản nháp trên máy; màn đăng nhập báo ngày xóa theo giờ của máy (giữ trong bộ nhớ, mở lại app thì mất). Hủy bằng đăng nhập thì hiện hộp thông báo. Làm cho Android trước.

## 8. Tiêu chí chấp nhận

- [x] Yêu cầu xóa đổi trạng thái tài khoản và thu hồi phiên; worker purge dữ liệu (`M7IntegrationTest`).
- [x] Cờ tắt → endpoint `404`, worker không chạy (`AccountDeletionAvatarTest`).
- [x] HTTP: sai mật khẩu `403`, quá số lần `429`, Google chưa đăng nhập lại `403`, đã có yêu cầu `409` (`AccountDeletionFlowIntegrationTest`, cả các mục dưới).
- [x] Đăng nhập lại (mật khẩu và Google) trong thời gian chờ hủy yêu cầu và trả `deletionCancelled: true`; sau `scheduledFor` thì không hủy được.
- [x] Admin cuối cùng không tự xóa được tài khoản.
- [x] Audit của admin trên tài khoản còn lại sau khi xóa; audit của người dùng bị xóa.
- [x] Ảnh được đưa vào hàng đợi trong cùng transaction; lỗi kho lưu trữ không làm mất việc xóa file (`AssetDeletionQueueIntegrationTest`).
- [x] Email xác nhận và email hoàn tất được gửi; lỗi gửi không chặn việc xóa.
- [x] Web: Playwright cho yêu cầu xóa và thông báo hủy (`tests/account-deletion.spec.ts`).
- [x] Mobile: yêu cầu xóa và thông báo hủy (chạy tay trên Expo web 360 px với backend và database Docker, 2026-12-26; `tests/deletion-notice.test.mjs`).
- [ ] Mobile: thử trên điện thoại Android và với tài khoản Google (cần APK).
- [ ] Kiểm tra với Cloudinary thật trên staging.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `AccountDeletionFlowIntegrationTest`, `M7IntegrationTest`, `AccountDeletionAvatarTest` (2026-12-26). Chưa thử với Google và Cloudinary thật |
| Web | đã kiểm chứng | Chạy thật với backend và database Docker (2026-12-26). Chưa thử tay với tài khoản Google |
| Mobile | đang làm | Có đủ luồng; chưa thử trên điện thoại Android và với tài khoản Google |

## 10. Câu hỏi mở

Không còn.
