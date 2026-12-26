# Tổng quan trạng thái MyLog mobile — đối chiếu source 2026-12-06

## Rà lỗi — 2026-12-25

- **Bài viết:** không còn mất bản nháp khi mở bài lúc mất mạng, khi rời màn ngay sau khi gõ, khi phiên hết hạn, hoặc với bài dài và emoji. Bài sửa ở cả web và mobile thì cho xem và chọn bản muốn giữ. Quy tắc thuần ở `src/features/journal/draft-rules.ts`. Spec: UC-08, UC-10.
- **Cài đặt:** tách thành từng thẻ trong `src/features/user`; tên quyền bằng tiếng Việt; gõ sai mật khẩu khi tải bản xuất không còn làm đăng xuất. Spec: UC-05, UC-06, UC-22, UC-29.
- **Dễ đọc:** nhãn tab không bị cắt, tiêu đề dừng phóng to sớm hơn chữ thường, lỗi được Android đọc lên.
- Kiểm tra: `tsc`, lint, test logic, Expo web với API giả lập ở 360 và 390 px (gồm giả lập chữ to 1,5 lần), bundle Android. **Chưa** thử trên điện thoại thật, TalkBack, API thật và iOS; `e2e-expo-web.mjs` đã đổi theo nhãn mới nhưng chưa chạy.

## Màu giao diện — 2026-12-25

- Chọn Giấy mực, Vườn rêu hoặc Trời đêm ở tab Tôi; lưu vào hồ sơ và dùng chung với web. Màu đổi theo theme lấy từ `useTheme()` (`src/providers/ThemeProvider.tsx`), màu cố định ở `Palette`. Spec: UC-04.
- Kiểm tra: `tsc`, lint, test logic (đối chiếu màu với web, độ tương phản), Expo web với API giả lập ở 360 và 390 px, bundle Android. **Chưa** thử trên điện thoại thật và iOS.

## Chơi dịu và Lời nhắn — 2026-12-25

- Công cụ dịu có bốn thẻ: Thở, Nhạc, Chơi dịu (Bong bóng, Cục tức; `src/features/calming`), Lời nhắn (`src/features/keepsakes/keepsake-notes.tsx`). Không thêm thư viện. Spec: UC-34 và 16-keepsakes.
- Kiểm tra: `tsc`, lint, test logic, Expo web với API giả lập ở 360 và 390 px (gồm giảm chuyển động), bundle Android. **Chưa** thử rung, âm thanh, độ mượt trên điện thoại thật và iOS.

## Hộp lưu giữ — 2026-12-25

- Màn `/keepsakes` (`src/features/keepsakes`) có ba ngăn Thư, Tiến bộ nhỏ, Thành tựu; vào từ tab Tôi và cuối Góc thấu hiểu. Tổng quan hiện thẻ báo khi có thư đến ngày mở. Spec: UC-18, UC-19, UC-33.
- Sửa lỗi: thêm thói quen hằng ngày từ gợi ý trong màn viết bị máy chủ từ chối (`daysOfWeek` gửi kèm `DAILY`).
- Kiểm tra: `tsc`, lint, test logic, Expo web với API giả lập ở 360 và 390 px, bundle Android. **Chưa** thử với API thật (cần backend có `V34`–`V37`), điện thoại Android thật và iOS.

## Góc thấu hiểu mới — 2026-12-25

- Note ghim "AI nhận định về bạn" (gỡ, hoàn tác 6 giây, phản hồi, kế hoạch 3 tuần), thói quen 7 ngày và cả tháng (đánh dấu được ngày trước), mục tiêu dạng danh sách. Spec: UC-15 "Góc thấu hiểu mobile", UC-16.
- Sửa lỗi có sẵn: tạo hoặc sửa thói quen "Mỗi ngày" bị backend từ chối vì gửi kèm `daysOfWeek`; mô tả mục tiêu có xuống dòng cũng bị từ chối.
- Kiểm tra: TypeScript, lint, 11 test logic, bundle Android, Playwright trên Expo web với API giả lập. Chưa thử trên điện thoại hoặc iOS; chưa chạy lại `e2e-expo-web.mjs`.

## Tổng quan mới — 2026-12-25

