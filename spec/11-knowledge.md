# 11 — Kho kiến thức

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](README.md).

> **Trạng thái spec:** điền từ code ngày 2026-11-20, **chờ xác nhận**.

Biên tập, duyệt và phát hành nội dung hỗ trợ; truy xuất đoạn trích có trích nguồn (RAG). Câu hỏi gợi mở do companion sinh ([10-companion](10-companion.md)), không còn API sinh câu hỏi riêng trong module này.

- **Module backend:** `com.mylog.knowledge`
- **API gốc:** `/api/v1/admin/knowledge-items`, `/api/v1/recommendations`
- **Web:** [`features/knowledge`](../front-end/my-app-web/features/knowledge) (`KnowledgeArticle`, `KnowledgeCreateForm`), `features/admin` (`AdminKnowledgeView`, `AdminKnowledgeList`), trang `/admin/knowledge`
- **Mobile:** —
- **Migration:** `V11`, `V13`, `V18` (trong [`db/migration`](../backend/src/main/resources/db/migration))
- **Tài liệu bổ trợ:** [`KNOWLEDGE_M6_API.md`](../backend/docs/KNOWLEDGE_M6_API.md), [`knowledge-content/README.md`](../knowledge-content/README.md)

## 1. Mục tiêu và phạm vi

Mọi nội dung hỗ trợ người dùng thấy phải do con người viết và duyệt, có nguồn rõ ràng. AI chỉ được dùng nội dung đã duyệt.

- **Trong phạm vi:** quy trình nháp → duyệt → phát hành → lưu trữ có phiên bản; chia đoạn và embedding; truy xuất theo chủ đề.
- **Ngoài phạm vi:** nguồn hỗ trợ khẩn cấp (thuộc [08-safety](08-safety/README.md)); bài nháp và script nhập trong `knowledge-content/` (chỉ là công cụ biên tập; nội dung chỉ thành nguồn production sau khi được duyệt qua API).

## 2. Use case

### UC-27 — Biên tập và duyệt nội dung hỗ trợ

Catalog: UC-27 trong [`USE_CASE_CATALOG.md`](../backend/docs/USE_CASE_CATALOG.md) (bổ trợ, spec này được ưu tiên).

#### 1. Tác nhân

Quản trị viên (vai trò `ADMIN`), giữ cả hai phần việc:

- **Biên tập:** quyền `knowledge:write`.
- **Duyệt:** quyền `knowledge:review`.

#### 2. Tiền điều kiện và hậu điều kiện

- **Tiền điều kiện:** đã đăng nhập với quyền phù hợp.
- **Hậu điều kiện:** phiên bản được duyệt có thể được truy xuất trong thời gian hiệu lực; mọi duyệt/từ chối/lưu trữ được ghi audit.

#### 3. Luồng chính

1. Admin tạo mục mới: `slug`, `topicCode`, `locale`, nguồn (tên, URL), nhóm phụ trách, tiêu đề, nội dung, thời gian hiệu lực → phiên bản 1 ở `DRAFT`.
2. Admin sửa nháp (`PATCH`), hoặc tạo phiên bản mới từ mục đã có (`POST .../versions`).
3. Admin gửi duyệt (`:submit`) → `IN_REVIEW`.
4. Admin lọc danh sách theo "Chờ duyệt", mở bài, đọc lại nội dung, kiểm tra nguồn rồi duyệt (`:approve` với `reviewConfirmed: true`) → `APPROVED`, hoặc từ chối kèm mã lý do (`:reject`) → `REJECTED`.
5. Phiên bản `APPROVED` được chia đoạn (chiến lược `paragraph-800-v1`); nếu bật embedding, worker tạo vector lưu vào pgvector.
6. Khi cần gỡ, admin lưu trữ (`:archive`) kèm mã lý do → `ARCHIVED`.

#### 4. Luồng phụ và ngoại lệ

- Duyệt mà thiếu `reviewConfirmed: true` (thiếu body, `null` hoặc `false`): `400`, trạng thái không đổi.
- Duyệt hoặc từ chối phiên bản không ở `IN_REVIEW`: `409`.
- Sửa hoặc gửi duyệt phiên bản không ở `DRAFT`: `409`.
- Lưu trữ phiên bản chưa `APPROVED`, hoặc mã lý do sai (`[A-Z0-9_]{3,60}`): `400`.
- Duyệt khi bài đã có một phiên bản `APPROVED` khác: `409`; phải lưu trữ phiên bản đang dùng trước.
- Danh sách với `status`, `topicCode`, `cursor` hoặc `limit` sai: `400`.
- Thiếu quyền: `403`.
- Sửa nháp mà tiêu đề và nội dung không đổi: trả phiên bản cũ, không ghi gì.

