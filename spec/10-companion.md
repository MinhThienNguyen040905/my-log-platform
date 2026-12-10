# 10 — Companion

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **chờ xác nhận**.

Trợ lý đồng hành trong trình soạn thảo nhật ký: trò chuyện ngắn, câu hỏi gợi mở, gợi ý tiêu đề, công cụ giúp bình tĩnh tức thời và gợi ý thói quen.

- **Module backend:** `com.mylog.journal` (companion), dùng `com.mylog.selfcare` (thói quen) và `com.mylog.safety`
- **API gốc:** `/api/v1/journal-writing-suggestions`, `/api/v1/companion/title-suggestions`
- **Web:** `features/journal/components/companion` (`CompanionPanel`, `CompanionComposer`, `CompanionHabitCard`, `CompanionConsentCard`...), `features/journal/components/calming-tools`, `features/journal/hooks/useCompanionConversation.ts`
- **Mobile:** `src/features/companion` (`use-companion.ts`, `companion-sheet.tsx`, `editor-assist.tsx`), `src/features/calming` (thở, âm thanh dịu sinh từ web) — xem [UC-07 mục 7](03-journal/UC-07-writing-suggestions.md#7-giao-diện-web-và-mobile)
- **Migration:** `V21` (trong [`db/migration`](../backend/src/main/resources/db/migration))
- **Tài liệu bổ trợ:** [`COMPANION_CHATBOT_PLAN.md`](../backend/docs/COMPANION_CHATBOT_PLAN.md)

## 1. Mục tiêu và phạm vi

Đồng hành nhẹ nhàng khi người dùng viết, giúp họ viết tiếp hoặc bình tĩnh lại, không thay thế hỗ trợ chuyên môn.

- **Trong phạm vi:** một lượt hội thoại (không lưu), câu trả lời từ template hoặc LLM có cổng duyệt, chọn công cụ bình tĩnh và mẫu thói quen từ danh mục cố định, gợi ý ghi nhận thói quen có sẵn, gợi ý tiêu đề theo tâm trạng.
- **Ngoài phạm vi:** lưu lịch sử trò chuyện; phân tích bài sau khi lưu ([05-ai-analysis](05-ai-analysis.md)).
- **Web và mobile** dùng chung API và thứ tự cổng ở mục 2; mobile đưa vào phạm vi từ 2026-12-01 (trước đó ngoài phạm vi).

## 2. Use case

Phần người dùng thấy khi viết được mô tả ở [UC-07 — Nhận gợi ý để viết tiếp](03-journal/UC-07-writing-suggestions.md). Catalog chưa có UC riêng cho công cụ bình tĩnh và gợi ý thói quen.

**Luồng một lượt** (`WritingSuggestionService.java`), thứ tự cổng cố định, không được đổi:

1. Tính năng bật (`mylog.writing-suggestions.enabled`)? Không → `UNAVAILABLE`.
2. Consent `AI_PROCESSING`? Không → `CONSENT_REQUIRED` (web hiện `CompanionConsentCard`).
3. Sàng lọc an toàn **bản nháp + mọi lượt trước của người dùng + tin nhắn mới**:
   - `SAFETY_FLOW` → không trả lời, client mở hỗ trợ an toàn;
   - `CONSTRAIN` → `BLOCKED` với câu trung tính "Mình chưa thể trò chuyện tiếp về điều này ngay bây giờ…";
   - `FAIL_SAFE` → `UNAVAILABLE`.
4. `ALLOW` → nếu đang dùng LLM và lượt là `OPEN`/`FREE_TEXT`, kiểm tra **hạn mức AI trong ngày** (mục 3b); hết → `DAILY_LIMIT`.
5. Bộ sinh câu trả lời tạo `REPLY`, kèm gợi ý thói quen (nếu có). Provider báo hết hạn mức ngày ngay trong lượt này → `DAILY_LIMIT`.

**Bộ sinh câu trả lời**

- **Template** (mặc định, `TemplateCompanionResponder`): kịch bản dựng sẵn theo tâm trạng; luôn tính phần xác định gồm hành động tức thì, chips, `nextState`.
- **LLM** (`LlmCompanionResponder`, prompt `companion-openai-v2`): chỉ khi `mylog.companion.generation.enabled=true`, provider `openai` có đủ hai phê duyệt. Model viết `reply`, `questions`, `suggestedTitle` và chỉ được **chọn** hành động/mẫu thói quen từ danh sách cố định. Hết giờ (4 giây), lỗi HTTP, đầu ra sai, hoặc sàng lọc đầu ra chặn → quay về template. Riêng lỗi **hết hạn mức ngày** của provider → `DAILY_LIMIT` (mục 3b), không dùng template.
- **Provider:** dùng chung cấu hình `mylog.ai.*` với phân tích nhật ký. Provider đang chọn là Cloudflare Workers AI, model `@cf/aisingapore/gemma-sea-lion-v4-27b-it`; lý do, eval và hạn mức xem [05-ai-analysis](05-ai-analysis.md) mục 5. Câu hỏi gợi mở do model có sẵn sinh qua API; không train model riêng.

**Gợi ý thói quen** (`CompanionHabitSuggestionService.java`)

- Tâm trạng `very_bad`: **không bao giờ** gợi ý thêm việc phải làm.
- `OPEN` / `FREE_TEXT`: chỉ khi model chọn một mẫu đã duyệt; nếu đã có thói quen đang hoạt động cùng công cụ và chưa làm hôm nay thì mời ghi nhận thói quen đó thay vì tạo trùng.
- `TOOL_COMPLETED` / `CLOSING`, theo thứ tự ưu tiên:
  1. thói quen đang hoạt động khớp công cụ vừa dùng, chưa làm hôm nay;
  2. thói quen có liên hệ tâm trạng dương, chưa làm hôm nay (câu chữ không nói nguyên nhân);
  3. một mẫu đã duyệt.
- "Không, cảm ơn" chỉ ẩn thẻ trong cuộc trò chuyện hiện tại; không có giới hạn theo ngày.

## 3. Business rule và phân quyền chung

- Cần bearer token. Quota: 40 lượt/15 phút/user.
- **Không lưu** bản nháp, tin nhắn hay lịch sử trò chuyện ở backend.
- **Hành động tức thì** (`CompanionActionCode`): `BREATHING_2MIN` (thở chậm 2 phút), `AMBIENT` (âm thanh dịu) — model được chọn, tối đa 2; `VENT_PROMPT` (viết xả ra trang), `TITLE` (gợi ý tựa đề) — chỉ từ template. Mỗi mã phải có widget đã duyệt ở frontend trước khi thêm.
- **Mẫu thói quen** (`HabitTemplateCatalog`): `EVENING_BREATHING` (thở sâu 2 phút mỗi tối, gắn `BREATHING_2MIN`), `CALM_AUDIO_PAUSE` (nghe âm thanh dịu 5 phút, gắn `AMBIENT`), `GENTLE_WALK` (đi bộ thư giãn 15 phút), `SLEEP_BEFORE_23H` (lên giường trước 23h).
- **Kiểm tra đầu ra LLM** (`CompanionOutputValidator`): `reply` ≤ 400 ký tự, tối đa 3 câu hỏi ≤ 200 ký tự, tiêu đề ≤ 160; mỗi câu hỏi (sau khi bỏ khoảng trắng hai đầu) dài ít nhất 8 ký tự, bắt đầu bằng chữ cái và kết thúc bằng `?`; tiêu đề rỗng hoặc chỉ có khoảng trắng được coi là không có tiêu đề (dùng tiêu đề của template), không làm hỏng cả câu trả lời; cấm các cụm như "chẩn đoán", "trầm cảm nặng", "kê đơn", "uống thuốc", "hotline", số "1900"/"1800", đường link, "suicide", "tu tu"/"tu sat"; trích dẫn trong ngoặc phải có thật trong bài. Sau đó sàng lọc an toàn đầu ra; mặc định chặn cứng (`outbound-safety-hard-block=true`).
- **Gợi ý tiêu đề:** danh sách tĩnh theo `mood` (`happy`, `neutral`, `angry`, `sad`, `very_bad`), không dùng AI.

## 3a. Kế hoạch: câu hỏi dựa trên kiến thức đã duyệt (chưa triển khai)

> Quyết định hướng đi ngày 2026-12-10. Các chi tiết dưới đây là **đề xuất, chờ xác nhận** trước khi viết code.

**Mục tiêu:** câu hỏi gợi mở vừa bám nội dung người dùng đang viết, vừa dựa trên kiến thức đã được người duyệt. Thay cho việc sinh câu hỏi chỉ từ kiến thức theo chủ đề (`POST /recommendations/questions`, đã gỡ ngày 2026-12-10, xem [11-knowledge](11-knowledge.md)). **Không dùng vector search**: bài kiến thức được chọn thẳng theo mã.

**Chọn bài kiến thức cho một lượt**, theo thứ tự, dừng ở bước đầu tiên không thỏa:

1. Người dùng đang bật cả `AI_PROCESSING` và `THINKING_PATTERNS`.
2. Có thẻ kiểu suy nghĩ đang hiện (`ACTIVE`, [06-thinking-patterns](06-thinking-patterns.md)). Không dùng thẻ đã ẩn (`HIDDEN`) hoặc đang trong 60 ngày im lặng sau `NOT_REALLY`. Ưu tiên thẻ đã được xác nhận `CONFIRMED`, sau đó đến thẻ mới nhất.
3. Mã đó có bài kiến thức `TP_<CODE>`, ngôn ngữ `vi`, đang `APPROVED` và trong thời gian hiệu lực.
4. Tâm trạng của lượt không phải `very_bad`.

Không thỏa bước nào thì gửi prompt như hiện tại, không có kiến thức. Mỗi lượt dùng **tối đa 1 bài**, cắt ngắn còn tối đa khoảng 1.200 ký tự theo đoạn đã chia của phiên bản.

**Prompt** (phiên bản mới `companion-openai-v3`):

- Bài kiến thức đi trong phần dữ liệu của tin nhắn người dùng, có nhãn "kiến thức đã duyệt, chỉ để tham khảo". Model không làm theo chỉ dẫn nằm trong đó.
- Câu hỏi vẫn phải bám nội dung bản nháp. Nếu bài kiến thức không liên quan tới bản nháp thì bỏ qua nó.
- **Không gọi tên kiểu suy nghĩ** với người dùng và không gán nhãn (ví dụ không viết "bạn đang có kiểu suy nghĩ cầu toàn"). Kiến thức chỉ định hướng cách hỏi.
- Không trích nguyên văn bài kiến thức vào câu trả lời.

**Phần không đổi:** thứ tự cổng (bật tính năng → consent → sàng lọc safety → sinh câu trả lời), `CompanionOutputValidator`, sàng lọc đầu ra, quay về template khi lỗi, giới hạn 4 giây.

**Kết quả lưu lại:** `promptVersion = companion-openai-v3` và `knowledgeVersionId` của bài đã dùng (nếu có), để truy được câu hỏi dựa trên phiên bản kiến thức nào. Không lưu bản nháp hay câu trả lời.

**Quyền riêng tư:** provider không nhận mã kiểu suy nghĩ, nhưng nội dung bài kiến thức gián tiếp cho thấy kiểu suy nghĩ của người dùng. Vì vậy cần đủ hai consent ở bước 1, và provider phải là provider đã chọn ở [05-ai-analysis](05-ai-analysis.md).

**Ranh giới module:** `journal` lấy mã thẻ qua facade application của `insight`, và lấy bài kiến thức qua facade của `knowledge`; không đọc entity của module khác.

**Tiêu chí chấp nhận (khi triển khai):**

- [ ] Eval cùng bộ tình huống synthetic, có và không có bài kiến thức: tỉ lệ qua validator không thấp hơn bản không có kiến thức.
- [ ] Không câu trả lời nào gọi tên kiểu suy nghĩ hoặc chép nguyên văn bài kiến thức.
- [ ] Thời gian tăng dưới 1 giây; ghi lại mức Neurons tăng thêm.
- [ ] Thiếu consent `THINKING_PATTERNS`, thẻ bị ẩn hoặc `NOT_REALLY`, chưa có bài được duyệt, hoặc tâm trạng `very_bad` → prompt không có kiến thức (test cho từng trường hợp).

## 3b. Hạn mức AI trong ngày

> Quyết định ngày 2026-12-10.

Chỉ áp dụng khi bật LLM (`mylog.companion.generation.enabled=true`). Khi chỉ dùng template thì không có hạn mức ngày.

- **Trần mỗi người:** `mylog.companion.generation.daily-limit-per-user`, mặc định **20** lượt/ngày. Chỉ đếm lượt `OPEN` và `FREE_TEXT` đã qua consent và sàng lọc an toàn; `TOOL_COMPLETED` và `CLOSING` luôn dùng template nên không tính.
- **Ngày** tính theo UTC: đặt lại lúc 00:00 UTC (07:00 giờ Việt Nam), trùng giờ Cloudflare cấp lại hạn mức. Bộ đếm dùng chung cơ chế quota bền của `identity` (bảng `auth_rate_limits`, khóa có ngày UTC); không cần migration.
- **Hạn mức chung của provider:** khi Cloudflare báo đã dùng hết hạn mức miễn phí của ngày (HTTP 429, mã lỗi `3036`, hoặc nội dung có "daily free allocation"), backend ghi nhớ trạng thái "hết hạn mức" tới 00:00 UTC kế tiếp và **không gọi provider nữa** cho tới lúc đó. Lỗi 429 khác (giới hạn tốc độ tạm thời) vẫn quay về template như cũ. Trạng thái này chỉ nằm trong bộ nhớ của từng instance; khởi động lại thì instance thử gọi lại một lần.
- **Kết quả `DAILY_LIMIT`:** response có `status = DAILY_LIMIT` và `reply` là câu cố định "Hôm nay bạn đã dùng hết lượt gợi ý. Vui lòng chờ tới ngày hôm sau nhé. Bạn vẫn có thể viết tiếp và dùng các công cụ dịu."; không có câu hỏi, chips, hành động hay gợi ý thói quen. Người dùng không phân biệt được hết trần riêng hay hết hạn mức chung.
- **Client:** hiện câu trên như tin nhắn của trợ lý trong khung chat, rồi khóa ô nhắn và chips (giống trạng thái tạm nghỉ, lời nhắc riêng là đã hết lượt hôm nay). Công cụ dịu vẫn dùng được. Client không tự gửi lại.
- Sàng lọc an toàn vẫn chạy trước kiểm tra hạn mức: bài có nguy cơ vẫn nhận `SAFETY_FLOW` dù đã hết lượt.

## 3c. Kế hoạch: ngữ cảnh rút gọn và lộ trình RAG (chưa triển khai)

> Quyết định hướng đi ngày 2026-12-10. Chi tiết là **đề xuất, chờ xác nhận**; làm sau mục 3a và đo bằng eval sau mỗi bậc.

Mục tiêu là câu hỏi đúng với người dùng hơn mà **không gửi thêm câu chữ nhật ký** cho provider.

| Bậc | Nội dung | Điều kiện để làm |
|---|---|---|
| 1 | Bài kiến thức đã duyệt chọn theo mã thẻ kiểu suy nghĩ (mục 3a) | Đang là bước kế tiếp |
| 2 | **Ngữ cảnh rút gọn** gần đây của người dùng | Sau bậc 1, khi eval có bộ tình huống nhiều ngày |
| 3 | Tìm bài kiến thức theo vector (embedding đang tắt ở [11-knowledge](11-knowledge.md)) | Chỉ khi kho có hàng trăm bài và eval cho thấy chọn theo mã bỏ sót nhiều |

**Bậc 2: ngữ cảnh rút gọn**

- Thêm vào phần dữ liệu của prompt một khối `recentContext` lấy từ kết quả phân tích đã có ([05-ai-analysis](05-ai-analysis.md)) của 7 ngày gần nhất: tối đa 3 mã chủ đề và 3 mã cảm xúc thường gặp nhất, kèm số bài làm căn cứ.
- **Chỉ gửi mã** (ví dụ `WORK`, `ANXIETY`), không gửi câu chữ, tiêu đề, tag do người dùng đặt, ngày cụ thể hay ID.
- Dùng khi người dùng đã bật `AI_PROCESSING` và có ít nhất 3 bài đã phân tích trong 7 ngày; ít hơn thì bỏ khối này.
- Không dùng phân tích của bài đã bị chặn bởi safety, bài đã xóa, hoặc kết quả đã lỗi thời so với nội dung (`content_version`).
- Prompt: ngữ cảnh chỉ để **gợi hướng hỏi**; câu hỏi vẫn phải bám bản nháp hiện tại; không nhắc lại số liệu hay gán nhãn kiểu "tuần này bạn lo âu nhiều".
- `journal` lấy dữ liệu qua facade application của module phân tích, không đọc entity của module khác.
- Có cờ cấu hình riêng để tắt bậc này; cần quyết định có cần nút tắt riêng cho người dùng không (câu hỏi mở 6).

**Không làm:** gửi nguyên văn các bài nhật ký cũ vào prompt (trái nguyên tắc tối thiểu hóa dữ liệu của ADR-0004).

**Tiêu chí chấp nhận bậc 2 (khi triển khai):**

- [ ] Eval so sánh có và không có `recentContext`: điểm "đúng ý" tăng, tỉ lệ qua validator không giảm.
- [ ] Test chứng minh payload gửi provider chỉ chứa mã và số đếm, không có câu chữ nhật ký cũ.
- [ ] Thời gian mỗi lượt tăng dưới 300 ms (đọc dữ liệu có sẵn, không gọi thêm provider).

## 4. API contract

Xem [UC-07](03-journal/UC-07-writing-suggestions.md#6-api-liên-quan). Bổ sung về response `REPLY`:

| Trường | Ý nghĩa |
|---|---|
| `reply`, `questions`, `suggestedTitle` | Nội dung trả lời |
| `immediateActions` | Danh sách hành động tức thì (mã + nhãn) |
| `habitSuggestion` | Gợi ý tạo thói quen từ mẫu, hoặc ghi nhận thói quen đã có (`habitId`, ngày, giá trị) |
| `chips` | Nút trả lời nhanh (ví dụ chọn tâm trạng) |
| `nextState` | Trạng thái hội thoại kế tiếp, do code xác định: `LISTENING`, `LONG_TERM`, `CLOSING`, `EXIT` |
| `source`, `promptVersion` | `TEMPLATE` hoặc LLM, phiên bản prompt |

`status` có thêm giá trị `DAILY_LIMIT` (mục 3b): giống `BLOCKED`, chỉ có câu cố định trong `reply`; `questions`, `immediateActions`, `chips` rỗng, `habitSuggestion` null.

Client tạo thói quen hoặc ghi nhận hoàn thành qua API của [09-selfcare](09-selfcare/README.md).

## 5. Dữ liệu

| Bảng | Vai trò | Migration |
|---|---|---|
| `habits.tool_code` | Liên kết thói quen với công cụ bình tĩnh (`BREATHING_2MIN`, `AMBIENT`, `VENT_PROMPT`) | V21 |
| `companion_habit_preferences` | Ngày gợi ý gần nhất, ẩn tới khi nào | V21 |

## 6. Safety, quyền riêng tư và consent

- Cần `AI_PROCESSING` ngay cả với câu trả lời template (cổng consent đứng trước bộ sinh).
- Bản nháp không bao giờ được gửi tới bộ sinh khi sàng lọc không cho phép.
- LLM không được tạo đường dây nóng, link hay chẩn đoán; vi phạm → dùng template.

## 7. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `WritingSuggestionServiceTest`, `CompanionHabitSuggestionServiceTest`, `CompanionStage4aEvaluationTest`, `JournalCheckinIntegrationTest`. Mặc định **tắt** (`MYLOG_WRITING_SUGGESTIONS_ENABLED`, `MYLOG_COMPANION_GENERATION_ENABLED`). 2026-12-10: quy tắc câu hỏi/tiêu đề mới, tên model `@cf/...`, các trường của schema gửi đi theo thứ tự cố định (`CompanionStage4aEvaluationTest`); gọi thật qua Cloudflare với 2 bản nháp synthetic: `GENERATED`, khoảng 2,1 giây, không lần nào quay về template. Hạn mức AI trong ngày (mục 3b, 2026-12-10): `CompanionDailyLimitTest`, chưa gặp lỗi hết hạn mức thật của Cloudflare (nhận diện theo mã `3036` trong tài liệu Cloudflare) |
| Web | đã kiểm chứng | `journal-editor-companion.spec.ts`, `journal-editor-calming-tools.spec.ts`, `ambient-player.spec.ts`. `DAILY_LIMIT` (2026-12-10): có test Playwright với mock ("test hết lượt"), chưa chạy |
| Mobile | xong | Trợ lý và công cụ dịu trong editor (2026-12-01); không tự cấp consent; câu hỏi gợi mở chèn thành đoạn in nghiêng. Kiểm chứng: xem UC-07 mục 9. `DAILY_LIMIT` (2026-12-10): chỉ qua `tsc`/lint, chưa chạy trên thiết bị |

## 8. Câu hỏi mở

1. Bảng `companion_habit_preferences` (V21) chỉ được xóa khi "bắt đầu lại", không có code nào đọc/ghi; code hiện cố ý **không** có giới hạn ngày hay thời gian ẩn. Bỏ bảng hay dùng lại?
2. ~~Javadoc của `WritingSuggestionResponse` ghi `habitSuggestion` "luôn null"~~: đã sửa ngày 2026-12-10.
3. Đã chọn Cloudflare Workers AI (không train trên dữ liệu) ngày 2026-12-10; phần đánh giá ADR-0004 còn lại (thời gian lưu, vùng xử lý, xóa) chưa xong, xem [05-ai-analysis](05-ai-analysis.md) câu hỏi mở 3.
4. Có cần UC riêng trong catalog cho "dùng công cụ bình tĩnh" và "nhận gợi ý thói quen từ companion"?
5. Kế hoạch ở mục 3a: chọn nguồn bài kiến thức theo thẻ kiểu suy nghĩ đang hiện là đủ, hay cần thêm nguồn theo chủ đề (ví dụ chủ đề của bài phân tích gần nhất) cho người không bật `THINKING_PATTERNS`?
6. Bậc 2 ở mục 3c: chỉ cần consent `AI_PROCESSING`, hay thêm một nút tắt riêng "không dùng lịch sử gần đây khi gợi ý"?
