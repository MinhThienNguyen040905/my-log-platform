# Roadmap của mylog

Các giai đoạn dự án theo thứ tự triển khai. File này là bản tóm tắt cấp sản phẩm:

- Chi tiết task, exit criteria và checklist backend: [`backend/docs/BACKEND_DEVELOPMENT_PLAN.md`](backend/docs/BACKEND_DEVELOPMENT_PLAN.md) (milestone M0–M8).
- Hành vi và trạng thái từng tính năng: [`spec/mucluc.md`](spec/mucluc.md), nguồn sự thật duy nhất về feature.
- Lý do sản phẩm: [`mission.md`](mission.md). Lựa chọn kỹ thuật: [`tech-stack.md`](tech-stack.md).

Trạng thái đối chiếu source ngày **2026-12-06**; các kết quả kiểm thử trước đây giữ ngày và phạm vi trong spec. Xem [bảng tiến độ có bằng chứng](backend/docs/PROJECT_STATUS.md). Đợt cập nhật tài liệu này không chạy lại test hoặc kiểm tra dịch vụ online. Khi một giai đoạn đổi trạng thái, cập nhật file này cùng spec liên quan.

## Thứ tự ưu tiên

1. Privacy và safety đi trước cá nhân hóa bằng AI.
2. Nhật ký hoạt động độc lập với AI.
3. Mỗi giai đoạn tạo ra một lát cắt dọc chạy và demo được.
4. Migration, API, code, test, spec và tài liệu hoàn thành cùng nhau.
5. Không thêm hạ tầng phức tạp (microservice, Kafka...) khi chưa có nhu cầu đo được.

## Sơ đồ phụ thuộc

```text
GĐ0 Nền tảng
  ↓
GĐ1 Tài khoản và hồ sơ
  ↓
GĐ2 Nhật ký, check-in, safety đầu vào ──────► GĐ5 Tự chăm sóc và companion
  ↓
GĐ3 Phân tích AI bất đồng bộ
  ├──────────────► GĐ4 Insight, dashboard, báo cáo
  └──────────────► GĐ6 Kho kiến thức, RAG, quản trị
                        ↓
                 GĐ7 Quyền đối với dữ liệu
                        ↓
                 GĐ8 Hoàn thiện client (web, mobile)
                        ↓
                 GĐ9 Gia cố và phát hành
                        ↓
                 GĐ10 Sau MVP
```

## Tổng quan

| GĐ | Tên | Milestone | Ưu tiên | Trạng thái |
|---|---|---|---|---|
| 0 | Nền tảng | M0 | P0 | ✅ Xong |
| 1 | Tài khoản và hồ sơ | M1 | P0 | 🟡 Backend/web có code; mobile có Google Android và đổi mật khẩu, còn kiểm chứng/iOS/email link |
| 2 | Nhật ký, check-in, safety đầu vào | M2 | P0 | 🟡 Phần lõi xong; còn nội dung safety và eval |
| 3 | Phân tích AI bất đồng bộ | M3 | P0 | 🟡 Có code, mặc định tắt; chờ duyệt provider |
| 4 | Insight, dashboard, báo cáo | M4 | P0/P1 | 🟡 Có code; narrative AI và kiểu suy nghĩ còn là thử nghiệm |
| 5 | Tự chăm sóc và companion | M5 | P1 | 🟡 Có code; companion mặc định tắt |
| 6 | Kho kiến thức, RAG, quản trị | M6 | P0/P1 | 🟡 Có code; nội dung kiến thức chưa duyệt |
| 7 | Quyền đối với dữ liệu | M7 | P0 | 🟡 Export, xóa, phản hồi có code; còn xóa dữ liệu ở dịch vụ ngoài |
| 8 | Hoàn thiện client | — | P0 | 🟡 Web nối API; mobile có kiểm tra Android emulator, còn thiết bị thật/iOS và một số nhánh |
| 9 | Gia cố và phát hành | M8 | P0 | 🔴 Chưa đạt release gate |
| 10 | Sau MVP | — | P2 | ⚪ Chưa bắt đầu |

