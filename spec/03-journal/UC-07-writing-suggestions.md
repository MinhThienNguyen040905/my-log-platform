# UC-07 — Nhận gợi ý để viết tiếp

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **chờ xác nhận**.

- **Feature:** [Nhật ký](README.md)
- **Catalog:** UC-07 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

Gợi ý viết tiếp được hiện thực bằng **companion** trong trình soạn thảo. File này mô tả phần người dùng thấy khi viết; chi tiết hội thoại, công cụ và thói quen nằm ở [10-companion](../10-companion.md).

## 1. Tác nhân

Người dùng đang viết nhật ký.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập. Để nhận câu trả lời thật: tính năng được bật (`mylog.writing-suggestions.enabled=true`) và đã bật consent `AI_PROCESSING`.
- **Hậu điều kiện:** không lưu gì vào bài viết; người dùng tự chọn có dùng gợi ý hay không.

## 3. Luồng chính

**Gợi ý tiêu đề**

1. Người dùng chọn tâm trạng.
2. Client gọi `GET /companion/title-suggestions?mood=<mood>`; backend trả danh sách tiêu đề tĩnh theo tâm trạng (`TitleSuggestionCatalog`), không dùng AI, không đọc bài viết.

**Gợi ý viết tiếp**

1. Người dùng mở companion hoặc gửi một câu.
2. Client gọi `POST /journal-writing-suggestions` với `intent` (`OPEN`, `FREE_TEXT`, `TOOL_COMPLETED`, `CLOSING`), `message`, bản nháp và tối đa 8 lượt hội thoại trước.
3. Backend lần lượt kiểm tra (`WritingSuggestionService.java:52-70`):
   - tính năng tắt → `UNAVAILABLE`;
   - thiếu consent → `CONSENT_REQUIRED`;
   - sàng lọc an toàn trên **cả cửa sổ hội thoại** (bản nháp và các lượt trước của người dùng): nguy cơ cao → `SAFETY_FLOW`; cần hạn chế → `BLOCKED` kèm câu trả lời trung tính; lỗi → `UNAVAILABLE`;
   - được phép nhưng đã hết lượt gợi ý AI hôm nay (trần mỗi người hoặc hạn mức chung của provider, [10-companion](../10-companion.md) mục 3b) → `DAILY_LIMIT` kèm câu báo hết lượt;
   - được phép → `REPLY` với câu trả lời, câu hỏi gợi mở, tiêu đề gợi ý, hành động tức thì (công cụ bình tĩnh), chips.

## 4. Luồng phụ và ngoại lệ

- Thiếu cả `message` lẫn `text` với `intent` cần nội dung: `400`.
- Quá 40 lượt/15 phút: `429`.
- `SAFETY_FLOW`: client mở luồng hỗ trợ an toàn thay vì hiển thị trả lời.
- Nội dung bản nháp không bao giờ được gửi tới bộ sinh câu trả lời khi sàng lọc không cho phép (`WritingSuggestionServiceTest.moderateAndFailureDoNotCallResponder`).

## 5. Business rule

- `text` ≤ 4.000 ký tự, `message` ≤ 300, `history` ≤ 8 lượt, `completedTool` ≤ 32.
- Gọi chỉ với `text` (không `intent`) là contract cũ, vẫn được hỗ trợ và tính là `FREE_TEXT`.
- `habitSuggestion` có thể có giá trị (gợi ý tạo thói quen từ mẫu hoặc ghi nhận thói quen đã có); quy tắc ở [10-companion](../10-companion.md).
## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| GET | `/api/v1/companion/title-suggestions` | `mood?` | `200 {titles}` | 400, 401 |
| POST | `/api/v1/journal-writing-suggestions` | `text?`, `intent?`, `message?`, `draft?`, `context?`, `completedTool?`, `history?` | `200 {status, reply, questions, suggestedTitle, immediateActions, habitSuggestion, chips, nextState, source, promptVersion}` | 400, 401, 429 |

## 7. Giao diện web và mobile

