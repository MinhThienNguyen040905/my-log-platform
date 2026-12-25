# UC-04 — Hoàn thành thiết lập ban đầu và sửa hồ sơ

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **chờ xác nhận**.

- **Feature:** [Hồ sơ và đồng ý xử lý dữ liệu](README.md)
- **Catalog:** UC-04 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Người dùng đã đăng nhập.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** có hồ sơ mặc định (tạo cùng tài khoản).
- **Hậu điều kiện (onboarding):** `onboardingCompletedAt` có giá trị, `version` tăng 1; client cho vào ứng dụng chính.
- **Hậu điều kiện (sửa hồ sơ):** các trường gửi lên được cập nhật, trường không gửi giữ nguyên, `version` tăng 1.

## 3. Luồng chính

**Onboarding**

1. Sau đăng nhập, client đọc `GET /me`. Nếu `onboardingCompletedAt` là `null`, chuyển sang màn onboarding.
2. Người dùng nhập tên hiển thị, chọn mục tiêu và các consent tùy chọn.
3. Client gọi `PATCH /me` (kèm `If-Match`) để lưu hồ sơ, `PUT /me/consents/{type}` cho từng consent, rồi `POST /me/onboarding:complete` với version mới.
4. Backend đặt `onboardingCompletedAt` và trả hồ sơ mới.

**Sửa hồ sơ**

1. Người dùng mở cài đặt, sửa tên, bút danh, mục tiêu, múi giờ, ngôn ngữ hoặc linh vật.
2. Client gọi `PATCH /me` với `If-Match` là version đang hiển thị.
3. Backend kiểm tra và lưu (`UserProfileService.java:47-71`), trả hồ sơ cùng `ETag` mới.

**Ảnh đại diện (bổ sung theo yêu cầu ngày 2026-12-06)**

