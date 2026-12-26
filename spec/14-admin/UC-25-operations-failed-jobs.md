# UC-25 — Theo dõi vận hành và xử lý tác vụ lỗi

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** điền từ code ngày 2026-12-02, **chờ xác nhận**.

- **Feature:** [Quản trị](README.md)
- **Catalog:** UC-25 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)

## 1. Tác nhân

Quản trị viên (vai trò `ADMIN`) với các quyền:

- `admin:dashboard`: xem số liệu tổng hợp.
- `jobs:read`: xem metadata job AI và các tác vụ khác.
- `jobs:retry`: chạy lại job AI đã dừng hẳn.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập, có quyền tương ứng.
- **Hậu điều kiện:**
  - Xem: không thay đổi dữ liệu.
  - Chạy lại: job về `PENDING` với `attempt = 0`, bài nhật ký về trạng thái phân tích `PENDING`, có audit `AI_JOB_RETRIED`.

## 3. Luồng chính

**Số liệu tổng hợp**

1. Quản trị mở `/admin`. Client gọi `GET /admin/dashboard`.
2. Backend đếm: số tài khoản `ACTIVE` chưa xóa; số bài nhật ký chưa xóa và số người viết; số check-in và số người check-in.
3. Backend che số liệu theo ngưỡng nhóm tối thiểu 20 người:
   - Dưới 20 tài khoản hoạt động: che tất cả (`suppressed = true`, các số là `null`).
   - Dưới 20 người viết nhật ký: che số bài nhật ký. Dưới 20 người check-in: che số check-in. Khi có số bị che, `suppressed = true`.
4. Web hiện ba số liệu; số nào bị che thì hiện "Đã ẩn". Trang luôn ghi ngưỡng tối thiểu.

**Job AI**

5. Quản trị mở `/admin/jobs`, hoặc bấm ô "Tác vụ AI thất bại" ở trang tổng quan (mở `/admin/jobs?status=DEAD`, đã lọc sẵn). Client gọi `GET /admin/ai-jobs?limit=100`.
6. Backend trả metadata job, mới nhất trước: `id`, `userId`, `type`, `status`, `attempt`, `errorCode`, `createdAt`, `availableAt`. Không trả payload, nội dung nhật ký, prompt hay mô tả lỗi.
7. Với job được phép chạy lại, quản trị bấm thử lại. Client gọi `POST /admin/ai-jobs/{id}:retry`.
8. Backend chỉ chạy lại job thỏa **tất cả**:
   - `type = JOURNAL_ANALYSIS` gắn với một bài nhật ký và có `contentVersion` trong payload;
   - `status = DEAD` và `errorCode = PROVIDER_UNAVAILABLE` (hết lượt thử do provider lỗi tạm thời);
   - đã kết thúc hơn 60 giây trước.
9. Backend đặt lại job (`PENDING`, `attempt = 0`, xóa lỗi và lease), chuyển bài nhật ký từ `ANALYSIS_FAILED`/`NOT_REQUESTED` sang `PENDING` nếu phiên bản nội dung còn khớp, ghi audit và trả `202`. Worker AI xử lý lại như bình thường (vẫn kiểm consent và safety lúc chạy).

**Tác vụ khác** (xuất dữ liệu, báo cáo, xóa tài khoản, outbox, xóa tệp ảnh)

10. Quản trị chọn "Tác vụ khác" (`/admin/jobs?view=system`), hoặc bấm ô "Tác vụ khác cần chú ý" ở trang tổng quan. Client gọi `GET /admin/system-jobs`, có thể lọc theo loại và trạng thái ở backend.
11. Backend gộp năm bảng về một bộ trạng thái (mục 5). Trang này chỉ để xem: worker tự thử lại, không có nút chạy lại.

## 4. Luồng phụ và ngoại lệ

- Chưa đăng nhập: `401`. Thiếu quyền: `403`.
- `limit` ngoài 1–100, hoặc `type`/`state` không có trong danh mục: `400`.
- Job không tồn tại, không thỏa điều kiện ở bước 8, hoặc bài nhật ký không còn ở trạng thái cho phép chạy lại (đã sửa nội dung, đã xóa...): `409`, không thay đổi gì.
- Job `FAILED` do `POLICY_BLOCKED` hoặc `CONSENT_REQUIRED`, hay `DEAD` do `INVALID_OUTPUT`: không chạy lại được từ quản trị.