- **Web:** panel companion trong editor (`features/journal/components/companion`, `useCompanionConversation.ts`). Có mock chỉ dùng khi dev bật rõ ràng (`features/journal/api/companion.mock.ts`).
- **Mobile** (`src/features/companion`, `src/features/calming`): nút công cụ nổi của editor ([UC-08 mục 7](UC-08-write-save-entry.md)) bung ra **Hỏi AI** (trợ lý tự vấn) và **Công cụ dịu** (ẩn khi bài chỉ xem được). Trợ lý mở dạng bottom sheet, gọi cùng API và giữ nguyên thứ tự cổng của [10-companion](../10-companion.md):
  - `UNAVAILABLE` (hoặc lỗi mạng) → báo trợ lý đang tạm nghỉ, khóa ô nhắn, chỉ còn công cụ dịu; không gửi lại tự động;
  - `CONSENT_REQUIRED` → thẻ giải thích cần quyền "Xử lý bằng AI" (`AI_PROCESSING`), dẫn tới cài đặt trên web; **mobile không tự cấp consent** (khác web có nút "Đồng ý");
  - `SAFETY_FLOW` → không hiện trả lời, xóa hội thoại, mở màn hỗ trợ an toàn có sẵn của mobile;
  - `BLOCKED` → hiện câu trung tính backend trả về;
  - `DAILY_LIMIT` → hiện câu báo hết lượt backend trả về như tin nhắn của trợ lý, rồi khóa ô nhắn và chips (lời nhắc "đã hết lượt gợi ý hôm nay"), chỉ còn công cụ dịu; web và mobile giống nhau;
  - `REPLY` → câu trả lời; câu hỏi gợi mở (chạm để chèn vào bài); tiêu đề gợi ý (chạm để dùng); chips (`EXIT` đóng panel); hành động tức thì; thẻ gợi ý thói quen ("Ghi nhận hôm nay" hoặc "Thêm thói quen" vào mục tiêu cùng nhóm, tạo mục tiêu mới nếu chưa có — qua API [09-selfcare](../09-selfcare/README.md)); "Tạm biệt trợ lý" gửi `CLOSING`; khi kết thúc có thể chèn các câu hỏi chưa chèn.
  - Gợi ý tiêu đề tĩnh (`/companion/title-suggestions`) hiện ở đầu panel, không cần consent.
  - Mã tâm trạng gửi cho companion đổi `very-bad` → `very_bad` (backend companion dùng gạch dưới); tâm trạng rất tệ thì không hiện gợi ý thói quen.
  - **Câu hỏi gợi mở được chèn thành đoạn văn in nghiêng**, không phải node `promptQuestion` như web (editor mobile chưa có node này). Bài có `promptQuestion` từ web chỉ xem trên mobile ([UC-08](UC-08-write-save-entry.md)).
  - Không lưu cuộc trò chuyện trên máy hay backend; đóng editor là hết.
  - **Công cụ dịu** dùng được cả khi không mở trợ lý, không cần consent, không gọi mạng trừ thẻ Lời nhắn ([16-keepsakes](../16-keepsakes/README.md)); có thêm Chơi dịu ([UC-34](../09-selfcare/UC-34-calm-play.md)). Thở chậm 2 phút nhịp 4-4-4 (`BREATHING_2MIN`; mở từ trợ lý thì thở xong gửi `TOOL_COMPLETED`), âm thanh dịu (`AMBIENT`: 5 bài tổng hợp bằng đúng code Web Audio của web, sinh bởi `scripts/generate-ambient.mjs`, chạy trong WebView ẩn tạo khi bấm phát lần đầu; không tự phát; rời editor là tắt), viết xả (`VENT_PROMPT`: chèn câu mở đầu cố định "Điều làm mình bực nhất hôm nay là…").
  - **Gợi ý nghe** (như `AmbientSuggestionChip` của web): khi người dùng **vừa chọn** tâm trạng trong lần mở editor này (giá trị có sẵn của bài không tính), dưới thanh tâm trạng hiện chip "Gợi ý nghe: …" theo cùng bảng với web — `angry` → mưa, `sad`/`very-bad` → lửa trại, `happy` → quán cà phê; tâm trạng khác không gợi ý. Chỉ phát khi bấm; nút × ẩn gợi ý cho tâm trạng đó. Đang phát thì chip thành "Đang phát: …" để dừng nhanh.

## 8. Tiêu chí chấp nhận

- [x] Tắt tính năng hoặc thiếu consent thì không sàng lọc và không gửi bản nháp (`WritingSuggestionServiceTest`).
- [x] Chỉ gọi bộ sinh khi được phép, không lộ bản nháp (`WritingSuggestionServiceTest`).
- [x] Cửa sổ sàng lọc gồm cả các lượt trước (`WritingSuggestionServiceTest`).
- [x] Cần đăng nhập và input hợp lệ; gợi ý tiêu đề tĩnh theo tâm trạng (`JournalCheckinIntegrationTest`).
- [x] Web: `journal-editor-companion.spec.ts`.
- [x] Hết lượt AI trong ngày → `DAILY_LIMIT`, không gọi provider; sàng lọc an toàn vẫn chạy trước (`WritingSuggestionServiceTest`, `CompanionDailyLimitTest`).

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | Mặc định **tắt** bằng cấu hình |
| Web | xong | |
| Mobile | xong | Kiểm tra tay trên Android emulator (Expo Go SDK 57) với backend local bật companion: `REPLY` thật (`GENERATED`), chèn câu hỏi, dùng tiêu đề, gửi tin nhắn, thở 2 phút, phát/dừng âm thanh (Android ghi nhận `started`/`stopped`); Playwright trên Expo web. Gợi ý nghe (2026-12-03, emulator): chọn "Rất tệ" hiện lửa trại, chọn "Vui" hiện quán cà phê; phát, dừng và ẩn chạy đúng. Chưa kiểm chứng trên thiết bị: `SAFETY_FLOW`, `CONSENT_REQUIRED`, `UNAVAILABLE`, nhận gợi ý thói quen, `TOOL_COMPLETED` |

## 10. Câu hỏi mở

- Provider sinh câu trả lời (`LlmCompanionResponder`) đã được duyệt để xử lý nội dung nhật ký chưa? Xem [10-companion](../10-companion.md).