- Thay bố cục ba góc nhìn: kệ sách tuần, số liệu 7/30/90 ngày (ẩn phần chưa có dữ liệu), nhịp 30 ngày, Kệ ký ức. Nhìn lại tháng ở `/monthly`; đọc, sang kỳ khác, CSV/PDF và tạo lại ở `/report/[id]`. Spec: UC-15, mục "Tổng quan mobile".
- Kiểm tra availability trước khi tạo/poll; worker tắt vẫn đọc bản cũ; dừng polling khi rời màn hoặc sau 2 phút.
- Tiêu đề dùng Patrick Hand (`assets/fonts`, giấy phép OFL), không thêm thư viện.
- Có kiểm tra tự động trên GitHub cho mobile (kiểu dữ liệu, lint, test logic, bundle Android).
- Tổng quan mới 2026-12-25: đạt TypeScript, lint, 5 test logic (`tests/reports.test.mjs`), bundle Android; Playwright trên Expo web với API giả lập ở khổ 360/390 cho đủ dữ liệu, thiếu chỉ số, người mới, khoảng trống, đang chuẩn bị, chức năng tắt và lỗi mạng. Chưa thử trên điện thoại hoặc iOS.

Đợt cập nhật này chỉ đối chiếu source, không chạy lại typecheck/lint/bundle/API hoặc emulator. Các kết quả 2026-12-01–03 dưới đây được giữ từ ghi nhận cũ; không phải kết quả mới. [Tiến độ toàn dự án](../../backend/docs/PROJECT_STATUS.md) phân biệt code, kiểm chứng và phần còn thiếu. Backend hiện dùng dịch vụ online; Compose/Mailpit chỉ phục vụ môi trường local tùy chọn hoặc test riêng.

## Phạm vi triển khai

### Ảnh đại diện — 2026-12-06

Tab Tôi có thẻ chọn ảnh thư viện, xem trước, lưu/hủy và xóa ảnh; dùng `expo-image-picker`/`expo-image-manipulator` đã có, upload multipart `/me/avatar` kèm `If-Match`. Backend trả data URL ảnh riêng tư trong hồ sơ và mã hóa trong payload, không cần migration. Đã qua tsc, ESLint cho các file đổi, export web và kiểm tra UI Expo web với API giả lập (chọn/chuẩn hóa/xem trước/lưu/xóa, phiên bản 1→2→3). Chưa kiểm chứng native Android/iOS hoặc API online trong đợt này.

### Các phần có trước ảnh đại diện

| Giai đoạn | Mã hiện có | Kiểm chứng | Còn mở |
| --- | --- | --- | --- |
| 0–2: nền tảng, UI, auth | API client, xác minh mã, đăng nhập, refresh, logout, Google native gửi `idToken` | API smoke/Expo web; UC-02 ghi nhận Google Android development build 2026-12-02 | iOS, điện thoại thật; lỗi mạng và giới hạn tốc độ chưa được kiểm thử UI đầy đủ |
| 3: onboarding, hồ sơ | Cập nhật hồ sơ có `If-Match`, hoàn tất onboarding, đọc/thu hồi consent | API smoke, UI Playwright; xung đột phiên bản trả `409` | Chưa đối chiếu thay đổi hồ sơ giữa web và mobile trên hai phiên đồng thời |
| 4: nhật ký | Cursor, lịch, chi tiết, rich text native tentap, ảnh, bản nháp theo user, CRUD/yêu thích/nhãn, analysis, companion/công cụ dịu | API smoke/Expo web trước đây; rich text và ảnh có kiểm tra tay Android emulator đến 2026-12-03 (xem UC-08/11) | iOS/điện thoại thật, xung đột hai phiên; bài `promptQuestion` chỉ xem; Expo web editor văn bản |
| 5: mở rộng | Dashboard 7/30/90 ngày, insight/report/tạo lại/chia sẻ, kiểu suy nghĩ và consent, self-care DAILY/WEEKLY, phiên, export tài khoản; UI đổi mật khẩu/feedback/bắt đầu lại | Android emulator 2026-12-03 cho dashboard/insight/report/CSV/PDF báo cáo; UI tài khoản mới ghi nhận tsc/lint/bundle | API thật từ UI đổi mật khẩu/feedback/reset; export Google và chia sẻ export tài khoản; email link, tự xóa tài khoản, iOS/điện thoại thật |

## Tổng quan như web, xuất báo cáo, gợi ý nghe — 2026-12-03