## 5. Business rule

- Màn hình vận hành chỉ thấy metadata đã làm sạch; không hiển thị nội dung nhật ký, prompt hay phản hồi thô.
- Số liệu tổng hợp chỉ hiện khi nhóm ≥ 20 người để tránh suy ra hành vi của từng người.
- Chạy lại không bỏ qua consent hay safety; worker kiểm lại lúc xử lý.
- Audit chạy lại: `actor_type = ADMIN`, `action = AI_JOB_RETRIED`, `target_type = AI_JOB`.
- Danh sách job dùng cursor theo `id` (UUIDv7) giảm dần.

**Trạng thái của tác vụ khác**

| Trạng thái | Nghĩa |
|---|---|
| `SCHEDULED` | Xóa tài khoản đang trong 7 ngày chờ |
| `WAITING` | Đang chờ tới lượt |
| `RUNNING` | Đang chạy |
| `RETRYING` | Vừa lỗi, hệ thống sẽ tự thử lại |
| `STUCK` | Chưa xong mà trễ hơn 1 giờ so với giờ hẹn (hoặc hết hạn giữ chỗ khi đang chạy); hoặc xóa tài khoản, xóa tệp ảnh đã lỗi từ 5 lần |
| `FAILED` | Dừng hẳn: xuất dữ liệu sau 3 lần, báo cáo hoặc outbox `DEAD` |
| `DONE`, `CANCELLED` | Đã xong; đã hủy (người dùng hủy yêu cầu xóa) |

- "Cần chú ý" (`state=ATTENTION`) gồm mọi việc `STUCK` và việc `FAILED` trong 7 ngày qua. Ô ở trang tổng quan đếm đúng các dòng này.
- Outbox `PUBLISHED` không liệt kê, vì mỗi bài nhật ký tạo ra ít nhất một dòng. Outbox và xóa tệp ảnh không trả `userId`; không trả mã file.
- Không trả tệp xuất, nội dung báo cáo, payload hay mã băm của người đã xóa.

## 6. API liên quan

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| GET | `/api/v1/admin/dashboard` | — | `200 {suppressed, activeUsers, journalEntries, dailyCheckins, minimumCohortSize}` | 401, 403 |
| GET | `/api/v1/admin/ai-jobs` | `cursor?`, `limit` (mặc định 20, 1–100) | `200 {items: AdminJob[], nextCursor}` | 400, 401, 403 |
| GET | `/api/v1/admin/system-jobs` | `type?`, `state?` (gồm `ATTENTION`), `cursor?`, `limit` (mặc định 20, 1–100) | `200 {items: SystemJob[], nextCursor}` | 400, 401, 403 |
| GET | `/api/v1/admin/system-jobs/summary` | — | `200 {attention}` | 401, 403 |
| POST | `/api/v1/admin/ai-jobs/{jobId}:retry` | — | `202` | 401, 403, 409 |

`SystemJob = {id, type, userId, state, attempt, errorCode, createdAt, nextRunAt}`; `type` là `EXPORT`, `REPORT`, `DELETION`, `OUTBOX` hoặc `ASSET_FILE`; `nextRunAt` chỉ có khi đang hẹn, chờ hoặc chờ thử lại.

`AdminJob = {id, userId, type, status, attempt, errorCode, createdAt, availableAt}`. Trạng thái job (`V8`): `PENDING`, `RETRY_WAIT`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `DEAD`.

## 7. Giao diện web và mobile

