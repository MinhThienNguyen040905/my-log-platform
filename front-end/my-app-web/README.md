# MyLog web

Giao diện Next.js App Router của MyLog. Ứng dụng web gọi backend qua các route `/api` của Next.js; nhật ký và dữ liệu tài khoản được lưu ở backend. Xem `AGENTS.md` để biết quy tắc kiến trúc chi tiết.

Đối chiếu source ngày 2026-12-06: auth, journal/check-in, analysis, companion/công cụ dịu, dashboard/insight/report, self-care, export/reset, feedback và quản trị theo quyền đã có kết nối API. Mock companion chỉ được chọn chủ động trong dev bằng `NEXT_PUBLIC_COMPANION_MOCK=1`; mặc định gọi backend. Polling analysis có backoff và dừng sau khoảng 2 phút. Xem [tiến độ toàn dự án](../../backend/docs/PROJECT_STATUS.md) về giới hạn kiểm chứng và phần còn thiếu (export Google, xóa tài khoản, quản trị safety).

## Cấu trúc

Logo thương hiệu dùng ảnh `public/logo.svg` (viewBox 143 × 56), sao chép từ `logo/logo.svg` ở gốc repository. Trang giới thiệu (header/footer), header xác thực, onboarding và thanh điều hướng sau đăng nhập dùng chung asset này, giữ tỷ lệ ảnh gốc khi hiển thị.

| Thư mục | Trách nhiệm |
| --- | --- |
| `app/` | Route, layout, metadata và ghép các feature. Route handler `/api` là ranh giới HTTP phía web. |
| `features/<name>/` | API client, hook, schema, component và logic của từng nghiệp vụ. `index.ts` là API công khai cho feature khác. |
| `providers/` | Provider dùng toàn ứng dụng: ngôn ngữ, TanStack Query và thông báo. |
| `components/` | UI dùng chung, không import nghiệp vụ của feature. |
| `lib/` | Hạ tầng và utility dùng chung; `lib/i18n.ts` chứa dữ liệu bản dịch an toàn cho Server Component. |
| `types/` | Kiểu dữ liệu thực sự dùng xuyên feature. |

Import theo chiều `app → features → components/providers/lib`. Bên trong một feature dùng relative import; feature khác dùng API công khai qua `index.ts`. ESLint kiểm tra import ngược từ `app`, shared layer import feature và import qua barrel của chính feature.

`AccountProvider` sở hữu hồ sơ; `JournalProvider` sở hữu thao tác nhật ký. Chúng được ghép trong `app/_components/AuthGate.tsx`. Danh sách lịch sử dùng cursor và chỉ tải thêm khi người dùng yêu cầu. Dashboard, Insight và Settings dùng API tổng hợp; `journalEntryCount` của Dashboard là số bài trong khoảng thời gian đã yêu cầu, không phải tổng mọi thời điểm.

## Đăng ký và xác minh email

`/auth/register` gửi thông tin tới backend để tạo lượt đăng ký tạm. Email có liên kết xác minh hạn 24 giờ và mã 8 chữ số hạn 10 phút. Chỉ sau khi người dùng xác minh bằng một trong hai cách thì tài khoản thật mới được tạo. Web giữ email tạm trong `sessionStorage` tối đa 30 phút để nhập mã hoặc gửi lại thư; đăng ký lại bằng cùng email sẽ thay lượt tạm và vô hiệu hóa mã/link cũ. Trang `/auth/verify-email` không tự xác minh khi mở link bằng GET: người dùng phải bấm xác nhận để web gọi `POST /api/v1/auth/email-verifications:confirm`. Token được xóa khỏi thanh địa chỉ và không lưu trong browser storage. Sau khi xác minh, người dùng đăng nhập riêng.

Onboarding đọc trạng thái đồng ý từ backend. `TERMS` và `PRIVACY` đã ghi nhận khi đăng ký. Các quyền tùy chọn `AI_PROCESSING`, `ANALYTICS`, `MODEL_TRAINING` mặc định chưa được cấp; trang hiển thị trạng thái vì chưa có tài liệu đồng ý công bố để bật quyền. Quyền đã được cấp từ trước có thể bỏ chọn để thu hồi.