✅ xong · 🟡 đang làm hoặc có code nhưng còn việc mở · 🔴 chưa đạt · ⚪ chưa bắt đầu

## Chi tiết từng giai đoạn

### GĐ0 — Nền tảng (M0) ✅

**Mục tiêu:** bộ khung an toàn để mọi feature dựa vào.

- Spring Boot 4.1, Java 21, Docker Compose (PostgreSQL/pgvector, Redis, Mailpit), profile `local`/`test`/`prod`.
- Security mặc định chặn, error contract `problem+json`, request ID, log redaction, UUIDv7, OpenAPI.
- Flyway V1, Testcontainers, ArchUnit.
- ADR nền: xác thực (0001), mã hóa (0002).

### GĐ1 — Tài khoản và hồ sơ (M1) ✅

**Mục tiêu:** người dùng tạo tài khoản an toàn và quản lý quyền riêng tư.
**Spec:** [01-identity-auth](spec/01-identity-auth/README.md), [02-profile-consent](spec/02-profile-consent/README.md).

- Đăng ký 2 bước có xác minh email (link hoặc mã), đăng nhập, Google OAuth, refresh token xoay vòng, quên/đổi mật khẩu, quản lý phiên.
- Hồ sơ, onboarding, consent có lịch sử.
- **Mobile đã có:** Google native gửi `idToken` (Android development build có ghi nhận kiểm tra tay 2026-12-02), đổi mật khẩu gọi `/me/password` (mới có kiểm tra tĩnh/bundle cho UI). Còn kiểm chứng iOS, email link và các nhánh lỗi/xung đột; câu hỏi chính sách mật khẩu giữ theo spec.

### GĐ2 — Nhật ký, check-in, safety đầu vào (M2) 🟡

**Mục tiêu:** ghi nhật ký mã hóa, chỉ chủ sở hữu đọc được, có sàng lọc an toàn ngay khi lưu.
**Spec:** [03-journal](spec/03-journal/README.md), [04-checkin](spec/04-checkin.md), [08-safety](spec/08-safety/README.md).

- **Đã có:** CRUD nhật ký mã hóa, idempotency, `If-Match`, nhãn, ảnh (Cloudinary/local có chữ ký), check-in hằng ngày, sàng lọc an toàn và fail-safe trong cùng transaction.
- **Còn mở:**
  - Bộ luật safety tiếng Việt/Anh có phiên bản, nội dung phản hồi và nguồn hỗ trợ được duyệt theo ngôn ngữ.
  - Đánh giá false positive/negative trên bộ nhãn được duyệt, báo cáo eval có ngưỡng chấp nhận.
  - Quét ảnh (`PENDING_SCAN`). (Quy tắc dashboard ưu tiên check-in, nhật ký chỉ là dự phòng **đã có trong code**, dù checklist M2 trong kế hoạch backend chưa tick.)

### GĐ3 — Phân tích AI bất đồng bộ (M3) 🟡

**Mục tiêu:** phân tích cảm xúc, chủ đề, phản chiếu sau khi lưu bài, chạy trong worker, không chặn việc ghi.
**Spec:** [05-ai-analysis](spec/05-ai-analysis.md).

- **Đã có:** transactional outbox, worker claim có lease, vòng đời trạng thái phân tích, retry, kiểm tra consent `AI_PROCESSING` lúc job chạy, adapter provider qua port.
- **Còn mở:**
  - Duyệt provider: retention, không dùng để train, vùng dữ liệu, xác minh xóa; circuit breaker.
  - Kiểm tra an toàn cho **đầu ra** AI.
  - Client đã có polling với backoff và giới hạn khoảng 2 phút, phân biệt pending/failed/blocked trên web/mobile; còn kiểm chứng end-to-end với provider/policy được duyệt.

### GĐ4 — Insight, dashboard, báo cáo (M4) 🟡

