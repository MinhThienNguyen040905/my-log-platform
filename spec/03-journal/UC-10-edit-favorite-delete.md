# UC-10 — Sửa, đánh dấu và xóa nhật ký

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **Đã Xác nhận**.

- **Feature:** [Nhật ký](README.md)
- **Catalog:** UC-10 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

File này gồm cả **quản lý nhãn**.

## 1. Tác nhân

Người dùng đã đăng nhập, là chủ bài viết.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** bài tồn tại, chưa xóa, thuộc người dùng.
- **Hậu điều kiện (sửa):** `contentVersion` và `rowVersion` tăng 1; kết quả phân tích cũ hết hiệu lực (`ANALYSIS_OUTDATED`) hoặc bị chặn (`BLOCKED_BY_SAFETY`); outbox `JournalEntryChanged` và (nếu được phép) `JournalEntrySubmitted`.
- **Hậu điều kiện (xóa):** bài bị xóa mềm (`deleted_at`), ảnh của bài chuyển `DELETED`; outbox `JournalEntryDeleted`.
- **Hậu điều kiện (yêu thích):** `favorite` thay đổi, `rowVersion` tăng.

## 3. Luồng chính

**Sửa** (`JournalService.java:229-272`)

1. Client gửi `PATCH /journal-entries/{id}` với `If-Match: "<rowVersion>"` và các trường cần đổi.
2. Backend gộp với giá trị cũ, kiểm tra dữ liệu, sàng lọc an toàn lại, lưu, thay nhãn (nếu gửi `tagIds`), đồng bộ ảnh theo nội dung mới.
3. Trả `200` với bài mới và `ETag` mới.

Tâm trạng khi sửa: không gửi `moodCode` là giữ nguyên; gửi `""` là bỏ tâm trạng. Với `stressScore`, `energyScore`, `sleepMinutes`: không gửi là giữ nguyên, chưa có cách xóa giá trị đã lưu. Khi tâm trạng bị bỏ hoặc đổi mà không kèm `moodScore`, điểm cũ bị xóa, vì điểm thuộc về mức đã chọn lúc đó.

**Xóa**

1. Client gửi `DELETE /journal-entries/{id}` với `If-Match`. Trả `204`.

**Yêu thích**

1. `PUT /journal-entries/{id}/favorite` để đánh dấu, `DELETE` để bỏ. Không cần `If-Match`. Trả bài mới.

**Nhãn**

1. Tạo nhãn: `POST /journal-tags {name, color?}`.
2. Gắn/bỏ nhãn cho bài: `PUT` / `DELETE /journal-entries/{id}/tags/{tagId}`, hoặc gửi cả danh sách `tagIds` khi tạo/sửa bài.
3. Xem nhãn: `GET /journal-tags`, `GET /journal-entries/{id}/tags`.

**Bắt đầu lại** (`DataResetService.java`; phần này điền từ code ngày 2026-12-02, **đã xác nhận**)

1. Người dùng mở "Bắt đầu hành trình mới" trong cài đặt, xem danh sách sẽ xóa và được giữ lại.
2. Xác nhận bằng ô "Tôi hiểu thao tác này không thể hoàn tác", gõ `BẮT ĐẦU LẠI`, và nhập mật khẩu hiện tại nếu tài khoản có mật khẩu.
3. Client gửi `POST /me/data:reset {password?, confirm: true}`. Backend xác thực lại, xóa thật dữ liệu nhật ký (bài, nhãn, ảnh, check-in, phân tích, góc nhìn, báo cáo, tự chăm sóc, bản xuất, góp ý, sự kiện safety) trong một transaction, rồi xóa file ảnh. Trả `204`.
4. Client dọn bản nháp và bản xuất đã nhớ của người dùng trên máy, đưa về trang tổng quan.

## 4. Luồng phụ và ngoại lệ

- `If-Match` lệch `rowVersion` (sửa ở nơi khác): `409` "Nhật ký đã được cập nhật ở nơi khác."
- Bài hoặc nhãn không thuộc người dùng: `404`.
- Ảnh bị bỏ khỏi nội dung khi sửa: chuyển `DELETED`.
- Tên nhãn rỗng, dài quá 40 ký tự, màu sai định dạng: `400`.
- Quá quota ghi: `429`.
- Bắt đầu lại: thiếu `confirm: true` → `400`; sai mật khẩu → `403` `PASSWORD_INCORRECT`, sai 5 lần trong 15 phút → `429`; tài khoản Google không đăng nhập trong 10 phút gần nhất → `403` `RECENT_LOGIN_REQUIRED`.

## 5. Business rule

