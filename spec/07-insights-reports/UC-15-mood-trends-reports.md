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

- **Web:**
  - `app/(app)/dashboard`: dải phổ tâm trạng, thẻ check-in.
  - `app/(app)/insight`: danh sách insight, linh vật, panel kiểu suy nghĩ.
  - `app/(app)/reports`: danh sách và chi tiết báo cáo.
- **Mobile:** hai tab riêng như nav web. Chỉ hiển thị dữ liệu backend đã có; không bịa số liệu khi thiếu dữ liệu.
  - **Chuỗi lửa:** như huy hiệu "🔥 N ngày liên tục" trên thanh điều hướng web, mobile hiện huy hiệu lửa `currentJournalStreak` (từ `GET /dashboard`) dưới lời chào ở tab Nhật ký; chuỗi bằng 0 thì hiện lời mời viết hôm nay. Ô "ngày liên tục" ở Tổng quan giữ nguyên.
  - Tab **Tổng quan** (`(app)/(tabs)/dashboard.tsx`, thành phần ở `src/features/overview`):
    - Thẻ check-in hôm nay ([04-checkin](../04-checkin.md)), linh vật (như dashboard web, ẩn khi hồ sơ chọn `off`), chọn 7/30/90 ngày, ô số liệu (số trang, chuỗi hiện tại, chuỗi dài nhất).
    - **Trung bình 30 ngày qua** (như `MetricCard` của web): tâm trạng, stress, năng lượng, giấc ngủ, mỗi ô so với 30 ngày trước đó từ `GET /dashboard?range=90d`; cần ít nhất 3 ngày có giá trị ở mỗi khoảng, chênh nhỏ hơn 0,3 điểm (15 phút ngủ) là "gần như"; mũi tên xanh khi thay đổi tốt (stress giảm là tốt).
    - **Xu hướng** (như `MoodStressTrendChart` của web, vẽ bằng `react-native-svg`): chọn Tâm trạng/Stress/Cả hai; chấm mờ là điểm từng ngày, đường đậm là trung bình 7 ngày. Khác web: trục ngày đủ mọi ngày của khoảng đã chọn và trung bình 7 ngày tính theo ngày lịch (web dùng các điểm có dữ liệu).
    - Biểu đồ cột số trang theo ngày; thanh tâm trạng bạn chọn (số bài); sắc thái trong lời viết theo **% bài đã phân tích** như web; chủ đề nổi bật kèm số bài.
    - Ô "Cần sự trợ giúp khẩn cấp?" với nút "Mở hỗ trợ" mở màn hỗ trợ an toàn (như `SafetyModal` trên dashboard web; chỉ hiện nguồn hỗ trợ backend đã duyệt).
  - Tab **Góc thấu hiểu** (`(app)/(tabs)/insights.tsx`, thành phần ở `src/features/insights/`), theo thứ tự như trang Insight của web:
    - Linh vật.
    - **Bản nhìn lại:** chọn Tuần/Tháng; mỗi kỳ chỉ hiện phiên bản mới nhất; bản mới nhất nổi bật, kèm "Các kỳ trước" (4 tuần hoặc 1 tháng). Như web, khi có ít nhất 3 ngày viết trong 90 ngày mà chưa có bản của kỳ vừa kết thúc thì tự `POST /reports` một lần mỗi lần mở tab; trong lúc `PENDING`/`PROCESSING` tab tự tải lại mỗi 4 giây.
    - **Chi tiết** (`(app)/report/[id].tsx`): lời tóm tắt (ghi chú khi `AI_ASSISTED`), 4 chỉ số kèm mũi tên so với kỳ trước, số ngày viết và chuỗi dài nhất, ngày dễ chịu và nặng nề nhất (mở bài viết hôm đó), sắc thái và chủ đề so với kỳ trước, lời nhắc không chẩn đoán. Nút "Tạo lại với dữ liệu mới" theo `GET /reports/regeneration`: đã dùng lượt thì tắt nút và báo ngày mở lại; `409` báo "Tuần này bạn đã dùng lượt tạo lại."; thành công thì chuyển sang phiên bản mới, tự tải lại mỗi 5 giây tới khi sẵn sàng. "Tải CSV" (cùng cột với `downloadReportCsv` của web, có BOM và chặn công thức bảng tính) và "Lưu PDF" (bản in cùng nội dung màn chi tiết, tạo bằng `expo-print`) tạo tệp trong cache rồi mở bảng chia sẻ của hệ điều hành; tệp bị xóa sau khi chia sẻ.
    - **Nhịp của bạn trong 30 ngày:** góc nhìn từ bộ phát hiện mẫu hình (lọc như web), nút "Làm mới" (`POST /insights:refresh`), nhãn "AI diễn đạt lại", "Xem căn cứ" (cột theo ngày vẽ bằng `react-native-svg`, hoặc câu tỉ lệ với chủ đề/sắc thái) và "Ẩn nhận định này".
    - **Điều mình nhận ra:** kiểu suy nghĩ ([06-thinking-patterns](../06-thinking-patterns.md)).
    - Thẻ theo dõi thói quen và mục tiêu tự chăm sóc ([UC-16](../09-selfcare/UC-16-goals-habits.md)); tải lại khi bắt đầu kế hoạch 3 tuần từ một kiểu suy nghĩ.
  - **Lời nhắn của linh vật khác nhau theo tab:** Tổng quan nói về **số liệu của người dùng** (số bài và cảm xúc chọn nhiều nhất trong 7 ngày từ `/insights/mascot`, chuỗi ngày viết từ dashboard); Góc thấu hiểu nói về **điều AI nhận ra** (sắc thái nổi bật trong lời viết 30 ngày từ `topEmotions` của dashboard, chỉ từ bài đã phân tích). Chưa có bài được phân tích thì nói rõ là chưa có, không bịa. Tuần `calm`: Tổng quan dùng lời nhắn nhẹ nhàng (kèm lối vào trang viết); Góc thấu hiểu giữ câu trung tính về sắc thái (ghi rõ không phải chẩn đoán); cả hai không hiện mặt giận.
  - **Linh vật:** dùng đúng SVG + CSS của component web (`features/insights/components/mascots`), sinh vào `src/features/mascot/generated.ts` bằng `scripts/generate-mascots.mjs` và hiển thị trong WebView (bản Expo web chèn thẳng markup); chạy lại script khi web đổi hình. Biểu cảm theo `GET /insights/mascot` với cùng quy tắc web: tâm trạng → biểu cảm (`very-bad` → `vsad`, không có tâm trạng → `normal`), tuần `calm` không hiện mặt giận và dùng lời nhắn nhẹ nhàng. Đổi biểu cảm bằng `data-mood` để CSS tự chuyển cảnh; tắt mọi chuyển động khi bật giảm chuyển động. Mobile không có hiệu ứng mắt nhìn theo con trỏ của web. Danh sách linh vật theo giá trị `mascot` mà backend chấp nhận ([UC-04](../02-profile-consent/UC-04-onboarding-profile.md)).

