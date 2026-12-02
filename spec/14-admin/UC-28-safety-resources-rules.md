# UC-28 — Duyệt nguồn hỗ trợ và quy tắc phản hồi an toàn

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** điền từ code ngày 2026-12-02, **chờ xác nhận**. UC này **chưa có API hay giao diện** và nằm ngoài phạm vi hiện tại (quyết định 2026-12-02); mục 3 ghi cách làm hiện tại (thao tác DB) và mục 10 ghi những gì cần quyết định trước khi triển khai.

- **Feature:** [Quản trị](README.md)
- **Catalog:** UC-28 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)
- **Liên quan:** [08-safety](../08-safety/README.md), [UC-14](../08-safety/UC-14-risk-guidance.md), [UC-17](../08-safety/UC-17-approved-resources.md)

## 1. Tác nhân

Người chịu trách nhiệm safety. Seed `V12` có vai trò `SAFETY_ADMIN` với quyền `safety:manage`, nhưng **chưa có API nào dùng quyền này**. Hiện thao tác do người vận hành có quyền ghi DB thực hiện.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:**
  - Nguồn hỗ trợ: có bằng chứng kiểm chứng (nguồn chính thức, `https`).
  - Policy: luật và classifier tương ứng đã được đánh giá ([`SAFETY_M2_EVALUATION.md`](../../backend/docs/SAFETY_M2_EVALUATION.md)); model có `manifest.json` với `approved: true`.
- **Hậu điều kiện:**
  - Nguồn hỗ trợ `APPROVED` có `verified_at` xuất hiện trong `GET /safety/resources` (UC-17).
  - Policy `APPROVED` đang hiệu lực cho phép kết quả classifier `NORMAL`/`LOW`/`MODERATE` được dùng (UC-14); bài nhật ký mới có thể được phân tích AI.

## 3. Luồng hiện tại (thao tác DB, chưa có công cụ)

**Nguồn hỗ trợ** (bảng `safety_resources`)

1. Thêm dòng với `locale`, `country_code`, `resource_type`, `name`, `contact_value`, `description`, `source_url`, `status = DRAFT`, `version`.
2. Người duyệt kiểm thông tin liên hệ với nguồn chính thức, rồi đặt `status = APPROVED` và `verified_at`.
3. Khi nguồn hết hiệu lực: đặt `status = RETIRED`. Đổi nội dung: thêm dòng mới với `version` mới, rút dòng cũ.

**Policy safety** (bảng `safety_policy_versions`)

1. Thêm dòng `status = DRAFT`, `version` duy nhất, `config` JSON chứa phiên bản luật, provider/phiên bản classifier và `minConfidence`.
2. Người duyệt đặt `status = APPROVED`, `approved_by`, `approved_at`, `effective_from` (và `effective_to` nếu có).
3. Rút: đặt `status = RETIRED` hoặc `effective_to`. Cổng phân tích kiểm policy còn duyệt lúc xử lý, nên rút policy chặn ngay các job AI chưa chạy.

Điều kiện chính xác để policy được dùng: xem [08-safety](../08-safety/README.md#3-business-rule-và-phân-quyền-chung) và [`SAFETY_SCREENING_FLOW.md`](../../backend/docs/SAFETY_SCREENING_FLOW.md) §13.

## 4. Luồng phụ và ngoại lệ

- Nguồn `APPROVED` nhưng thiếu `verified_at` hoặc `source_url` không bắt đầu bằng `https://`: không được trả cho người dùng.
- Policy không khớp phiên bản luật/classifier đang chạy, chưa tới `effective_from`, đã qua `effective_to`, hoặc thiếu người duyệt: bị bỏ qua, kết quả classifier thành `FAIL_SAFE`.
- Không có policy nào hợp lệ: mọi bài thành `FAIL_SAFE`, không bài nào được phân tích AI (trạng thái hiện nay).

## 5. Business rule

- AI không tạo, sửa hay đề xuất nguồn hỗ trợ; chỉ con người duyệt.
- Chỉ dòng `APPROVED` mới có hiệu lực; `DRAFT` và `RETIRED` không bao giờ dùng được.
- Luật từ khóa nằm trong code (`m2-curated-draft-v1`); đổi luật cần đổi code, đổi phiên bản luật và duyệt policy mới khớp phiên bản đó.
- Lời nhắn hỗ trợ an toàn hiện viết cứng trong web/mobile, chưa phải nội dung được duyệt theo ngôn ngữ.

## 6. API liên quan

Chưa có API quản trị. API đọc phía người dùng: `GET /api/v1/safety/resources` (xem [UC-17](../08-safety/UC-17-approved-resources.md)).

## 7. Giao diện web và mobile

- **Web:** chưa có. `/admin` không có tab safety.
- **Mobile:** không áp dụng (chỉ dành cho quản trị trên web).

## 8. Tiêu chí chấp nhận

- [x] Chỉ nguồn đã xác minh và policy đang được duyệt mới dùng được (`JournalCheckinIntegrationTest.onlyVerifiedResourcesAndActiveApprovedPoliciesAreUsable`).
- [ ] Có ít nhất một nguồn hỗ trợ thật đã xác minh cho `vi-VN`/`VN`.
- [ ] Có một policy được duyệt cho luật và classifier đang chạy ở môi trường thật.
- [ ] Có API và giao diện quản trị dùng `safety:manage`, ghi audit mỗi lần duyệt/rút.

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | chưa làm | Có bảng (`V7`), quyền `safety:manage` (`V12`) và cổng kiểm policy/nguồn; chưa có API quản trị |
| Web | chưa làm | |
| Mobile | không áp dụng | Chỉ dành cho quản trị trên web |
| Nội dung | chưa có | Chưa có nguồn hỗ trợ hay policy nào được duyệt |

## 10. Câu hỏi mở

- Có làm API và giao diện quản trị không, hay giữ quy trình duyệt qua migration/SQL có review? Nếu làm API, cần quyết định:
  - danh sách endpoint (tạo nháp, duyệt, rút cho cả nguồn và policy);
  - có bắt buộc hai người (người soạn khác người duyệt) như kho kiến thức (UC-27) không;
  - audit ghi những gì (bằng chứng kiểm chứng, người duyệt).
- Ai có thẩm quyền duyệt policy và nguồn hỗ trợ ở môi trường thật?
- Nguồn hỗ trợ có cần ngày hết hạn kiểm chứng (ví dụ kiểm lại mỗi 6 tháng) không? Bảng hiện không có cột này.
- Lời nhắn trong `SafetyModal`/`safety-support-modal` có chuyển thành nội dung được duyệt theo ngôn ngữ ở UC này không?
- Hiện hồ sơ trả `isAdmin = true` cho `SAFETY_ADMIN`, nên vai trò này thấy liên kết `/admin` mà không dùng được gì. Theo quyết định 2026-12-02, `safety:manage` không tính vào `isAdmin` cho tới khi UC này có giao diện ([14-admin](README.md#trang-admin-hiển-thị-theo-quyền)).
