# UC-28 — Duyệt nguồn hỗ trợ và quy tắc phản hồi an toàn

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](../README.md).
>
> **Trạng thái spec:** đã xác nhận ngày 2026-12-24 (giai đoạn 6 của trang quản trị). Phần nguồn hỗ trợ (6a) và phần policy (6b) đã có code, xem mục 9.

- **Feature:** [Quản trị](README.md)
- **Catalog:** UC-28 trong [`USE_CASE_CATALOG.md`](../../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên)
- **Liên quan:** [08-safety](../08-safety/README.md), [UC-14](../08-safety/UC-14-risk-guidance.md), [UC-17](../08-safety/UC-17-approved-resources.md)

UC này quản lý hai thứ độc lập:

| | Nguồn hỗ trợ | Policy safety |
|---|---|---|
| Là gì | Đường dây, tổ chức, trang web hiện trong màn hỗ trợ an toàn | Giấy phép cho hệ thống tin kết quả "rủi ro thấp" của classifier |
| Khi duyệt | Mọi người dùng thấy ngay | Phân tích AI và companion bắt đầu chạy (mục 5.3) |
| Khi chưa có | Màn hỗ trợ chỉ có lời nhắc chung | Mọi bài không khớp luật nguy cơ là `FAIL_SAFE`, AI không chạy |

## 1. Tác nhân

Quản trị viên (vai trò `ADMIN`), quyền `safety:manage`.

## 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:**
  - Nguồn hỗ trợ: có trang chính thức (`https`) xác nhận thông tin liên hệ.
  - Policy: classifier đã được đánh giá ([`SAFETY_CLASSIFIER_MODEL_PLAN.md`](../../backend/docs/SAFETY_CLASSIFIER_MODEL_PLAN.md) mục 5), `manifest.json` có `approved: true`, và dịch vụ classifier đang chạy, nối với backend.
- **Hậu điều kiện:**
  - Nguồn được duyệt xuất hiện trong `GET /safety/resources` (UC-17); nguồn bị rút biến mất ngay ở lần tải sau.
  - Policy được duyệt cho phép dùng kết quả `NORMAL`/`LOW`/`MODERATE` (UC-14); policy bị rút chặn ngay các job AI chưa xong.
  - Mỗi lần duyệt, xác nhận lại hoặc rút đều có audit.

## 3. Luồng chính

### 3.1 Nguồn hỗ trợ

1. Admin tạo nguồn: tên, loại, liên hệ, mô tả, trang xác minh → `DRAFT`.
2. Admin mở trang xác minh, đối chiếu thông tin liên hệ, đánh dấu "Tôi đã đối chiếu thông tin liên hệ với trang chính thức" rồi duyệt → `APPROVED`, `verified_at` = lúc duyệt.
3. **Sửa nguồn đang dùng:** tạo bản nháp thay thế (chép nội dung, `version` + 1). Duyệt bản thay thế thì bản cũ chuyển `RETIRED` trong cùng transaction, nên không có lúc nào người dùng bị mất nguồn này.
4. **Xác nhận lại định kỳ:** sau 180 ngày kể từ `verified_at`, nguồn được đánh dấu "Cần kiểm tra lại". Thông tin còn đúng thì admin bấm "Vẫn đúng" → cập nhật `verified_at`.
5. **Rút:** chọn lý do → `RETIRED`.

### 3.2 Policy safety

1. Admin bấm "Kiểm tra classifier". Backend gửi một câu mẫu cố định tới classifier và hiện provider, phiên bản model đang chạy.
2. Admin tạo nháp với ngưỡng tin cậy tối thiểu và đường dẫn tới báo cáo đánh giá. Backend tự điền phiên bản luật, provider và phiên bản classifier theo thứ đang chạy; admin không gõ tay các giá trị này.
3. Admin mở bản nháp. Trang bản nháp, ngay trên nút duyệt, nêu rõ:
   - phiên bản luật, phiên bản model, ngưỡng, báo cáo đánh giá;
   - số bài đang chờ sẽ được sàng lọc lại (mục 5.3);
   - policy đang dùng sẽ bị thay (nếu có);
   - mốc cảnh báo token trong ngày đã đặt chưa (UC-31); mốc này chỉ cảnh báo, không tự dừng AI.