## Ảnh đại diện

Cài đặt → Hồ sơ → Ảnh đại diện cho phép chọn JPEG/PNG ≤ 5 MB, xem trước, lưu, hủy chọn hoặc xóa. Ảnh thành công được cập nhật ở thanh điều hướng và giữ khi tải lại. Web dùng BFF `/api/me/avatar` (multipart PUT/DELETE, cookie httpOnly, If-Match); backend trả URL Cloudinary có chữ ký (`authenticated`), vẫn đọc data URL cũ trong giai đoạn chuyển đổi. Ảnh hồ sơ/thanh điều hướng dùng `unoptimized` để tải trực tiếp URL có chữ ký. Khi xung đột version, web tải lại hồ sơ và yêu cầu chọn lại ảnh, không tự ghi đè. Playwright: `tests/profile-avatar.spec.ts` chạy với API giả lập trên desktop và khổ điện thoại; backend phải khởi động lại để dùng API mới khi kiểm tra thật.

## Công cụ tài khoản local

Khi thử nghiệm local, mở `http://localhost:3000/dev/users` để xem email của các tài khoản đang hoạt động. Cấu hình cùng giá trị `MYLOG_DEV_USERS_KEY` trong `backend/.env` và `front-end/my-app-web/.env.local`. Trang tự tải danh sách, chỉ hoạt động khi Next.js chạy `npm run dev` trên `127.0.0.1`; khóa chỉ được server web dùng để gọi backend. Backend phải chạy profile `local`. Xem [hướng dẫn backend](../../backend/README.md).

## Linh vật

Tổng quan web đang thử thiết kế giấy nét vẽ tay (2026-12-19), đã điều chỉnh theo phản hồi giữ phong cách Neo-Brutalism/scrapbook cũ: khối chào giấy kem với viền đen/bóng cứng/băng dính, bốn chỉ số màu gom chung một khung, các mục phụ giảm khung bao. Chỉ áp dụng trong feature dashboard, chờ người dùng chốt hướng thiết kế; mobile và trang in chưa áp dụng. Quy định và trạng thái kiểm chứng nằm ở UC-15 trong `spec/07-insights-reports/`.

Người dùng đã chốt hướng Tổng quan trong phiên. Linh vật riêng tại Tổng quan được tăng lên 220–280 px theo màn hình (trước là 136 px), tối đa bằng chiều rộng khả dụng; desktop chia 7/12 cột lời chào và 5/12 cột linh vật. Các vị trí dùng `MascotPanel` khác giữ kích thước mặc định.

Tổng quan (`/dashboard`) là trang dữ liệu: kệ sách các bản nhìn lại tuần, số liệu 7/30/90 ngày (dropdown), nhịp 30 ngày và kỷ niệm gần đây; phần chưa có dữ liệu thì ẩn. "Nhìn lại tháng" mở bằng nút trên kệ (`?view=monthly`). URL giữ `range`, `report`; link cũ `?view=weekly&report=` và `/reports/{id}/print` vẫn hoạt động. Góc thấu hiểu (`/insight`) giữ note AI ghim, thói quen tuần/tháng và mục tiêu.

Client kiểm tra `/reports/availability` trước khi tự tạo hoặc polling. Khi tắt vẫn đọc bản cũ; bản chờ dừng polling sau 2 phút và có nút kiểm tra lại. Kiểm thử synthetic không cần backend: `npx playwright test tests/overview-reports.spec.ts` (desktop và khổ điện thoại).

