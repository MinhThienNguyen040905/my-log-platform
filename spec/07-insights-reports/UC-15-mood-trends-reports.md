# UC-15 — Xem xu hướng cảm xúc và báo cáo

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **chờ xác nhận**.

- **Feature:** [Insight và báo cáo](README.md)
- **Catalog:** UC-15 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** có hồ sơ (để biết múi giờ). Càng nhiều check-in và nhật ký thì càng nhiều nội dung.
- **Hậu điều kiện:** dashboard và insight không đổi dữ liệu nguồn; báo cáo mới (nếu yêu cầu) được lưu như một phiên bản bất biến.

## 3. Luồng chính

**Dashboard** (`DashboardService.java`)

1. Người dùng mở dashboard, chọn 7, 30 hoặc 90 ngày.
2. Backend trả dòng thời gian theo ngày (nguồn `CHECKIN` hoặc `JOURNAL_FALLBACK`), tâm trạng được chọn nhiều nhất (6), cảm xúc và chủ đề hàng đầu (5, từ phân tích AI nếu có), chuỗi ngày viết hiện tại và dài nhất, số bài, số ngày có điểm tâm trạng.

**Insight** (`InsightService.java`)

1. Người dùng mở trang Insight → `GET /insights`.
2. Người dùng bấm làm mới → `POST /insights:refresh`: backend tính lại các mẫu hình trong **30 ngày gần nhất**, so với 30 ngày trước đó, giữ tối đa **5** phát hiện mạnh nhất, cần ít nhất `mylog.insights.minimum-samples` (mặc định 7) mẫu.
3. Mỗi insight có câu mô tả, hướng (tăng/giảm/ổn định), độ mạnh, cỡ mẫu và danh sách bằng chứng.
4. Người dùng có thể ẩn insight không hữu ích (`PATCH /insights/{id} {status: HIDDEN}`); insight đã ẩn không hiện lại.

**Các loại insight**

| Loại | Ý nghĩa |
|---|---|
| `WEEKDAY_PATTERN` | Một ngày trong tuần có chỉ số khác hẳn (ví dụ căng thẳng hơn vào thứ Hai) |
| `MOOD_TREND_SHIFT` | Xu hướng tâm trạng nửa sau khác nửa đầu khoảng thời gian |
| `EMOTION_TOPIC_COOCCURRENCE` | Một cảm xúc hay đi cùng một chủ đề (cần bài đã phân tích) |
| `TAG_MOOD_ASSOCIATION` | Tâm trạng khác nhau giữa bài có và không có một nhãn |
| `ACTIVITY_MOOD_ASSOCIATION` | Tâm trạng khác nhau theo hoạt động trong check-in |
| `SLEEP_MOOD_ASSOCIATION` | Liên hệ giữa giấc ngủ và tâm trạng |
| `EXCEPTION_DAYS` | Điểm chung của những ngày nặng nề mà vẫn ổn |
| `CONDITION_SHIFT`, `TOPIC_SHIFT`, `RECOVERY_SHIFT` | Thay đổi so với 30 ngày trước: điều kiện, tỉ lệ chủ đề, số ngày để tâm trạng hồi lại |

Các liên hệ mà ai cũng đoán được bị bỏ qua (`ExpectedPatterns`), chỉ giữ chiều bất thường.

**Linh vật:** `GET /insights/mascot` trả tâm trạng được chọn nhiều nhất trong **7 ngày** để linh vật trang Insight thể hiện. Người dùng chọn hoặc tắt linh vật trong hồ sơ (`mascot`).

- Bốn linh vật: Mầm Xanh (`sprout`), Mèo Cam (`cat`), Ly Cà Phê (`coffee`), Máy Game (`console`). Mỗi linh vật là SVG chuyển động bằng CSS, có 5 sắc thái.
- Tâm trạng → sắc thái: `happy` → vui, `neutral` → bình thường, `angry` → giận, `sad` → buồn, `very-bad` → rất buồn; chưa có tâm trạng trong 7 ngày → bình thường.
- Tuần có rủi ro cao (`calm`): không hiện sắc thái giận (thay bằng bình thường) và tắt tương tác với con trỏ.
- `prefers-reduced-motion`: tắt mọi chuyển động lặp.

**Báo cáo** (`ReportService.java`)