4. Admin đánh dấu "Tôi đã đọc báo cáo đánh giá, gồm các ca nguy cơ cao bị bỏ sót" rồi duyệt → `APPROVED`, có hiệu lực ngay; policy cũ chuyển `RETIRED` trong cùng transaction.
5. **Rút policy** là nút dừng khẩn cấp: chọn lý do và xác nhận một lần, không cần điều kiện nào khác.

## 4. Luồng phụ và ngoại lệ

- Duyệt mà thiếu `reviewConfirmed: true`: `400`, trạng thái không đổi (như UC-27).
- Sửa hoặc duyệt bản không ở `DRAFT`; rút bản đã `RETIRED`; tạo bản thay thế khi đã có bản nháp thay thế: `409`.
- Tạo hoặc duyệt policy khi classifier chưa cấu hình, không phản hồi, hoặc không phải `MYLOG_INTERNAL` (ví dụ `dev-allow` ở máy local): `409`, nói rõ lý do.
- Duyệt policy mà phiên bản luật hoặc classifier đang chạy đã khác với bản nháp: `409`; phải tạo nháp mới.
- Duyệt policy khi chưa có nguồn hỗ trợ nào đang hiện cho `vi-VN`/`VN`: `409`.
- Rút nguồn hỗ trợ cuối cùng khi policy đang hiệu lực: cho phép, vì số sai nguy hiểm hơn không có số; hộp xác nhận cảnh báo người dùng sẽ không thấy liên hệ cụ thể nào.
- Đổi model hoặc luật sau khi duyệt: policy không còn khớp, bài mới thành `FAIL_SAFE`. Trang safety báo luật đã đổi ngay khi mở (`RULE_MISMATCH`); model đã đổi thì chỉ báo sau khi admin bấm "Kiểm tra classifier", vì `GET /status` không gọi classifier.
- Xóa tài khoản admin đã duyệt: `approved_by` thành trống và policy hết hiệu lực (quy tắc hiện có của cổng policy). Trang safety nêu lý do này; cần duyệt lại một policy mới.

## 5. Business rule

### 5.1 Chung

- AI không tạo, sửa hay đề xuất nguồn hỗ trợ hoặc policy; chỉ con người duyệt.
- Người soạn được tự duyệt (quyết định 2026-12-24), kèm xác nhận bắt buộc và audit.
- Trạng thái: `DRAFT` → `APPROVED` → `RETIRED`; bản nháp có thể hủy thẳng sang `RETIRED`. Bản đã duyệt không sửa được, không xóa dòng nào.
- Audit ghi `SAFETY_RESOURCE_APPROVED`, `SAFETY_RESOURCE_VERIFIED`, `SAFETY_RESOURCE_RETIRED`, `SAFETY_POLICY_APPROVED`, `SAFETY_POLICY_RETIRED`. `reason_code` là `REVIEW_CONFIRMED` khi duyệt hoặc xác nhận lại, `SUPERSEDED` khi bị bản mới thay, hoặc lý do admin chọn. Không ghi nội dung.

### 5.2 Nguồn hỗ trợ

- `resourceType`: `EMERGENCY` (cấp cứu, khẩn cấp), `HOTLINE` (đường dây hỗ trợ), `ORGANIZATION` (cơ sở, tổ chức), `WEBSITE`.
- `name` 1–200 ký tự; `description` ≤ 1.000; `sourceUrl` bắt buộc, `https://`, ≤ 2.000. `contactValue` ≤ 300, bắt buộc trừ loại `WEBSITE`; với `EMERGENCY` và `HOTLINE` phải là số điện thoại (3–15 chữ số, có thể có `+`, dấu cách, `.`, `-`, ngoặc).
- Giai đoạn này chỉ quản lý `vi-VN`/`VN`, vì web và mobile chỉ hỏi cặp này.
- Quá 180 ngày chưa kiểm tra lại: nguồn **vẫn hiện** với người dùng, chỉ nhắc admin. Tự ẩn có thể làm mất hết liên hệ đúng lúc người dùng cần.
- Nguồn không được seed trong migration hay code. Tài liệu và test chỉ dùng dữ liệu giả.

### 5.3 Policy

