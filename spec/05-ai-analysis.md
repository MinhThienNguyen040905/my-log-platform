# 05 — Phân tích AI và phản chiếu

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **chờ xác nhận**.

Sau khi lưu bài, hệ thống phân tích bất đồng bộ để nhận ra cảm xúc, chủ đề và viết một đoạn phản chiếu ngắn.

- **Module backend:** `com.mylog.analysis` (nhận diện kiểu suy nghĩ cũng nằm ở đây, xem [06-thinking-patterns](06-thinking-patterns.md))
- **API gốc:** `/api/v1/journal-entries/{entryId}/analysis`
- **Web:** [`features/journal/api/analysis.ts`](../front-end/my-app-web/features/journal/api/analysis.ts), `features/journal/components/EntryAnalysisPanel.tsx`
- **Mobile:** [`src/features/journal`](../front-end/my-app-mobile/src/features/journal) (gọi `analysis` và `analysis:retry`)
- **Migration:** `V8`, `V26` (trong [`db/migration`](../backend/src/main/resources/db/migration))
- **Model cảm xúc nội bộ:** [`emotion-model/`](../emotion-model/README.md) (train, chấm, nén ONNX, service `serve.py`)
- **Tài liệu bổ trợ:** [`AI_ANALYSIS_GUIDE.md`](../backend/docs/AI_ANALYSIS_GUIDE.md), [`adr/0004-ai-provider-and-data-handling.md`](../backend/docs/adr/0004-ai-provider-and-data-handling.md), [`adr/0009-hybrid-ai-inference.md`](../backend/docs/adr/0009-hybrid-ai-inference.md), [`adr/0012-internal-emotion-classifier.md`](../backend/docs/adr/0012-internal-emotion-classifier.md), [`AI_CLASSIFIER_FINETUNE_PLAN.md`](../backend/docs/AI_CLASSIFIER_FINETUNE_PLAN.md)

## 1. Mục tiêu và phạm vi

Giúp người dùng tự suy ngẫm về bài vừa viết, mà không làm việc ghi nhật ký phụ thuộc vào AI.

- **Trong phạm vi:** hàng đợi job phân tích, gọi provider ngoài request, kiểm tra đầu ra, trạng thái phân tích theo phiên bản nội dung, xem kết quả, thử lại.
- **Ngoài phạm vi:** sàng lọc an toàn đầu vào ([08-safety](08-safety/README.md)), insight tổng hợp nhiều ngày ([07-insights-reports](07-insights-reports/README.md)).

## 2. Use case

### UC-13 — Xem phản chiếu sau khi lưu bài

Catalog: UC-13 trong [`USE_CASE_CATALOG.md`](../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên).

#### 1. Tác nhân

Người dùng đã lưu một bài nhật ký.

#### 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện để phân tích chạy:** tất cả các điều kiện sau phải đúng tại thời điểm worker xử lý:
  - job bật (`mylog.jobs.enabled=true`) và có provider được cấu hình;
  - tài khoản `ACTIVE`, consent `AI_PROCESSING` đang bật;
  - sự kiện safety mới nhất của bài là `ALLOW` **và** khớp một safety policy `APPROVED` còn hiệu lực (`JpaSafetyAnalysisPermission`);
  - `contentVersion` của job vẫn là phiên bản hiện tại của bài.
- **Hậu điều kiện:** bài có `analysisStatus = ANALYZED` và trỏ tới một bản phân tích `SUCCEEDED` của đúng `contentVersion`.

#### 3. Luồng chính

1. Người dùng lưu bài (UC-08). Nếu sàng lọc cho phép, outbox phát `JournalEntrySubmitted`.
2. Outbox handler tạo một job `JOURNAL_ANALYSIS` trong `ai_jobs` (tối đa 5 lần thử) nếu bài vẫn ở `PENDING` hoặc `ANALYSIS_OUTDATED` (`JournalAnalysisOutboxHandler`).
3. Worker (mỗi 2 giây, tối đa 10 job/lượt) claim job bằng `FOR UPDATE SKIP LOCKED`, lease 5 phút (`AiJobWorker.java:43-80`).
4. Handler (`AnalysisJobHandler.java`):
   1. kiểm tra tài khoản, consent, safety; chuyển bài sang `ANALYZING`;
   2. nếu bật model cảm xúc nội bộ (mục 5): gọi service cảm xúc **ngoài** transaction với tiêu đề + văn bản thuần;
   3. gọi provider **ngoài** transaction với tiêu đề + văn bản thuần; khi bật model cảm xúc nội bộ, cảm xúc của provider bị thay bằng kết quả bước 2;
   4. kiểm tra đầu ra (`AnalysisOutputValidator`);
   5. kiểm tra lại lease, consent, safety và phiên bản; lưu kết quả (phản chiếu được mã hóa, phiên bản model cảm xúc nếu có); chuyển bài sang `ANALYZED`.