## 8. Tiêu chí chấp nhận

- [x] Dashboard, insight và báo cáo tuần có phiên bản chỉ trong phạm vi chủ sở hữu; dashboard 30 ngày chịu được 10.000 bài synthetic (`M4IntegrationTest`).
- [x] Làm mới chỉ xét 30 ngày gần nhất; AI chỉ diễn đạt lại khi có consent và qua kiểm tra; insight đã ẩn không hiện lại; linh vật theo 7 ngày (`InsightPatternIntegrationTest`).
- [x] Các bộ phát hiện mẫu hình (`PatternDetectorsTest`), chuỗi ngày và liên hệ (`InsightCalculationsTest`).
- [x] Template tiếng Việt, không có từ nguyên nhân/chẩn đoán; validator chặn số bịa, nguyên nhân, liên hệ (`InsightNarrativeTest`).
- [x] Báo cáo theo yêu cầu có so sánh, điểm nổi bật, tiêu đề chỉ cho chủ sở hữu; làm mới insight theo lịch chạy một lần mỗi ngày địa phương và chỉ khi có dữ liệu mới (`ReportDetailIntegrationTest`); kỳ báo cáo đúng khi đổi giờ mùa hè, năm nhuận (`ReportPeriodTest`); giới hạn tạo lại (`ReportRegenerationLimitTest`); câu chữ báo cáo (`ReportNarrativesTest`).
- [x] Web: `dashboard-spectrum.spec.ts`, `insight-mascot.spec.ts`, `pattern-insights.spec.ts`, `report-detail.spec.ts`.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | Các test ở mục 8 |
| Web | đã kiểm chứng | Playwright ở mục 8 |
| Mobile | xong | Tab Tổng quan và Góc thấu hiểu, báo cáo, góc nhìn, linh vật (Playwright chỉ đọc trên Expo web; 4 linh vật × 5 biểu cảm từ đúng tài liệu HTML của WebView). 2026-12-03, Android emulator với backend local: danh sách tuần (gộp phiên bản), chi tiết báo cáo, tạo lại (polling tới khi sẵn sàng), góc nhìn làm mới/căn cứ SVG/căn cứ tỉ lệ/ẩn. Chưa kiểm chứng trên iOS; nhánh `409` của nút tạo lại chưa thử trên UI vì local tắt giới hạn tuần. Cũng ngày 2026-12-03, trên emulator: thẻ trung bình 30 ngày với 7/30/90 ngày; biểu đồ xu hướng ở cả ba chế độ; sắc thái %; chủ đề; hộp hỗ trợ mở màn hỗ trợ an toàn; "Tải CSV" và "Lưu PDF" mở bảng chia sẻ đúng tên tệp và xóa tệp tạm sau đó. PDF chỉ kiểm tra là tệp hợp lệ 1 trang, chưa mở xem nội dung |

## 10. Câu hỏi mở

- Xem câu hỏi 1 ở [README](README.md#8-câu-hỏi-mở) về báo cáo khi worker tắt.