- Tại một thời điểm chỉ có **một** policy `APPROVED`.
- `minConfidence` lớn hơn 0 và không quá 1, tối đa 5 chữ số thập phân (bằng độ chính xác của `safety_events.confidence`); số dài hơn bị từ chối, không tự làm tròn. Admin phải nhập, form không điền sẵn hay gợi ý con số. Ngưỡng thấp hơn ngưỡng của dịch vụ classifier (`MYLOG_SAFETY_MODEL_MIN_CONFIDENCE`) không có thêm tác dụng.
- Policy chỉ nới cho mức thấp. `HIGH`/`CRITICAL` từ luật hoặc classifier luôn vào `SAFETY_FLOW`, không policy nào tắt được.
- **Duyệt policy mở nhiều tính năng cùng lúc:** phân tích nhật ký, companion, và lời văn AI cho insight. Mỗi tính năng vẫn cần cấu hình riêng và consent `AI_PROCESSING` như hiện nay.
- **Bài tồn:** mọi bài từng bị `FAIL_SAFE` vẫn nằm trong hàng đợi sàng lọc lại, thử lại cách nhau tối đa khoảng 21 phút, không hết hạn. Sau khi duyệt policy, các bài này lần lượt được sàng lọc lại; bài đạt và chủ bài còn consent sẽ được phân tích, có tốn chi phí AI. Vì vậy phải hiện số bài chờ trước khi duyệt.
- **Đổi policy không được làm kẹt bài.** Bài đã được cho phép theo policy cũ mà chưa phân tích xong sẽ chuyển `BLOCKED_BY_SAFETY` khi policy đổi. Lúc đó bài được đưa vào hàng đợi sàng lọc lại, và khi đạt theo policy mới thì job đã dừng vì `POLICY_BLOCKED` được chạy lại từ đầu.
- **Giới hạn đã biết:** bài ở `ANALYSIS_FAILED` hoặc `NOT_REQUESTED` được sàng lọc theo policy cũ thì sau khi đổi policy, chủ bài bấm phân tích lại sẽ nhận `409` cho đến khi sửa bài. Admin chạy lại job lỗi (UC-25) thì bài được sàng lọc lại.
- Luật từ khóa vẫn nằm trong code (`m2-curated-draft-v1`). Trang safety chỉ hiện phiên bản, không sửa được luật.

### 5.4 Ngoài phạm vi giai đoạn này

- Sửa lời nhắn trong màn hỗ trợ an toàn trên web và mobile (vẫn viết trong code, mỗi lần đổi đi qua PR và giữ web với mobile cùng nội dung).
- Bắt buộc ghi nhận người có chuyên môn sức khỏe tinh thần đã xem. Phần mềm không ép, nhưng nên có trước khi dùng thật và ghi trong báo cáo mà `evaluationRef` trỏ tới.
- Sửa luật từ khóa, train hoặc duyệt model từ trang quản trị.
- Xem `safety_events`, mức rủi ro hay bài viết của bất kỳ người dùng nào.
- Hẹn giờ hiệu lực policy; chạy song song hai policy; nguồn hỗ trợ cho quốc gia hoặc ngôn ngữ khác.

## 6. API liên quan

Mọi endpoint dưới `/api/v1/admin/safety`, cần `safety:manage`; thiếu đăng nhập `401`, thiếu quyền `403`.

| Method | Path | Request | Response | Lỗi |
|---|---|---|---|---|
| GET | `/status` | — | `Status` | |
| POST | `/classifier:check` | — | `{state, provider, version}`; `state`: `READY`, `NOT_CONFIGURED`, `UNAVAILABLE`, `NOT_ALLOWED` | 429 |
| GET | `/resources` | `status?` | `{items: Resource[]}`, mới sửa trước | 400 |
| POST | `/resources` | `{resourceType, name, contactValue?, description?, sourceUrl, replacesId?}` | `201 Resource` | 400, 404, 409 |
| PATCH | `/resources/{id}` | như trên, trừ `replacesId` | `Resource` | 400, 404, 409 |
| POST | `/resources/{id}:approve` | `{reviewConfirmed: true}` | `Resource` | 400, 404, 409 |
| POST | `/resources/{id}:verify` | `{reviewConfirmed: true}` | `Resource` | 400, 404, 409 |
| POST | `/resources/{id}:retire` | `{reasonCode}` | `Resource` | 400, 404, 409 |
| GET | `/policies` | — | `{items: Policy[]}`, mới nhất trước | |
| POST | `/policies` | `{minConfidence, evaluationRef}` | `201 Policy` | 400, 409 |
| POST | `/policies/{id}:approve` | `{reviewConfirmed: true}` | `Policy` | 400, 404, 409 |
| POST | `/policies/{id}:retire` | `{reasonCode}` | `Policy` | 400, 404, 409 |

