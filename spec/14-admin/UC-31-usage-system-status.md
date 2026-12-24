# UC-31 — Xem mức sử dụng API và tình trạng hệ thống

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** viết theo quyết định của người phụ trách ngày 2026-12-24. Các ngưỡng ở mục 5 là đề xuất, **chờ xác nhận**.

- **Feature:** [Quản trị](README.md)
- **Catalog:** chưa có trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md).

## 1. Tác nhân

- Mức sử dụng: người có quyền `usage:read` (vai trò `ADMIN`).
- Tình trạng hệ thống: người có quyền `admin:dashboard`.

## 2. Phạm vi

- Đo cho từng người dùng: số request, lỗi máy chủ, số lần bị giới hạn (429), lượt gọi AI, token và chi phí ước tính.
- Khối "Tình trạng hệ thống" ở trang tổng quan. Không làm trang theo dõi hạ tầng riêng; việc theo dõi server còn chạy hay không là của công cụ uptime bên ngoài, gọi `/actuator/health`.
- Số liệu chỉ để xem, không chặn hay giới hạn ai.

## 3. Luồng chính

1. Quản trị mở `/admin/usage`. Client gọi `GET /admin/usage?days=7&sort=cost`.
2. Trang hiện tổng số, biểu đồ theo ngày, bảng theo loại việc AI và 20 người dùng dùng nhiều nhất (theo UUID).
3. Quản trị chọn 7 hoặc 30 ngày, hoặc đổi cách sắp xếp.
4. Quản trị bấm "Xem mức sử dụng" trong chi tiết tài khoản, hoặc "Chi tiết" trong bảng. Client gọi `GET /admin/users/{id}/usage`; backend ghi audit `USER_USAGE_READ` rồi trả số liệu của người đó.
5. Ở trang tổng quan, client gọi `GET /admin/system-status` và hiện bốn mục.

## 4. Luồng phụ và ngoại lệ

- Chưa đăng nhập `401`; thiếu quyền `403`.
- `days` khác 7 và 30, hoặc `sort` lạ: `400`.
- Tài khoản không tồn tại hoặc đã xóa: `404`, không ghi audit.
- Ghi số đếm request bị lỗi: request của người dùng vẫn thành công; số đếm được giữ lại và ghi ở lần sau.
- Ghi lượt AI của companion bị lỗi: người dùng vẫn nhận câu trả lời.

## 5. Business rule

**Đếm request**

- Chỉ đếm request `/api/v1/**` của người đã đăng nhập. Request chưa đăng nhập (đăng ký, đăng nhập) không đếm.
- Mỗi người mỗi ngày có một dòng gồm ba số: tổng request, lỗi máy chủ (5xx), số lần 429. **Không lưu** nội dung, IP, thiết bị, đường dẫn hay thời điểm từng request.
- Số đếm được gom trong bộ nhớ và ghi xuống DB khoảng 15 giây một lần. Server tắt đột ngột có thể mất vài giây số đếm.

**Lượt AI**

- Lấy từ `ai_usage_records`: phân tích nhật ký, kiểu suy nghĩ, gom và gộp chủ đề, kiểm tra chủ đề đã phai, diễn giải insight, gợi ý viết (companion).
- Chưa tính: lần phân tích nhật ký thất bại (không có bản ghi token), embedding, và classifier chạy nội bộ.
- Chi phí là **ước tính** theo đơn giá trong cấu hình; đơn giá để 0 thì chi phí là 0.
- Bản ghi cũ không xác định được người dùng vẫn tính vào tổng, không tính cho ai.

**Thời gian và lưu giữ**

- Ngày tính theo UTC, tức đổi ngày lúc 7:00 sáng giờ Việt Nam, trùng lúc nhà cung cấp AI đặt lại hạn mức.
- Số liệu (cả `ai_usage_records`) tự xóa sau 90 ngày. "Bắt đầu lại" (UC-29) xóa ngay số liệu của người đó; xóa tài khoản (UC-23) xóa chúng cùng tài khoản, sau 7 ngày chờ. Request trong vài giây quanh lúc "Bắt đầu lại" có thể được đếm lại từ đầu.
- Ngoại lệ có chủ đích của ngưỡng 20 người (mục 3 README): trang này hiện số liệu theo UUID vì mục đích là tìm tài khoản dùng bất thường. Không hiện email hay nội dung.

**Tình trạng hệ thống.** Mỗi mục có mức `OK`, `ATTENTION`, `PROBLEM` hoặc `NOT_CONFIGURED`:

