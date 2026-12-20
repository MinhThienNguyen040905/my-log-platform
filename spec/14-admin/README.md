# 14 — Quản trị

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** điền từ code ngày 2026-12-02, **chờ xác nhận**.

Quản lý tài khoản, vận hành, tác vụ lỗi, nguồn hỗ trợ và quy tắc safety.

- **Module backend:** `com.mylog.admin` (controller, dashboard), `com.mylog.identity` (`AdminAccountService`), `com.mylog.analysis` (`AdminJobService`), `com.mylog.audit`, `com.mylog.platform`
- **API gốc:** `/api/v1/admin`
- **Web:** [`features/admin`](../../front-end/my-app-web/features/admin) (trang `/admin`, `AdminConsoleView`)
- **Mobile:** —
- **Migration:** `V2` (`audit_logs`, vai trò/quyền), `V6`, `V12` (seed vai trò và quyền quản trị) (trong [`db/migration`](../../backend/src/main/resources/db/migration))
- **Tài liệu bổ trợ:** [`M8_RELEASE_RUNBOOK.md`](../../backend/docs/M8_RELEASE_RUNBOOK.md), [`M8_THREAT_MODEL.md`](../../backend/docs/M8_THREAT_MODEL.md)

## 1. Mục tiêu và phạm vi

- **Mục tiêu:** cho đội vận hành xử lý tài khoản và sự cố hệ thống mà **không** đọc được dữ liệu nhạy cảm của người dùng.
- **Trong phạm vi:**
  - Xem metadata tối thiểu của tài khoản; đình chỉ và khôi phục (UC-24).
  - Cấp hoặc hạ gói tài khoản Free/Pro bằng tay (UC-30).
  - Số liệu tổng hợp có ngưỡng nhóm; xem và chạy lại job AI lỗi (UC-25).
  - Duyệt nguồn hỗ trợ và policy safety (UC-28, **chưa có API**).
  - Ghi audit cho mọi thao tác quản trị.
- **Ngoài phạm vi:**
  - Xem nhật ký, check-in, hồ sơ, email hay kết quả phân tích của người dùng.
  - Gán hoặc thu hồi vai trò qua API (hiện làm trực tiếp trên DB).
  - Quản trị trên mobile.
- **Liên quan, nằm ở feature khác:** xử lý góp ý (UC-26, [13-feedback](../13-feedback/README.md)); biên tập kiến thức (UC-27, [11-knowledge](../11-knowledge.md)). Cả hai cũng hiển thị trong `/admin`.

## 2. Use case

- [UC-24 — Quản lý trạng thái tài khoản người dùng](UC-24-user-account-status.md)
- [UC-25 — Theo dõi vận hành và xử lý tác vụ lỗi](UC-25-operations-failed-jobs.md)
- [UC-28 — Duyệt nguồn hỗ trợ và quy tắc phản hồi an toàn](UC-28-safety-resources-rules.md)
- [UC-30 — Quản lý gói tài khoản (Free/Pro)](UC-30-account-plan.md)

## 3. Business rule và phân quyền

Mỗi endpoint quản trị kiểm **quyền** cụ thể (`@PreAuthorize("hasAuthority(...)")`), không kiểm vai trò. Quyền lấy từ `user_roles` → `role_permissions` mỗi lần xác thực.

| Vai trò (`V12`, `V14`, `V27`) | Quyền |
|---|---|
| `SYSTEM_ADMIN` | `users:read-metadata`, `users:suspend`, `users:manage-plan`, `jobs:read`, `jobs:retry`, `admin:dashboard`, `feedback:read`, `feedback:manage` |
| `SUPPORT_AGENT` | `users:read-metadata`, `feedback:read`, `feedback:manage` |
| `SAFETY_ADMIN` | `safety:manage` (chưa có API dùng) |
| `CONTENT_EDITOR` | `knowledge:write` |
| `CONTENT_APPROVER` | `knowledge:review` |
| `AUDITOR` | `audit:read` (chưa có API dùng) |