#### 5. Business rule

- `slug`: `[a-z0-9]+(-[a-z0-9]+)*`, ≤ 160 ký tự. `topicCode`: `[A-Z0-9_]{1,48}`.
- Người viết được tự duyệt bài của mình (quyết định 2026-12-24), nhưng phải xác nhận đã đọc lại và kiểm tra nguồn. Xác nhận được ghi vào audit `KNOWLEDGE_APPROVED` với `reason_code = REVIEW_CONFIRMED`; phiên bản lưu cả người tạo và người duyệt.
- **Danh sách** có một dòng cho mỗi bài, bài tạo sau đứng trước, không trả nội dung bài. Không lọc: dòng hiện phiên bản mới nhất. Lọc `DRAFT`, `IN_REVIEW`, `APPROVED`: dòng hiện phiên bản mới nhất ở trạng thái đó, kể cả khi đã có phiên bản mới hơn. Lọc `REJECTED`, `ARCHIVED`: chỉ tính khi đó là phiên bản mới nhất của bài.
- Nội dung có checksum SHA-256 để phát hiện thay đổi.
- Bài kiến thức cho thẻ kiểu suy nghĩ dùng `topicCode` dạng `TP_<CODE>`, tiếng Việt ([06-thinking-patterns](06-thinking-patterns.md)).

#### 6. API liên quan

Xem mục 4 bên dưới.

#### 7. Giao diện web và mobile

- **Web:** `/admin/knowledge`, ba màn có URL riêng:
  - **Danh sách** (`AdminKnowledgeList`): lọc theo trạng thái và chủ đề ở backend, 20 dòng mỗi lần, nút "Tải thêm". Không còn mở bài bằng UUID.
  - **Mở bài** (`?item=<itemId>&version=<n>`, `KnowledgeArticle`): nội dung, nguồn (tên và URL), các phiên bản kèm lý do từ chối/lưu trữ, và thao tác theo quyền. Khi có chữ chưa lưu thì khóa gửi duyệt, duyệt, từ chối và lưu trữ, vì các thao tác đó dùng bản đã lưu. Khi bài đã có phiên bản khác được duyệt thì khóa nút phê duyệt và nói phải lưu trữ phiên bản nào trước.
  - **Soạn bài mới** (`?view=new`, `KnowledgeCreateForm`, cần `knowledge:write`): tạo xong thì mở bài vừa tạo.
  - Nút phê duyệt chỉ bấm được sau khi đánh dấu "Tôi đã đọc lại nội dung và kiểm tra nguồn"; web gửi xác nhận này lên backend (`reviewConfirmed`). Form tạo mới chọn được các chủ đề chung, 19 chủ đề `TP_*` và 3 chủ đề `JR_*`; ngôn ngữ mặc định `vi` để khớp hồ sơ người dùng. Trạng thái hiện bằng tiếng Việt.
- **Mobile:** không có (chỉ dành cho quản trị).

#### 8. Tiêu chí chấp nhận

- [x] Quy trình duyệt, truy xuất có trích nguồn, kiểm quyền quản trị (`M6IntegrationTest`).
- [x] Admin tự duyệt được khi xác nhận; thiếu xác nhận trả `400`; audit ghi `REVIEW_CONFIRMED` (`M6IntegrationTest`).
- [x] Danh sách: một dòng mỗi bài, lọc, phân trang, không trả nội dung, kiểm quyền (`M6IntegrationTest`).
- [x] Web: lọc, tải thêm, mở bài, đổi phiên bản, tạo bài, khóa thao tác khi chưa lưu (Playwright `admin-console.spec.ts`, API mock).
- [x] Cấu hình embedding đòi credentials, phê duyệt và số chiều hỗ trợ (`EmbeddingPropertiesTest`); provider Gemini chuẩn hóa vector, từ chối endpoint không TLS (`GeminiEmbeddingProviderTest`); vector hợp lệ (`JpaKnowledgeEmbeddingStoreTest`).
- [ ] Eval truy xuất bằng bộ câu hỏi chọn sẵn.

### Nơi dùng kiến thức đã duyệt