- Trường không gửi (`null`) khi sửa = giữ nguyên.
- Gửi `tagIds` khi sửa = thay toàn bộ nhãn của bài; không gửi = giữ nguyên.
- Tên nhãn chuẩn hóa NFKC, trim, ≤ 40 ký tự; so trùng không phân biệt hoa thường. Tạo nhãn trùng tên **không báo lỗi** mà trả về nhãn có sẵn (màu cũ giữ nguyên). Màu dạng `#RRGGBB` hoặc `#RRGGBBAA`.
- Xóa là xóa mềm; dữ liệu bị xóa thật khi "bắt đầu lại" hoặc xóa tài khoản ([12-export-deletion](../12-export-deletion/README.md)).
- Bắt đầu lại giữ tài khoản, email, cách đăng nhập, hồ sơ (tên, bút danh, linh vật, ngôn ngữ, múi giờ) và consent. Không ảnh hưởng dữ liệu người dùng khác.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| PATCH | `/api/v1/journal-entries/{id}` | `If-Match` + body | `200` + `ETag` | 400, 404, 409, 429 |
| DELETE | `/api/v1/journal-entries/{id}` | `If-Match` | `204` | 404, 409, 429 |
| PUT / DELETE | `/api/v1/journal-entries/{id}/favorite` | — | `200` JournalEntry | 404, 429 |
| POST | `/api/v1/journal-tags` | `name`, `color?` | `201` Tag (nhãn có sẵn nếu trùng tên) | 400, 429 |
| GET | `/api/v1/journal-tags` | — | `200 [Tag]` | |
| GET | `/api/v1/journal-entries/{id}/tags` | — | `200 [Tag]` | 404 |
| PUT / DELETE | `/api/v1/journal-entries/{id}/tags/{tagId}` | — | `204` | 404 |
| POST | `/api/v1/me/data:reset` | `password?`, `confirm: true` | `204` | 400, 403, 429 |

## 7. Giao diện web và mobile

- **Web:** sửa trong editor; bài không có tâm trạng (hoặc có mã cũ `calm`/`anxious`) hiện "Chưa chọn" và khi lưu không gửi tâm trạng nên giữ nguyên; bấm lại mức đang chọn để bỏ tâm trạng; chỉ số bài chưa có thì hiện "Chưa chọn" và không gửi; nhãn qua `AddTopicModal`; yêu thích và xóa trong danh sách/chi tiết.
- **Mobile:** chi tiết bài `(app)/journal-entry/[id].tsx` có yêu thích, sửa, xóa trên thanh trên cùng. Thứ tự: ngày → tiêu đề → tâm trạng → **nhãn đã gắn** (chỉ hiển thị, lấy từ `tags` của bài) → nội dung (không khung giấy) → mục thu gọn "MyLog nhận ra trong bài này" ([05-ai-analysis](../05-ai-analysis.md)). **Không tạo hay gắn nhãn ở chi tiết bài**; gắn/gỡ nhãn chỉ trong editor ([UC-08](UC-08-write-save-entry.md)).
- **Xung đột sửa trên mobile (2026-12-25):** bài đã được sửa ở nơi khác (biết khi mở lại bản nháp, hoặc `409` khi lưu) thì hiện thông báo và pop-up "Chọn bản muốn giữ", cho đọc bản kia rồi chọn:
  - **Giữ bản đang viết:** chưa gửi gì; khi bấm Lưu, bản đang viết thay bản kia.
  - **Dùng bản ở trên:** hỏi lại rồi bỏ bản đang viết.
  - Chỉ `rowVersion` đổi còn `contentVersion` giữ nguyên (ví dụ đánh dấu yêu thích) thì lưu tiếp với phiên bản mới, không hỏi.
  - Bài đã bị xóa ở nơi khác: giữ bản đang viết và cho "Lưu thành trang mới".
  - Lưu xong quay về trang chi tiết đang mở; trang này tải lại mỗi lần hiện, và mở màn hỗ trợ an toàn nếu bản mới có nguy cơ cao.
- **Bắt đầu lại:** web `StartOverCard` (tab Dữ liệu của cài đặt); mobile `features/user/start-over-card.tsx` ở cuối màn Cài đặt, xác nhận trong pop-up `Sheet`.

## 8. Tiêu chí chấp nhận

- [x] Nhãn được mã hóa và mọi tài nguyên HTTP chỉ trong phạm vi chủ sở hữu (`tagsAreEncryptedAndEveryHttpResourceIsOwnerScoped`).
- [x] Trả nhãn của bài (`JournalTagControllerTest`).
- [x] Mobile: CRUD, ETag, `409`, yêu thích, nhãn (script `e2e-api-smoke.mjs`, `e2e-expo-web.mjs`).
- [x] Sửa bài giữ, đổi hoặc bỏ được tâm trạng, điểm cũ không còn sót (`editingKeepsReplacesOrRemovesTheMood`); web không tự gán tâm trạng hay chỉ số (`journal-entry-mood.spec.ts`).
- [ ] Test backend riêng cho xóa làm ảnh chuyển `DELETED`.
- [x] Bắt đầu lại: xóa dữ liệu của mình, giữ tài khoản, không đụng người khác; sai mật khẩu bị giới hạn; tài khoản Google cần đăng nhập gần đây; bắt buộc `confirm` (`DataResetIntegrationTest`). Web: `tests/data-reset.spec.ts`.
- [ ] Mobile: bắt đầu lại chạy trên thiết bị với backend (chưa chạy).

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `JournalCheckinIntegrationTest`, `JournalTagControllerTest` |
| Web | xong | |
| Mobile | xong | Xung đột sửa và bắt đầu lại: Expo web với API giả lập ở 360 và 390 px (2026-12-25); chưa thử điện thoại thật và API thật từ UI |

## 10. Câu hỏi mở

- Có cần sửa/xóa nhãn (đổi tên, đổi màu, xóa nhãn) không? Hiện backend chỉ có tạo và gắn/bỏ.
- Có cho khôi phục bài đã xóa (thùng rác) không?