| Mục | Tính từ | Cần chú ý | Có sự cố |
|---|---|---|---|
| Dịch vụ AI | Lần gọi AI lỗi trong 1 giờ qua | Có ít nhất 1 lần | Từ 3 lần và không có lần nào thành công |
| Hàng đợi | Job AI đến hạn chờ lâu nhất | Từ 15 phút | Từ 60 phút |
| Hạn mức AI hôm nay | Token đã dùng so với `MYLOG_AI_DAILY_TOKEN_LIMIT` | Từ 80% | Từ 100% |
| Lỗi API hôm nay | Tỷ lệ request 5xx của người đã đăng nhập | Từ 1% | Từ 5% và có ít nhất 5 lỗi |

- `MYLOG_AI_DAILY_TOKEN_LIMIT` là mốc cảnh báo do người vận hành tự đặt, không phải hạn mức thật của nhà cung cấp. Để trống (0) thì mục này là `NOT_CONFIGURED`.

## 6. API liên quan

| Method | Path | Quyền | Request | Response | Lỗi |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/usage` | `usage:read` | `days` 7 (mặc định) hoặc 30; `sort` = `cost` (mặc định), `aiCalls`, `requests`, `rateLimited` | `{days, from, to, totals: Usage, daily: DailyUsage[], operations: OperationUsage[], topUsers: UserUsage[]}` | 400, 401, 403 |
| GET | `/api/v1/admin/users/{userId}/usage` | `usage:read` | `days` như trên | `{days, from, to, totals: Usage, daily: DailyUsage[]}` | 400, 401, 403, 404 |
| GET | `/api/v1/admin/system-status` | `admin:dashboard` | — | `{checkedAt, ai: {level, failedCalls}, queue: {level, waiting, oldestWaitSeconds}, aiLimit: {level, usedTokens, limitTokens, resetsAt}, api: {level, requests, serverErrors}}` | 401, 403 |

- `Usage = {requests, serverErrors, rateLimited, aiCalls, tokens, estimatedCostUsd}`.
- `DailyUsage = {date, ...Usage}`, đủ mọi ngày trong khoảng, kể cả ngày bằng 0.
- `OperationUsage = {operation, model, aiCalls, tokens, estimatedCostUsd}`.
- `UserUsage = {userId, effectivePlan, ...Usage}`, tối đa 20 dòng.

## 7. Dữ liệu

- `V28`: bảng `api_usage_daily (user_id, usage_date, requests, server_errors, rate_limited)`, khóa `(user_id, usage_date)`; cột `ai_usage_records.user_id`, điền lại cho bản ghi cũ suy ra được từ job hoặc phân tích; quyền `usage:read`.
- Audit: `USER_USAGE_READ`, `actor_type = ADMIN`, `target_type = USER`.

## 8. Giao diện web và mobile

- **Web:** trang `/admin/usage` (`AdminUsageView`), khối `AdminSystemStatus` ở trang tổng quan, phần mức sử dụng trong chi tiết tài khoản. Số liệu của một người chỉ tải khi quản trị bấm mở, vì mỗi lần mở đều ghi audit.
- **Mobile:** không áp dụng (chỉ dành cho quản trị trên web).

## 9. Tiêu chí chấp nhận

- [x] Request của người dùng được đếm đúng (tổng, 5xx, 429); request chưa đăng nhập không đếm.
- [x] Người thiếu quyền nhận `403`; mở số liệu của một người ghi đúng một audit.
- [ ] Lượt AI gắn đúng người dùng ở mọi luồng ghi `ai_usage_records` (đã có trong code, chưa có test riêng cho từng luồng).
- [x] Số liệu quá 90 ngày bị xóa; "Bắt đầu lại" và xóa tài khoản xóa số liệu của đúng người đó.
- [x] Bốn mục tình trạng hệ thống đổi mức đúng ngưỡng.
- [x] Web hiển thị các trang trên, kể cả khi chưa có số liệu.

## 10. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đang làm | Đã kiểm chứng việc đếm, phân quyền, audit, lưu 90 ngày, xóa dữ liệu và ngưỡng (`UsageMeteringIntegrationTest`, `SystemStatusServiceTest`). Còn thiếu test gắn người dùng cho từng luồng AI. `V28` đã áp dụng lên database đang cấu hình ngày 2026-12-24 |
| Web | đã kiểm chứng | Playwright `admin-console.spec.ts` với API mock; chưa chạy cùng backend thật |
| Mobile | không áp dụng | Chỉ dành cho quản trị trên web |

## 11. Câu hỏi mở

- Các ngưỡng ở mục 5 có phù hợp với lượng dùng thật không?
- Thông báo quyền riêng tư cho người dùng có cần nói rõ việc đếm request không? Nên trả lời trước khi phát hành.