Trang chủ (`/dashboard`) hiển thị linh vật user chọn ở Cài đặt (Mầm Xanh, Mèo Cam, Ly Cà Phê, Máy Game), mang cảm xúc chọn nhiều nhất 7 ngày qua. Linh vật đứng cạnh kệ sách và nói trong bong bóng. Nút check-in ở đầu trang mở hộp thoại, biểu tượng đổi theo linh vật (tưới nước / cho ăn / hạt cà phê / sạc pin) và vẫn còn khi user chọn "Ẩn linh vật". Mỗi linh vật là một component SVG + CSS thuần trong `features/insights/components/mascots/` (giữ nguyên bản thiết kế, class tiền tố `sp-`/`oc-`/`cp-`/`gm-`), không cần asset hay runtime ngoài. Cảm xúc → sắc thái: Vui → `happy`, Bình thường/chưa có dữ liệu → `normal`, Tức giận → `angry`, Buồn → `sad`, Rất tệ → `vsad`. Tuần có bài rủi ro cao (`calm`) thì không hiện sắc thái giận và tắt tương tác con trỏ; thiết bị bật giảm chuyển động thì component tự tắt chuyển động lặp.

## Bắt đầu hành trình mới

Cài đặt → "Dữ liệu & quyền riêng tư" có thẻ "Bắt đầu hành trình mới": xóa vĩnh viễn toàn bộ dữ liệu nhật ký (qua `POST /api/me/data-reset`), giữ tài khoản. Xác nhận bằng ô đồng ý, gõ `BẮT ĐẦU LẠI` và mật khẩu; xong thì dọn bản nháp/khóa `mylog…` của user trên trình duyệt và tải lại trang chủ. Test: `tests/data-reset.spec.ts`.

## Xóa tài khoản

Cài đặt → "Dữ liệu & quyền riêng tư" có thẻ "Xóa tài khoản" ([UC-23](../../spec/12-export-deletion/UC-23-delete-account.md)), chỉ hiện khi backend trả `accountDeletionEnabled: true` ở `/me`. Xác nhận bằng ô đồng ý, gõ `XÓA TÀI KHOẢN` và mật khẩu (tài khoản Google: đăng nhập trong 10 phút gần nhất). Gửi xong thì xóa cookie phiên, dọn dữ liệu của user trên trình duyệt và về trang đăng nhập, nơi hiện ngày sẽ xóa. Đăng nhập lại trong 7 ngày thì yêu cầu tự hủy và có thông báo. Test: `tests/account-deletion.spec.ts`.

## Chạy và kiểm tra

Chạy backend trước từ `backend/` bằng `./mvnw.cmd spring-boot:run`. Môi trường hiện tại dùng dịch vụ database/Redis/email online, không cần Docker. Chạy web tại `http://127.0.0.1:3000`; URL backend trong cấu hình web phải khớp cổng backend.

```powershell
cd front-end/my-app-web
npm ci
npm run dev
npx tsc --noEmit
npm run lint
npm run build
```

Kiểm tra trên trình duyệt: đăng nhập/đăng ký với dữ liệu hợp lệ và không hợp lệ, tải lịch sử và trang tiếp theo, sửa/xóa/yêu thích bài, cập nhật hồ sơ, chuyển ngôn ngữ và tải lại trang. Luồng cần tài khoản phải dùng tài khoản thử nghiệm, không dùng nhật ký thật.

Build dùng `next/font/google` cho Playfair Display, Plus Jakarta Sans và Space Grotesk. Môi trường không truy cập được `fonts.googleapis.com` sẽ dừng build khi tải font; trường hợp đó chưa được tính là build đạt.

Trang nhật ký lưu bài viết trên backend; `localStorage` chỉ dùng cho bản nháp chưa lưu và dữ liệu cũ để nhập lại. Backend sở hữu kiểm tra an toàn bản nháp và trợ lý trang viết tại `POST /api/v1/journal-writing-suggestions`; web gọi endpoint này qua BFF (`secured-proxy.ts`) khi người dùng mở khung chat Trợ lý. Xem [AI Analysis Guide](../../backend/docs/AI_ANALYSIS_GUIDE.md) và [COMPANION_UI_PLAN.md](COMPANION_UI_PLAN.md).