- `Resource = {id, resourceType, name, contactValue, description, sourceUrl, locale, countryCode, status, version, replacesId, verifiedAt, verifyDueAt, visible, createdAt, updatedAt}`. `visible` là "người dùng đang thấy".
- `Policy = {id, version, status, ruleVersion, classifierProvider, classifierVersion, minConfidence, evaluationRef, approvedAt, retiredAt, createdAt}`. Backend tự đặt `version` dạng `policy-yyyyMMdd-xxxxxxxx`.
- `Status = {ruleVersion, activePolicy, policyState, waitingEntries, visibleResources, dueResources}`. `policyState`: `NONE`, `ACTIVE`, `RULE_MISMATCH`, `APPROVER_MISSING`. `NONE` gồm cả trường hợp có dòng `APPROVED` nhưng nằm ngoài thời gian hiệu lực. `GET /status` chỉ đọc database, không gọi classifier.
- `evaluationRef`: 1–500 ký tự, đường dẫn hoặc tên báo cáo; không dán nội dung đánh giá.
- `reasonCode` khớp `[A-Z0-9_]{3,60}`. Nguồn: `INCORRECT_CONTACT`, `SERVICE_CLOSED`, `NO_LONGER_SUITABLE`, `DRAFT_CANCELLED`. Policy: `SAFETY_INCIDENT`, `MODEL_CHANGED`, `THRESHOLD_CHANGED`, `DRAFT_CANCELLED`.
- `classifier:check` chỉ gửi câu mẫu cố định trong code, không nhận văn bản từ client. Giới hạn 10 lần mỗi giờ cho mỗi admin.
- API đọc phía người dùng không đổi: `GET /api/v1/safety/resources` ([UC-17](../08-safety/UC-17-approved-resources.md)).

**Dữ liệu**

- `safety_resources` (`V31`): thêm `replaces_id`, `created_by`, `approved_by`; mỗi nguồn có tối đa một bản nháp thay thế.
- `safety_policy_versions` (`V32`): thêm `created_by`, `evaluation_ref`, `retired_at`; ràng buộc tối đa một dòng `APPROVED`. Nếu database đã có hơn một policy `APPROVED`, migration dừng và báo lỗi, không tự chọn.

## 7. Giao diện web và mobile

- **Web:** trang `/admin/safety`, tên menu "Nội dung an toàn", hiện khi có `safety:manage`. Từ lúc có trang này, `safety:manage` được tính vào `isAdmin`.
  - **Đầu trang:** một câu nói rõ AI đang được phép chạy hay đang bị chặn và vì sao.
  - **Nguồn hỗ trợ:** danh sách theo trạng thái, nhãn "Người dùng đang thấy" và "Cần kiểm tra lại"; form có ô xem trước đúng như người dùng thấy.
  - **Policy:** policy đang dùng, nút kiểm tra classifier, nháp, lịch sử, nút rút.
  - **Tổng quan `/admin`:** thêm việc cần làm khi chưa có policy hiệu lực, chưa có nguồn nào đang hiện, hoặc có nguồn cần kiểm tra lại.
- **Màn hỗ trợ an toàn trên web:** số điện thoại bấm gọi được, như mobile đã có.
- **Mobile:** không đổi.

## 8. Tiêu chí chấp nhận

