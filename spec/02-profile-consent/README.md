# 02 — Hồ sơ và đồng ý xử lý dữ liệu

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **chờ xác nhận**.

Thiết lập ban đầu (onboarding), hồ sơ cá nhân và các lựa chọn đồng ý (consent) cho việc xử lý dữ liệu.

- **Module backend:** `com.mylog.user`
- **API gốc:** `/api/v1/me`, `/api/v1/me/consents`
- **Web:** [`features/onboarding`](../../front-end/my-app-web/features/onboarding), [`features/user`](../../front-end/my-app-web/features/user), [`app/api/me`](../../front-end/my-app-web/app/api/me)
- **Mobile:** [`src/features/user`](../../front-end/my-app-mobile/src/features/user), [`src/app/(onboarding)`](<../../front-end/my-app-mobile/src/app/(onboarding)>)
- **Migration:** `V3` (trong [`db/migration`](../../backend/src/main/resources/db/migration))
- **Tài liệu bổ trợ:** —

## 1. Mục tiêu và phạm vi

Cho người dùng đặt cách được gọi, mục tiêu khi dùng mylog, múi giờ, ngôn ngữ, và quyết định rõ ràng dữ liệu của mình được xử lý thế nào.

- **Trong phạm vi:** đọc/sửa hồ sơ, tải lên/thay/xóa ảnh đại diện, hoàn tất onboarding, đọc và thay đổi consent. Ảnh đại diện được bổ sung theo yêu cầu người phụ trách ngày 2026-12-06.
- **Ngoài phạm vi:** đổi email, tự lấy ảnh từ Google. Phiên và đổi mật khẩu thuộc [01-identity-auth](../01-identity-auth/README.md). "Bắt đầu lại" (`POST /me/data:reset`, đưa hồ sơ về mặc định) và xóa tài khoản thuộc [12-export-deletion](../12-export-deletion/README.md).

## 2. Use case

- [UC-04 — Hoàn thành thiết lập ban đầu và sửa hồ sơ](UC-04-onboarding-profile.md)
- [UC-05 — Chọn hoặc rút lại sự đồng ý xử lý dữ liệu](UC-05-data-consent.md)

## 3. Business rule và phân quyền chung