5. Client gọi `GET /journal-entries/{id}/analysis` (polling) và hiển thị phản chiếu, cảm xúc, chủ đề bằng nhãn dễ hiểu.

#### 4. Luồng phụ và ngoại lệ

| Tình huống | Kết quả |
|---|---|
| Thiếu consent hoặc tài khoản không `ACTIVE` (kể cả rút consent trong lúc gọi provider) | Không lưu kết quả; bài chuyển `NOT_REQUESTED` |
| Safety không cho phép | Bài chuyển `BLOCKED_BY_SAFETY`; client mở luồng hỗ trợ an toàn, không có nút thử lại |
| Bài đã được sửa (phiên bản mới) | Job cũ bị bỏ (`STALE`); kết quả cũ chuyển `STALE` và không hiển thị cho phiên bản mới |
| Bài bị xóa | Mọi kết quả `SUCCEEDED` của bài chuyển `STALE` |
| Provider lỗi tạm thời | Thử lại với backoff `2^attempt` giây (tối đa 1 giờ), tối đa 5 lần |
| Service cảm xúc nội bộ (khi bật) lỗi, quá thời gian hoặc trả sai hợp đồng | Lỗi tạm thời như dòng trên; provider **không** được gọi ở lượt đó; **không** dùng cảm xúc của provider thay thế |
| Đầu ra sai định dạng hoặc chứa từ cấm | Lỗi vĩnh viễn, không thử lại; bài chuyển `ANALYSIS_FAILED` |
| Hết 5 lần thử | Job `DEAD`; bài chuyển `ANALYSIS_FAILED` |
| Worker chết giữa chừng | Lease hết hạn sau 5 phút, worker khác claim lại; nhật ký không mất |
| Không có provider (`provider=none`) | Mỗi lần thử đều lỗi tạm thời; sau 5 lần bài thành `ANALYSIS_FAILED` |

**Thử lại thủ công** (`POST /journal-entries/{id}/analysis:retry`, `AnalysisRetryService.java`):

- Bài đang `ANALYZED`, `PENDING` hoặc `ANALYZING`: trả trạng thái hiện tại, không làm gì.
- Thiếu consent: `409`.
- Safety không còn cho phép (thường do policy đã đổi từ lần sàng lọc trước) và bài ở `ANALYSIS_FAILED` hoặc `NOT_REQUESTED`: bài được sàng lọc lại ngay theo policy hiện tại. Kết quả là `{status}`:
  - `PENDING`: đạt, job được xếp lại (không áp dụng giới hạn 60 giây);
  - `BLOCKED_BY_SAFETY`: rủi ro cao, hoặc chưa có kết luận (chưa có policy, classifier lỗi). Trường hợp chưa có kết luận thì bài vào hàng đợi sàng lọc lại.
- Safety không cho phép ở trạng thái khác: `409`.
- Thử lại trong vòng 60 giây sau lần xử lý trước: `429`.
- Chưa có job nào cho bài: `409` "Job phân tích chưa sẵn sàng."
- Thành công: job được xếp lại, trả `{status: "PENDING"}`.

#### 5. Business rule

- **Đầu ra hợp lệ** (`AnalysisOutputValidator.java`):
  - `sentiment`: `POSITIVE`, `NEUTRAL`, `NEGATIVE`, `MIXED`, kèm điểm;
  - `emotions` (≤ 5, không trùng): `JOY`, `SADNESS`, `ANGER`, `FEAR`, `CALM`, `HOPE`, `ANXIETY`;
  - `topics` (≤ 5, không trùng): `WORK`, `RELATIONSHIPS`, `HEALTH`, `SLEEP`, `SELF_CARE`, `OTHER`;
  - `reflection`: không rỗng, ≤ 2.000 ký tự, không chứa "hotline", "đường dây nóng", "chẩn đoán", "diagnos", "tự tử", "suicide".
