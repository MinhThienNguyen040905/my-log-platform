# ADR-0010: Ảnh đại diện nhỏ trong payload hồ sơ mã hóa

- Status: Superseded by [ADR-0011](0011-cloudinary-profile-avatar.md) theo yêu cầu người phụ trách ngày 2026-12-06. Nội dung bên dưới giữ quyết định trước khi đổi storage.
- Date: 2026-12-06
- Scope: ảnh đại diện cá nhân theo yêu cầu bổ sung hồ sơ; không thay ADR-0006 cho ảnh nhật ký.

## Context

Hồ sơ đã dùng envelope encryption, owner-scoped access và optimistic locking. Ảnh đại diện chỉ cần một ảnh nhỏ, thay/xóa cùng hồ sơ và có trong export. Tạo thêm file bên ngoài sẽ cần vòng đời cleanup/retry riêng.

## Decision

Nhận JPEG/PNG ≤ 5 MB / 25 MP, xử lý thành JPEG 256×256 ≤ 128 KB, lưu base64 trong payload `user_profiles.profile` được mã hóa theo ADR-0002. API hồ sơ của chính chủ trả `avatarUrl` dạng data URL hoặc null và `no-store`. Client không gửi URL tự do; sửa/xóa dùng If-Match và quota. Dùng lại primitive kiểm tra ảnh được chuyển từ journal sang platform vì có hai feature dùng chung.

## Consequences

Không có schema/migration mới, file mồ côi hoặc URL công khai. Update hồ sơ phải giữ ảnh; xóa tài khoản xóa cùng dòng profile, export lấy qua profile facade. Đổi lại GET /me và giải mã hồ sơ mang thêm tối đa khoảng 171 KB dữ liệu base64; phải giữ kích thước ảnh cố định. Không dùng cách này cho ảnh nhật ký hoặc ảnh kích thước lớn. Không log payload.

## Rollback

Client cũ bỏ qua trường mới. Khi rollback backend, payload có trường avatar phải vẫn đọc được; không ghi đè payload bằng phiên bản cũ chưa hiểu avatar vì có thể làm mất ảnh. Không có migration destructive hoặc file storage cần khôi phục.