- Tab Tổng quan (spec UC-15):
  - Thẻ "Trung bình 30 ngày qua" cho tâm trạng, stress, năng lượng, giấc ngủ, có so với 30 ngày trước.
  - Biểu đồ "Xu hướng" tâm trạng/stress (`react-native-svg`), có trung bình 7 ngày.
  - Sắc thái tính theo % số bài đã phân tích; thẻ "Chủ đề nổi bật".
  - Hộp "Cần sự trợ giúp khẩn cấp?" mở màn hỗ trợ an toàn có sẵn.
- Chi tiết bản nhìn lại: "Tải CSV" (cùng cột với web) và "Lưu PDF" (`expo-print`). Tệp tạo trong cache, mở bảng chia sẻ, xóa sau khi chia sẻ.
- Editor (spec UC-07): chip "Gợi ý nghe" theo tâm trạng vừa chọn, như `AmbientSuggestionChip` của web.
- `AppButton`: nhãn giãn hết bề ngang nút. Trước đó Android cắt "Tải CSV" thành "Tải" sau khi quay lại từ bảng chia sẻ.
- Thêm `expo-print` (cần development build mới).
- Kiểm tra: `tsc`, `expo lint`; Android emulator với backend local. **Chưa** chạy trên iOS. Nội dung PDF chỉ được kiểm tra ở mức tệp hợp lệ (1 trang, font Roboto), chưa mở xem từng phần.

## Góc thấu hiểu đầy đủ như web — 2026-12-03

- Tab Góc thấu hiểu viết lại theo trang Insight của web (`src/features/insights`):
  - Bản nhìn lại Tuần/Tháng: tự tạo bản của kỳ vừa kết thúc và tự tải lại khi đang chuẩn bị.
  - Chi tiết báo cáo: so với kỳ trước, ngày nổi bật, sắc thái và chủ đề, nút tạo lại theo lượt mỗi tuần.
  - "Nhịp của bạn trong 30 ngày": căn cứ vẽ bằng `react-native-svg`, có làm mới và ẩn.
  - "Điều mình nhận ra" (kiểu suy nghĩ, spec 06): consent riêng, phản hồi, ẩn, kế hoạch 3 tuần.
- Thêm `react-native-svg` (cần development build mới).
- Kiểm tra: `tsc`, `expo lint`; Android emulator với backend local (extractor `fake`). Chi tiết ở spec UC-15 và 06. **Chưa** chạy trên iOS.

## Tài khoản: đổi mật khẩu, góp ý, bắt đầu lại — 2026-12-02

- Màn Cài đặt (đổi tên "Tài khoản và dữ liệu") có thêm: đổi mật khẩu (`features/user/change-password-card.tsx`, spec UC-03), góp ý và báo lỗi (`features/feedback`, UC-21), "Bắt đầu lại" (`features/user/start-over-card.tsx`, `POST /me/data:reset`, UC-10). Kiểu `Profile` nhận thêm `canChangePassword`, `email` từ `GET /me`.
- Bắt đầu lại xác nhận trong `Sheet` (ô đánh dấu, gõ `BẮT ĐẦU LẠI`, mật khẩu; tài khoản Google cần đăng nhập trong 10 phút). Thành công thì xóa bản nháp của đúng người dùng (`clearUserDrafts`) và bản xuất đã nhớ, về Tổng quan.
- Kiểm tra: `tsc`, `expo lint`, `expo export --platform android`. **Chưa** gọi API thật (backend local không chạy) và chưa mở trên emulator. Không chạy bắt đầu lại hay đổi mật khẩu trên tài khoản test dùng chung.
## Xóa tài khoản — 2026-12-26

- Cài đặt có thẻ "Xóa tài khoản" (`features/user/delete-account-card.tsx`, spec UC-23), chỉ hiện khi backend bật. Xác nhận bằng ô đánh dấu, gõ `XÓA TÀI KHOẢN` và mật khẩu (Google: đăng nhập trong 10 phút). Gửi xong thì xóa phiên và bản nháp trên máy, màn đăng nhập báo ngày xóa; đăng nhập lại trong 7 ngày thì hủy và có hộp thông báo.
- Kiểm tra: `tsc`, `expo lint`, `npm test`, `expo export --platform android`; chạy hết luồng trên Expo web (360 px) với backend và database Docker tạm. **Chưa** thử trên điện thoại Android, với tài khoản Google, hay trên iOS.

