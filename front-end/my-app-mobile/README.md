# MyLog mobile

Tổng quan có kệ sách tuần, số liệu 7/30/90 ngày (`range` trong tham số route), nhịp 30 ngày và các bài gần đây. Chạm sách mở `/report/[id]` (đọc, sang kỳ khác, CSV/PDF, tạo lại); nhìn lại tháng ở `/monthly`. Góc thấu hiểu có note ghim "AI nhận định về bạn" (gỡ được, có hoàn tác), thói quen tuần này và cả tháng, mục tiêu. Client đọc `/reports/availability` trước khi tạo/poll, ngừng hỏi lại khi rời màn hoặc sau 2 phút; khi chức năng tắt vẫn đọc bản cũ.

Kiểm tra trước khi mở PR: `npm run typecheck`, `npm run lint`, `npm test`, `npx expo export --platform android`. GitHub chạy đúng các lệnh này (`.github/workflows/mobile-ci.yml`).

Ứng dụng Expo SDK 57 / React Native cho MyLog. Auth, onboarding, hồ sơ, nhật ký và một số luồng mở rộng đã được nối với backend. Xem [PROJECT_STATUS.md](PROJECT_STATUS.md) để biết phần đã kiểm tra và phần còn mở.

Read [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for delivery phases, [STRUCTURE.md](STRUCTURE.md) for code ownership, [API_CONTRACT.md](API_CONTRACT.md) for the verified backend endpoints, and [mobile design skill](skills/mylog-mobile-design/SKILL.md) for UI direction.

## Run locally

```powershell
cd front-end/my-app-mobile
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run start
```

Set `EXPO_PUBLIC_API_BASE_URL` in `.env` to a backend address reachable from your emulator or phone, without `/api/v1`. `127.0.0.1` works only when the app runtime can reach the backend on the same host; a physical phone normally needs the computer's LAN address or a development HTTPS endpoint. Do not place tokens or secret keys in it. Native refresh tokens and user-scoped journal drafts use Expo SecureStore; Expo web sessions and drafts live only in memory. HTTP is for isolated local testing with synthetic data; real user data requires HTTPS.

## Chạy trên điện thoại thật bằng Expo Go (cùng Wi-Fi, Windows)

Điện thoại và máy tính phải dùng chung mạng Wi-Fi; trên điện thoại, `127.0.0.1` là chính điện thoại nên phải dùng IP LAN của máy tính.

1. **Cài Expo Go đúng SDK 57.** Expo Go trên store chỉ chạy SDK mới nhất. Với Android, gỡ Expo Go hiện có rồi tải APK SDK 57 tại <https://expo.dev/go?sdkVersion=57&platform=android&device=true> (cho phép cài từ nguồn không rõ; nếu báo "gói không hợp lệ" thì thường do bản mới hơn chưa gỡ). Tắt cập nhật tự động Expo Go trong CH Play. iPhone không cài được bản cũ: dùng development build hoặc mở bản web `http://<IP-LAN>:8081` trên trình duyệt để xem nhanh.
2. **Lấy IP LAN** của máy tính: `ipconfig`, dòng `IPv4 Address` của card Wi-Fi.
3. **Tạo `.env.local`** (đã gitignore, ưu tiên hơn `.env`) để không commit IP máy:
   ```
   EXPO_PUBLIC_API_BASE_URL=http://<IP-LAN>:8080
   ```
4. **Mở firewall một lần** (PowerShell chạy Admin), đặt Wi-Fi là mạng Private:
   ```powershell
   Set-NetConnectionProfile -InterfaceAlias 'Wi-Fi' -NetworkCategory Private
   New-NetFirewallRule -DisplayName 'mylog-dev' -Direction Inbound -Protocol TCP -LocalPort 8080,8081 -Action Allow -Profile Private
   ```
5. **Chạy backend** với `.env` đã cấu hình dịch vụ online (không cần Docker; chi tiết trong [backend/README.md](../../backend/README.md)):
   ```powershell
   cd backend
   ./mvnw.cmd spring-boot:run
   ```
   Kiểm tra từ trình duyệt điện thoại: `http://<IP-LAN>:8080/actuator/health` phải trả `"status":"UP"`.
   Chỉ dùng Compose nếu chủ động đổi database/Redis/SMTP sang dịch vụ local; Mailpit là hộp thư local tùy chọn.
6. **Chạy Expo** ở terminal khác:
   ```powershell
   cd front-end/my-app-mobile
   npx expo start -c
   ```
   Quét QR bằng Expo Go hoặc chọn **Enter URL manually** và nhập `exp://<IP-LAN>:8081`. Dùng `-c` mỗi khi đổi `.env.local`, vì `EXPO_PUBLIC_*` được đóng vào bundle.
7. **Đăng nhập** bằng tài khoản synthetic tạo bởi `backend/scripts/seed-demo-journal.mjs` (`MYLOG_TEST_ACCOUNT_EMAIL` / `MYLOG_TEST_ACCOUNT_PASSWORD` trong `backend/.env`).

Khi đổi mạng Wi-Fi, IP có thể đổi: cập nhật `.env.local` rồi chạy lại `npx expo start -c`. Lưu file code sẽ tự reload; lắc điện thoại để mở menu dev.

| Lỗi | Cách xử lý |
|---|---|
| `Project is incompatible with this version of Expo Go` | Expo Go sai SDK, xem bước 1 |
| Expo Go chỉ hiện màn trắng và vòng xoay, bản web `http://<IP-LAN>:8081` vẫn chạy, Metro không in `Android Bundled` | Expo Go còn trạng thái cũ (thường sau khi đổi giữa các bản SDK): Cài đặt → Ứng dụng → Expo Go → Bộ nhớ → **Xóa dữ liệu**, khởi động lại `npx expo start`, rồi nhập lại URL |
| Quét QR xong quay mãi không tải bundle | Cổng 8081 bị chặn hoặc khác mạng: kiểm tra bước 4, hoặc thử `npx expo start --tunnel` |
| App báo "Không thể kết nối máy chủ" | Sai IP trong `.env.local`, quên `-c`, backend chưa chạy hoặc cổng 8080 bị chặn |

## Đăng nhập Google (development build)

Nút **"Tiếp tục với Google"** dùng Google Sign-In native (`@react-native-google-signin/google-signin`), nên **không chạy trong Expo Go**. Trong Expo Go và bản web, nút tự ẩn; các phần khác vẫn chạy bình thường. Luồng và contract: `spec/01-identity-auth/UC-02-login-logout.md`.

1. **Google Cloud Console**, cùng project với OAuth client web mà backend dùng (`mylog.identity.oauth.google.client-id`):
   - Tạo OAuth client **Android**: package name `com.quoc.mylog` (mặc định trong `app.json`) và SHA-1 của keystore ký bản build.
     - Bản debug: `npx expo prebuild --platform android` tạo `android/app/debug.keystore` từ template của React Native, nên mọi máy có cùng SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`. Kiểm tra lại bằng `keytool -list -v -keystore android/app/debug.keystore -alias androiddebugkey -storepass android`.
     - Bản release (hoặc do Google Play ký) có SHA-1 khác: tạo thêm một client Android cho SHA-1 đó.
   - Tạo OAuth client **iOS** (nếu build iOS): bundle ID.
   - Không cần client secret cho mobile; app chỉ gửi `idToken` cho backend.
2. **Biến môi trường** (không commit giá trị thật):
   - `.env.local`: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<client ID web của backend>`. Nút chỉ hiện khi biến này có giá trị.
   - Khi build: `MYLOG_ANDROID_PACKAGE` (chỉ khi muốn khác `com.quoc.mylog`), `MYLOG_IOS_BUNDLE_ID` (khớp client iOS ở bước 1) và `GOOGLE_IOS_URL_SCHEME` (client ID iOS đảo ngược, dạng `com.googleusercontent.apps.<...>`). `app.config.js` đọc các biến này; thiếu `GOOGLE_IOS_URL_SCHEME` thì plugin iOS không được thêm và đăng nhập Google trên iOS không chạy.
3. **Build và chạy** (cần Android Studio / Xcode):

   ```powershell
   npx expo run:android      # tạo thư mục android/ và cài bản dev lên emulator/thiết bị
   npx expo start --dev-client
   ```

Nếu Google báo `DEVELOPER_ERROR`, thường là package name hoặc SHA-1 không khớp client Android, hoặc `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` không phải client **web**.

## Ảnh đại diện

Tab Tôi có thẻ Ảnh đại diện: chọn ảnh thư viện, xem trước, lưu/hủy hoặc xóa về mặc định. Chọn ảnh dùng `expo-image-picker`, chuẩn hóa JPEG bằng `expo-image-manipulator`; không cần thư viện mới. Upload multipart `PUT /api/v1/me/avatar`/DELETE có `If-Match`, nhận hồ sơ mới và cập nhật session. Ảnh trả về là URL Cloudinary có chữ ký (`authenticated`), vẫn đọc data URL cũ trong giai đoạn chuyển đổi; khi xung đột version, tải lại hồ sơ và chọn lại ảnh. Đã kiểm tra TypeScript/lint và export web cho thay đổi này; kiểm chứng Android/iOS native vẫn cần thiết.

## Checks

```powershell
./node_modules/.bin/tsc.cmd --noEmit
$env:EXPO_NO_TELEMETRY='1'
./node_modules/.bin/expo.cmd lint
$env:EXPO_NO_TELEMETRY='1'
$env:EXPO_OFFLINE='1'
./node_modules/.bin/expo.cmd export --platform web --output-dir .mobile-check-web
./node_modules/.bin/expo.cmd export --platform android --output-dir .mobile-check-android
```

With a local backend and Mailpit, run `node scripts/e2e-api-smoke.mjs`. With Expo web on port 3000 and a backend on `http://127.0.0.1:18080`, run `node scripts/e2e-expo-web.mjs`. Both use synthetic accounts and local HTTP only. Web/Android exports and Playwright web tests do not replace native device checks.