- Thẻ kiểu suy nghĩ đọc bài `TP_<CODE>` ([06-thinking-patterns](06-thinking-patterns.md)).
- **Kế hoạch (chưa triển khai, 2026-12-10):** companion đưa bài `TP_<CODE>` của thẻ đang hiện vào prompt để định hướng câu hỏi gợi mở, chọn theo mã, **không dùng vector search** ([10-companion](10-companion.md) mục 3a). `POST /recommendations/questions` (sinh câu hỏi bằng Gemini chỉ từ chủ đề) đã được gỡ ngày 2026-12-10 vì trùng với hướng này.

## 3. Business rule và phân quyền chung

**Trạng thái phiên bản:** `DRAFT` → `IN_REVIEW` → `APPROVED` → `ARCHIVED`; hoặc `IN_REVIEW` → `REJECTED`.

**Truy xuất** (`ApprovedKnowledgeRetriever.java`)

- Chỉ phiên bản `APPROVED` đang trong thời gian hiệu lực, đúng `topicCode` và `locale`; tối đa 10 đoạn (API gợi ý dùng 3).
- Nếu bật embedding: tìm theo vector với truy vấn "recommendations for topic <topicCode>"; không có kết quả hoặc lỗi → **dự phòng** đọc thẳng từ danh mục đã duyệt.
- `locale` lấy từ hồ sơ người dùng. Chủ đề cũ `RECOMMEND_MODEL_DOCS` (locale `vi-VN`) không còn được đổi locale riêng từ 2026-12-10, nên không còn truy xuất được với hồ sơ `vi`; corpus này chờ archive.
- `GET /recommendations` chưa có màn hình nào dùng; giữ lại vì chỉ đọc nội dung đã duyệt, không gọi AI (dự kiến cho thẻ "Đọc thêm" hoặc nguồn theo chủ đề ở [10-companion](10-companion.md) câu hỏi mở 5).

## 4. API contract

| Method | Path | Quyền | Request | Response | Lỗi |
|---|---|---|---|---|---|
| POST | `/admin/knowledge-items` | `knowledge:write` | `slug`, `topicCode`, `locale`, `sourceName`, `sourceUrl?`, `ownerTeam`, `title`, `content`, `effectiveFrom?`, `effectiveTo?` | `201` Version | 400, 403 |
| GET | `/admin/knowledge-items` | write hoặc review | `status?`, `topicCode?`, `cursor?`, `limit` 1–100 (mặc định 20) | `200 {items: ItemSummary[], nextCursor}` | 400, 403 |
| GET | `/admin/knowledge-items/{itemId}/versions` | write hoặc review | — | `200 {items: [{version, title, status, reasonCode, updatedAt}]}`, mới nhất trước | 403, 404 |
| GET | `/admin/knowledge-items/{itemId}/versions/{version}` | write hoặc review | — | `200` Version | 403, 404 |
| POST | `/admin/knowledge-items/{itemId}/versions` | `knowledge:write` | `title`, `content`, `effectiveFrom?`, `effectiveTo?` | `200` Version mới | 400, 403 |
| PATCH | `/admin/knowledge-items/{itemId}/versions/{version}` | `knowledge:write` | `title`, `content` | `200` | 403, 409 |
| POST | `.../versions/{version}:submit` | `knowledge:write` | — | `200` | 403, 409 |
| POST | `.../versions/{version}:approve` | `knowledge:review` | `reviewConfirmed` (bắt buộc `true`) | `200` | 400, 403, 409 |
| POST | `.../versions/{version}:reject` | `knowledge:review` | `reasonCode` | `200` | 400, 403, 409 |
| POST | `.../versions/{version}:archive` | `knowledge:review` | `reasonCode` | `200` | 400, 403 |
| GET | `/recommendations` | đăng nhập | `topicCode` | `200 {topicCode, excerpts: [{text, citation: {itemId, versionId, version, chunkId, sourceName, sourceUrl}}]}` | 400 |

**Version:** `{itemId, versionId, version, slug, topicCode, locale, title, content, status, checksum, chunkStrategyVersion, effectiveFrom, effectiveTo, sourceName, sourceUrl}`.

**ItemSummary:** `{itemId, slug, topicCode, locale, title, version, status, latestVersion, approvedVersion, updatedAt}`; `title`, `version`, `status`, `updatedAt` là của phiên bản được hiện (mục 5 của UC-27), `approvedVersion` là `null` khi chưa có bản được duyệt. Đường dẫn tính từ `/api/v1`.