- Mọi endpoint `/me*` cần bearer token và chỉ thao tác trên hồ sơ của user hiện tại.
- Hồ sơ có `version`; sửa hồ sơ và hoàn tất onboarding bắt buộc header `If-Match: "<version>"`. Sai version → `409 conflict` "Hồ sơ đã được cập nhật ở nơi khác."
- `displayName`, `penName`, `onboardingGoals`, `mascot`, `theme` được **mã hóa** chung trong một payload (`user_profiles.profile`); `timezone`, `locale` lưu rõ để dùng tính ngày.
- Hồ sơ mặc định được tạo khi tài khoản được tạo (xác minh email ở UC-01 hoặc lần đầu đăng nhập Google), cùng với consent ban đầu (`UserProfileService.java:30-40`).
- `ProfileResponse` có thêm:
  - `adminPermissions`: các quyền quản trị user đang có (vai trò còn hiệu lực), sắp theo bảng chữ cái; rỗng với người dùng thường. Danh sách quyền và ý nghĩa xem [14-admin](../14-admin/README.md#3-business-rule-và-phân-quyền).
  - `isAdmin`: `true` khi `adminPermissions` có ít nhất một quyền mở được một phần của trang `/admin` (xem [14-admin](../14-admin/README.md#3-business-rule-và-phân-quyền)). Giữ để tương thích; client mới dùng `adminPermissions`.
  - `canChangePassword` (tài khoản có mật khẩu), `email` (đã giải mã, chỉ trả cho chính chủ), `accountDeletionEnabled` (chức năng [xóa tài khoản](../12-export-deletion/UC-23-delete-account.md) đang bật).
- `adminPermissions` và `isAdmin` chỉ để client quyết định hiển thị; backend vẫn kiểm quyền ở từng endpoint.

## 4. API contract

| Method | Path | Request | Response | Lỗi chính |
|---|---|---|---|---|
| GET | `/me` | — | `200` ProfileResponse, header `ETag` | 401, 404 |
| PATCH | `/me` | `If-Match`; `displayName?`, `penName?`, `onboardingGoals?`, `timezone?`, `locale?`, `mascot?`, `theme?` | `200` ProfileResponse, `ETag` mới | 400, 409 |
| PUT | `/me/avatar` | `If-Match`; multipart `file` JPEG/PNG ≤ 5 MB, ≤ 25 megapixel | `200` ProfileResponse, `ETag` mới, `Cache-Control: no-store` | 400, 401, 409, 429, 503 |
| DELETE | `/me/avatar` | `If-Match` | `200` ProfileResponse (`avatarUrl=null`), `ETag` mới | 401, 409, 429 |
| POST | `/me/onboarding:complete` | `If-Match` | `200` ProfileResponse | 400, 409 |
| GET | `/me/consents` | — | `200 [{type, documentVersion, granted, decidedAt}]` | 401 |
| PUT | `/me/consents/{type}` | `documentVersion`, `granted` | `204` | 400 |

ProfileResponse: `{userId, displayName, penName, onboardingGoals[], timezone, locale, onboardingCompletedAt, version, isAdmin, adminPermissions[], canChangePassword, mascot, email, avatarUrl, plan, planExpiresAt, adminMfa, adminMfaVerifiedUntil, theme, accountDeletionEnabled}`. `adminMfa` cho biết phiên này đã được dùng quyền quản trị chưa; khi chưa, `adminPermissions` rỗng ([UC-32](../14-admin/UC-32-admin-mfa.md)). `plan` là gói đang hiệu lực (`FREE`/`PRO`); `planExpiresAt` chỉ có khi đang Pro có thời hạn, còn lại `null`. Gói do quản trị cấp và hiện chỉ là nhãn, xem [UC-30](../14-admin/UC-30-account-plan.md). `avatarUrl` là `null` hoặc URL Cloudinary có chữ ký cho ảnh `authenticated`, chỉ cấp trong hồ sơ của chính chủ. Trong chuyển tiếp, hồ sơ cũ có thể còn trả JPEG data URL. Không log/commit URL có chữ ký. Đường dẫn tính từ `/api/v1`.

Ảnh đại diện: backend giải mã JPEG/PNG thật, chỉnh hướng JPEG, cắt vuông ở giữa và thu nhỏ 256×256, nền trắng nếu ảnh trong suốt, mã hóa lại JPEG không metadata (tối đa 128 KB). Không nhận SVG/GIF/WebP, URL ngoài hay data URL từ client. Theo yêu cầu đổi storage ngày 2026-12-06, ảnh mới lưu trên Cloudinary `authenticated`; payload hồ sơ mã hóa chỉ giữ `avatarAssetId`, không giữ base64/URL có chữ ký của ảnh mới. V24 thêm bảng `profile_avatar_assets` quản lý upload và cleanup (RLS, thu hồi quyền Data API). Tải/thay/xóa cần version hiện tại và dùng quota DB chung 10 yêu cầu/giờ/user. Thiếu/sai tệp hoặc Cloudinary lỗi không thay ảnh cũ; version cũ trả `409`. Sửa trường hồ sơ khác phải giữ ảnh. Export hồ sơ trả URL ảnh có chữ ký tại lúc xuất, không nhúng bytes ảnh Cloudinary. Bắt đầu lại giữ ảnh như hồ sơ hiện đang được giữ (yêu cầu reset hồ sơ của UC-29 vẫn là phần chưa triển khai).

Upload đăng ký mã ảnh và public ID ngẫu nhiên trong DB trước lời gọi Cloudinary, rồi gọi provider ngoài transaction. Transaction cuối kiểm tra lại version, kích hoạt ảnh mới và đưa ảnh cũ vào cleanup; xung đột thì ảnh mới bị đưa vào cleanup, ảnh đang dùng giữ nguyên. Worker claim bằng lease/`SKIP LOCKED`, retry khi xóa lỗi, coi `not found` là đã xóa. Upload chưa hoàn tất được giữ ít nhất một giờ trước khi dọn, tránh race với request chậm. Xóa tài khoản dọn avatar trước khi purge user; dòng metadata còn sót khi user bị xóa vẫn được worker dọn nhờ FK `ON DELETE SET NULL`.

Ảnh base64 cũ được đọc tương thích; worker duyệt hồ sơ theo trang để chuyển sang Cloudinary khi bật provider và chạy chế độ worker/all, có kiểm tra version, không ghi đè thay đổi đồng thời. Cloudinary chưa cấu hình thì upload mới trả `503`; xóa avatar vẫn bỏ tham chiếu và xếp hàng cleanup, không xóa nhầm ảnh đang dùng. Không có fallback lưu ảnh mới vào DB/local.

UI web/mobile có xem ảnh hiện tại, chọn ảnh, xem trước/xác nhận lưu và xóa về ảnh mặc định; báo lỗi định dạng/kích thước/mạng/version mà không mất ảnh cũ. Hủy chọn không gửi request. Không tự lấy ảnh Google và không cần consent AI. Không log ảnh, base64 hoặc request/response hồ sơ.

## 5. Dữ liệu

| Bảng | Vai trò | Migration |
|---|---|---|
| `profile_avatar_assets` | Vòng đời Cloudinary: owner, public ID ngẫu nhiên, upload/active/cleanup, attempts và lease; RLS/grant theo ADR-0008 | V24 |
| `user_profiles` | Một dòng/user: payload mã hóa, `timezone`, `locale`, `onboarding_completed_at`, `version` | V3 |
| `user_consents` | Lịch sử quyết định consent (chỉ thêm, không sửa): `type`, `document_version`, `granted`, `source` (`ONBOARDING`/`SETTINGS`), thời điểm | V3 |

## 6. Safety, quyền riêng tư và consent

- Consent được kiểm tra **tại thời điểm xử lý**, không chỉ lúc bật (xem UC-05).
- Rút `AI_PROCESSING` không xóa dữ liệu đã phân tích trước đó; chỉ chặn xử lý mới.

## 7. Trạng thái triển khai

**Sửa lỗi khởi động 2026-12-07:** Database đã áp dụng V23 `asset_deletion_queue` từ nhánh data-rights (commit `28bb1154`), trong khi nhánh avatar cấp trùng V23. Khôi phục nguyên bản migration đã áp dụng (checksum `57744585`), chuyển migration avatar chưa áp dụng sang V24 (checksum `869174887`), không repair hoặc sửa lịch sử. Flyway xác thực 24 migration và áp dụng V24 thành công; Hibernate validate và backend khởi động thành công; liveness/readiness trả HTTP 200 UP. Đã kiểm tra constraint/index/RLS và không có grant PUBLIC/anon/authenticated của bảng avatar. Chưa kiểm chứng lại luồng upload/cleanup Cloudinary. Schema hàng đợi xóa file được khôi phục, chưa tích hợp worker/use case data-rights của nhánh khác. Các ghi nhận ngày 2026-12-06 bên dưới giữ nguyên phạm vi kiểm chứng lịch sử.

**Ảnh đại diện Cloudinary (2026-12-06):** đã triển khai ADR-0011 và V24 trong source. 44 test backend đã qua (xử lý ảnh, mã hóa/tham chiếu, lifecycle, lỗi upload/commit, cleanup/retry, account deletion, HTTP/security, kiến trúc và regression Google/companion). 4 test PostgreSQL/Testcontainers bị bỏ qua vì Docker không hoạt động; chưa kiểm chứng V24/query/constraint/lease trên DB thật và chưa áp dụng migration vào DB online trong phiên này.

Đã test Cloudinary thật bằng ảnh synthetic: upload `authenticated`, tải URL có chữ ký thành công, URL không ký bị chặn, xóa và xóa lặp lại thành công; ảnh thử đã được dọn. Không dùng ảnh/tài khoản người dùng thật. Web qua 6 Playwright case API giả lập với ảnh URL từ xa trên desktop/khổ điện thoại (hiển thị ảnh, hủy/lưu/tải lại/xóa, file không hợp lệ, xung đột). TypeScript/lint cả web/mobile đạt. Mobile dùng cùng trường URL; export/UI Expo web đã kiểm tra ở bản trước, chưa chạy lại native Android/iOS cho đổi storage này. Các trạng thái trong bảng dưới đây là phần hồ sơ/consent có trước thay đổi avatar.

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `IdentityFlowIntegrationTest` gọi `/me`, `/me/consents`, `onboarding:complete` |
| Web | xong | Onboarding wizard, cài đặt hồ sơ, bảng consent |
| Mobile | xong | Onboarding, hồ sơ, consent; kiểm chứng bằng smoke API và Playwright trên Expo web, chưa chạy thiết bị thật |

**Thay đổi 2026-12-02:** thêm `adminPermissions` và đổi cách tính `isAdmin` (trước đây: vai trò `SYSTEM_ADMIN`, `SAFETY_ADMIN`, `SUPPORT_AGENT` hoặc quyền `admin:dashboard`, viết cứng trong controller).
- Backend: đã kiểm chứng. Logic ở `user/application/AdminAccess`; `AdminAccessTest` và `IdentityFlowIntegrationTest` (đăng nhập thật, gán `ADMIN`) đều qua. Từ 2026-12-24 chỉ còn một vai trò quản trị `ADMIN` ([14-admin](../14-admin/README.md)).
- Web: `Profile.adminPermissions`, dùng ở `/admin` (xem [14-admin](../14-admin/README.md)).
- Mobile: không áp dụng (không dùng các trường này).

**Thay đổi 2026-12-20:** thêm `plan`, `planExpiresAt` vào ProfileResponse cho gói tài khoản ([UC-30](../14-admin/UC-30-account-plan.md)). Web hiện thẻ gói trong Cài đặt → Hồ sơ, mobile trên màn hình Tài khoản và dữ liệu. Đang làm, xem trạng thái ở UC-30.

## 8. Câu hỏi mở

1. Consent `ANALYTICS` và `MODEL_TRAINING` được thu thập nhưng **chưa có code nào đọc** chúng. Giữ lại hay ẩn khỏi giao diện cho đến khi có tính năng?
2. Consent `THINKING_PATTERNS` không được tạo lúc đăng ký và không có trong onboarding (web lẫn mobile); chỉ bật được trong cài đặt web. Có cần đưa vào onboarding không?
3. Consent tùy chọn mặc định ghi phiên bản cứng `"v1"` (`UserProfileService.java:39`). Ai quản lý phiên bản tài liệu consent?
