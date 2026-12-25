# UC-32 — Xác minh hai lớp (MFA) cho quản trị viên

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** đã xác nhận ngày 2026-12-24; đã có code (mục 9).

- **Feature:** [Quản trị](README.md)
- **Liên quan:** [01-identity-auth](../01-identity-auth/README.md), [`M8_THREAT_MODEL.md`](../../backend/docs/M8_THREAT_MODEL.md) (MFA cho admin là điều kiện phát hành)

Vai trò `ADMIN` có mọi quyền quản trị. Chỉ mật khẩu hoặc tài khoản Google thì chưa đủ để bảo vệ các quyền đó. UC này thêm một mã từ điện thoại trước khi vào `/admin`.

## 1. Tác nhân

Người có vai trò `ADMIN`. Người dùng thường không bị ảnh hưởng.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập; có ứng dụng tạo mã theo chuẩn TOTP trên điện thoại (Google Authenticator, Microsoft Authenticator, Aegis...).
- **Hậu điều kiện:** phiên hiện tại dùng được quyền quản trị trong 12 giờ. Các phiên khác của cùng tài khoản không được mở theo.

## 3. Luồng chính

### 3.1 Bật lần đầu

1. Admin mở `/admin`. Trang báo cần thiết lập xác minh hai lớp và chưa gọi API quản trị nào.
2. Admin xác nhận danh tính: nhập lại mật khẩu; tài khoản chỉ có Google phải đăng nhập trong 10 phút gần nhất (như [UC-23](../12-export-deletion/UC-23-delete-account.md)).
3. Trang hiện mã QR và khóa dạng chữ để thêm vào ứng dụng.
4. Admin nhập mã 6 số từ ứng dụng. Đúng thì MFA được bật và phiên này được mở luôn.
5. Trang hiện 10 mã khôi phục **một lần duy nhất**. Admin phải xác nhận đã lưu mới đi tiếp.

### 3.2 Những lần sau

1. Admin đăng nhập và viết nhật ký như bình thường, không phải nhập mã.
2. Khi mở `/admin`, trang hỏi mã 6 số. Đúng thì vào được trong 12 giờ, hoặc đến khi đăng xuất.

### 3.3 Đổi điện thoại hoặc tạo lại mã khôi phục

Làm trong `/admin` khi phiên đã được mở, và phải nhập thêm một mã mới. Khóa cũ chỉ mất hiệu lực khi khóa mới đã được xác nhận bằng một mã đúng.

## 4. Luồng phụ và ngoại lệ

- **Mất điện thoại:** nhập một mã khôi phục thay cho mã 6 số. Mỗi mã dùng một lần. Trang hiện số mã còn lại.
- **Mất cả điện thoại lẫn mã khôi phục:** người có quyền vào database xóa dòng MFA của tài khoản, sau đó admin thiết lập lại. Không có đường khôi phục qua email hay API.
- **Mã sai, hết hạn hoặc đã dùng:** cùng một lỗi `400 MFA_CODE_INVALID`.
- **Sai 5 lần trong 15 phút:** `429` cho đến hết cửa sổ. Chỉ chặn việc mở quyền quản trị, không khóa tài khoản và không ảnh hưởng tới phần nhật ký.
- **Hết 12 giờ khi đang mở trang:** API quản trị trả `403`; trang đọc lại `GET /me` và hỏi mã, giữ nguyên trang đang đứng.
- **Bị gỡ vai trò `ADMIN`:** mất quyền ngay như hiện nay; khóa MFA được giữ và không có tác dụng.

## 5. Business rule

- **Điểm chặn nằm ở backend:** khi MFA bắt buộc mà phiên chưa được mở, backend không cấp quyền nào từ vai trò `ADMIN` cho request. Vì vậy mọi endpoint quản trị, kể cả endpoint thêm sau này, trả `403` mà không cần sửa từng chỗ.
- Trạng thái đã mở gắn với **phiên đăng nhập** (`auth_sessions`). Làm mới token giữ nguyên trạng thái này và không kéo dài 12 giờ.
- Áp dụng như nhau cho đăng nhập bằng mật khẩu và Google.
- **Mã TOTP:** RFC 6238, 6 số, chu kỳ 30 giây, chấp nhận lệch một chu kỳ mỗi phía. Mã đã dùng không dùng lại được.
- **Khóa bí mật:** ngẫu nhiên 160 bit, lưu dạng mã hóa bằng `SensitiveDataCipher`. Không trả lại sau khi đã bật, không ghi log, không có trong bản xuất dữ liệu.
- **Mã khôi phục:** ngẫu nhiên, chỉ lưu hash. Tạo bộ mới thì bộ cũ hết hiệu lực.
- **Mã QR vẽ ngay trong trình duyệt.** Không gửi khóa tới dịch vụ tạo QR nào.
- **Cấu hình:** `MYLOG_ADMIN_MFA_REQUIRED`. Staging và production bắt buộc bật, tắt thì backend từ chối khởi động. Local và test mặc định tắt.
- **Audit:** `ADMIN_MFA_ENABLED`, `ADMIN_MFA_VERIFIED`, `ADMIN_MFA_RECOVERY_USED`, `ADMIN_MFA_RECOVERY_REGENERATED`, `ADMIN_MFA_RESET`, `ADMIN_MFA_LOCKED`. Không ghi mã hay khóa.
- **Email báo cho chủ tài khoản** khi MFA được bật, đổi khóa, hoặc dùng mã khôi phục.
- **Rủi ro còn lại:** ai có mật khẩu và vào trước khi admin bật MFA thì có thể tự gắn điện thoại của họ. Vì vậy phải bật MFA ngay sau khi được cấp vai trò; email báo giúp phát hiện. TOTP cũng không chống được trang giả mạo lừa lấy mã trong lúc đang gõ.

