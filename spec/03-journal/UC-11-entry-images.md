# UC-11 — Thêm ảnh vào nhật ký

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **chờ xác nhận**.

- **Feature:** [Nhật ký](README.md)
- **Catalog:** UC-11 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đang viết hoặc sửa nhật ký.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập; chưa vượt quota dung lượng và số lần tải.
- **Hậu điều kiện (tải lên):** ảnh đã làm sạch được lưu, bản ghi `journal_assets` trạng thái `PENDING_ATTACH`, chưa gắn bài.
- **Hậu điều kiện (lưu bài):** ảnh có trong nội dung chuyển `READY`, có `position` theo thứ tự xuất hiện, ảnh đầu tiên là ảnh bìa.

## 3. Luồng chính

1. Người dùng chọn ảnh trong editor.
2. Client gửi `POST /journal-assets/upload` (multipart `file`).
3. Backend (`JournalAssetService.java`, `ImageInspectionService.java`):
   1. kiểm tra quota dung lượng và số lần tải;
   2. nhận diện định dạng thật theo nội dung file (không tin đuôi file);
   3. kiểm tra kích thước file và số điểm ảnh;
   4. ghi lại ảnh để loại bỏ metadata (JPEG, PNG); WebP giữ nguyên bytes;
   5. lưu vào kho, tạo bản ghi `PENDING_ATTACH`;
   6. trả `201 {id, format, mimeType, width, height, sizeBytes, url}` với URL có chữ ký sống 1 giờ.
4. Client chèn node ảnh (mang `assetId`) vào nội dung TipTap.
5. Khi lưu bài (UC-08/UC-10), backend đọc các `assetId` trong nội dung và gắn chúng vào bài.
6. Khi đọc bài, backend tạo URL có chữ ký mới cho từng ảnh; client có thể làm mới bằng `POST /journal-assets/urls` hoặc `GET /journal-assets/{id}/url`.

## 4. Luồng phụ và ngoại lệ

