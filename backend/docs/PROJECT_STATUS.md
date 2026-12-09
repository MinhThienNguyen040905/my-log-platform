# Tiến độ mylog — đối chiếu mã nguồn ngày 2026-12-06

Tài liệu bổ trợ, tổng hợp những gì có trong repository; [spec](../../spec/mucluc.md) vẫn là nguồn sự thật về hành vi. Đợt này chỉ đọc code, cấu hình được commit, migration và test; không chạy ứng dụng, test nghiệp vụ hay truy vấn dịch vụ online. Tên test bên dưới là bằng chứng **có kiểm thử trong source**, không phải kết quả chạy lại. Kiểm tra tay trước đây chỉ được dẫn lại khi spec đã ghi rõ môi trường/ngày.

## Chạy phát triển

**Sửa lỗi khởi động 2026-12-07:** Khôi phục nguyên bản V23 `asset_deletion_queue` đã áp dụng từ nhánh data-rights (commit `28bb1154`); chuyển migration avatar chưa áp dụng sang V24 để tránh trùng version. Không repair hoặc sửa checksum lịch sử. Flyway xác thực 24 migration và áp dụng V24 thành công trên database đang cấu hình; Hibernate validate và backend khởi động thành công, liveness/readiness HTTP 200 UP. Đã kiểm tra constraint/index/RLS và quyền Data API bảng avatar; chưa kiểm chứng lại luồng upload/cleanup Cloudinary. Nhánh này chỉ khôi phục schema hàng đợi xóa file, chưa tích hợp worker/use case của nhánh data-rights.

Trong lần chạy này, cấu hình Redis thực tế trỏ localhost:6379; đã khởi động riêng service Compose `redis` và health tổng trả HTTP 200 UP. Không đổi `.env`. `check-migrations.ps1` đạt với 24 file. `ProfileAvatarIntegrationTest` chạy trên PostgreSQL/Testcontainers: 3/4 đạt, ca lease nhận một bản ghi còn lại từ ca khác; chạy riêng ca lease đạt (1/1). Đây là giới hạn cách ly dữ liệu test cần xử lý riêng, không phải lỗi checksum; chưa sửa logic avatar hoặc test trong đợt này.

**Cập nhật Redis online 2026-12-07:** Sau khi người phụ trách bổ sung cấu hình Upstash, đã kiểm tra PING qua REST và Redis TCP/TLS, cập nhật riêng `.env` bị gitignore sang `MYLOG_REDIS_URL=rediss://...` và `MYLOG_REDIS_SSL_ENABLED=true`. Backend khởi động lại thành công; đã dừng container Redis local và kiểm tra health tổng vẫn trả HTTP 200 UP. Không ghi endpoint/token thực vào tài liệu hoặc thay client Redis của ứng dụng.

Theo người phụ trách xác nhận ngày 2026-12-06, database, Redis và email đã chạy online. Backend chạy từ `backend/` bằng `./mvnw.cmd spring-boot:run`, web chạy từ `front-end/my-app-web/` bằng `npm run dev` (cài dependencies bằng `npm ci` ở lần đầu). Không cần Docker để chạy ứng dụng với cấu hình này. Compose dành cho dịch vụ local tùy chọn; integration test backend dùng Docker/Testcontainers. Không đọc hoặc sao chép giá trị secret từ `.env` trong đợt đối chiếu này.

## Phạm vi đã có code

### Bổ sung ảnh đại diện — 2026-12-06