**Mục tiêu:** người dùng nhìn lại xu hướng dựa trên số liệu thật, có bằng chứng.
**Spec:** [07-insights-reports](spec/07-insights-reports/README.md), [06-thinking-patterns](spec/06-thinking-patterns.md).

- **Đã có:** tổng hợp theo ngày, insight có evidence/ẩn/làm mới, báo cáo tuần/tháng và tạo lại, dashboard với so kỳ trước/phổ cảm xúc/chủ đề; mobile có UI và chia sẻ CSV/PDF báo cáo.
- **Thử nghiệm (2026-11):** nhận diện kiểu suy nghĩ (V22) với consent `THINKING_PATTERNS` riêng. Việc trích tín hiệu hiện chỉ chạy qua endpoint dev ở profile `local`; cần cơ chế kích hoạt và extractor được duyệt cho môi trường thật.
- **Còn mở:** narrative AI đã có validator/sàng lọc đầu ra và fallback template trong luồng insight, nhưng còn eval/phê duyệt production.

### GĐ5 — Tự chăm sóc và companion (M5) 🟡

**Mục tiêu:** mục tiêu, thói quen, chuỗi ngày; đồng hành khi viết.
**Spec:** [09-selfcare](spec/09-selfcare/README.md), [10-companion](spec/10-companion.md).

- **Đã có:** mục tiêu, thói quen DAILY/WEEKLY, hoàn thành, streak; công cụ giúp bình tĩnh; thư gửi bản thân tương lai (UC-18, V34), tiến bộ nhỏ tự ghi (UC-19, V35) và thành tựu (UC-33, V36) trên web; Chơi dịu (UC-34) trên web; companion gợi ý khi viết và gợi ý thói quen (V21) trên web/mobile, mặc định tắt trong cấu hình được commit.
- **Còn mở:** policy và nội dung được duyệt để giữ mục tiêu trong phạm vi wellness (không thành kế hoạch điều trị); duyệt provider cho companion; tiến bộ nhỏ từ nhật ký (UC-19, V37) đã có code nhưng mặc định tắt, đo một lượt với model thật đạt 8/8, không câu sai trên 22 bài synthetic, còn chờ duyệt provider và safety ([16-keepsakes](spec/16-keepsakes/README.md)).

### GĐ6 — Kho kiến thức, RAG, quản trị (M6) 🟡

**Mục tiêu:** nội dung hỗ trợ được con người duyệt, gợi ý có trích nguồn; công cụ quản trị tối thiểu.
**Spec:** [11-knowledge](spec/11-knowledge.md), [14-admin](spec/14-admin/README.md).

- **Đã có:** quy trình biên tập/duyệt kiến thức, worker embedding và semantic retrieval pgvector có fallback catalog, generation câu hỏi bằng Gemini, RBAC quản trị theo `adminPermissions`, feedback và metadata audit. API xem audit và API/UI duyệt safety chưa có.
- **Còn mở:** eval retrieval bằng bộ câu hỏi chọn sẵn; duyệt provider embedding; 19 bài nháp `tp-v1` trong `knowledge-content/` vẫn đang chờ duyệt. API sinh câu hỏi bằng Gemini và thư mục `recommend-model/` đã gỡ ngày 2026-12-10.

### GĐ7 — Quyền đối với dữ liệu (M7) 🟡

**Mục tiêu:** người dùng lấy về hoặc xóa toàn bộ dữ liệu của mình.
**Spec:** [12-export-deletion](spec/12-export-deletion/README.md), [13-feedback](spec/13-feedback/README.md).

- **Đã có:** export CSV/PDF mã hóa có hạn 24 giờ, "bắt đầu lại", yêu cầu xóa tài khoản có thể hủy và worker xóa dữ liệu, phản hồi mã hóa.
- **Còn mở (cập nhật 2026-11-25, xem [spec 12](spec/12-export-deletion/README.md)):** hàng đợi xóa file ảnh dùng chung cho "bắt đầu lại" và xóa tài khoản (hiện "bắt đầu lại" có thể bỏ sót file khi Cloudinary lỗi); xóa tài khoản: cờ bật/tắt, hủy bằng đăng nhập lại, giao diện web; tài khoản Google tải export; dữ liệu phía provider AI xử lý qua tiêu chí duyệt provider. Backend không dùng Redis cho dữ liệu người dùng nên không có cache cần xóa. Feedback và admin đã có test HTTP; export và xóa tài khoản còn thiếu một phần.

