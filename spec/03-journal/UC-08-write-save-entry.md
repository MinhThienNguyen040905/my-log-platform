# UC-08 — Viết và lưu nhật ký

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **chờ xác nhận**.

- **Feature:** [Nhật ký](README.md)
- **Catalog:** UC-08 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập.
- **Hậu điều kiện:** bài được lưu (mã hóa) với `entryStatus = SAVED`, `contentVersion = 1`, `rowVersion = 0`; nhãn và ảnh được gắn; một sự kiện safety được ghi; outbox được phát nếu bài được phép phân tích. Tất cả trong **một transaction**.

## 3. Luồng chính

1. Người dùng viết tiêu đề, nội dung (TipTap), tùy chọn chọn tâm trạng, chỉ số, giấc ngủ, địa điểm, nhãn, chèn ảnh.
2. Client gửi `POST /journal-entries` kèm header `Idempotency-Key` (8–160 ký tự `[A-Za-z0-9._:-]`).
3. Backend (`JournalService.java:65-105`):
   1. kiểm tra dữ liệu và giới hạn (xem [README](README.md#3-business-rule-và-phân-quyền-chung));
   2. giữ chỗ idempotency theo key + hash nội dung request;
   3. làm sạch nội dung TipTap, trích văn bản thuần;
   4. sàng lọc an toàn tiêu đề + văn bản;
   5. lưu bài mã hóa, `localDate` tính theo `timezone` của bài;
   6. gắn nhãn, gắn ảnh (ảnh đầu tiên là ảnh bìa);
   7. ghi sự kiện safety, phát outbox.
4. Trả `201` với bài đầy đủ, `ETag`, `Location`.

## 4. Luồng phụ và ngoại lệ

- **Gửi lại cùng `Idempotency-Key` và cùng nội dung:** trả lại bài đã tạo, không tạo bài mới.
- **Cùng key nhưng khác nội dung:** `409`.
- **Thiếu hoặc sai `Idempotency-Key`:** `400`.
- **Không có `occurredAt`:** dùng thời điểm hiện tại.
- **Quá 20 ảnh:** `400` "Mỗi bài viết chỉ được đính kèm tối đa 20 hình ảnh."
- **Ảnh không thuộc user hoặc đã gắn bài khác:** `400`; ảnh tạm đã hết hạn: `409` "Vui lòng tải lại ảnh."
- **Sàng lọc phát hiện nguy cơ:** bài vẫn lưu, `analysisStatus = BLOCKED_BY_SAFETY`, `riskLevel` tương ứng; client hiển thị hỗ trợ an toàn.
- **Classifier lỗi (`FAIL_SAFE`):** bài vẫn lưu, bị chặn phân tích, hệ thống sàng lọc lại sau qua outbox.
- **Quá quota ghi:** `429`.

## 5. Business rule

- Body: `title?`, `contentJson` (bắt buộc), `location?`, `occurredAt?`, `timezone` (bắt buộc), `moodCode?`, `moodScore?`, `stressScore?`, `energyScore?`, `sleepMinutes?`, `tagIds?` (≤ 20).
- Bài được lưu dù AI hay safety gặp lỗi; AI không chạy trong request.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| POST | `/api/v1/journal-entries` | `Idempotency-Key` + body | `201` JournalEntry | 400, 409, 429 |
| POST | `/api/v1/journal-assets/upload` | xem UC-11 | `201` | 400 |

## 7. Giao diện web và mobile

- **Web:** `app/(app)/journal-editor` (`JournalEditor`, `JournalTipTapEditor`, `JournalMoodBar`, `MoodBattery`, công cụ bình tĩnh). Bản nháp giữ trong `localStorage` (chỉ là tiện ích giao diện). `LegacyJournalImport` chuyển bài cũ từ trình duyệt lên backend.
  - **Chỉ lưu những gì người dùng chọn (2026-12-26):** tâm trạng, áp lực, năng lượng và giấc ngủ ban đầu là "Chưa chọn", không gửi lên và không đưa cho trợ lý cho tới khi người dùng chọn. Bấm lại mức tâm trạng đang chọn (hoặc phím Delete) để bỏ; chỉ số có nút **Bỏ** khi chưa lưu lên máy chủ. Bản nháp cũ trùng số điền sẵn trước đây (Vui, 3, 7.5, 7.5) được coi là chưa chọn. Bài cũ nhập từ trình duyệt thiếu tâm trạng hoặc giấc ngủ thì để trống.
  - **Chèn emoji (2026-12-01):** nút **Emoji** trên thanh công cụ (`JournalToolRail`) mở hộp chọn emoji theo nhóm (Cảm xúc, Trời, Ăn uống, Hoạt động, Ký hiệu; `EmojiPickerModal`), chạm để chèn tại con trỏ; Esc hoặc nút đóng để tắt. Emoji là ký tự trong `text`, không cần node hay contract mới. Bộ emoji lọc gọn, không có emoji gắn với tự hại hay bạo lực.
- **Mobile:** `(app)/journal-editor.tsx`; bản nháp theo user trong SecureStore. Mở từ nút "+" nổi ở tab Nhật ký. Thanh trên cùng có nút quay lại, trạng thái bản nháp ("Đã lưu nháp trên máy · HH:mm") và nút Lưu. Thứ tự từ trên xuống:
  1. **Thanh pin tâm trạng** như `MoodBattery` của web: 5 mức theo thứ tự web `very-bad` (Rất tệ), `sad` (Buồn), `angry` (Tức giận), `neutral` (Bình thường), `happy` (Vui); chạm hoặc kéo để chọn, chạm lại mức đang chọn để bỏ (cả với bài đã lưu, xem [UC-10](UC-10-edit-favorite-delete.md)); luôn hiện nhãn chữ của mức đang chọn (cùng dòng với "Cảm xúc hôm nay") và đọc được bằng screen reader. Thanh cao 22 (vùng chạm vẫn ≥ 44). Bài cũ có mã `calm`/`anxious` (mobile từng gửi) vẫn hiển thị nhãn.
  2. Tiêu đề (không bắt buộc).
  3. **Nhãn:** chỉ hiện các nhãn **đã gắn vào bài** (chip có ✕ để gỡ khỏi bài; không xóa nhãn khỏi tài khoản) và nút "+ Nhãn". Bấm "+ Nhãn" mở ô nhập: khi gõ, gợi ý nhãn có sẵn khớp chữ đang gõ và lựa chọn tạo nhãn mới. Không liệt kê sẵn toàn bộ nhãn. Bài mới và bài đang sửa đều gửi `tagIds` cùng nội dung trong một lần lưu. Gắn nhãn chỉ ở editor (chi tiết bài chỉ hiển thị).
  4. **Vùng viết không khung viền**, viết thẳng trên nền trang. Trên mobile, tiêu đề, nhãn và vùng viết nằm trên một trang vở tràn bề ngang, có đường lề và dòng kẻ (bản Expo web không có dòng kẻ); dòng kẻ đi theo từng đoạn chữ nên không lệch khi có ảnh hay đề mục.
  - **Thanh định dạng** là khay nổi ở cuối màn; khi bàn phím mở, cả khay nằm trên bàn phím, không bị che.
  - **Nút công cụ nổi:** vòng tròn nhỏ ở góc phải dưới, nằm trên thanh định dạng và trên bàn phím (không che vùng TipTap). Chạm để bung 2 lựa chọn **Công cụ dịu** và **Hỏi AI** (trợ lý tự vấn, [UC-07](UC-07-writing-suggestions.md)); chạm lần nữa để thu lại. Ẩn khi bài chỉ xem được.
  - **Emoji:** app mobile **không có bảng chọn emoji** (kể cả bản Expo web) — dùng emoji của bàn phím; bảng chọn emoji chỉ có ở web (`my-app-web`, xem trên). Emoji gõ từ bàn phím là ký tự trong `text`, web hiển thị bình thường.
  - **Rich text:** TipTap qua `@10play/tentap-editor` 1.1 (TipTap v3 trong WebView, chạy được trong Expo Go SDK 57), đọc/ghi đúng `contentJson` như web.
    - Chỉ bật các khối/kiểu chữ backend nhận (`TipTapContent`). Thanh định dạng dưới vùng viết: đậm, nghiêng, gạch chân, gạch ngang, đề mục (H2), danh sách chấm, danh sách số, trích dẫn, hoàn tác, làm lại. `code` và `highlight` không có nút nhưng được giữ khi sửa bài viết từ web.
    - Trước khi gửi, nội dung qua `prepareContent` giống web (bỏ thuộc tính thừa như `orderedList.attrs`; khối/kiểu chữ không hỗ trợ thì báo lỗi rõ, không gửi).
    - **Bài có câu gợi mở của companion (`promptQuestion`) chỉ xem được, không sửa trên mobile** (nút Lưu tắt, có thông báo) vì editor mobile chưa giữ được node này; sửa trên web. Ảnh trong bài chèn và sửa được trên native theo [UC-11](UC-11-entry-images.md); bản Expo web vẫn chỉ xem bài có ảnh.
    - Bản nháp lưu cả `contentJson` để không mất định dạng.
  - **Bản nháp và mất mạng (2026-12-25):**
    - Chỉ giữ nháp khi bài khác bản trên máy chủ (hoặc khác trang trống). Lưu nửa giây sau khi ngừng gõ, và lưu ngay khi rời màn hoặc chuyển sang app khác.
    - Mở bài lúc mất mạng: có bản nháp thì viết tiếp trên bản nháp; không có thì báo lỗi kèm "Thử lại", không mở trang trống.
    - Lưu lúc mất mạng: giữ bài trên máy và báo bấm Lưu lại khi có mạng. App không tự gửi lại.
    - Lần tạo bài mất câu trả lời giữa chừng: lần lưu sau gửi lại đúng yêu cầu cũ với cùng `Idempotency-Key`, rồi mới sửa theo bản đang viết, nên không thành hai bài. Không còn yêu cầu cũ (đã tắt app) mà gặp `409`: báo bài có thể đã được lưu và cho "Lưu thành trang mới".
    - Phiên hết hạn hoặc bị thu hồi từ máy khác: bản nháp được giữ, đăng nhập lại cùng tài khoản thì còn. Tự đăng xuất thì xóa nháp, có hỏi trước nếu còn bài dở. Tài khoản khác đăng nhập trên máy thì nháp của tài khoản trước bị xóa.
    - Bản Expo web (chỉ để phát triển/kiểm thử) dùng ô văn bản thuần; bài có định dạng mở ở chế độ chỉ đọc trên bản này.
  - Chi tiết bài (`(app)/journal-entry/[id].tsx`) hiển thị `contentJson` bằng component native, nằm thẳng trên nền (không khung giấy): đề mục, đậm/nghiêng/gạch chân/gạch ngang/code/highlight, danh sách, trích dẫn, ảnh (`expo-image`). Xem [UC-10 mục 7](UC-10-edit-favorite-delete.md).
  - Công cụ bình tĩnh và trợ lý tự vấn: xem [UC-07 mục 7](UC-07-writing-suggestions.md#7-giao-diện-web-và-mobile).

## 8. Tiêu chí chấp nhận

- [x] Bài được mã hóa, chỉ chủ sở hữu đọc được, idempotent và có cổng safety (`journalIsEncryptedOwnerScopedIdempotentAndSafetyGated`).
- [x] Nhãn được trả về cùng bài và thay thế được (`journalEntriesIncludeTagsInResponseAndSupportBatchLoadingAndReplacing`).
- [x] Làm sạch nội dung TipTap (`TipTapContentTest`).
- [x] Web: chèn ảnh (`journal-image-insert.spec.ts`), công cụ bình tĩnh (`journal-editor-calming-tools.spec.ts`).

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `JournalCheckinIntegrationTest`, `TipTapContentTest` |
| Web | đã kiểm chứng | Playwright mục 8 |
| Mobile | đang làm | Bản nháp, mất mạng và gửi lại: Expo web với API giả lập ở 360 và 390 px (2026-12-25); chưa thử điện thoại thật và API thật từ UI. Thanh pin, nhãn trong editor, vùng viết không khung, TipTap (tentap) và hiển thị rich text đã có; kiểm tra tay trên Android emulator (Expo Go SDK 57): gõ, đậm, đề mục, hai loại danh sách, trích dẫn, kéo thanh pin, mở bài cũ; 57 lần `prepareContent` trên JSON tentap không bị từ chối. Chưa thử iOS, chưa lưu thật từ editor mới; ảnh đã thử tay trên Android emulator (2026-12-03) |

## 10. Câu hỏi mở

- ~~Mobile sẽ dùng editor rich text tương thích TipTap hay giữ văn bản thuần?~~ Đã chốt 2026-12-01: TipTap qua `@10play/tentap-editor` (mục 7). Đã chạy được trong Expo Go SDK 57 trên Android emulator (module bàn phím native của tentap là tùy chọn).