Theo yêu cầu bổ sung hồ sơ: PUT/DELETE `/me/avatar` có `If-Match`, quota và owner authorization; JPEG/PNG chuẩn hóa JPEG 256×256. Yêu cầu tiếp theo chuyển ảnh sang Cloudinary `authenticated` (ADR-0011 thay ADR-0010); V24 thêm metadata và cleanup có lease/retry, payload hồ sơ mã hóa giữ tham chiếu, worker chuyển ảnh base64 cũ qua CAS. Web/mobile dùng URL có chữ ký. Kết quả kiểm chứng và giới hạn xem [spec hồ sơ](../../spec/02-profile-consent/README.md#7-trạng-thái-triển-khai). Phần giới thiệu “chỉ đọc source” ở đầu tài liệu chỉ áp dụng đợt rà soát tài liệu trước bổ sung này.

### Các phần trước bổ sung ảnh đại diện

| Phần | Hiện thực và bằng chứng | Giới hạn |
|---|---|---|
| Nền tảng / DB | 16 module dưới `com.mylog`; 22 migration V1–V22, 50 lệnh tạo bảng nghiệp vụ; JPA validate, outbox, idempotency, mã hóa, API/worker mode | Số lượng trong source không chứng minh DB online đã áp dụng đầy đủ |
| Tài khoản / hồ sơ | Đăng ký tạm, xác minh, login/refresh/logout, reset/đổi mật khẩu, Google, phiên, onboarding, consent; `IdentityFlowIntegrationTest`, `GoogleAuthFlowTest`, `ChangePasswordIntegrationTest` | Mobile xác minh/reset bằng mã; email deep link và iOS Google chưa hoàn tất kiểm chứng |
| Nhật ký / check-in | CRUD, nhãn, yêu thích, lịch/tìm kiếm, ảnh Cloudinary/local, rich text TipTap; `JournalCheckinIntegrationTest`, `TipTapContentTest`, `ImageInspectionServiceTest` | Mobile native dùng tentap; Expo web editor văn bản; bài có `promptQuestion` chỉ xem trên mobile. Chưa có bằng chứng đủ mọi nhánh offline/xung đột trên thiết bị thật |
| Phân tích AI | `AnalysisJobHandler`, job có lease/retry, kiểm tra consent/safety/contentVersion, OpenAI adapter; `AiPipelineIntegrationTest`, `AnalysisJobHandlerTest` | Mặc định jobs tắt/provider `none`; không suy ra được trạng thái bật hay phê duyệt của môi trường online |
| Client phân tích | Web `EntryAnalysisPanel.tsx`, mobile `journal/analysis.ts`: polling 2/4/8/16/30/30/30 giây, dừng sau khoảng 2 phút, retry và trạng thái failed/blocked | Test web có API mock; chưa kiểm chứng lại luồng provider thật |
| Companion / công cụ dịu | Web và mobile gọi `/journal-writing-suggestions`; template hoặc OpenAI có gate, công cụ thở/âm thanh và gợi ý thói quen; `WritingSuggestionServiceTest`, `CompanionHabitSuggestionServiceTest` | Các cờ mặc định tắt; web còn mock chỉ khi chủ động bật trong dev. Không có tự gửi bản nháp theo debounce như sơ đồ dự kiến cũ |
| Dashboard / insight / báo cáo | Check-in ưu tiên journal fallback, so kỳ trước, phổ cảm xúc/chủ đề, insight có evidence/ẩn/làm mới, report worker/tạo lại; `M4IntegrationTest`, `InsightPatternIntegrationTest`, `ReportDetailIntegrationTest` | p95/staging và release gate chưa có bằng chứng hoàn tất |
| Kiểu suy nghĩ | V22, consent `THINKING_PATTERNS`, thẻ/phản hồi/ẩn/kế hoạch trên cả hai client; `ThinkingPatternIntegrationTest`, `PatternExtractionIntegrationTest` | Extractor `none` mặc định; fake/OpenAI phục vụ prototype local, không phải pipeline production đã duyệt |
| Self-care | Mục tiêu, thói quen DAILY/WEEKLY, hoàn thành và liên hệ mood; `M5IntegrationTest`, `HabitScheduleTest` | Không phải kế hoạch điều trị; cần kiểm chứng đầy đủ UI native |
| Knowledge / RAG | Admin workflow, `KnowledgeEmbeddingWorker`, pgvector semantic retrieval có fallback catalog, `GeminiReflectiveQuestionGenerator`; `M6IntegrationTest` và test embedding | Gọi generation cần key và `mylog.rag.embedding.provider-data-approved`. Gate không giống journal/companion. Cần eval grounding/safety, không suy ra nội dung DB đã được duyệt |
| Quản trị / feedback | Web theo `adminPermissions`, tài khoản, AI job lỗi, feedback owner/admin và knowledge; `AdminAccessTest`, `M7IntegrationTest`, Playwright `selfcare-and-missing-features.spec.ts` | Chưa có API/UI duyệt safety policy/resources, API audit hay công cụ vận hành đầy đủ cho export/deletion/report/outbox |
| Quyền dữ liệu | Export CSV/PDF mã hóa/TTL, reset dữ liệu giữ tài khoản, deletion worker/grace period; `M7IntegrationTest`, `DataResetIntegrationTest` | Export Google chưa làm. Reset chưa có hàng đợi xóa file bền vững hoặc reset hồ sơ như spec yêu cầu. Web/mobile chưa có UI tự xóa tài khoản |

## Mức kiểm chứng mobile

[PROJECT_STATUS của mobile](../../front-end/my-app-mobile/PROJECT_STATUS.md) và spec ghi nhận Android emulator đến 2026-12-03 cho rich text, ảnh (thư viện/máy ảnh/mất mạng/sửa qua lại web), companion/công cụ dịu, báo cáo/insight và chia sẻ CSV/PDF báo cáo. Google Android có ghi nhận đăng nhập trên development build ngày 2026-12-02 tại [UC-02](../../spec/01-identity-auth/UC-02-login-logout.md).

Đổi mật khẩu, feedback và bắt đầu lại có UI và lời gọi API nhưng ghi nhận hiện có mới là typecheck/lint/bundle, chưa kiểm chứng API thật từ UI mới. Export toàn bộ tài khoản qua `/exports` khác với CSV/PDF của một báo cáo được tạo ngay trên mobile. Chưa có bằng chứng đầy đủ cho iOS hoặc điện thoại thật; bundle không thay cho test native.

## Điểm lệch còn giữ để quyết định hoặc triển khai

- [Spec quyền dữ liệu](../../spec/12-export-deletion/README.md) đã đánh dấu các thay đổi mong muốn: export Google, hàng đợi xóa file, reset hồ sơ và deletion. Code hiện tại chưa làm đủ; cập nhật trạng thái triển khai, không xóa yêu cầu đó khỏi spec.
- [Spec consent](../../spec/02-profile-consent/UC-05-data-consent.md) và spec kiểu suy nghĩ cần đọc cùng nhau: mobile đã có cấp/thu hồi `THINKING_PATTERNS` tại `thinking-patterns-section.tsx`, thay cho ghi chú cũ “chưa có”. Không tự đổi trạng thái phê duyệt spec.
- `recommend-model/README.md` từng có hai chỉ dẫn trái nhau về importer cũ tự đặt `APPROVED`. Code importer vẫn tồn tại; [quy trình kho mới](../../recommend-model/knowledge/README.md) yêu cầu hai tài khoản biên tập/duyệt. Chưa có quyết định mới để bật lại importer cũ; không chạy importer trong đợt này.
- Cấu hình Redis tồn tại nhưng quota auth/journal/export đang lưu trong PostgreSQL (`IdentityRepository`, `RateLimitService`); không mô tả Redis như adapter nghiệp vụ đã triển khai.
- Safety classifier là baseline; chưa xác minh phê duyệt model, policy, nguồn hỗ trợ hoặc provider trên môi trường online. Giữ nguyên release gate về safety, privacy, staging và restore.

## Cách duy trì

Khi có thay đổi feature, cập nhật spec và trạng thái cùng code/test. Kế hoạch cũ giữ các bước và kết quả lịch sử có ghi ngày; không chuyển checklist sang đạt chỉ vì tìm thấy class hoặc test. Tài liệu này cũng không thay thế ADR hay bằng chứng kiểm thử triển khai.
