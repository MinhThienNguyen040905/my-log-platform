# ADR-0011: Lưu ảnh đại diện trên Cloudinary

- Status: Accepted
- Date: 2026-12-06
- Supersedes: [ADR-0010](0010-encrypted-profile-avatar.md)
- Context: người phụ trách yêu cầu dùng Cloudinary cho avatar để nhất quán với ảnh trong dự án.

## Decision

Chuẩn hóa avatar JPEG 256×256 như cũ, upload server-side vào Cloudinary với type `authenticated`, public ID ngẫu nhiên dưới thư mục avatar (không mang email/nội dung hồ sơ). API giữ nguyên PUT/DELETE `/me/avatar`, If-Match và `avatarUrl`; ảnh mới trả URL có chữ ký thay cho base64. Frontend không dùng proxy tối ưu ảnh công khai cho avatar riêng tư.

V23 tạo `profile_avatar_assets` để ghi nhận public ID trước upload, đánh dấu active và xếp hàng cleanup khi thay/xóa, upload thất bại, xung đột hoặc user bị purge. Lời gọi Cloudinary ngoài DB transaction. Worker claim có lease, retry/backoff và xóa idempotent; lỗi provider không làm mất ảnh cũ hay mất dấu ảnh cần dọn. Account deletion dọn avatar trước purge; orphan metadata còn tồn tại được dọn tiếp. RLS và grant theo ADR-0008.

Payload hồ sơ mã hóa lưu `avatarAssetId`, giữ đọc `avatarUrl` base64 cũ cho chuyển tiếp. Worker keyset paging chuyển ảnh cũ bằng cùng luồng upload/CAS; không làm write/provider call từ GET /me. Khi Cloudinary tắt, upload mới unavailable, cleanup/migration được giữ để xử lý sau. Export chứa URL tại thời điểm xuất, không nhúng ảnh Cloudinary.

## Consequences / rollout

Cần áp dụng V23 trước khi chạy backend mới; không sửa migration đã áp dụng. Dùng cùng cấu hình Cloudinary server-side hiện có. Ảnh mới không được fallback DB/local. URL ký không phải chứng cứ ảnh công khai và không được ghi log. Adapter trả lỗi đã sanitize, không đưa response/credential provider ra API.

## Rollback

Không rollback schema destructive. Giữ metadata cleanup để worker xử lý các file đã tải lên. Backend cũ theo ADR-0010 không hiểu tham chiếu Cloudinary và không được ghi đè payload hồ sơ mới; rollback ứng dụng cần bản vẫn hiểu `avatarAssetId`. Migration ảnh cũ chỉ thay tham chiếu sau upload thành công và kiểm tra version.

## Đính chính số migration — 2026-12-07

V23 đã được database áp dụng cho `asset_deletion_queue` từ nhánh data-rights (commit `28bb1154`), trước khi nhánh avatar được chạy. Giữ nguyên migration đã áp dụng; migration avatar chưa áp dụng được chuyển sang **V24**. Các tham chiếu V23 cho avatar trong quyết định gốc ở trên được hiểu là V24. Quyết định lưu trữ và lifecycle không thay đổi; không repair hoặc sửa checksum lịch sử.
