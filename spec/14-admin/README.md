# 14 — Quản trị

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** điền từ code ngày 2026-12-02, **chờ xác nhận**.

Quản lý tài khoản, vận hành, tác vụ lỗi, nguồn hỗ trợ và quy tắc safety.

- **Module backend:** `com.mylog.admin` (controller, dashboard), `com.mylog.identity` (`AdminAccountService`), `com.mylog.analysis` (`AdminJobService`), `com.mylog.audit`, `com.mylog.platform`
- **API gốc:** `/api/v1/admin`
- **Web:** [`features/admin`](../../front-end/my-app-web/features/admin) (trang `/admin` và các trang con, khung chung `AdminShell`)
- **Mobile:** —
- **Migration:** `V2` (`audit_logs`, vai trò/quyền), `V6`, `V12` (seed quyền quản trị), `V30` (một vai trò `ADMIN`), `V31` (duyệt nguồn hỗ trợ), `V32` (duyệt policy safety), `V33` (MFA) (trong [`db/migration`](../../backend/src/main/resources/db/migration))
- **Tài liệu bổ trợ:** [`M8_RELEASE_RUNBOOK.md`](../../backend/docs/M8_RELEASE_RUNBOOK.md), [`M8_THREAT_MODEL.md`](../../backend/docs/M8_THREAT_MODEL.md)

## 1. Mục tiêu và phạm vi

- **Mục tiêu:** cho đội vận hành xử lý tài khoản và sự cố hệ thống mà **không** đọc được dữ liệu nhạy cảm của người dùng.
- **Trong phạm vi:**
  - Xem metadata tối thiểu của tài khoản; đình chỉ và khôi phục (UC-24).
  - Cấp hoặc hạ gói tài khoản Free/Pro bằng tay (UC-30).
  - Tìm tài khoản bằng email chính xác; xem lịch sử thao tác quản trị trên một tài khoản (UC-24).
  - Số liệu tổng hợp có ngưỡng nhóm; xem và chạy lại job AI lỗi; theo dõi job xuất dữ liệu, báo cáo, xóa tài khoản, outbox (UC-25).
  - Duyệt nguồn hỗ trợ và policy safety (UC-28).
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
- [UC-31 — Xem mức sử dụng API và tình trạng hệ thống](UC-31-usage-system-status.md)
- [UC-32 — Xác minh hai lớp cho quản trị viên](UC-32-admin-mfa.md)

## 3. Business rule và phân quyền

Mỗi endpoint quản trị kiểm **quyền** cụ thể (`@PreAuthorize("hasAuthority(...)")`), không kiểm vai trò. Quyền lấy từ `user_roles` → `role_permissions` mỗi lần xác thực.

Chỉ có **một vai trò quản trị: `ADMIN`** (`V30`), giữ mọi quyền quản trị:

| Nhóm | Quyền |
|---|---|
| Vận hành | `admin:dashboard`, `jobs:read`, `jobs:retry`, `usage:read`, `audit:read` |
| Tài khoản | `users:read-metadata`, `users:suspend`, `users:manage-plan` |
| Góp ý | `feedback:read`, `feedback:manage` |
| Nội dung | `knowledge:write`, `knowledge:review` |
| Safety | `safety:manage` |

- Khi MFA bắt buộc (staging, production), phiên chưa nhập mã không có quyền nào ở bảng trên và nhận `403` ở mọi endpoint quản trị ([UC-32](UC-32-admin-mfa.md)).
- Quyền quản trị mới phải được cấp cho `ADMIN` ngay trong migration tạo ra nó.
- `V30` đổi tên `SYSTEM_ADMIN` thành `ADMIN`, nên người đang giữ `SYSTEM_ADMIN` thành `ADMIN` và giữ nguyên thời hạn. Năm vai trò `SUPPORT_AGENT`, `SAFETY_ADMIN`, `CONTENT_EDITOR`, `CONTENT_APPROVER`, `AUDITOR` bị xóa cùng các phân công; người chỉ giữ các vai trò đó **mất** quyền quản trị, không được tự nâng lên `ADMIN`.
- Admin được tự duyệt nội dung mình soạn, kèm xác nhận đã kiểm tra và có audit (UC-27).