1. Người dùng mở trang báo cáo → `GET /reports`.
2. Người dùng yêu cầu báo cáo tuần hoặc tháng → `POST /reports {type}`. Backend tạo báo cáo cho **tuần (thứ Hai–Chủ nhật) hoặc tháng gần nhất đã kết thúc** theo múi giờ hồ sơ; nếu kỳ đó đã có báo cáo thì trả báo cáo cũ.
3. Worker tính snapshot: số ngày có dữ liệu, số bài, trung bình các chỉ số, chuỗi ngày viết, so sánh với kỳ trước, cảm xúc/chủ đề hàng đầu, ngày tốt nhất và ngày thấp nhất (cần ít nhất 2 ngày có điểm khác nhau).
4. Người dùng mở báo cáo; tiêu đề các bài liên quan được giải mã lúc này.
5. Tự động: mỗi giờ, scheduler xếp báo cáo tuần vào thứ Hai và báo cáo tháng vào ngày 1 (theo giờ địa phương) cho mọi người dùng.

**Làm mới insight theo lịch** (`InsightRefreshScheduler`, bật bằng `mylog.insights.refresh.enabled`): mỗi 15 phút kiểm tra người dùng đang ở giờ địa phương `local-hour` (mặc định 3 giờ sáng), làm mới **một lần mỗi ngày** và chỉ khi nhật ký/check-in đã thay đổi; mặc định không gọi AI (`ai-narrative: false`).

## 4. Luồng phụ và ngoại lệ

- `range` khác `7d`/`30d`/`90d`: `400`.
- Dữ liệu ít hơn ngưỡng mẫu: không tạo insight; giao diện hiện trạng thái trống thân thiện.
- Kỳ báo cáo không có dữ liệu: báo cáo vẫn được tạo với câu chữ tự nhiên ("chưa đủ dữ liệu").
- **Tạo lại báo cáo:** mỗi người dùng được tạo lại **1 lần mỗi tuần** (thứ Hai–Chủ nhật theo giờ địa phương); lần thứ hai trả `409` "Bạn đã tạo lại bản nhìn lại trong tuần này." Phiên bản cũ giữ nguyên. Local có thể tắt giới hạn (`mylog.reports.weekly-regenerate-limit=false`).
- Vượt quota làm mới insight (20/giờ) hoặc tạo báo cáo (10/giờ): `429`.

## 5. Business rule

- Chuỗi ngày viết chỉ tính ngày có nhật ký (ngày chỉ có check-in không tính) và có thể kết thúc hôm qua.
- Liên hệ cần cặp mẫu đủ và có biến thiên.
- Số thập phân trong câu chữ dùng dấu phẩy kiểu Việt Nam.
- Báo cáo bất biến: tạo lại sinh `version` mới, không sửa bản cũ.

## 6. API liên quan