## Đăng nhập Google — 2026-12-02

- Nút "Tiếp tục với Google" ở màn đăng nhập (`src/features/auth/google-sign-in.ts`), dùng `@react-native-google-signin/google-signin`, gửi `idToken` tới `POST /auth/google` (spec UC-02). Thêm `expo-dev-client` và `app.config.js` (định danh app và URL scheme iOS lấy từ biến môi trường).
- Cần development build; trong Expo Go và bản web nút tự ẩn, app không nạp module native nên không crash. Cách cấu hình: README, mục "Đăng nhập Google".
- Kiểm tra ban đầu: `tsc`, `expo lint`, `expo export --platform android`; backend `GoogleAuthFlowTest`. Cập nhật theo UC-02: Android đã đăng nhập được trên development build/emulator ngày 2026-12-02 (kiểm tra tay); iOS và nhánh hủy/tài khoản mới chưa đầy đủ. Đợt đối chiếu tài liệu 2026-12-06 không chạy lại luồng này.

## Chuỗi lửa và check-in — 2026-12-01

- Huy hiệu chuỗi ngày viết (`src/features/overview/streak-badge.tsx`) ở tab Nhật ký; thẻ và pop-up check-in (`src/features/checkin`) ở tab Tổng quan, cùng danh mục hoạt động với web; thêm `@react-native-community/slider` (có trong Expo Go).
- App mobile không còn bảng chọn emoji (bảng emoji chuyển sang `my-app-web`).
- Kiểm tra: `tsc`, `expo lint`, `expo export --platform android`; Android emulator (huy hiệu, thẻ, pop-up, kiểm tra bắt buộc chọn cảm xúc). Chưa lưu check-in thật.

## Đợt sửa lỗi 2 (`spec/fix_ux_ui_mobile.md` mục 4) — 2026-12-01

- Nút công cụ nổi (Hỏi AI / Công cụ dịu), thanh cảm xúc cao 22, nhãn chỉ hiện nhãn đã gắn + gợi ý không phân biệt dấu, bảng emoji, lọc ngày trong ô tìm kiếm, chi tiết bài không khung và không sửa nhãn, mục thu gọn "MyLog nhận ra trong bài này", linh vật hai tab khác nội dung, thứ tự tab Tổng quan · Nhật ký · Góc thấu hiểu · Tôi.
- Kiểm tra: `tsc`, `expo lint`, `expo export --platform android`; Android emulator; Playwright trên Expo web.

## Giai đoạn D: trợ lý tự vấn và công cụ dịu — 2026-12-01

- Editor có nút Trợ lý tự vấn và Công cụ dịu. Trợ lý (`src/features/companion`) theo đúng thứ tự cổng của spec 10-companion; không tự cấp consent; câu hỏi gợi mở chèn thành đoạn in nghiêng tại con trỏ.
- Công cụ dịu (`src/features/calming`): thở 2 phút, âm thanh dịu (5 bài, `node scripts/generate-ambient.mjs` sinh từ code Web Audio của web, chạy trong WebView ẩn), viết xả.
- Sửa `Sheet`: tránh bàn phím trên Android (trước đó ô nhập trong pop-up bị bàn phím che, ảnh hưởng cả pop-up mục tiêu/thói quen).
- Kiểm tra: `tsc`, `expo lint`, `expo export --platform android`; Android emulator với backend local bật companion (cờ đã bật sẵn trong `backend/.env`); Playwright trên Expo web. Chưa thử thiết bị thật; các nhánh `SAFETY_FLOW`, `CONSENT_REQUIRED`, `UNAVAILABLE`, nhận gợi ý thói quen chưa chạy trên thiết bị.
- Ghi chú emulator: màn hình app có lúc đen hẳn sau thời gian dài chạy nhiều WebView với GPU phần cứng; khởi động lại emulator với `-gpu swiftshader_indirect` là hết. Không thấy lỗi tương tự do code app.

## Giai đoạn C: TipTap (tentap) — 2026-12-01