- Quản trị chỉ thấy metadata đã làm sạch. Không quyền nào cho phép giải mã nhật ký. Ngoại lệ có chủ đích: nội dung góp ý (người dùng tự gửi cho đội hỗ trợ, xem UC-26).
- Mọi thao tác ghi (và việc đọc góp ý) đều ghi `audit_logs`; audit không chứa nội dung.
- Số liệu tổng hợp chỉ hiện khi nhóm ≥ 20 người. Ngoại lệ: mức sử dụng theo UUID (UC-31).
- Chi tiết ở từng UC.

### Trang `/admin` hiển thị theo quyền

Trang `/admin` không phải "có hoặc không": mỗi phần chỉ hiện khi người dùng có quyền tương ứng. Web đọc quyền từ `adminPermissions` trong `GET /me` ([02-profile-consent](../02-profile-consent/README.md)).

| Trang | Hiện khi có | Thao tác cần thêm quyền |
|---|---|---|
| `/admin` Tổng quan | Bất kỳ quyền nào trong cột này | Số liệu tổng hợp và tình trạng hệ thống: `admin:dashboard`; số tác vụ thất bại và tác vụ khác cần chú ý: `jobs:read`; nguồn hỗ trợ cần kiểm tra lại: `safety:manage` |
| `/admin/users` Người dùng | `users:read-metadata` | Lịch sử thao tác trong chi tiết: `audit:read`; nút đình chỉ/khôi phục: `users:suspend`; form đổi gói: `users:manage-plan` |
| `/admin/usage` Mức sử dụng | `usage:read` | Mức sử dụng trong chi tiết tài khoản cũng cần `usage:read` |
| `/admin/jobs` Tác vụ nền | `jobs:read` | Nút thử lại: `jobs:retry` |
| `/admin/feedback` Góp ý | `feedback:read` | Form cập nhật trạng thái: `feedback:manage` |
| `/admin/knowledge` Kho kiến thức | `knowledge:write` hoặc `knowledge:review` | Tạo/sửa/gửi duyệt: `knowledge:write`; duyệt/từ chối/lưu trữ: `knowledge:review` |
| `/admin/safety` Nội dung an toàn | `safety:manage` | — |
| `/admin/security` Bảo mật | Phiên đã nhập mã MFA (UC-32) | — |

- `isAdmin = true` (và Navbar hiện liên kết `/admin`) khi người dùng có `admin:dashboard` hoặc ít nhất một quyền ở cột "Hiện khi có". `audit:read` chỉ mở thêm lịch sử trong chi tiết tài khoản, nên không tính.
- Menu chỉ có các trang người dùng được xem, theo thứ tự trong bảng. Chỉ gọi API của trang đang mở.
- Trang tổng quan đếm tác vụ thất bại trong 100 job mới nhất và ghi rõ phạm vi này. Trang tổng quan không đếm góp ý, vì gọi danh sách góp ý sẽ ghi audit từng dòng (UC-26).
- Vào thẳng URL của trang không có quyền: trang báo không có quyền xem mục đó và không gọi API.
- Không có quyền quản trị nào nói trên (kể cả khi vào thẳng URL): trang hiện "Không có quyền truy cập quản trị".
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