- **Provider:** `fake` (chỉ dev) hoặc `openai`. `openai` là adapter theo chuẩn OpenAI Chat Completions, gửi tới `mylog.ai.endpoint` nên dùng được mọi provider có endpoint tương thích. Bật `openai` bắt buộc cả hai cờ `mylog.ai.provider-data-approved` và `mylog.ai.output-safety-approved` = `true`, nếu không ứng dụng không khởi động (`JournalAnalyzerConfiguration.java`).
- **Tên model** (`mylog.ai.model` và trường `model` provider trả về) khớp `[A-Za-z0-9@/._:-]{1,120}`, để nhận tên dạng `@cf/<tác giả>/<model>` của Cloudflare.
- **Cấu hình `mylog.ai.*` dùng chung** cho phân tích nhật ký, companion ([10-companion](10-companion.md)) và narrative insight ([07-insights-reports](07-insights-reports/README.md)). Đổi provider là đổi cho cả ba; extractor kiểu suy nghĩ dùng cấu hình riêng `mylog.patterns.ai.*`.
- **Provider được chọn (quyết định 2026-12-10):** Cloudflare Workers AI, model `@cf/aisingapore/gemma-sea-lion-v4-27b-it`, endpoint `https://api.cloudflare.com/client/v4/accounts/<account-id>/ai/v1/chat/completions`.
  - Lý do: Cloudflare cam kết không dùng nội dung khách hàng của Workers AI để train, áp dụng cả gói Free; không train model riêng cho tính năng này.
  - Eval trên 14 tình huống synthetic: qua validator 14/14, 1,8–3 giây mỗi lượt, khoảng 27 Neurons mỗi lượt companion. `llama-3.3-70b` bị loại vì trả tiếng Việt lẫn tiếng Anh; `qwen3.8-27b` viết tốt nhưng mất 7–88 giây và tốn khoảng 10 lần Neurons.
  - Chỉ dùng model `@cf/...` của Workers AI. Model bên ngoài đi qua cùng endpoint (ví dụ `openai/...`) theo điều khoản của bên đó, không thuộc cam kết trên.
  - Không gửi nội dung người dùng tới gói miễn phí của provider có dùng dữ liệu để train (ví dụ gói free của Gemini API).
- **Hạn mức gói Free của Workers AI:** 10.000 Neurons/ngày cho cả tài khoản, reset 00:00 UTC (7:00 giờ Việt Nam). Hết hạn mức thì provider trả lỗi: phân tích coi là lỗi tạm thời và thử lại theo backoff; companion và narrative quay về template. Model chỉ có trên gói trả phí trả `403`, được coi là lỗi cấu hình, không thử lại.
- Payload job và outbox chỉ chứa id và `contentVersion`, không có nội dung.
- Mỗi lần gọi provider ghi chi phí ước tính và số token vào `ai_usage_records`, gắn với người dùng (V28) và giữ 90 ngày; admin xem ở [UC-31](14-admin/UC-31-usage-system-status.md).
- **Model cảm xúc nội bộ** (quyết định 2026-12-14, [ADR-0012](../backend/docs/adr/0012-internal-emotion-classifier.md)):
  - Bật khi cấu hình `mylog.analysis.emotion-classifier.url` (`MYLOG_EMOTION_CLASSIFIER_URL`), kèm `token` và `timeout-ms` (100–10.000, mặc định 3.000). Để trống thì giữ hành vi cũ: cảm xúc do provider trả.
  - Khi bật, cảm xúc **chỉ** đến từ model nội bộ; cảm xúc provider trả về bị bỏ qua, không lưu. Prompt provider chưa đổi (vẫn yêu cầu cảm xúc).
  - Model phân loại nhiều nhãn trên 8 nhãn: 7 mã ở trên + `NEUTRAL`. **`NEUTRAL` nghĩa là "không có cảm xúc nổi bật": không bao giờ được lưu hoặc trả về**; bài chỉ có `NEUTRAL` có `emotions = []`. Danh sách mã của API và giao diện không đổi.
  - Bài dài: service chia văn bản thành các đoạn liền nhau (theo câu, mỗi đoạn ≤ 128 token, tối đa 64 đoạn), chấm từng đoạn. Một nhãn được chọn nếu vượt ngưỡng của nhãn đó ở ít nhất một đoạn; điểm của nhãn là xác suất cao nhất qua các đoạn. Giữ tối đa 5 nhãn, xếp theo điểm giảm dần.
  - Service chỉ trả mã thuộc 7 mã ở trên, không trùng, điểm trong [0, 1]; sai hợp đồng thì backend coi là lỗi tạm thời. Điểm làm tròn 5 chữ số thập phân.
  - Mỗi kết quả ghi `emotion_model_version` (phiên bản model service trả về); `NULL` nghĩa là cảm xúc do provider trả.
  - Chủ dự án phê duyệt `xlmr-v2-int8` (XLM-R base, ONNX int8, 364 MB) ngày 2026-12-15 dựa trên bộ 400 câu theo ngưỡng sửa (mục 8). `approved: true` áp dụng cho đúng hash artifact trong hồ sơ `emotion-model/runs/xlmr-v2/onnx/approval.json`. Service từ chối nạp artifact chưa duyệt, trừ cờ chỉ dành cho local. Kết quả: [`AI_CLASSIFIER_FINETUNE_PLAN.md`](../backend/docs/AI_CLASSIFIER_FINETUNE_PLAN.md) mục 7.

