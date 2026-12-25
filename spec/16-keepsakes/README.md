# 16 — Hộp lưu giữ

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** viết theo kế hoạch người dùng đã duyệt ngày 2026-12-25, **chưa có code**. Các mục ghi "đề xuất" là phần còn chờ xác nhận.

Nơi người dùng giữ lại những điều của chính mình: thư gửi bản thân tương lai, tiến bộ nhỏ và thành tựu đã đạt được.

- **Module backend:** `com.mylog.keepsake` (dự kiến)
- **API gốc:** `/api/v1/keepsakes` (dự kiến)
- **Web:** `features/keepsakes`, trang `/keepsakes` (dự kiến)
- **Mobile:** chưa làm
- **Migration:** từ `V34` (dự kiến, kiểm tra số mới nhất trước khi tạo)
- **Tài liệu bổ trợ:** [`SELF_COMPASSION_FEATURE_PROPOSALS.md`](../../backend/docs/SELF_COMPASSION_FEATURE_PROPOSALS.md)

## 1. Mục tiêu và phạm vi

Giúp người dùng nhìn lại sự cố gắng của mình bằng những gì họ tự viết và đã thực sự làm.

- **Trong phạm vi:** trang Hộp lưu giữ có ba ngăn (Thư, Tiến bộ nhỏ, Thành tựu); thẻ **Lời nhắn** trong bảng Công cụ dịu.
- **Ngoài phạm vi:** email và thông báo đẩy; chia sẻ, xếp hạng, so sánh với người khác; điểm thưởng; AI viết hoặc phân tích thư.

**Lối vào:** Tổng quan, Góc thấu hiểu và bảng Công cụ dịu. Từ Công cụ dịu, liên kết "Mở Hộp lưu giữ" mở thẻ trình duyệt mới để không mất bài đang viết.

**Thẻ Lời nhắn** trong Công cụ dịu hiện:

- các thư đang mở được, tức là đã đến ngày hoặc không đặt ngày. Thư chưa đến ngày không xuất hiện ở đây;
- một tiến bộ nhỏ, kèm nút "Xem điều khác";
- các thành tựu đã đạt được;
- ngăn chưa có gì thì ẩn. Cả ba đều trống thì hiện một câu giới thiệu và liên kết mở Hộp lưu giữ.

## 2. Use case

- [UC-18 — Viết thư cho chính mình trong tương lai](UC-18-future-self-letter.md)
- [UC-19 — Lưu và xem lại những tiến bộ nhỏ](UC-19-small-progress.md)
- [UC-33 — Xem thành tựu và nhìn lại động lực](UC-33-achievements.md)

## 3. Business rule và phân quyền chung

- Mọi endpoint cần bearer token và lọc theo chủ sở hữu. Mục của người khác trả `404`.
- Quản trị viên không đọc được nội dung nào trong Hộp lưu giữ.
- Ngày tính theo múi giờ của hồ sơ.
- Sửa thư, tiến bộ nhỏ hoặc động lực cần `If-Match` theo `version`.
- Không mời xem lại vì điểm tâm trạng, check-in hay nội dung bài viết.
- Không coi số lượng thư, tiến bộ nhỏ hoặc thành tựu là bằng chứng sức khỏe tinh thần đã cải thiện.

## 4. API contract

Dự kiến; chốt khi triển khai từng UC. Đường dẫn tính từ `/api/v1`.

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| GET | `/keepsakes/letters` | `cursor?`, `limit` | `200 {items: [LetterSummary], nextCursor}` | 400 |
| POST | `/keepsakes/letters` | `title?`, `body`, `openOn?` | `201 {letter, showSupport}` + `ETag` | 400, 409 |
| POST | `/keepsakes/letters/{id}:open` | `{early: boolean}` | `200 {letter, showSupport}` | 404, 409 `LETTER_NOT_DUE` |
| PATCH | `/keepsakes/letters/{id}` | `If-Match`; `title?`, `body?`, `openOn?` | `200 {letter, showSupport}` | 400, 404, 409 |
| DELETE | `/keepsakes/letters/{id}` | — | `204` | 404 |
| GET | `/keepsakes/wins` | `cursor?`, `limit` | `200 {items: [Win], nextCursor}` | 400 |
| POST | `/keepsakes/wins` | `text`, `occurredOn`, `journalEntryId?` | `201` Win + `ETag` | 400, 404, 409 |
| PATCH | `/keepsakes/wins/{id}` | `If-Match`; `text?`, `occurredOn?`, `journalEntryId?` | `200` Win | 400, 404, 409 |
| DELETE | `/keepsakes/wins/{id}` | — | `204` | 404 |
| POST | `/keepsakes/achievements:refresh` | — | `200 {earned: [Achievement], newlyEarned: [code], summary}` | 429 |
| PUT | `/keepsakes/motivation` | `If-Match?`; `text` | `200 {text, version}` | 400, 409 |
| GET, PUT | `/keepsakes/preferences` | `{letterDueCard: boolean}` | `200` | 400 |

- **LetterSummary:** `{id, title, openOn, state, createdAt, openedAt, version}`, với `state` = `SEALED` | `READY` | `OPENED`. Không chứa nội dung thư.
- **Win:** `{id, text, occurredOn, journalEntryId, source, version}`, với `source` = `MANUAL` | `SUGGESTED`.
- **Achievement:** `{code, earnedOn}`. API không trả mục chưa đạt, ngưỡng tiếp theo hay phần trăm tiến độ.

API cho gợi ý bằng AI của UC-19 được thiết kế ở giai đoạn 2.

## 5. Dữ liệu

| Bảng (dự kiến) | Vai trò |
|---|---|
| `future_letters` | Thư: tiêu đề và nội dung mã hóa, `open_on`, `opened_at`, `version` |
| `small_wins` | Tiến bộ nhỏ: nội dung mã hóa, ngày, liên kết bài (rỗng được), nguồn, `version` |
| `user_achievements` | Mã thành tựu, ngày đạt; mỗi mã một dòng cho mỗi người dùng |
| `keepsake_settings` | Câu "Vì sao mình bắt đầu" mã hóa, lựa chọn hiện thẻ thư đến ngày |

## 6. Safety, quyền riêng tư và consent

- Nội dung người dùng viết được mã hóa, có trong file export, bị xóa khi xóa tài khoản và khi "Bắt đầu lại". Mỗi PR thêm bảng phải cập nhật [12-export-deletion](../12-export-deletion/README.md) cùng lúc.
- Không ghi log nội dung thư, tiến bộ nhỏ hoặc động lực.
- Thư và phần nhập thủ công không cần consent AI. Gợi ý tiến bộ nhỏ có consent riêng, mặc định tắt.
- Nguồn hỗ trợ khi thư có dấu hiệu nguy cơ lấy từ nội dung đã duyệt ([UC-17](../08-safety/UC-17-approved-resources.md)), không do AI tạo.

## 7. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| UC-18 | chưa làm | Làm đầu tiên, kèm thẻ Lời nhắn |
| UC-19 | chưa làm | Nhập thủ công trước, gợi ý AI sau cùng |
| UC-33 | chưa làm | Sau UC-19 thủ công |

## 8. Câu hỏi mở

1. Nguồn hỗ trợ thật chưa được nhập và duyệt. Cần có trước khi mở tính năng thư cho người dùng thật.