**Ngoài phạm vi:** MFA cho người dùng thường; khóa bảo mật hoặc passkey; mã qua SMS; hỏi mã lại cho từng thao tác quản trị; giao diện mobile.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| POST | `/api/v1/me/admin-mfa/setup` | `{password?, code?}` | `200 {secret, otpauthUri}` | 400, 401, 403, 429 |
| POST | `/api/v1/me/admin-mfa/setup:confirm` | `{code}` | `200 {recoveryCodes}` | 400, 401, 403, 409, 429 |
| POST | `/api/v1/me/admin-mfa:verify` | đúng một trong `{code}` / `{recoveryCode}` | `200 {verifiedUntil, recoveryCodesLeft}` | 400, 401, 403, 409, 429 |
| POST | `/api/v1/me/admin-mfa/recovery-codes:regenerate` | `{code}` | `200 {recoveryCodes}` | 400, 401, 403, 409, 429 |

- Tài khoản không có vai trò `ADMIN`: `403`. Chưa bật MFA mà gọi `:verify` hoặc `:regenerate`: `409`.
- `setup` khi MFA đã bật cần phiên đã mở và `code` hợp lệ, thay cho `password`.
- Khóa mới tạo hết hạn sau 10 phút nếu chưa xác nhận.
- `GET /me` thêm `adminMfa`: `NOT_APPLICABLE`, `SETUP_REQUIRED`, `CODE_REQUIRED`, `VERIFIED`, và `adminMfaVerifiedUntil` (chỉ có khi `VERIFIED`) để web biết lúc cần hỏi mã lại. `isAdmin` vẫn theo vai trò, để menu còn hiện liên kết `/admin`; `adminPermissions` rỗng cho đến khi phiên được mở.

**Dữ liệu** (migration `V33`)

- Bảng `admin_mfa`: `user_id` (khóa chính, xóa theo tài khoản), khóa đã mã hóa, khóa đang chờ xác nhận và hạn của nó, `enabled_at`, chu kỳ mã dùng gần nhất.
- Bảng `admin_mfa_recovery_codes`: `user_id`, hash, `used_at`.
- `auth_sessions.mfa_verified_at`.

## 7. Giao diện web và mobile

- **Web:** `/admin` hiện màn thiết lập hoặc màn nhập mã thay cho nội dung, theo `adminMfa`. Ô mã hỗ trợ dán và tự điền (`autocomplete="one-time-code"`). Trang `/admin/security` (Bảo mật) để đổi điện thoại và tạo lại mã khôi phục; chỉ hiện khi MFA đang bật.
- **Hết hạn khi đang mở trang:** màn nhập mã che trang đang mở; chữ đang gõ dở và hộp thoại đang mở vẫn còn sau khi nhập mã.
- **Mobile:** không đổi; mobile không có trang quản trị.

## 8. Tiêu chí chấp nhận

- [x] Phiên chưa mở nhận `403` ở mọi endpoint `/api/v1/admin/**`, kể cả khi đăng nhập bằng Google; phần nhật ký vẫn dùng được.
- [x] Mở một phiên không mở phiên khác; làm mới token không kéo dài 12 giờ; quá 12 giờ thì bị hỏi lại.
- [x] Mã sai, quá hạn, dùng lại đều bị từ chối; sai 5 lần thì `429`; hai request cùng một mã chỉ một được chấp nhận.
- [x] Mã khôi phục dùng một lần; tạo bộ mới làm bộ cũ hết hiệu lực.
- [x] Đổi điện thoại thất bại giữa chừng thì khóa cũ vẫn dùng được.
- [x] Khóa và mã không có trong log, audit, bản xuất dữ liệu, hay response nào sau khi bật.
- [x] Staging và production không khởi động khi tắt MFA.
- [x] Web: thiết lập, nhập mã, mã khôi phục, hết hạn giữa chừng (Playwright); không cuộn ngang trên điện thoại.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `AdminMfaService`, `AdminMfaController`, `V33` (đã áp dụng lên database đang cấu hình ngày 2026-12-25); `AdminMfaIntegrationTest`, `TotpTest` |
| Web | đã kiểm chứng | `admin-console.spec.ts` (Playwright, API mock); QR vẽ bằng `qrcode.react`. Thiết lập lần đầu đã thử tay với điện thoại và backend thật ngày 2026-12-25; các luồng khác chưa thử tay |
| Mobile | không áp dụng | |

## 10. Câu hỏi mở

Không còn câu hỏi mở.

Đã trả lời (2026-12-24):

- ~~Lấy mã từ đâu?~~ Ứng dụng trên điện thoại. Mã qua email không thêm lớp bảo vệ thật, vì ai vào được email thì cũng đặt lại được mật khẩu.
- ~~Bao lâu hỏi mã một lần?~~ 12 giờ cho mỗi phiên, chỉ hỏi khi mở `/admin`.
- ~~Mất cả điện thoại lẫn mã khôi phục thì sao?~~ Chỉ gỡ được trong database.
- ~~Máy local có bắt buộc không?~~ Không; staging và production luôn bắt buộc.