- Editor native dùng `@10play/tentap-editor` 1.1 (`src/features/journal/rich-editor.tsx`), thanh định dạng riêng; Expo web dùng ô văn bản thuần (`rich-editor.web.tsx`). Nội dung qua `prepareContent` (`content.ts`, khớp backend và web) trước khi gửi.
- Bài có `promptQuestion` chỉ xem trên mobile (sửa trên web) để không mất nội dung. Ảnh trong bài (UC-11, 2026-12-03): chọn/chụp, thu nhỏ, tải lên trong editor native và hiển thị ở chi tiết bài; đã thử tay trên Android emulator với backend thật (thư viện, máy ảnh, mất mạng, sửa qua lại với web); ảnh lỗi tải thì xin URL mới một lần. Chưa thử iOS. Chi tiết bài hiển thị rich text bằng component native (`rich-document.tsx`).
- Kiểm tra: `tsc`, `expo lint`, `expo export --platform android`; Android emulator (AVD `Medium_Phone`, Android 17) với Expo Go SDK 57: soạn và định dạng, kéo thanh pin, mở bài cũ, chi tiết bài; JSON tentap qua `prepareContent` 57/57 lần (log dev tạm, đã gỡ). Playwright chỉ đọc trên Expo web không lỗi. **Chưa** bấm Lưu từ editor mới (tránh ghi vào database dùng chung), chưa thử iOS.

## Giai đoạn B: linh vật — 2026-12-01

- Linh vật ở đầu tab Tổng quan và Góc thấu hiểu (`GET /insights/mascot`, lời nhắn và quy tắc `calm` như web); chọn hoặc ẩn linh vật và thử biểu cảm trong tab Tôi.
- Hình và chuyển động lấy nguyên từ component web: `node scripts/generate-mascots.mjs [thư-mục-mascots-web]` sinh `src/features/mascot/generated.ts`; native hiển thị qua `react-native-webview`, Expo web chèn thẳng markup. Tắt chuyển động khi bật giảm chuyển động.
- Nguồn hiện lấy từ PR #43 (`feat/mascot-motion`, có linh vật `console`); sau khi #43 vào `main`, chạy script không cần tham số.
- Kiểm tra: `tsc`, `expo lint`, `expo export --platform android`; Playwright chỉ đọc trên Expo web (Tổng quan, Góc thấu hiểu, thử biểu cảm, không đổi hồ sơ); lưới 4 linh vật × 5 biểu cảm dựng từ đúng tài liệu HTML của WebView. **Chưa** xem WebView trên thiết bị thật.

## Giai đoạn A theo `spec/fix_ux_ui_mobile.md` — 2026-12-01

- Tab: Nhật ký · Tổng quan · Góc thấu hiểu · Tôi. Lịch không còn là tab: icon lịch trên thanh tìm kiếm mở pop-up lịch tháng, chọn ngày thì lọc danh sách.
- Editor: thanh pin tâm trạng 5 mức ở đầu (chạm/kéo, `adjustable` cho screen reader), chọn/tạo nhãn ngay khi viết, vùng viết không khung.
- Góc thấu hiểu: báo cáo (3 mới nhất + xem tất cả), góc nhìn, thẻ thói quen theo tuần, mục tiêu với pop-up tạo/sửa/xóa, pop-up thói quen có mẫu và lịch `DAILY`/`WEEKLY`. API tự chăm sóc chuyển sang `src/features/selfcare`.
- Font serif bản web đổi khỏi Georgia (thiếu chữ tiếng Việt dựng sẵn).
- Kiểm tra: `tsc`, `expo lint`, `expo export --platform android`; Playwright chỉ đọc trên Expo web 390×844 (không bấm lưu/tạo). Chưa chạy `e2e-expo-web.mjs`, chưa thử thiết bị thật.
- Tiếp theo: B linh vật, C TipTap (tentap), D công cụ bình tĩnh và companion.

## Cập nhật giao diện — 2026-12-01