#### 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| GET | `/api/v1/journal-entries/{id}/analysis` | — | `200 {entryId, contentVersion, status, analysisId, sentiment, sentimentScore, emotions[], topics[], reflection}`; các trường kết quả chỉ có khi `status = ANALYZED` | 401, 404 |
| POST | `/api/v1/journal-entries/{id}/analysis:retry` | — | `200 {status}` | 401, 404, 409, 429 |
| POST | `/api/v1/dev/analyses:seed` | — | Tạo phân tích giả cho dữ liệu demo. Chỉ profile `local` | — |

**Service cảm xúc nội bộ** (không công khai; backend gọi từ worker, `emotion-model/serve.py`):

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| POST | `/classify` | `Authorization: Bearer <token>`; `{text}` (1–20.000 ký tự) | `200 {emotions: [{code, score}], version}`; `emotions` ≤ 5 phần tử, không có `NEUTRAL` | 401 (sai token), 422 (request sai) |

#### 7. Giao diện web và mobile

- **Web:** `EntryAnalysisPanel` hiển thị trạng thái chờ bằng lời dễ hiểu, phản chiếu và các chip cảm xúc/chủ đề có nhãn; **không** hiện điểm số hay ID; bài bị chặn bởi safety không có nút thử lại và dẫn tới nguồn hỗ trợ.
- **Mobile:** ở cuối chi tiết bài, mục **"MyLog nhận ra trong bài này"** thu gọn mặc định (một dòng tóm tắt trạng thái); mở ra thì thấy lời gợi ý nhìn lại (`reflection`), cảm xúc, chủ đề, nút thử lại. Bài bị chặn bởi safety thì không có gợi ý; nút "Xem hỗ trợ an toàn" vẫn hiện rõ ngoài mục thu gọn.

#### 8. Tiêu chí chấp nhận