- Quản trị chỉ thấy metadata đã làm sạch. Không quyền nào cho phép giải mã nhật ký. Ngoại lệ có chủ đích: nội dung góp ý (người dùng tự gửi cho đội hỗ trợ, xem UC-26).
- Mọi thao tác ghi (và việc đọc góp ý) đều ghi `audit_logs`; audit không chứa nội dung.
- Số liệu tổng hợp chỉ hiện khi nhóm ≥ 20 người.
- Chi tiết ở từng UC.

### Trang `/admin` hiển thị theo quyền

Trang `/admin` không phải "có hoặc không": mỗi phần chỉ hiện khi người dùng có quyền tương ứng. Web đọc quyền từ `adminPermissions` trong `GET /me` ([02-profile-consent](../02-profile-consent/README.md)).

| Phần trên `/admin` | Hiện khi có | Thao tác cần thêm quyền |
|---|---|---|
| Số liệu tổng hợp | `admin:dashboard` | — |
| Tab người dùng | `users:read-metadata` | Nút đình chỉ/khôi phục: `users:suspend`; form đổi gói: `users:manage-plan` |
| Tab job AI | `jobs:read` | Nút thử lại: `jobs:retry` |
| Tab góp ý | `feedback:read` | Form cập nhật trạng thái/người phụ trách: `feedback:manage` |
| Tab kho kiến thức | `knowledge:write` hoặc `knowledge:review` | Tạo/sửa/gửi duyệt: `knowledge:write`; duyệt/từ chối/lưu trữ: `knowledge:review` |

- `isAdmin = true` (và Navbar hiện liên kết `/admin`) khi người dùng có ít nhất một quyền ở cột "Hiện khi có". `safety:manage` và `audit:read` chưa có phần nào trên trang nên không tính.
- Trang mở tab đầu tiên người dùng được xem, theo thứ tự trong bảng. Chỉ gọi API của phần đang hiện.
- Không có quyền nào ở cột "Hiện khi có" (kể cả khi vào thẳng URL): trang hiện "Không có quyền truy cập quản trị".
- Một phần trả `401`/`403`/lỗi khác: chỉ phần đó hiện lỗi, các phần còn lại vẫn dùng được. `401` vẫn theo luồng hết phiên đăng nhập chung.
- Ẩn nút chỉ để dễ dùng; backend vẫn kiểm quyền ở từng endpoint.

## 4. API contract