Người dùng chọn JPEG/PNG, xem trước rồi lưu hoặc xóa ảnh hiện có. Web/mobile dùng `PUT /me/avatar` multipart `file` hoặc `DELETE /me/avatar`, cùng `If-Match`. Quy tắc dữ liệu, quota, quyền riêng tư và lỗi xem [README mục 4](README.md#4-api-contract). Thành công cập nhật hồ sơ và ảnh trên thanh điều hướng; hủy chọn/đóng chọn ảnh không ghi dữ liệu. Khi `409`, tải lại hồ sơ và yêu cầu người dùng chọn lại, không tự ghi đè ảnh ở phiên khác.

## 4. Luồng phụ và ngoại lệ

- `If-Match` không khớp version hiện tại (sửa ở thiết bị khác): `409`; client cần tải lại hồ sơ.
- `If-Match` không phải số: `400`.
- Dữ liệu không hợp lệ (xem mục 5): `400`.
- Gọi `onboarding:complete` lần nữa: vẫn thành công nếu version đúng; DB giữ thời điểm hoàn tất ban đầu (`coalesce`, `UserRepository.java:66`), nhưng response trả thời điểm của lần gọi mới (`UserProfileService.java:78`).

## 5. Business rule

- `displayName`, `penName`: tối đa 120 ký tự sau khi trim.
- `onboardingGoals`: tối đa 5, không trùng, thuộc `REFLECTION`, `SLEEP`, `MINDFULNESS`, `EXERCISE`, `SOCIAL`.
- `mascot`: `sprout`, `cat`, `coffee`, `console` hoặc `off`; giá trị cũ không còn hỗ trợ được đọc thành `sprout`.
- `theme`: màu giao diện `paper` (Giấy mực, mặc định), `moss` (Vườn rêu) hoặc `night` (Trời đêm, nền vẫn sáng); hồ sơ cũ chưa có thì đọc thành `paper`.
- `timezone`: ZoneId hợp lệ. `locale`: dạng `vi` hoặc `vi-VN`.
- Trường gửi `null` hoặc không gửi = giữ nguyên.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| GET | `/api/v1/me` | — | `200` ProfileResponse + `ETag` | 401, 404 |
| PATCH | `/api/v1/me` | `If-Match` + các trường | `200` + `ETag` | 400, 409 |
| POST | `/api/v1/me/onboarding:complete` | `If-Match` | `200` | 400, 409 |

## 7. Giao diện web và mobile

- **Web:** `app/onboarding` (`OnboardingWizard`), chặn truy cập qua `app/_components/AuthGate.tsx`; sửa hồ sơ ở `app/(app)/setting` (`SettingsView`).
- **Mobile:** `(onboarding)/onboarding.tsx`, điều hướng trong `src/app/index.tsx` và `use-protected-profile.ts`; xong onboarding (hoặc đã xong từ trước) thì vào tab **Nhật ký** (`/journal`). Sửa hồ sơ ở tab **Tôi** (`(app)/(tabs)/profile.tsx`), gồm chọn linh vật hoặc tắt (`mascot`, lưu ngay bằng `PATCH /me` có `If-Match`) với hình xem trước và nút thử từng biểu cảm. Giá trị `console` cần backend chấp nhận `console` (PR #43).

### Màu giao diện (theme) — 2026-12-25

- **Web:** chọn ở Hồ sơ & cài đặt, có hình xem trước kệ sách của từng theme. Bấm là đổi ngay và lưu vào hồ sơ; lưu lỗi thì trả lại màu cũ và báo lỗi. Cookie `mylog_theme` chỉ giúp trang hiện đúng màu ngay lần tải đầu; hồ sơ là nguồn quyết định.
- Theme đổi nền trang, giấy ấm, kệ sách, note, biểu đồ kỳ báo cáo và màu "đã xong". Viền đen, lime, màu cảm xúc và cảnh báo an toàn giữ nguyên; khu quản trị luôn dùng `paper`. Bảng màu: [THEME_PALETTES.md](../../front-end/THEME_PALETTES.md).
- **Mobile:** chọn ở tab Tôi, cũng đổi ngay, lưu vào hồ sơ và trả lại màu cũ khi lưu lỗi. Hồ sơ vừa đổi ở thiết bị khác (`409`) thì app lấy bản mới nhất rồi lưu lại riêng màu. Mở lại app từ nền thì đọc lại hồ sơ, nên màu đổi trên web sang được điện thoại. Trước khi đăng nhập luôn dùng `paper`; không lưu màu trên máy. Màu "đã xong", kệ, note và biểu đồ có cùng giá trị với web, có test đối chiếu.
- Chưa có chế độ nền tối ở cả hai.

## 8. Tiêu chí chấp nhận

- [x] Đọc hồ sơ, hoàn tất onboarding với `If-Match` qua HTTP (`IdentityFlowIntegrationTest`).
- [x] Mobile: cập nhật hồ sơ với `If-Match`, version sai trả `409` (script `e2e-api-smoke.mjs`).
- [x] Test backend cho giá trị `mascot` hợp lệ và không hợp lệ (`InsightPatternIntegrationTest.mascotChoiceIsStoredInTheProfile`).
- [x] `theme`: lưu, giữ khi sửa phần khác, hồ sơ cũ đọc thành `paper`, từ chối giá trị lạ (`UserProfileAvatarTest`); web chọn, tải lại, lưu lỗi (`insight-bookcase.spec.ts`, API giả lập).
- [ ] Test backend riêng cho các ràng buộc `onboardingGoals`.

## 9. Trạng thái triển khai

Ảnh đại diện (2026-12-06): backend có test xử lý/mã hóa/lifecycle/HTTP-security đạt; web có 6 case Playwright đạt (API giả lập); mobile đạt tsc/lint/export web và kiểm tra chọn/xem trước/lưu/xóa trên Expo web với API giả lập. 2 test PostgreSQL chưa chạy do thiếu Docker; chưa thử Android/iOS native. Chi tiết ở [README mục 7](README.md#7-trạng-thái-triển-khai); không thay trạng thái xác nhận của các phần spec cũ.

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | Một phần, xem mục 8 |
| Web | xong | |
| Mobile | xong | Chưa thử sửa đồng thời giữa web và mobile |

## 10. Câu hỏi mở

- Có cho người dùng bỏ qua onboarding không?
- Gọi lại `onboarding:complete` trả `onboardingCompletedAt` khác với giá trị lưu trong DB. Sửa response cho khớp DB?