### GĐ8 — Hoàn thiện client 🟡

**Mục tiêu:** web và mobile dùng đủ các luồng P0/P1 với backend thật.

- **Web:** đã nối auth, journal/check-in, analysis/companion, dashboard/insight/report, self-care, export/reset và quản trị theo quyền; cần kiểm chứng trên môi trường triển khai.
- **Mobile:** đã nối auth, onboarding, nhật ký rich text native/ảnh, dashboard, insight/report, self-care, phiên, companion, kiểu suy nghĩ và export. Có UI đổi mật khẩu, feedback, bắt đầu lại nhưng chưa kiểm chứng API thật cho các UI mới theo ghi nhận hiện có. Còn mở:
  - chạy trên Android/iOS thật (SecureStore, bàn phím, safe area, screen reader);
  - iOS/điện thoại thật cho rich text, ảnh và Google; đổi mật khẩu/feedback/reset end-to-end; mở link email (Universal/App Links);
  - xung đột hai phiên, mất mạng khi lưu và cursor nhiều trang; tải/chia sẻ export toàn bộ tài khoản. Ảnh sửa qua lại web/mobile và chia sẻ CSV/PDF báo cáo đã có kiểm tra tay Android emulator 2026-12-03, không thay thế kiểm chứng đầy đủ.

### GĐ9 — Gia cố và phát hành (M8) 🔴

**Mục tiêu:** đủ điều kiện phát hành staging với dữ liệu synthetic. Runbook: [`M8_RELEASE_RUNBOOK.md`](backend/docs/M8_RELEASE_RUNBOOK.md), threat model: [`M8_THREAT_MODEL.md`](backend/docs/M8_THREAT_MODEL.md).

- **Đã có:** quota cho nhật ký/export, chế độ chạy API và worker, readiness, security header, profile `migrate`.
- **Còn mở (release gate):**
  - Bảo mật: scan dependency/container, kiểm thử phân quyền toàn bộ endpoint, diễn tập xoay secret, MFA cho quản trị.
  - Privacy/safety: quét log không có dữ liệu nhạy cảm, xác nhận retention/opt-out của provider, safety eval đạt ngưỡng, nguồn hỗ trợ khủng hoảng được duyệt.
  - Độ tin cậy: load test, worker crash/reclaim, timeout provider, backup + restore drill, Redis mất không làm mất dữ liệu.
  - Triển khai: staging, Flyway có kiểm soát, dashboard và cảnh báo.

### GĐ10 — Sau MVP ⚪

Chỉ bắt đầu sau khi thử nghiệm với người dùng; trước khi làm phải chốt consent, retention, mã hóa, export/xóa, safety và contract.

- SSE thay polling, tương quan nâng cao.
- Thiết bị đeo, giọng nói, nhắc nhở.
- Tìm kiếm toàn văn trên nhật ký mã hóa.
- Đa vùng, microservices, Kafka khi có nhu cầu đo được.

## Phạm vi MVP

| Mức | Gồm |
|---|---|
| **P0 — bắt buộc** | Tài khoản, phiên, consent; nhật ký và check-in mã hóa; sàng lọc an toàn và fail-safe; phân tích cảm xúc/chủ đề bất đồng bộ; dashboard cơ bản và tóm tắt tuần có bằng chứng; quản trị tối thiểu (trạng thái tài khoản, nguồn hỗ trợ, job lỗi); export và xóa tài khoản; audit hành động quản trị |
| **P1 — nên có** | Tự chăm sóc; duyệt kiến thức và RAG có trích nguồn; tải ảnh; báo cáo tháng; quy trình phản hồi |
| **P2 — sau MVP** | Xem GĐ10 |