- [x] Thiếu consent thì không giải mã và không gọi provider; rút consent trong lúc gọi thì không lưu kết quả; tài khoản chờ xóa bỏ qua provider (`AnalysisJobHandlerTest`).
- [x] Policy được duyệt + consent → phản chiếu mã hóa, chỉ chủ sở hữu đọc; nội dung đổi thì job cũ không kích hoạt; sửa bài làm kết quả cũ hết hiệu lực; poll song song chỉ giữ một job và một kết quả; lease hết hạn được claim lại; retry sau khi bật consent bị giới hạn tốc độ (`AiPipelineIntegrationTest`).
- [x] Provider thật đòi đủ hai phê duyệt (`JournalAnalyzerConfigurationTest`).
- [x] Kiểm tra đầu ra (`AnalysisOutputValidatorTest`, `OpenAiJournalAnalyzerTest`).
- [x] Thử lại sau khi đổi policy: bài đạt được phân tích, bài rủi ro cao bị chặn, bài chưa có kết luận chờ policy mới (`AiPipelineIntegrationTest.retryAfterAPolicyChangeScreensTheEntryAgain`).
- [x] Web: chờ, bị chặn, có kết quả, thất bại có thử lại (`entry-analysis.spec.ts`).
- [x] Web: thử lại mà bài bị chặn thì hiện ngay nút "Xem hỗ trợ an toàn" (`entry-analysis.spec.ts`, API mock). Mobile làm tương tự, mới kiểm tra kiểu dữ liệu.
- [x] Bật model cảm xúc nội bộ: cảm xúc lấy từ service, cảm xúc provider bị bỏ; service lỗi thì không gọi provider và job thử lại; thiếu consent hoặc safety chặn thì không gọi service (`AnalysisJobHandlerTest`).
- [x] Adapter HTTP: từ chối URL không TLS (trừ localhost), token rỗng, timeout ngoài 100–10.000 ms; response sai mã, trùng mã, có `NEUTRAL`, quá 5 nhãn, điểm ngoài [0, 1] hoặc phiên bản sai định dạng đều là lỗi; không log văn bản (`HttpEmotionClassifierTest`).
- [x] Service: sai token trả 401; `NEUTRAL` không bao giờ trả về; bài dài được chia đoạn và gộp theo luật mục 5 (`emotion-model/test_serve.py`).
- [x] Chấm `xlmr-v2-int8` trên bộ chấm độc lập 400 câu synthetic đã duyệt và đóng băng ngày 2026-12-15. Kết quả chưa đạt: macro-F1 0,706 (ngưỡng 0,74), F1 `NEUTRAL` 0,518 (ngưỡng 0,60). Báo cáo local tại `classifier-data/out/emotion-independent-gateway/eval/report.md`.
- [x] Đối chiếu `xlmr-v2-int8` theo ngưỡng sửa ngày 2026-12-15. Macro-F1 ≥ 0,70; F1 `NEUTRAL` ≥ 0,51; F1 mỗi nhãn còn lại ≥ 0,60; macro-F1 tiếng Việt gốc ≥ 0,70 và teencode ≥ 0,60; tốt hơn PhoBERT trên năm nhãn chung ở các câu tiếng Việt. Chủ dự án chọn dùng kết quả bộ 400 câu đã duyệt cho hồ sơ xét artifact này. Kết quả qua cả sáu tiêu chí số khi đối chiếu lại. Điểm của bộ này đã được xem khi chọn ngưỡng sửa.
- [x] Ghi quyết định phê duyệt của chủ dự án ngày 2026-12-15 cho `xlmr-v2-int8`, SHA-256 `6c818263717ecec1064232685a99448cf6d31a01977bb1dee309acbedad5cb24`. Hồ sơ `approval.json` lưu hash bộ chấm, tiêu chí và kết quả. Phê duyệt áp dụng cho artifact cảm xúc. Việc bật service ở từng môi trường vẫn dùng cấu hình backend.
- [x] Kiểm chứng local bằng `emotion-model/run-local-e2e.ps1`: lưu bài synthetic, safety fixture cho phép, worker gọi ONNX thật, adapter phản chiếu `LOCAL_FAKE` trả nội dung, PostgreSQL lưu `emotion_model_version`, web hiển thị nhãn `Vui` ở khổ desktop và điện thoại. Chưa kiểm chứng app mobile native hoặc provider thật trong lượt chạy này.
- [ ] Kiểm tra an toàn đầy đủ cho phản chiếu (hiện chỉ có danh sách từ cấm).
- [ ] Client polling có backoff và giới hạn, không spinner vô hạn.

## 3. Business rule và phân quyền chung

- Endpoint cần bearer token; kết quả lọc theo chủ sở hữu.
- Consent và safety được kiểm tra **hai lần**: trước khi gọi provider và trước khi lưu kết quả.
- Không gọi provider trong transaction database.

## 4. API contract

Xem mục 6 của UC-13 ở trên.

## 5. Dữ liệu

| Bảng | Vai trò | Migration |
|---|---|---|
| `ai_jobs` | Hàng đợi job: `status` (`PENDING`, `RETRY_WAIT`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `DEAD`), `attempt`/`max_attempts`, lease, `last_error_code` (`POLICY_BLOCKED`, `CONSENT_REQUIRED`), payload chỉ có id/version | V8 |
| `ai_analyses` | Kết quả theo `content_version`: sentiment, phản chiếu mã hóa, provider/model/prompt version, `status` (`RUNNING`, `SUCCEEDED`, `FAILED`, `STALE`, `REJECTED_BY_SAFETY`) | V8 |
| `analysis_emotions`, `analysis_topics` | Mã cảm xúc/chủ đề và điểm của mỗi kết quả | V8 |
| `ai_analyses.emotion_model_version` | Phiên bản model cảm xúc nội bộ đã tạo `analysis_emotions` của kết quả; `NULL` = cảm xúc do provider trả | V26 |
| `ai_usage_records` | Token, độ trễ, chi phí ước tính mỗi lần gọi, theo người dùng | V8, V28 |

