# 16 — Hộp lưu giữ

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** viết theo kế hoạch người dùng đã duyệt ngày 2026-12-25, UC-18, UC-19 và UC-33 đã có code trên backend và web; phần AI của UC-19 chỉ chạy ở máy local. Các mục ghi "đề xuất" là phần còn chờ xác nhận.

Nơi người dùng giữ lại những điều của chính mình: thư gửi bản thân tương lai, tiến bộ nhỏ và thành tựu đã đạt được.

- **Module backend:** `com.mylog.keepsake`
- **API gốc:** `/api/v1/keepsakes`
- **Web:** [`features/keepsakes`](../../front-end/my-app-web/features/keepsakes), trang `/keepsakes`
- **Mobile:** [`src/features/keepsakes`](../../front-end/my-app-mobile/src/features/keepsakes), màn `/keepsakes`
- **Migration:** `V34` (thư và tùy chọn thẻ báo), `V35` (tiến bộ nhỏ), `V36` (thành tựu và động lực), `V37` (tiến bộ nhỏ từ nhật ký)
- **Tài liệu bổ trợ:** [`SELF_COMPASSION_FEATURE_PROPOSALS.md`](../../backend/docs/SELF_COMPASSION_FEATURE_PROPOSALS.md)

## 1. Mục tiêu và phạm vi

Giúp người dùng nhìn lại sự cố gắng của mình bằng những gì họ tự viết và đã thực sự làm.

- **Trong phạm vi:** trang Hộp lưu giữ có ba ngăn (Thư, Tiến bộ nhỏ, Thành tựu); thẻ **Lời nhắn** trong bảng Công cụ dịu.
- **Ngoài phạm vi:** email và thông báo đẩy; chia sẻ, xếp hạng, so sánh với người khác; điểm thưởng; AI viết hoặc phân tích thư.

**Lối vào:** Tổng quan, Góc thấu hiểu và bảng Công cụ dịu. Từ Công cụ dịu, liên kết "Mở Hộp lưu giữ" mở thẻ trình duyệt mới để không mất bài đang viết. Trên mobile, lối vào là một dòng ở tab Tôi và cuối Góc thấu hiểu, cùng thẻ báo thư ở Tổng quan; từ Lời nhắn, liên kết này mở màn Hộp lưu giữ chồng lên trang viết, quay lại thì bài vẫn còn.

**Thẻ Lời nhắn** trong Công cụ dịu hiện:

- các thư đang mở được, tức là đã đến ngày hoặc không đặt ngày. Thư chưa đến ngày không xuất hiện ở đây;
- một tiến bộ nhỏ, kèm nút "Xem điều khác";
- ba thành tựu gần nhất đã được ghi nhận;
- ngăn chưa có gì thì ẩn. Cả ba đều trống thì hiện một câu giới thiệu và liên kết mở Hộp lưu giữ.

Chuyển ngăn không làm mất nội dung đang viết dở. Trên mobile, thư mới và tiến bộ nhỏ mới viết dở còn được giữ khi đóng pop-up hoặc rời màn, chỉ trong bộ nhớ và mất khi tắt app hoặc đổi tài khoản.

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

Đường dẫn tính từ `/api/v1`.

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| GET | `/keepsakes/letters` | — | `200 {items: [LetterSummary]}`, mới nhất trước | 401 |
| POST | `/keepsakes/letters` | `title?`, `body`, `openOn?` | `201 {letter, body: null, showSupport}` + `ETag` | 400, 409 `LETTER_LIMIT_REACHED` |
| POST | `/keepsakes/letters/{id}:open` | `{early?: boolean}` | `200 {letter, body, showSupport}` + `ETag` | 404, 409 `LETTER_NOT_DUE` |
| POST | `/keepsakes/letters/{id}:dismiss-card` | — | `204` | 404 |
| PATCH | `/keepsakes/letters/{id}` | `If-Match`; `title?`, `body?`, `openOn?`, `anytime?` | `200 {letter, body, showSupport}` + `ETag` | 400, 404, 409 (`LETTER_STILL_CLOSED` khi sửa nội dung thư chưa mở) |
| DELETE | `/keepsakes/letters/{id}` | — | `204` | 404 |
| GET | `/keepsakes/wins` | `cursor?`, `limit` (1–50, mặc định 20) | `200 {items: [Win], nextCursor}`, ngày mới nhất trước | 400 |
| POST | `/keepsakes/wins` | `text`, `occurredOn`, `journalEntryId?` | `201` Win + `ETag` | 400, 404 (bài không phải của mình hoặc đã xóa), 409 `WIN_LIMIT_REACHED` |
| PATCH | `/keepsakes/wins/{id}` | `If-Match`; `text?`, `occurredOn?`, `journalEntryId?`, `unlinkEntry?` | `200` Win + `ETag` | 400, 404, 409 |
| DELETE | `/keepsakes/wins/{id}` | — | `204` | 404 |
| GET | `/keepsakes/achievements` | — | `200 {earned: [Achievement]}`, chỉ đọc những gì đã ghi nhận | 401 |
| POST | `/keepsakes/achievements:refresh` | — | `200 {earned: [Achievement], newlyEarned: [code], summary}` | 401 |
| GET | `/keepsakes/motivation` | — | `200 {text, version}` + `ETag` | 401 |
| PUT | `/keepsakes/motivation` | `If-Match`; `text` | `200 {text, version}` + `ETag` | 400, 409 |
| GET, PUT | `/keepsakes/preferences` | `{letterDueCard: boolean}` | `200` | 400 |