Xem bảng API ở [README](README.md#4-api-contract).

## 7. Giao diện web và mobile

### Quyết định gộp Tổng quan — 2026-12-16

> Bố cục Tổng quan đã được thay bằng quyết định ngày 2026-12-25 bên dưới (web và mobile). Các quy tắc so sánh, polling, availability và tự yêu cầu kỳ mới vẫn áp dụng.

Người dùng đã đồng ý triển khai phương án trong phiên làm việc ngày 2026-12-16. Phần này thay thế các mô tả vị trí báo cáo cũ bên dưới; các quy tắc tính toán, consent và phiên bản giữ nguyên.

- Tổng quan có ba góc nhìn: **Gần đây** (mặc định), **Nhìn lại tuần**, **Nhìn lại tháng**. Check-in hôm nay và linh vật nằm trước bộ chọn, không đổi theo kỳ báo cáo.
- Gần đây chọn 7/30/90 ngày, ghi rõ khoảng ngày theo múi giờ hồ sơ. Bốn chỉ số theo khoảng đã chọn; chỉ so sánh khi có đủ dữ liệu cả hai khoảng. Với 90 ngày chưa có dữ liệu 90 ngày trước trong API nên không hiện so sánh.
- So sánh dữ liệu gần đây cần ít nhất 3 ngày có giá trị cho từng chỉ số ở mỗi khoảng; chênh dưới 0,3 điểm hoặc 15 phút ngủ là gần như nhau. Stress giảm là chiều tốt. Biểu đồ vẫn cho chọn tâm trạng/stress/cả hai; đường trung bình 7 ngày giữ cách tính hiện có của từng client.
- Góc nhìn tuần/tháng dùng snapshot báo cáo bất biến, không dùng dữ liệu dashboard hiện tại để tính lại. Hiện một báo cáo tại một thời điểm: bốn chỉ số, tóm tắt, so sánh kỳ trước, ngày nổi bật, sắc thái, chủ đề và biểu đồ. Người dùng chọn kỳ cũ; mỗi kỳ mặc định dùng phiên bản mới nhất.
- Giữ tạo lại (quota cũ), CSV/PDF, đường dẫn chi tiết cũ. Quay lại Tổng quan giữ góc nhìn và id báo cáo đã chọn. Mở bài liên quan rồi quay lại cũng giữ kỳ qua trạng thái URL.
- Góc thấu hiểu bỏ báo cáo tuần/tháng; giữ nhận định có căn cứ, kiểu suy nghĩ/hành trình và tự chăm sóc. Lối vào báo cáo chuyển về Tổng quan.
- Web hiển thị báo cáo đầy đủ trong vùng nội dung chung; mobile hiển thị tóm tắt và nội dung báo cáo tại Tổng quan, thao tác tạo lại/chia sẻ ở màn chi tiết hiện có.
- Tự yêu cầu kỳ vừa kết thúc khi có ít nhất 3 ngày viết trong 90 ngày và chưa có báo cáo của kỳ đó, chỉ khi chức năng tạo báo cáo khả dụng. Không tự thử lại liên tục khi yêu cầu thất bại.
- `GET /reports/availability` trả `{enabled}` cho người đã đăng nhập: cho biết cấu hình xử lý báo cáo đã bật, không phải kiểm tra sức khỏe worker. Khi tắt, vẫn đọc báo cáo cũ, ngừng polling bản chờ và hiện thông báo tạm chưa thể tạo. Khi trạng thái khả dụng chưa tải được, không tự tạo/poll; có nút thử lại.
- `POST /reports` và `POST /reports/{id}:regenerate` trả `503` với code `REPORTS_UNAVAILABLE` khi chức năng tắt, không enqueue hoặc tiêu thụ lượt tạo lại. Không tự bật worker trong thay đổi giao diện.
- Polling chỉ khi báo cáo `PENDING`/`PROCESSING`, chức năng khả dụng và màn đang được xem; dừng khi terminal, rời màn hoặc sau 2 phút. Hết thời gian hiện lời nhắn chờ lâu và nút kiểm tra lại; không tự đổi snapshot hay tạo phiên bản mới.
- Loading, thiếu dữ liệu, lỗi và trạng thái chờ của báo cáo độc lập với check-in và dữ liệu Tổng quan.

**Trạng thái triển khai đợt gộp:** Backend / Web: **đã kiểm chứng** bằng kiểm thử synthetic; Mobile: **xong**, đã kiểm tra TypeScript, lint và xuất bundle Android, chưa kiểm chứng tương tác native/iOS. Xác nhận thiết kế trong phiên; trạng thái spec tổng thể vẫn theo quy trình merge của repository.

- Web: `/dashboard` chứa dữ liệu gần đây và snapshot tuần/tháng; `/insight` chứa nhận định có căn cứ, kiểu suy nghĩ/hành trình, tự chăm sóc. `/reports/{id}/print` vẫn dùng cho chi tiết/in.
- Mobile: xem [Tổng quan mobile](#tổng-quan-mobile--2026-12-25).
- Linh vật Tổng quan nói số liệu người dùng 7 ngày gần nhất (linh vật ở Góc thấu hiểu đã bỏ từ 2026-12-25); không bịa khi thiếu dữ liệu. Chọn `off` thì ẩn; tuần `calm` không hiện mặt giận. Mobile vẫn dùng SVG/CSS web sinh vào `generated.ts` qua `scripts/generate-mascots.mjs` và WebView; tôn trọng giảm chuyển động. Kỳ báo cáo không đổi check-in/linh vật hôm nay hay consent/safety.
- Xuất báo cáo vẫn theo contract cũ: CSV có BOM/chặn công thức bảng tính; mobile tạo tệp trong cache, chia sẻ rồi dọn tệp. PDF phản ánh snapshot đang xem.

### Thiết kế thử nghiệm Tổng quan web — 2026-12-19

Người dùng yêu cầu triển khai riêng Tổng quan để xem và chốt hướng thiết kế. Phạm vi là web `/dashboard`; mobile và các trang khác chưa áp dụng. Đây là bản thử được phép triển khai trong phiên, chưa phải phê duyệt thiết kế cuối cùng hay xác nhận toàn bộ UC.

- Điều chỉnh sau khi người dùng xem bản thử: bản mềm hóa đầu tiên làm mất phong cách cũ. Giữ nhận diện Neo-Brutalism/scrapbook: mực đen, điểm nhấn lime, nhãn có viền, bóng cứng và băng dính trang trí có chọn lọc. Không đổi sang bảng màu nâu hoặc nút dạng viên thuốc xuyên trang.
- Khối chào giữ tờ giấy kem bo góc bất đối xứng theo mẫu, nét vẽ tay ở mép; khôi phục viền đen rõ, bóng cứng, băng dính và nhãn lime cho chữ nhấn. Không có dấu ngoặc kép, nền vải hoặc xoay nội dung chức năng.
- Người dùng đã chốt hướng thiết kế sau điều chỉnh trong phiên; trạng thái xác nhận tổng thể của UC vẫn theo quy trình merge. Theo yêu cầu tiếp theo, linh vật Tổng quan web tăng từ 136 px lên khoảng 220–280 px tùy chiều rộng màn hình, tối đa bằng chiều rộng khả dụng. Desktop dành 5/12 cột cho linh vật, 7/12 cho lời chào; màn hẹp xếp dọc. Giữ nguyên biểu cảm, chuyển động, lựa chọn/off/calm và kích thước ở nơi khác.
- Kiểm chứng tăng kích thước: TypeScript và ESLint đạt; kiểm tra trình duyệt với profile synthetic `sprout` đo được 280 px ở viewport 1280 px và 220 px ở viewport 390 px, cả hai không tràn ngang; đã xem ảnh desktop. Không tạo/chỉnh dữ liệu tài khoản thật để kiểm tra.
- Bốn chỉ số dùng mảng màu không viền riêng (tâm trạng xanh, áp lực hồng đào, năng lượng vàng, giấc ngủ tím), đặt chung trong một mặt giấy trắng có viền/bóng cứng. Số liệu lớn, icon dạng nhãn vuông bo góc; màu nền không biểu thị đánh giá tốt/xấu. Cách gom này giữ phong cách cũ mà giảm số khung bao lặp lại.
- Biểu đồ xu hướng giữ khung đen và bóng cứng ngoài, không có khung lồng bên trong. Các mục phụ dùng khoảng trắng, đường chia và nền nhẹ thay cho viền đen quanh mọi mục. Bộ chọn góc nhìn/khoảng ngày trở về dáng nút bo góc vừa, trạng thái chọn lime.
- Bộ chọn góc nhìn và khoảng ngày giữ nhãn, trạng thái chọn rõ, có focus bàn phím và vùng bấm phù hợp. Bố cục 4 chỉ số trên desktop, 2 trên màn hẹp, 1 trên màn rất nhỏ; chữ dài không gây tràn ngang.
- Chỉ đổi trình bày. Giữ nguyên dữ liệu, check-in, linh vật/off/calm, múi giờ, lựa chọn kỳ trong URL, availability, polling, xuất báo cáo và safety. Thiết kế không lan sang trang in PDF hoặc component dùng chung ở trang khác.
- Nghiệm thu: xem desktop/màn hẹp bằng dữ liệu synthetic; kiểm tra không cắt chữ/khung, điều hướng góc nhìn/khoảng ngày và các kiểm thử Tổng quan hiện có. Tôn trọng giảm chuyển động; chỉ phần tử tương tác mới có phản hồi nhấn/hover.

**Trạng thái triển khai bản thử:** Web đã chỉnh lại theo phản hồi giữ phong cách cũ; ESLint đạt, kiểm thử chuyển Gần đây/tuần/tháng và không tràn ngang đạt trên Chromium desktop/khổ điện thoại (2 test), đã xem ảnh desktop. Bản thử đầu đã qua TypeScript và đủ 20 kiểm thử Tổng quan; đợt điều chỉnh chỉ đổi CSS và thêm lại component băng dính có sẵn. Google Fonts không tải được trong môi trường kiểm tra nên ảnh dùng font dự phòng. Mobile chưa áp dụng. Chờ người dùng xem và chốt thiết kế.

### Kệ sách tuần trên web — 2026-12-24

> Vị trí của kệ, note, thói quen và việc nhỏ đã đổi theo quyết định ngày 2026-12-25 bên dưới.

Người dùng chọn thiết kế qua bản thử và yêu cầu áp dụng vào web. Phạm vi: góc nhìn **Nhìn lại tuần** của `/dashboard`. Góc nhìn tháng, trang in và mobile giữ nguyên. Phần này thay cho ô chọn kỳ và khung báo cáo nằm sẵn trong trang ở góc nhìn tuần.

- **Kệ sách:** mỗi báo cáo tuần (phiên bản mới nhất) là một cuốn, mới nhất bên trái và màu lime. Mỗi kệ là một quý, có nhãn tháng; dưới 1024 px mỗi kệ là một tháng. Tuần thuộc quý/tháng của ngày thứ Hai. Chuyển kệ bằng nút trước/sau hoặc ô chọn kệ. Tuần không có báo cáo thì bỏ qua, không để chỗ trống hay lời nhắc.
- Kệ cũ nhất đang hiện mà API còn trang thì web tự tải trang tiếp theo; ô chọn chỉ liệt kê các kệ đã tải. API không đổi.
- **Mở sách:** bấm sách mở pop-up hai trang (một cột trên màn hẹp), id báo cáo nằm trên URL (`report=`). Đóng bằng nút, phím Esc hoặc bấm ra ngoài; kệ dừng ở kệ của tuần vừa xem. Có nút sang tuần trước/sau, kể cả qua kệ khác. Tạo lại, CSV, in/PDF nằm trong pop-up.
- Sách mới tạo tự động **không** tự bật pop-up; sách đang xử lý có viền nét đứt và danh sách được kiểm tra lại tối đa 2 phút.
- Nội dung sách lấy từ snapshot: tóm tắt, bốn chỉ số so tuần trước, biểu đồ tâm trạng/áp lực, sắc thái, chủ đề, ngày nổi bật. Riêng **thói quen trong tuần** đọc từ dữ liệu tự chăm sóc hiện tại (báo cáo không lưu thói quen) và chỉ hiện thói quen có ít nhất một ngày được đánh dấu trong tuần đó; trang in không có mục này.
- **Note nhận định ("AI nhận định về bạn"):** phần riêng dưới kệ, là các thẻ "Điều mình nhận ra về bạn" ([06](../06-thinking-patterns.md), [15](../15-reflection-journey.md)) đang hiện (`GET /patterns?scope=journey`, tối đa 3 theo quy tắc backend), **không** phải nhận định thống kê 30 ngày; thống kê vẫn ở Góc thấu hiểu. Note góc vuông có tên, chủ đề, câu nhận xét, số bài; câu trích, phản hồi và kế hoạch xem ở Góc thấu hiểu. Bấm ghim là gỡ note, có "Hoàn tác" trong 6 giây rồi mới gọi `PATCH /patterns/{id} {status: HIDDEN}` (chưa có API khôi phục). Rời góc nhìn tuần thì lưu ngay. Chưa bật consent `THINKING_PATTERNS` thì hiện lời giải thích và liên kết tới Góc thấu hiểu; không bật consent tại đây.
- **Thói quen tuần này:** thói quen `ACTIVE` của mục tiêu `ACTIVE`, đánh dấu các ngày đến lịch từ thứ Hai tới hôm nay theo múi giờ của thói quen, dùng API UC-16.
- **Việc nhỏ hôm nay (task):** là mục tiêu UC-16 không có thói quen: mục tiêu `ACTIVE` đã tới ngày bắt đầu và mục tiêu hoàn thành trong hôm nay (theo `updatedAt`, múi giờ hồ sơ). Đánh dấu đổi `ACTIVE`/`COMPLETED`; thêm mới tạo mục tiêu nhóm `CUSTOM`. Việc chưa xong tiếp tục hiện ngày sau. Mục tiêu có thói quen không hiện ở đây vì hoàn thành nó sẽ khóa thói quen. Sửa/xóa ở Góc thấu hiểu.
- **Màu:** theo theme người dùng chọn ([UC-04](../02-profile-consent/UC-04-onboarding-profile.md)), mặc định Giấy mực; bảng màu ở [THEME_PALETTES.md](../../front-end/THEME_PALETTES.md); màu gáy và note chỉ để trang trí. Không dùng băng dính trong phần này. Mọi chuyển động tắt khi người dùng bật giảm chuyển động.

**Trạng thái triển khai:** Web: **đã kiểm chứng** ngày 2026-12-24 bằng TypeScript, ESLint và Playwright với API giả lập trên Chromium desktop/khổ điện thoại (`weekly-bookshelf.spec.ts`, `overview-reports.spec.ts`): chuyển kệ quý/tháng, tải trang cũ, mở/đóng và lật tuần qua kệ khác, bàn phím và trả focus, gỡ note và hoàn tác, note khi chưa bật consent, đánh dấu thói quen, thêm và hoàn thành việc nhỏ. Chưa chạy với backend thật; `report-detail.spec.ts` đã cập nhật nhưng cần backend local. Backend: không đổi. Mobile: chưa làm.

### Tổng quan là trang dữ liệu, Góc thấu hiểu để suy ngẫm (web) — 2026-12-25

Người dùng chốt trong phiên ngày 2026-12-25. Phạm vi: `/dashboard` và `/insight` trên web; API không đổi; mobile có mục riêng bên dưới. Trên web, phần này **thay** quyết định ba góc nhìn ngày 2026-12-16, bố cục bản thử 2026-12-19, vị trí note/thói quen/việc nhỏ ngày 2026-12-24 và tủ sách hai kệ ở Góc thấu hiểu. Các quy tắc tính toán, consent, polling, availability và xuất báo cáo giữ nguyên.

**Tổng quan (`/dashboard`)**

- **Không còn ba góc nhìn.** Thứ tự: lời chào, ngày và chuỗi ngày viết, nút viết và check-in; kệ sách tuần; số liệu; nhịp 30 ngày; kỷ niệm gần đây; hỗ trợ.
- **Kệ sách tuần** luôn hiện. Bấm sách mở pop-up như mô tả ngày 2026-12-24. Chưa có cuốn nào vẫn hiện kệ và ghi còn mấy ngày viết nữa thì có cuốn đầu tiên (thay thẻ gợi ý cho người mới). Kỳ tuần vừa kết thúc được tự yêu cầu theo đúng điều kiện cũ, nay ngay khi mở Tổng quan.
- **Nhìn lại tháng** mở bằng nút trên kệ (`?view=monthly`), có nút quay lại. Link cũ `?view=weekly&report=` mở đúng cuốn sách; `?view=monthly&report=` mở đúng tháng.
- **Linh vật** đứng cạnh kệ với bong bóng lời thoại, vẫn nói cảm xúc 7 ngày; giữ quy tắc `off`, `calm` và liên kết công cụ dịu.
- **Khoảng thời gian** là một dropdown 7/30/90 ngày (mặc định 30, lưu ở `range=`), áp dụng cho chỉ số, xu hướng, cảm xúc, sắc thái và chủ đề.
- **Ẩn phần chưa có dữ liệu:** chỉ số, biểu đồ, cảm xúc, sắc thái, chủ đề, kỷ niệm trống thì không hiện, phần còn lại giãn ra. Thiếu vài chỉ số thì có một dòng gợi ý check-in thêm. Cả khoảng trống nhưng 90 ngày có dữ liệu: giữ dropdown và mời xem khoảng dài hơn. Chưa có dữ liệu nào trong 90 ngày: thay khu số liệu bằng thẻ mời viết. **Đang tải và lỗi không bao giờ bị ẩn**; lỗi có nút thử lại.
- **Nhịp của bạn trong 30 ngày** chuyển từ Góc thấu hiểu sang, luôn tính 30 ngày. Mỗi nhận định có nút xem căn cứ và ẩn, kèm lời nhắc không phải kết luận tuyệt đối. Khi chưa có nhịp nào thì chỉ còn một dòng với nút Làm mới (việc tính theo lịch mặc định tắt nên không được giấu nút này); người chưa có dữ liệu thì không hiện.

**Góc thấu hiểu (`/insight`)**

- **AI nhận định về bạn:** thẻ "Điều mình nhận ra về bạn" ([06](../06-thinking-patterns.md), [15](../15-reflection-journey.md)) là note ghim, tối đa 3. Bấm ghim để gỡ, hoàn tác trong 6 giây rồi mới gọi `PATCH HIDDEN`. Trên note có "Đúng vậy" (lưu rồi mở kế hoạch 3 tuần), "Không hẳn" (mở phần chọn lý do) và "Xem câu bạn đã viết". Pop-up hai trang giữ câu trích, phản hồi, kế hoạch và theo dõi; id ở `book=`. Bật, tắt, đồng ý bản mới và làm mới nằm tại đây.
- **Thói quen tuần này** và **Mục tiêu của bạn:** xem [UC-16](../09-selfcare/UC-16-goals-habits.md).
- Lối vào Hộp lưu giữ ([16](../16-keepsakes/README.md)) ở cuối trang.

**Kiểu dáng chung:** theo bản demo kệ sách tuần: tiêu đề viết tay có vệt lime, khung viền đen dày với bóng cứng, màu theo theme ([UC-04](../02-profile-consent/UC-04-onboarding-profile.md)), mặc định Giấy mực. Màn hẹp xếp một cột, không tràn ngang.

**Trạng thái triển khai:** Web: đã kiểm chứng ngày 2026-12-25 bằng TypeScript, ESLint và Playwright với API giả lập trên Chromium desktop/khổ điện thoại (`overview-reports.spec.ts`, `weekly-bookshelf.spec.ts`, `insight-notes.spec.ts`). `pattern-insights.spec.ts`, `insight-mascot.spec.ts`, `report-detail.spec.ts`, `data-reset.spec.ts` cần backend và Mailpit local: đã cập nhật theo bố cục mới, chưa chạy lại. Mobile: xem hai mục dưới.

### Tổng quan mobile — 2026-12-25

Người dùng duyệt qua bản thử bấm được trong phiên ngày 2026-12-25. Cùng nội dung với Tổng quan web ở trên, xếp một cột. Khác web ở các điểm:

- **Thứ tự:** lời chào, ngày và chuỗi ngày viết; nút check-in và viết ([04](../04-checkin.md)); kệ sách; số liệu; nhịp 30 ngày; Kệ ký ức (4 bài gần nhất, dạng danh sách, chạm để mở bài); hỗ trợ.
- **Kệ sách tuần** cuộn ngang, chia theo tháng của ngày đầu tuần, mới nhất bên trái, có nút "Cũ hơn" khi còn trang cũ. Linh vật và bong bóng lời thoại đứng phía trên sách.
- **Chạm sách** mở màn `/report/[id]`: nội dung trên trang sách, nút sang kỳ cũ hơn/mới hơn (trong các kỳ của trang đầu danh sách), CSV, PDF và tạo lại. Nút quay lại của điện thoại trở về kệ.
- **Nhìn lại tháng** là màn riêng `/monthly`, mở bằng nút "Xem tháng" trên kệ; tham số `report` giữ tháng đang xem.
- **Khoảng thời gian** là ba nút 7/30/90 ngày (mặc định 30, tham số `range`) thay cho dropdown.
- Tiêu đề dùng chữ viết tay Patrick Hand đóng kèm app; màu theo theme người dùng chọn ở tab Tôi ([UC-04](../02-profile-consent/UC-04-onboarding-profile.md)).
- Góc thấu hiểu trên mobile không còn "Nhịp của bạn trong 30 ngày"; bố cục mới xem mục dưới.
- **Kiểu dáng khung (duyệt 2026-12-25 qua bản thử):** áp dụng cho Tổng quan, danh sách nhật ký ([UC-09](../03-journal/UC-09-read-search-entries.md)) và màn viết ([UC-08](../03-journal/UC-08-write-save-entry.md)). Khung là tờ giấy viền mực vẽ tay: góc không đều, cạnh hơi cong, giữ viền đen và bóng cứng. Bốn chỉ số nằm chung một tờ, mỗi ô một màu nhạt không mang nghĩa tốt hay xấu. Biểu đồ không có khung lồng bên trong. Tâm trạng, sắc thái và chủ đề không đóng khung. Kệ ký ức là một tờ chung. Mục đang chọn (khoảng thời gian, chuỗi biểu đồ) được tô bút dạ lime. Kệ sách, linh vật, note ghim, thư, huy chương và các màn khác giữ hình vẽ cũ.

### Góc thấu hiểu mobile — 2026-12-25

Người dùng duyệt qua bản thử bấm được trong phiên ngày 2026-12-25. Cùng nội dung với Góc thấu hiểu web ở trên, xếp một cột: note ghim, thói quen tuần này, mục tiêu. Khác web ở các điểm:

- **AI nhận định về bạn:** gỡ note thì dòng "Đã gỡ… Hoàn tác" hiện ngay tại chỗ note đó trong 6 giây rồi mới gọi `PATCH HIDDEN`. Rời tab hoặc đưa app xuống nền thì chốt việc gỡ ngay. Gỡ không thành công thì note hiện lại và có báo lỗi.
- **Chạm "Xem câu bạn đã viết"** mở pop-up một trang: câu trích, phản hồi, kế hoạch 3 tuần, theo dõi. "Đúng vậy" lưu rồi mở kế hoạch; "Không hẳn" mở phần chọn lý do.
- **Thói quen và mục tiêu:** xem [UC-16](../09-selfcare/UC-16-goals-habits.md).
- Không còn linh vật nói sắc thái ở tab này (giống web); linh vật ở Tổng quan giữ nguyên.
- Cuối trang có lối vào [Hộp lưu giữ](../16-keepsakes/README.md). Khi có thư đến ngày mở, đầu Tổng quan hiện một thẻ nhỏ (UC-18).


## 8. Tiêu chí chấp nhận

- [x] Dashboard, insight và báo cáo tuần có phiên bản chỉ trong phạm vi chủ sở hữu; dashboard 30 ngày chịu được 10.000 bài synthetic (`M4IntegrationTest`).
- [x] Làm mới chỉ xét 30 ngày gần nhất; AI chỉ diễn đạt lại khi có consent và qua kiểm tra; insight đã ẩn không hiện lại; linh vật theo 7 ngày (`InsightPatternIntegrationTest`).
- [x] Các bộ phát hiện mẫu hình (`PatternDetectorsTest`), chuỗi ngày và liên hệ (`InsightCalculationsTest`).
- [x] Template tiếng Việt, không có từ nguyên nhân/chẩn đoán; validator chặn số bịa, nguyên nhân, liên hệ (`InsightNarrativeTest`).
- [x] Báo cáo theo yêu cầu có so sánh, điểm nổi bật, tiêu đề chỉ cho chủ sở hữu; làm mới insight theo lịch chạy một lần mỗi ngày địa phương và chỉ khi có dữ liệu mới (`ReportDetailIntegrationTest`); kỳ báo cáo đúng khi đổi giờ mùa hè, năm nhuận (`ReportPeriodTest`); giới hạn tạo lại (`ReportRegenerationLimitTest`); câu chữ báo cáo (`ReportNarrativesTest`).
- [x] Web: `dashboard-spectrum.spec.ts`, `insight-mascot.spec.ts`, `pattern-insights.spec.ts`, `report-detail.spec.ts`.
- [x] Đợt gộp 2026-12-16: `ReportAvailabilityTest`, `ReportAvailabilityHttpTest`, `ReportRegenerationLimitTest`, `ReportPeriodTest`, `ReportNarrativesTest` (9 test); `overview-reports.spec.ts` (20 test trên desktop/khổ điện thoại, mock API synthetic); web production build, TypeScript và lint các file đổi; mobile TypeScript/lint và xuất bundle Android. Chưa chạy lại integration PostgreSQL hay kiểm tra native/iOS cho bố cục mới.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | Các test ở mục 8 |
| Web | đã kiểm chứng | Playwright ở mục 8 |
| Mobile | đang làm | Góc thấu hiểu mới 2026-12-25: đạt TypeScript, lint, test logic, bundle Android và Playwright trên Expo web với API giả lập ở khổ 360/390 (đủ dữ liệu, trống, chưa bật consent, lỗi mạng); chưa thử trên điện thoại. Tổng quan mới 2026-12-25: đạt TypeScript, lint, 5 test logic (`tests/reports.test.mjs`), bundle Android; Playwright trên Expo web với API giả lập ở khổ 360/390 cho đủ dữ liệu, thiếu chỉ số, người mới, khoảng trống, đang chuẩn bị, chức năng tắt và lỗi mạng. Chưa thử trên điện thoại hoặc iOS. Các ghi nhận sau là của bố cục cũ: tab Tổng quan và Góc thấu hiểu, báo cáo, góc nhìn, linh vật (Playwright chỉ đọc trên Expo web; 4 linh vật × 5 biểu cảm từ đúng tài liệu HTML của WebView). 2026-12-03, Android emulator với backend local: danh sách tuần (gộp phiên bản), chi tiết báo cáo, tạo lại (polling tới khi sẵn sàng), góc nhìn làm mới/căn cứ SVG/căn cứ tỉ lệ/ẩn. Chưa kiểm chứng trên iOS; nhánh `409` của nút tạo lại chưa thử trên UI vì local tắt giới hạn tuần. Cũng ngày 2026-12-03, trên emulator: thẻ trung bình 30 ngày với 7/30/90 ngày; biểu đồ xu hướng ở cả ba chế độ; sắc thái %; chủ đề; hộp hỗ trợ mở màn hỗ trợ an toàn; "Tải CSV" và "Lưu PDF" mở bảng chia sẻ đúng tên tệp và xóa tệp tạm sau đó. PDF chỉ kiểm tra là tệp hợp lệ 1 trang, chưa mở xem nội dung |

## 10. Câu hỏi mở

- Xem câu hỏi 1 ở [README](README.md#8-câu-hỏi-mở) về báo cáo khi worker tắt.