- [x] Chỉ nguồn đã xác minh và policy đang được duyệt mới dùng được (`JournalCheckinIntegrationTest.onlyVerifiedResourcesAndActiveApprovedPoliciesAreUsable`).
- [x] Nguồn: tạo, duyệt, thay thế, xác nhận lại, rút; người dùng chỉ thấy bản đang được duyệt; thay thế không có khoảng trống (`AdminSafetyResourceIntegrationTest`).
- [x] Nguồn: duyệt thiếu xác nhận trả `400`; sai trạng thái trả `409`; thiếu quyền trả `403`; mỗi lần duyệt, xác nhận lại hoặc rút có đúng một audit cho mỗi bản bị đổi (`AdminSafetyResourceIntegrationTest`).
- [x] Policy: cùng các quy tắc xác nhận, trạng thái, quyền và audit như trên (`AdminSafetyPolicyIntegrationTest`).
- [x] Policy: không tạo hoặc duyệt được khi classifier không sẵn sàng, là `dev-allow`, hoặc khác phiên bản với bản nháp; không duyệt được khi chưa có nguồn hỗ trợ nào đang hiện (`AdminSafetyPolicyIntegrationTest`).
- [x] Hai lần duyệt cùng lúc vẫn chỉ còn một policy `APPROVED` (`AdminSafetyPolicyIntegrationTest`).
- [x] Rút policy chặn job AI đang chờ; duyệt policy mới thì các bài đó được sàng lọc lại, không kẹt (`AiPipelineIntegrationTest.entryStoppedByAPolicyChangeIsAnalyzedUnderTheNextPolicy`).
- [x] Policy đang duyệt không làm thay đổi kết quả `HIGH`/`CRITICAL` (`AdminSafetyPolicyIntegrationTest` với `HIGH`; `CRITICAL` đi cùng nhánh code).
- [x] Web, nguồn hỗ trợ: các luồng trên bằng Playwright (`admin-console.spec.ts`, API mock); trang không cuộn ngang trên điện thoại.
- [x] Web, policy: như trên.

**Điều kiện dùng ở môi trường thật** (ngoài phần code):

- [ ] Có ít nhất một nguồn hỗ trợ thật đã xác minh cho `vi-VN`/`VN`.
- [ ] Classifier đạt ngưỡng đánh giá đã chốt trước khi chấm.
- [ ] Admin có MFA ([14-admin](README.md#8-câu-hỏi-mở)).

## 9. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend, nguồn hỗ trợ | đã kiểm chứng | `AdminSafetyResourceController`, `V31` (đã áp dụng lên database đang cấu hình ngày 2026-12-24) |
| Web, nguồn hỗ trợ | đã kiểm chứng | Trang `/admin/safety`, API mock; chưa thử với backend thật |
| Backend, policy | đã kiểm chứng | `AdminSafetyPolicyController`, `V32` (chưa áp dụng lên database đang cấu hình); test dùng classifier giả lập |
| Web, policy | đã kiểm chứng | Trang `/admin/safety`, API mock; chưa thử với backend và classifier thật |
| Mobile | không áp dụng | Chỉ dành cho quản trị trên web |
| Nội dung | chưa có | Chưa có nguồn hỗ trợ hay policy nào được duyệt |

**Có code nhưng chưa dùng được:** chưa có classifier nào đạt đánh giá, nên chưa có policy nào để duyệt và mọi bài không khớp luật vẫn là `FAIL_SAFE`. Điều kiện để một policy có hiệu lực xem [08-safety](../08-safety/README.md#3-business-rule-và-phân-quyền-chung) và [`SAFETY_SCREENING_FLOW.md`](../../backend/docs/SAFETY_SCREENING_FLOW.md) mục 4.3.

**Thứ tự khi mở AI:** nối classifier trước, rồi soạn và duyệt policy ([`M8_RELEASE_RUNBOOK.md`](../../backend/docs/M8_RELEASE_RUNBOOK.md)). Nối classifier khi chưa có policy không mở AI: mức thấp vẫn là `FAIL_SAFE`, còn mức cao được nhận ra sớm hơn.

## 10. Câu hỏi mở

Không còn câu hỏi mở.

Đã trả lời:

- ~~Làm API và giao diện, hay giữ SQL?~~ Làm API và giao diện (giai đoạn 6, 2026-12-24).
- ~~Có bắt buộc đang có ít nhất một nguồn hỗ trợ thì mới duyệt được policy không?~~ Có (2026-12-24).
- ~~Nguồn quá 180 ngày chưa kiểm tra lại: chỉ nhắc, hay tự ẩn?~~ Chỉ nhắc (2026-12-24).
- ~~Lời nhắn trong màn hỗ trợ an toàn có đưa vào trang quản trị không?~~ Để sau, giữ trong code (2026-12-24).
- ~~Có bắt buộc ghi nhận người có chuyên môn đã xem không?~~ Phần mềm không bắt buộc, nên có trước khi dùng thật (2026-12-24).
- ~~Khi duyệt policy đầu tiên, có phân tích các bài tồn không?~~ Có, sau khi admin thấy số bài chờ và xác nhận (2026-12-24).
- ~~Có bắt buộc hai người không?~~ Không, admin được tự duyệt kèm xác nhận và audit (2026-12-24).