- File rỗng, > 5 MB, > 25 megapixel, không phải JPEG/PNG/WebP hoặc bị giả mạo: `400`.
- Tổng dung lượng ảnh của user vượt 200 MB (`mylog.assets.max-user-quota-bytes`): `400`.
- Quá 30 ảnh/giờ: `400` "Đã vượt quá giới hạn tải lên tối đa 30 ảnh mỗi giờ."
- Ảnh đã xóa: `404` khi xin URL; `410` khi tải qua URL local.
- Ảnh tải lên nhưng không được gắn bài trong **72 giờ**: job dọn dẹp (04:20 UTC hằng ngày) đưa file vào [hàng đợi xóa](../12-export-deletion/README.md#hàng-đợi-xóa-file) và đánh dấu `DELETED` (`OrphanJournalAssetCleanupJob.java`).
- Ảnh gỡ khỏi bài, hoặc ảnh của bài đã xóa: giữ 30 ngày, sau đó xóa bản ghi và đưa file vào cùng hàng đợi.

## 5. Business rule

- Tối đa 20 ảnh mỗi bài.
- Kho lưu: Cloudinary khi `mylog.cloudinary.enabled=true` (ADR-0006); nếu không, lưu file local và phục vụ qua `GET /journal-assets/raw/{id}?expires=&sig=` (chữ ký HMAC, `Cache-Control: private, max-age=900`).
- Mọi thao tác lọc theo chủ sở hữu; không thể gắn ảnh của người khác hoặc ảnh đã gắn bài khác.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| POST | `/api/v1/journal-assets/upload` | multipart `file` | `201` | 400, 401 |
| POST | `/api/v1/journal-assets/urls` | `{assetIds}` | `200 {urls}` | 400 |
| GET | `/api/v1/journal-assets/{assetId}/url` | — | `200 {url}` | 404 |
| GET | `/api/v1/journal-assets/raw/{assetId}` | `expires`, `sig` | `200` ảnh | 403, 404, 410 |

## 7. Giao diện web và mobile

- **Web:** `InsertImageModal`, extension `journal-image` cho TipTap; route proxy `app/api/journal-assets/*`.
- **Mobile (native):** nút ảnh đầu thanh định dạng của editor (`journal-editor.tsx`, `features/journal/images.ts`). Người dùng chọn từ thư viện hoặc chụp mới. Ảnh được thu nhỏ còn cạnh dài tối đa 2048 px và chuyển JPEG chất lượng 0,8 (bỏ metadata như vị trí chụp) trước khi gửi `POST /journal-assets/upload`. File được gửi dưới dạng `File` của `expo-file-system`, vì `fetch` của Expo SDK 57 không nhận dạng `{uri, name, type}` cũ của React Native. Trong khi tải, nút ảnh và nút Lưu bị khóa. Client chặn từ ảnh thứ 21; lỗi `400` hiện `detail` của backend.
  - Editor tentap chỉ giữ `src` của ảnh, nên mobile gắn mã ảnh vào `src` dạng `<url>#mylog-asset=<id>`. Khi lưu, `prepareContent` đọc lại mã và gửi `{type:'image', attrs:{'data-asset-id', alt, title, src:''}}` giống web; `alt`/`title` có sẵn (tối đa 255 ký tự) được giữ.
  - Bản nháp trên máy giữ `src` kèm mã. Khi mở lại bản nháp, client xin URL mới bằng `POST /journal-assets/urls`; nếu lỗi, ảnh không hiện nhưng vẫn được giữ khi lưu.
  - Chi tiết bài hiển thị ảnh bằng `expo-image` theo URL có chữ ký (`rich-document.tsx`). Tải lỗi (thường do URL hết hạn khi màn mở quá 1 giờ) thì xin URL mới một lần qua `GET /journal-assets/{id}/url`; vẫn lỗi thì hiện ô báo lỗi.
  - Người dùng từ chối quyền máy ảnh/thư viện: hiện lời nhắc cấp quyền trong Cài đặt. Mất mạng khi tải: hiện lỗi kết nối, không chèn ảnh.
  - Bản Expo web vẫn dùng ô văn bản thuần: không có nút ảnh, và bài có ảnh chỉ xem được.

## 8. Tiêu chí chấp nhận

- [x] Kiểm tra định dạng, kích thước, làm sạch ảnh (`ImageInspectionServiceTest`).
- [x] Lưu local và chữ ký URL (`LocalFileAssetStorageTest`).
- [x] Web: chèn ảnh (`journal-image-insert.spec.ts`).
- [ ] Test tích hợp HTTP cho upload và gắn ảnh vào bài (owner, ảnh đã gắn bài khác, ảnh hết hạn).
- [x] Dọn ảnh không gắn bài, ảnh đã gỡ và ảnh của bài đã xóa (`AssetDeletionQueueIntegrationTest`).
- [x] Mobile Android: chọn ảnh từ thư viện, tải lên, lưu bài, xem chi tiết, sửa bài có ảnh rồi lưu lại vẫn giữ ảnh (`data-asset-id` còn trong `contentJson`). Kiểm tra tay trên Android emulator (development build) với backend local và Cloudinary ngày 2026-12-03.
- [x] Mobile Android (2026-12-03, emulator, backend local): chụp ảnh bằng máy ảnh (cả khi từ chối rồi cấp quyền); mất mạng khi tải báo lỗi và không chèn ảnh; vòng mobile → web (Playwright mở và sửa bài) → mobile sửa lại giữ nguyên `data-asset-id`. Qua API: `GET /journal-assets/{id}/url` và `POST /journal-assets/urls` trả URL mới; file giả mạo trả `400`.
- [ ] Mobile: mở lại bản nháp có ảnh sau khi URL hết hạn (chỉ kiểm chứng phần API), chạy trên iOS.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | xong | Chỉ có unit test, thiếu test tích hợp HTTP |
| Web | đã kiểm chứng | Playwright |
| Mobile | đã kiểm chứng | 2026-12-03: thư viện, máy ảnh, mất mạng, vòng sửa mobile ↔ web trên Android emulator với backend thật; chưa thử iOS |

## 10. Câu hỏi mở

- Trạng thái `PENDING_SCAN` và `REJECTED` có trong schema nhưng chưa có luồng quét nội dung ảnh. Có cần quét ảnh không?
- Giới hạn 30 ảnh/giờ chỉ trong bộ nhớ từng instance (xem [README](README.md#8-câu-hỏi-mở)).
- **Code lệch spec (2026-12-03):** file > 5 MB bị Spring multipart (`spring.servlet.multipart.max-file-size: 5MB`) chặn trước khi tới service và trả `500` thay vì `400` như mục 4, vì `MaxUploadSizeExceededException` chưa được ánh xạ. Mobile và web luôn thu nhỏ ảnh nên ít gặp. Chờ quyết định cách sửa.