## 5. Dữ liệu

| Bảng | Vai trò | Migration |
|---|---|---|
| `knowledge_items` | Mục kiến thức: slug, chủ đề, ngôn ngữ, nguồn, nhóm phụ trách | V11 |
| `knowledge_versions` | Phiên bản: tiêu đề, nội dung, checksum, trạng thái, người tạo/duyệt, hiệu lực | V11, V13 |
| `knowledge_chunks` | Đoạn đã chia của phiên bản | V11 |
| `knowledge_embeddings` | Vector (pgvector) theo model/phiên bản/số chiều | V11, V18 |
| `journal_prompts` | Câu gợi ý viết (`DRAFT`/`PUBLISHED`/`ARCHIVED`). **Không có code dùng**; entity JPA đã gỡ 2026-12-10, bảng giữ lại (có thể dùng cho câu hỏi mẫu theo chủ đề; drop cần migration mới) | V11 |

V13 cho phép xóa tác giả khỏi phiên bản khi tài khoản bị xóa (giữ nội dung).

## 6. Safety, quyền riêng tư và consent

- Nội dung kiến thức không chứa dữ liệu người dùng; gửi đoạn đã duyệt tới provider embedding không làm lộ nhật ký.
- Khi companion dùng bài kiến thức (mục 3a của [10-companion](10-companion.md)), đầu ra vẫn qua validator và sàng lọc an toàn của companion.

## 7. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| Backend | đã kiểm chứng | `M6IntegrationTest` và các test embedding |
| Web | đang làm | Có danh sách, màn mở bài và soạn bài trong `/admin/knowledge` (đã kiểm chứng bằng Playwright, API mock); `getRecommendations` có client nhưng chưa có màn hình người dùng |
| Mobile | chưa làm | |
| Nội dung | chưa có | 19 bài nháp `tp-v1` trong `knowledge-content/` đang chờ duyệt. 42 card nghiên cứu cũ và 3 PDF của `recommend-model/` đã gỡ khỏi repo ngày 2026-12-10 (còn trong lịch sử git); danh sách nguồn giữ ở `knowledge-content/reference/legacy-source-registry.json` |

Đối chiếu source 2026-12-06: có `KnowledgeEmbeddingWorker`, semantic retrieval/fallback catalog trong `ApprovedKnowledgeRetriever`; không còn là phần “chưa nối”. Gemini generation đã gỡ ngày 2026-12-10. Không gọi API hoặc truy vấn DB online trong đợt này nên dòng Nội dung ở trên là ghi nhận từ tài liệu, chưa được xác nhận lại. Importer cũ `EmbedAllDocsToPgvector.java` (tự đặt `APPROVED`, bỏ qua bước duyệt) đã gỡ ngày 2026-12-10.

> **Quyết định 2026-12-24:** chỉ có một admin nên admin được tự duyệt bài mình soạn, kèm bước xác nhận đã kiểm tra nguồn. **Đã làm** ([14-admin](14-admin/README.md#quyết-định-ngày-2026-12-24)).

## 8. Câu hỏi mở

1. ~~`journal_prompts` giữ hay bỏ?~~ Quyết định 2026-12-10: giữ bảng, gỡ entity không dùng.
2. ~~Câu hỏi gợi mở RAG cần sàng lọc đầu ra?~~ API đó đã gỡ; câu hỏi chỉ còn do companion sinh, có sàng lọc đầu ra.
3. Truy vấn vector luôn là "recommendations for topic X", không dựa vào ngữ cảnh người dùng, nên kết quả gần như cố định theo chủ đề. Hướng đã chọn cho câu hỏi gợi mở (2026-12-10) là chọn bài theo mã, không qua vector; còn giữ embedding và pgvector cho việc gì khác không? Quyết định 2026-12-10: giữ code embedding ở trạng thái tắt, dành cho khi kho kiến thức lên hàng trăm bài ([10-companion](10-companion.md) mục 3c).
4. ~~Xử lý riêng `RECOMMEND_MODEL_DOCS` trong `RecommendationService`~~: đã gỡ 2026-12-10. Corpus cũ trong database vẫn cần archive bằng `knowledge-content/tools/import-knowledge.mjs --archive-legacy`.
5. Ai sẽ dùng `knowledge-content/tools/import-knowledge.mjs` để nhập nội dung, và quy trình duyệt nội dung chuyên môn (người có chuyên môn sức khỏe tinh thần) ra sao?