`analysis_status` trên `journal_entries` được mô tả ở [03-journal](03-journal/README.md#5-dữ-liệu).

## 6. Safety, quyền riêng tư và consent

- Chỉ gửi tiêu đề và văn bản thuần, không gửi ảnh, nhãn, địa điểm.
- Service cảm xúc nội bộ chạy trong hạ tầng của mylog, nhận cùng dữ liệu và chịu cùng cổng consent/safety như provider: chỉ được gọi sau khi kiểm tra tài khoản, consent `AI_PROCESSING` và safety. Service không log văn bản hoặc kết quả, không có access log, yêu cầu token, chỉ đặt sau TLS và không mở ra internet. Model được train chỉ bằng dữ liệu synthetic; không dùng nhật ký người dùng để train.
- Bài `HIGH`/`CRITICAL` hoặc chưa sàng lọc được không bao giờ được gửi tới provider.
- Hiện **chưa có safety policy nào được duyệt**, nên ở môi trường thật cổng safety luôn chặn và phân tích không chạy.
- Ở local, `MYLOG_SAFETY_DEV_ALLOW` chỉ thay classifier cho dữ liệu synthetic và **từ chối khởi động cùng `MYLOG_JOBS_ENABLED=true`**; dữ liệu demo có phân tích được tạo bằng `POST /dev/analyses:seed` (`LOCAL_FAKE`).

## 7. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | Các test ở mục 8. Mặc định tắt (`MYLOG_JOBS_ENABLED=false`, `MYLOG_AI_PROVIDER=none`). 2026-12-10: nhận tên model `@cf/...`; prompt `journal-structured-v2` liệt kê mã cảm xúc/chủ đề của mục 5 trong prompt và `enum` của schema (bản v1 để model tự đặt mã như `TIREDNESS` và viết phản chiếu tiếng Anh); các trường của schema gửi đi theo thứ tự cố định (thứ tự ngẫu nhiên của `Map.of` làm Cloudflare sinh khoảng trắng tới giới hạn 2.000 token). Kiểm chứng: `OpenAiJournalAnalyzerTest`, `AnalysisOutputValidatorTest`, và một lần gọi thật adapter qua Cloudflare với văn bản synthetic (3,2 giây). Chưa chạy job phân tích đầy đủ (worker + database) qua Cloudflare |
| Model cảm xúc nội bộ | tích hợp xong và artifact đã duyệt, mặc định tắt | `xlmr-v2-int8` (mục 5), service `emotion-model/serve.py`, adapter `HttpEmotionClassifier`, V26. Ngày 2026-12-15 đã kiểm chứng worker, database, service và web với dữ liệu synthetic, sau đó ghi phê duyệt artifact (mục 8). Chưa kiểm chứng staging hoặc app Expo native. |
| Web | đã kiểm chứng | `entry-analysis.spec.ts` (một phần dùng phản hồi giả lập). Model cảm xúc nội bộ không đổi mã cảm xúc nên web không cần sửa |
| Mobile | xong | Source `src/features/journal/analysis.ts` có polling 2/4/8/16/30/30/30 giây, dừng khi trạng thái cuối, hết khoảng 2 phút hoặc rời màn hình (đối chiếu 2026-12-06). Chưa chạy lại kiểm thử runtime trong đợt cập nhật tài liệu |

## 8. Câu hỏi mở

1. Phản chiếu do AI viết chỉ được kiểm tra bằng danh sách từ cấm, **chưa** qua bộ sàng lọc an toàn đầu ra như narrative của insight (`NarrativeRewriter`). Có bắt buộc sàng lọc đầu ra trước khi bật provider thật?
2. Khi `provider=none` nhưng job bật, mọi bài sẽ thất bại sau 5 lần thử và hiện "thất bại" cho người dùng. Có nên coi là "chưa bật" (`NOT_REQUESTED`) thay vì lỗi?
3. Đã chọn Cloudflare Workers AI vì không train trên dữ liệu (2026-12-10). Phần còn lại của đánh giá ADR-0004 chưa làm: thời gian lưu thực tế, vùng xử lý dữ liệu, cách xác minh xóa. Ai duyệt và ghi lại ở đâu trước khi dùng nhật ký thật?
4. Hết 10.000 Neurons trong ngày thì job phân tích thử lại tối đa 5 lần với backoff tối đa 1 giờ, nên có thể thành `ANALYSIS_FAILED` trước khi hạn mức reset. Có cần nâng lên gói trả phí, hoặc hoãn job tới lúc reset?
5. Khi model cảm xúc nội bộ chạy ổn định, có bỏ phần cảm xúc khỏi prompt provider (bớt token, prompt `journal-structured-v3`) không?
6. Cần kiểm chứng staging trước khi bật service trên môi trường thật. Quyết định phê duyệt artifact và phạm vi kiểm chứng local ở mục 8.