- Thanh tab dưới: Nhật ký · Lịch · Tổng quan · Tôi; bỏ màn Home dạng danh sách nút. Editor, chi tiết bài, góc nhìn, báo cáo, tự chăm sóc và cài đặt mở chồng lên tab, có nút quay lại.
- Nhật ký: `FlatList` nhóm theo tháng, kéo để làm mới, tự tải trang kế, tìm theo tiêu đề, nút "+" nổi; thẻ bài có ngày dạng đọc được, nhãn tâm trạng bằng chữ, nhãn (`tags`) và dấu yêu thích. Backend đã trả `tags` cùng mỗi bài nên chi tiết bài hiện đúng nhãn đang gắn.
- Lịch tháng từ `daily-counts`; tổng quan có ô số liệu, thanh tâm trạng/sắc thái có nhãn và biểu đồ cột theo ngày (gộp tuần khi 90 ngày).
- Editor: vùng viết serif, tránh bàn phím, trạng thái "Đã lưu nháp trên máy · HH:mm", nút Lưu luôn ở thanh trên.
- Icon `@expo/vector-icons`, rung nhẹ `expo-haptics`; skeleton đứng yên khi bật giảm chuyển động. Đã xóa code mẫu của template Expo.
- Kiểm tra: `tsc`, `expo lint`, `expo export --platform android`; Playwright chỉ đọc trên Expo web (390×844) với tài khoản test: các tab, chi tiết bài, editor, lịch, tổng quan, hồ sơ, không lỗi JS. **Chưa** chạy `e2e-expo-web.mjs` đã cập nhật (kịch bản này tạo tài khoản mới trong database đang dùng) và chưa kiểm tra trên điện thoại thật sau thay đổi.
- Editor dùng bộ tâm trạng giống web (`very-bad`, `sad`, `angry`, `neutral`, `happy`); mã cũ `calm`/`anxious` chỉ còn để hiển thị bài cũ.
- Còn mở: dark mode, font riêng, nhãn tiếng Việt cho mã consent/insight.

## Kết quả kiểm tra lịch sử — giai đoạn đầu (2026-10-13)

Phần này giữ kết quả của phiên cũ với stack local; không mô tả môi trường online hiện tại và không phủ nhận các kiểm tra Android emulator tháng 12 ở trên.

- `npx tsc --noEmit`: đạt.
- `npm run lint`: đạt.
- `expo export --platform all`: đạt bundle Android, iOS, web; chưa chạy ứng dụng native.
- `node scripts/e2e-api-smoke.mjs`: đạt 32 bước với backend, PostgreSQL, Redis và Mailpit local; bao gồm auth, onboarding, journal CRUD, `409`, favorite, tag, dashboard, insight, report, self-care, session, export CSV và logout.
- `node scripts/e2e-expo-web.mjs`: đạt đăng ký → xác minh → đăng nhập → onboarding → tạo/yêu thích/xóa nhật ký → dashboard/insight/self-care → hồ sơ → yêu cầu export → đăng xuất. Playwright chạy Expo web, không chạy binary Android/iOS.

## Tổng quan repository (ghi nhận lịch sử của giai đoạn đầu)

- `backend/`: Spring Boot sở hữu nghiệp vụ, authorization, safety, dữ liệu và API. Bài smoke ở trên đã dùng backend local thật; chưa chạy toàn bộ test suite backend trong phiên này.
- `front-end/my-app-web/`: Next.js dùng route `/api` làm ranh giới HTTP cho web. Không thay đổi web trong phiên này; chưa chạy build/test web trong phiên này.
- `front-end/my-app-mobile/`: các luồng trên đã được nối trực tiếp với backend. Giao diện vẫn cần kiểm tra cỡ chữ lớn, bàn phím, safe area và screen reader trên thiết bị thật.
- `safety-model/`: repository mô tả baseline có thể train; README của phần này ghi rõ chưa có model/artifact được duyệt. Mobile chỉ hiển thị trạng thái do backend trả về, không tự tạo phân tích hay nguồn hỗ trợ.

## Điểm cần ưu tiên tiếp

1. Hoàn thiện kiểm chứng trên điện thoại thật/iOS: SecureStore, khôi phục phiên, navigation, bàn phím, safe area và accessibility. Android emulator đã có kết quả cho một số luồng như trên.
2. Kiểm tra API thật từ UI đổi mật khẩu, feedback, bắt đầu lại bằng tài khoản synthetic riêng. API đọc nhãn từng bài và tag picker đã có, không còn là việc phải thêm contract.
3. Kiểm thử đồng bộ dữ liệu giữa web và mobile, cursor nhiều trang, xung đột khi hai thiết bị cùng sửa, mất mạng lúc lưu.
4. Kiểm tra tải/chia sẻ **export tài khoản** trên Android/iOS và export Google; CSV/PDF báo cáo là luồng riêng đã kiểm tra tay Android emulator. Thử xóa tài khoản trên điện thoại thật. Hoàn thiện email link theo spec và cấu hình Universal Links/App Links.

Không dùng kết quả bundle hoặc Playwright web để kết luận ứng dụng Android/iOS đã sẵn sàng phát hành.