- Mức sử dụng và tình trạng hệ thống (`/admin/usage`, `/admin/users/{userId}/usage`, `/admin/system-status`): xem [UC-31](UC-31-usage-system-status.md).
- `AdminUser = {id, status, createdAt, lastLoginAt, version, plan, planExpiresAt, effectivePlan}` (trường gói xem [UC-30](UC-30-account-plan.md)).
- `AdminJob = {id, userId, type, status, attempt, errorCode, createdAt, availableAt}`.
- `reasonCode` khớp `[A-Z0-9_]{3,60}`.
- Endpoint quản trị khác: `/api/v1/admin/feedback` ([13-feedback](../13-feedback/README.md)), `/api/v1/admin/knowledge-items` ([11-knowledge](../11-knowledge.md)), `/api/v1/admin/safety` ([UC-28](UC-28-safety-resources-rules.md)).

## 5. Dữ liệu

- `roles`, `permissions`, `role_permissions`, `user_roles` (`V2`; seed quyền quản trị ở `V12`, `V14`, `V27`–`V29`; gộp thành vai trò `ADMIN` ở `V30`). `user_roles.expires_at` cho phép vai trò có thời hạn.
- `audit_logs` (`V2`): `actor_user_id` (`ON DELETE SET NULL`), `actor_type`, `action`, `target_type`, `target_id`, `reason_code`, `safe_metadata`, `trace_id`, `occurred_at`. Index theo người thực hiện và theo đối tượng.
- `api_usage_daily` và `ai_usage_records.user_id` (`V28`): mức sử dụng theo người dùng, giữ 90 ngày (UC-31).
- `users.plan_tier`, `users.plan_expires_at` (`V27`): gói tài khoản (UC-30).
- `admin_mfa`, `admin_mfa_recovery_codes`, `auth_sessions.mfa_verified_at` (`V33`): xác minh hai lớp (UC-32).
- Action quản trị đang ghi: `USER_SUSPENDED`, `USER_RESTORED`, `USER_PLAN_SET_PRO`, `USER_PLAN_SET_FREE`, `USER_USAGE_READ`, `USER_LOOKED_UP` (`actor_type = ADMIN`), `AI_JOB_RETRIED` (`ADMIN`), `SAFETY_RESOURCE_APPROVED`, `SAFETY_RESOURCE_VERIFIED`, `SAFETY_RESOURCE_RETIRED`, `SAFETY_POLICY_APPROVED`, `SAFETY_POLICY_RETIRED` (`ADMIN`), `FEEDBACK_READ`, `FEEDBACK_UPDATED`, `ADMIN_MFA_*` ([UC-32 §5](UC-32-admin-mfa.md#5-business-rule)) (`USER`).
- Chỉ đọc: `export_requests`, `reports`, `deletion_requests`, `outbox_events` (UC-25).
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
| Backend | đang làm | UC-24 đã kiểm chứng; UC-25 xong nhưng job chưa có test riêng; UC-28 đã kiểm chứng (classifier giả lập); UC-32 đã kiểm chứng; UC-30 đã kiểm chứng backend; `adminPermissions` trong `GET /me` đã kiểm chứng (`IdentityFlowIntegrationTest`) |
| Web | đang làm | Các trang con và menu theo quyền, trạng thái job, tải thêm trang, đổi gói, đình chỉ/khôi phục: đã kiểm chứng (Playwright `selfcare-and-missing-features.spec.ts`, `admin-console.spec.ts`, API mock). UC-28: đã kiểm chứng (`admin-console.spec.ts`, API mock) |
| Mobile | không áp dụng | Chỉ dành cho quản trị trên web |

### Quyết định ngày 2026-12-02

- Trang `/admin` hiển thị từng phần theo quyền (mục 3); `GET /me` trả `adminPermissions`. Trước đây web tải dashboard trước và chặn cả trang khi nhận `403`, nên chỉ `SYSTEM_ADMIN` dùng được. **Đã làm.**
- Web dùng đúng trạng thái job của backend và chỉ cho thử lại job `DEAD` + `PROVIDER_UNAVAILABLE` (UC-25). **Đã làm.**
- Phạm vi giữ theo code hiện tại. Các phần sau ghi là **chưa làm**, chưa lên kế hoạch:
  - Chạy lại bằng tay job export, deletion, report, outbox (UC-25); phần theo dõi đã có.
  - Trang xem toàn bộ audit; lịch sử theo từng tài khoản đã có (UC-24).

### Quyết định ngày 2026-12-24

Bản mẫu giao diện: [`artifacts/admin-mockup/index.html`](../../artifacts/admin-mockup/index.html) (dữ liệu giả, chỉ để tham khảo bố cục).

- **Một admin, một vai trò.** Chỉ có một người quản trị với một vai trò `ADMIN` có mọi quyền ở mục 3; bỏ các vai trò quản trị khác. Endpoint vẫn kiểm từng quyền như trước. **Đã làm** (`V30`, đã áp dụng lên database đang cấu hình ngày 2026-12-24; đã gán cho đúng một tài khoản ngày 2026-12-25).
- **Admin được tự duyệt** nội dung do mình soạn (UC-27, UC-28), kèm bước xác nhận đã kiểm tra và ghi audit. **Đã làm.**
- **Tìm tài khoản bằng email chính xác**, chỉ trả về tài khoản khớp, không trả email, có ghi audit. **Đã làm** (UC-24).
- **Đo mức sử dụng API** theo từng người dùng (request, lượt AI, token, chi phí ước tính), hiển thị theo UUID, lưu 90 ngày, xóa khi xóa tài khoản hoặc "Bắt đầu lại"; không lưu nội dung, IP hay đường dẫn chi tiết. Admin mở số liệu của một người thì ghi audit. **Đã làm** (UC-31).
- **Khối "Tình trạng hệ thống"** ở trang tổng quan: dịch vụ AI, hàng đợi, hạn mức AI trong ngày, lỗi API. **Đã làm** (UC-31). Không làm trang theo dõi hạ tầng riêng.
- **Thứ tự:** (1) sửa lỗi giao diện hiện có; (2) tách `/admin` thành các trang con theo bản mẫu; (3) đo API và tình trạng hệ thống; (4) tìm theo email, lịch sử thao tác, theo dõi job khác; (5) danh sách kho kiến thức; (6) nội dung safety.
- Giai đoạn 1: **đã làm** ngày 2026-12-24, chi tiết ở UC-24, UC-25, UC-26, UC-27 và UC-30.
- Giai đoạn 2: **đã làm** ngày 2026-12-24. `/admin` tách thành trang tổng quan và bốn trang con (mục 3). Phần nào backend chưa có API thì chưa đưa lên giao diện.
- Giai đoạn 3: **đã làm** ngày 2026-12-24, chi tiết ở UC-31. `V28` đã áp dụng lên database đang cấu hình ngày 2026-12-24.
- Giai đoạn 4: **đã làm** ngày 2026-12-24, chi tiết ở UC-24 và UC-25. `V29` đã áp dụng lên database đang cấu hình ngày 2026-12-24.
- Giai đoạn 5: **đã làm** ngày 2026-12-24, chi tiết ở UC-27 ([11-knowledge](../11-knowledge.md)). Không có migration mới.
- Giai đoạn 6: spec [UC-28](UC-28-safety-resources-rules.md) đã xác nhận ngày 2026-12-24. Phần nguồn hỗ trợ (6a) và phần policy (6b) **đã làm**; `V31` đã áp dụng lên database đang cấu hình ngày 2026-12-24, `V32` ngày 2026-12-25.

## 8. Câu hỏi mở

- ~~Gán/thu hồi vai trò có cần API không?~~ Quyết định 2026-12-24: chỉ một admin, gán qua DB.
- ~~MFA cho quản trị~~ (điều kiện phát hành M8): đã làm, bắt buộc ở staging và production ([UC-32](UC-32-admin-mfa.md)).
- Phân tích AI ở môi trường thật vẫn bị chặn vì chưa có policy safety được duyệt. Mở được khi có một classifier đạt đánh giá và ít nhất một nguồn hỗ trợ đã duyệt ([UC-28](UC-28-safety-resources-rules.md)).