- **Web:** `AdminDashboardMetrics` (trang tổng quan `/admin`) và `AdminJobTable` (`/admin/jobs`) trong [`features/admin`](../../front-end/my-app-web/features/admin).
  - Mỗi lần tải 100 job (mức tối đa của API), dùng chung cho ô đếm ở trang tổng quan; nút "Tải thêm" dùng `nextCursor`. Lọc trạng thái và tìm theo id/loại/mã lỗi chỉ áp dụng cho phần đã tải, giao diện ghi rõ điều này.
  - Loại job, trạng thái và lỗi thường gặp hiện bằng tiếng Việt; mã gốc của lỗi nằm trong tooltip.
  - Web dùng đúng 6 trạng thái của backend: `PENDING`, `RETRY_WAIT`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `DEAD`. Bộ lọc có "Tất cả" và 6 trạng thái này. Trạng thái lạ (backend thêm sau) hiện nguyên mã, không bị lỗi.
  - Nút thử lại chỉ hiện khi **đồng thời**: `status = DEAD`, `errorCode = PROVIDER_UNAVAILABLE`, `type = JOURNAL_ANALYSIS`, và người dùng có `jobs:retry`. Điều kiện "dừng hơn 60 giây" và trạng thái bài nhật ký do backend kiểm; `409` hiện thông báo "Tác vụ này hiện không thể thử lại" và tải lại danh sách.
  - Job `FAILED` (`CONSENT_REQUIRED`/`POLICY_BLOCKED`) và `DEAD` do `INVALID_OUTPUT` không có nút; cột lỗi cho biết nguyên nhân.
  - Trang chỉ hiện khi có `jobs:read`; số liệu tổng hợp chỉ hiện khi có `admin:dashboard` (xem [README](README.md#trang-admin-hiển-thị-theo-quyền)).
  - `AdminSystemJobs`: bảng tác vụ khác, lọc theo loại và trạng thái ở backend, mỗi lần tải 50 dòng, không có thao tác.
- **Mobile:** không áp dụng (chỉ dành cho quản trị trên web).

## 8. Tiêu chí chấp nhận

- [x] Dashboard che số liệu khi dưới ngưỡng (`M6IntegrationTest`: `suppressed = true`).
- [ ] Test tích hợp cho `GET /admin/ai-jobs` và `:retry` (điều kiện `DEAD` + `PROVIDER_UNAVAILABLE`, `409`, audit).
- [x] Web hiện đúng 6 trạng thái job của backend.
- [x] Web tải thêm job bằng `nextCursor` (Playwright `admin-console.spec.ts`, API mock).
- [x] Web chỉ hiện nút thử lại cho job `DEAD` + `PROVIDER_UNAVAILABLE` + `JOURNAL_ANALYSIS` khi có `jobs:retry`; job `FAILED` không có nút (Playwright, API mock).
- [x] Người chỉ có `jobs:read` thấy trang job, không thấy nút thử lại (Playwright `admin-console.spec.ts`, API mock).
- [x] Tác vụ khác: gộp trạng thái của cả năm bảng, ngưỡng bị kẹt, số "cần chú ý" khớp danh sách, lọc, phân trang, phân quyền (`AdminOperationsIntegrationTest`).
- [x] Web: mở từ trang tổng quan đã lọc sẵn, lọc, tải thêm, không có nút thử lại (Playwright `admin-console.spec.ts`, API mock).
- [x] Trang tổng quan đếm job thất bại và mở danh sách đã lọc (Playwright `admin-console.spec.ts`, API mock).

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | xong | Dashboard và tác vụ khác có test; danh sách và chạy lại job AI chưa có test riêng |
| Web | đã kiểm chứng | Trạng thái job và điều kiện nút thử lại theo mục 7 (Playwright `selfcare-and-missing-features.spec.ts`, API mock) |
| Mobile | không áp dụng | Chỉ dành cho quản trị trên web |

**Ngoài phạm vi hiện tại (chưa làm):**

- Chạy lại bằng tay job xuất dữ liệu, xóa tài khoản, báo cáo và outbox (đã xem được từ 2026-12-24). Runbook ([`M8_RELEASE_RUNBOOK.md`](../../backend/docs/M8_RELEASE_RUNBOOK.md)) nhắc "approved admin tooling" cho deletion; hiện chỉ có phần theo dõi.
- "Chuyển cho người phụ trách" trong catalog.
- Trang xem toàn bộ audit; lịch sử theo từng tài khoản đã có ở UC-24.

## 10. Câu hỏi mở

- Danh sách job trả `userId`. Có cần ẩn hoặc làm giả danh không?
- Dashboard chỉ có số tổng. Có cần số theo ngày/tuần, hoặc chỉ số sức khỏe hệ thống (độ dài hàng đợi, tỷ lệ lỗi) không?
- Ngưỡng bị kẹt (1 giờ, 5 lần xóa lỗi) và 7 ngày cho "cần chú ý" là đề xuất, chờ xác nhận.
- Khi job xóa tài khoản bị kẹt, quản trị đã thấy trên trang nhưng vẫn phải xử lý qua DB. Có cần nút chạy lại ngay không?