| Method | Path | Quyền | Request | Response | Lỗi |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/users` | `users:read-metadata` | `cursor?`, `limit` 1–100 (mặc định 20) | `{items: AdminUser[], nextCursor}` | 400, 401, 403 |
| GET | `/api/v1/admin/users/{userId}/metadata` | `users:read-metadata` | — | `AdminUser` | 401, 403, 404 |
| POST | `/api/v1/admin/users/{userId}:suspend` | `users:suspend` | `{reasonCode}` | `AdminUser` | 400, 401, 403, 409 |
| POST | `/api/v1/admin/users/{userId}:restore` | `users:suspend` | `{reasonCode}` | `AdminUser` | 400, 401, 403, 409 |
| PUT | `/api/v1/admin/users/{userId}/plan` | `users:manage-plan` | `{plan, expiresAt?, reasonCode}` | `AdminUser` | 400, 401, 403, 404, 409 |
| GET | `/api/v1/admin/dashboard` | `admin:dashboard` | — | `{suppressed, activeUsers, journalEntries, dailyCheckins, minimumCohortSize}` | 401, 403 |
| GET | `/api/v1/admin/ai-jobs` | `jobs:read` | `cursor?`, `limit` 1–100 (mặc định 20) | `{items: AdminJob[], nextCursor}` | 400, 401, 403 |
| POST | `/api/v1/admin/ai-jobs/{jobId}:retry` | `jobs:retry` | — | `202` | 401, 403, 409 |

- `AdminUser = {id, status, createdAt, lastLoginAt, version, plan, planExpiresAt, effectivePlan}` (trường gói xem [UC-30](UC-30-account-plan.md)).
- `AdminJob = {id, userId, type, status, attempt, errorCode, createdAt, availableAt}`.
- `reasonCode` khớp `[A-Z0-9_]{3,60}`.
- Endpoint quản trị khác: `/api/v1/admin/feedback` ([13-feedback](../13-feedback/README.md)), `/api/v1/admin/knowledge-items` ([11-knowledge](../11-knowledge.md)).

## 5. Dữ liệu

- `roles`, `permissions`, `role_permissions`, `user_roles` (`V2`; seed quản trị ở `V12`, quyền góp ý ở `V14`). `user_roles.expires_at` cho phép vai trò có thời hạn.
- `audit_logs` (`V2`): `actor_user_id` (`ON DELETE SET NULL`), `actor_type`, `action`, `target_type`, `target_id`, `reason_code`, `safe_metadata`, `trace_id`, `occurred_at`. Index theo người thực hiện và theo đối tượng.
- `users.plan_tier`, `users.plan_expires_at` (`V27`): gói tài khoản (UC-30).
- Action quản trị đang ghi: `USER_SUSPENDED`, `USER_RESTORED`, `USER_PLAN_SET_PRO`, `USER_PLAN_SET_FREE` (`actor_type = ADMIN`), `AI_JOB_RETRIED` (`ADMIN`), `FEEDBACK_READ`, `FEEDBACK_UPDATED` (`USER`).
- Bảng được thao tác: `users.status`, `auth_sessions` (thu hồi khi đình chỉ), `ai_jobs`, `journal_entries` (trạng thái phân tích khi chạy lại job), `safety_resources` và `safety_policy_versions` (`V7`, UC-28).

## 6. Safety, quyền riêng tư và consent

- Màn hình quản trị không hiển thị nội dung nhật ký, prompt, phản hồi AI hay email.
- Danh sách job và tài khoản có `userId` (UUID), không có thông tin định danh khác.
- Chạy lại job AI không bỏ qua consent `AI_PROCESSING` hay cổng safety; worker kiểm lại lúc chạy.
- Quản trị không được đưa tài khoản đang xóa về `ACTIVE` để né bước dọn dẹp (runbook M8).
- Nguồn hỗ trợ và policy safety chỉ do con người duyệt (UC-28).

## 7. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đang làm | UC-24 đã kiểm chứng; UC-25 xong nhưng job chưa có test riêng; UC-28 chưa có API; UC-30 đã kiểm chứng backend; `adminPermissions` trong `GET /me` đã kiểm chứng (`IdentityFlowIntegrationTest`) |
| Web | đang làm | Hiển thị `/admin` theo quyền và trạng thái job theo backend: đã kiểm chứng (Playwright `selfcare-and-missing-features.spec.ts`, API mock). UC-28 chưa có |
| Mobile | không áp dụng | Chỉ dành cho quản trị trên web |

### Quyết định ngày 2026-12-02

- Trang `/admin` hiển thị từng phần theo quyền (mục 3); `GET /me` trả `adminPermissions`. Trước đây web tải dashboard trước và chặn cả trang khi nhận `403`, nên chỉ `SYSTEM_ADMIN` dùng được. **Đã làm.**
- Web dùng đúng trạng thái job của backend và chỉ cho thử lại job `DEAD` + `PROVIDER_UNAVAILABLE` (UC-25). **Đã làm.**
- Phạm vi giữ theo code hiện tại. Các phần sau ghi là **chưa làm**, chưa lên kế hoạch:
  - Công cụ vận hành cho job export, deletion, report, outbox (UC-25).
  - API xem audit cho `audit:read`.
  - API và giao diện duyệt nguồn hỗ trợ/policy cho `safety:manage` (UC-28).

## 8. Câu hỏi mở

- Gán/thu hồi vai trò hiện chỉ qua DB. Có cần API và audit cho việc này không?
- MFA cho quản trị là điều kiện phát hành (M8). Chưa có thiết kế.
- Khi nào làm các phần "chưa làm" ở trên? UC-28 chặn việc phân tích AI ở môi trường thật (chưa có policy safety được duyệt), nên nên ưu tiên trước.