- **LetterSummary:** `{id, title, openOn, state, showDueCard, createdAt, openedAt, version}`, với `state` = `SEALED` | `READY` | `OPENED`. Không chứa nội dung thư. Danh sách không phân trang vì mỗi người có tối đa 200 thư.
- `showDueCard` = thư `READY` có đặt ngày, chưa bị đóng thẻ và người dùng chưa tắt thẻ báo.
- `PATCH` với `anytime: true` bỏ ngày mở. `body` trong phản hồi chỉ khác `null` khi thư đã mở.
- Mã chi tiết của lỗi `409` nằm trong trường `detail`, còn `code` là `CONFLICT`.
- **Win:** `{id, text, occurredOn, journalEntryId, version}`. `journalEntryId` là `null` khi không gắn bài hoặc bài đã bị xóa. `unlinkEntry: true` gỡ liên kết. `source` là `USER`, hoặc `JOURNAL` khi là câu AI lấy từ bài và người dùng chưa sửa; sửa thì thành `USER`.
- **Achievement:** `{code, earnedOn}`, với `earnedOn` là ngày đạt ngưỡng, không phải ngày ghi nhận. `newlyEarned` chỉ nêu mỗi mã một lần. API không trả mục chưa đạt, ngưỡng tiếp theo hay phần trăm tiến độ.
- **summary:** `{firstEntryOn, writingDays, habitCompletions, wins}`, tính từ dữ liệu hiện còn.
- **Motivation:** `text` là `null` khi chưa viết; `version` bắt đầu từ 0; gửi `text` rỗng để xóa câu.
- **Preferences:** phản hồi có thêm `journalWinsAvailable`: máy chủ có đọc được tiến bộ nhỏ từ nhật ký hay không.

## 5. Dữ liệu

| Bảng | Vai trò |
|---|---|
| `future_letters` | Thư: tiêu đề và nội dung mã hóa, `open_on`, `opened_at`, `due_card_dismissed`, `row_version` (`V34`) |
| `small_wins` | Tiến bộ nhỏ: nội dung mã hóa, `occurred_on`, `journal_entry_id` (rỗng được), `row_version` (`V35`); `source`, `source_version` (`V37`) |
| `small_win_readings` | Bài và phiên bản đã đọc để tìm tiến bộ nhỏ, số lần thử, đã đóng hay chưa; không chứa nội dung (`V37`) |
| `user_achievements` | Mã thành tựu, ngày đạt; mỗi mã một dòng cho mỗi người dùng (`V36`) |
| `keepsake_settings` | Lựa chọn hiện thẻ thư đến ngày (`V34`); câu "Vì sao mình bắt đầu" mã hóa và phiên bản của nó (`V36`) |

## 6. Safety, quyền riêng tư và consent

- Nội dung người dùng viết được mã hóa, có trong file export, bị xóa khi xóa tài khoản và khi "Bắt đầu lại". Mỗi PR thêm bảng phải cập nhật [12-export-deletion](../12-export-deletion/README.md) cùng lúc.
- Không ghi log nội dung thư, tiến bộ nhỏ hoặc động lực.
- Thư và phần nhập thủ công không cần consent AI. Tiến bộ nhỏ từ nhật ký có consent riêng, mặc định tắt.
- Nguồn hỗ trợ khi thư có dấu hiệu nguy cơ lấy từ nội dung đã duyệt ([UC-17](../08-safety/UC-17-approved-resources.md)), không do AI tạo.

## 7. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| UC-18 | đang làm | Backend và web xong, gồm thẻ Lời nhắn; mobile xong, chưa thử với API thật. `V34` chưa áp dụng lên database đang cấu hình |
| UC-19 | đang làm | Backend và web xong; phần AI chỉ chạy local, đo một lượt với model thật đạt 8/8, không câu sai trên 22 bài synthetic; mobile xong, chưa thử với API thật. `V35`, `V37` chưa áp dụng lên database đang cấu hình |
| UC-33 | đang làm | Backend và web xong; mobile xong, chưa thử với API thật. `V36` chưa áp dụng lên database đang cấu hình |

## 8. Câu hỏi mở

1. Nguồn hỗ trợ thật chưa được nhập và duyệt. Cần có trước khi mở tính năng thư cho người dùng thật.
