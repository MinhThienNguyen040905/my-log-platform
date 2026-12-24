# Kho kiến thức mylog

Bài nháp và công cụ nhập cho kho kiến thức đã duyệt ([spec 11-knowledge](../spec/11-knowledge.md)). Nội dung ở đây **chưa phải nguồn production**: chỉ thành nguồn khi được nhập qua admin API và được người duyệt approve.

Nơi dùng: thẻ kiểu suy nghĩ ([spec 06](../spec/06-thinking-patterns.md)) và, theo kế hoạch, prompt của companion ([spec 10](../spec/10-companion.md) mục 3a). Kế hoạch gốc: [`backend/docs/THINKING_PATTERN_RECOGNITION_PLAN.md`](../backend/docs/THINKING_PATTERN_RECOGNITION_PLAN.md).

> **Lịch sử (2026-12-10):** thư mục `recommend-model/` (demo Python, 42 card nghiên cứu, 3 PDF, importer `EmbedAllDocsToPgvector.java` tự đặt `APPROVED`) đã được gỡ; phần còn dùng được chuyển sang đây. Xem lại nội dung cũ bằng lịch sử git. Corpus cũ `RECOMMEND_MODEL_DOCS` trong database vẫn cần archive (mục 5 bên dưới).

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `tp-v1/` | 19 bài nháp, mỗi bài một kiểu suy nghĩ/thói quen trong danh mục `tp-v1`, `topicCode = TP_<MÃ>` |
| `extra/` | Bài bổ sung theo cùng khuôn. Hiện có 3 bài nháp `JR_*` (2026-12-13) cho thẻ hành trình của [spec 15](../spec/15-reflection-journey.md): `JR_NEG_TOPIC`, `JR_POS_KEEP`, `JR_FADED_POSITIVE` |
| `tools/import-knowledge.mjs` | Kiểm tra, nhập, gửi duyệt và archive corpus cũ qua admin API |
| `eval/` | Năm tình huống giả định và hướng dẫn giọng văn của demo cũ; dùng làm dữ liệu mẫu cho eval câu hỏi tự vấn, không phải prompt production |
| `reference/legacy-source-registry.json` | Danh sách nguồn của bộ card nghiên cứu cũ (link và trạng thái quyền), giữ để tra cứu |

Mỗi file là markdown có front matter:

```markdown
---
slug: tp-catastrophizing-vi          # chữ thường, gạch nối; duy nhất
topicCode: TP_CATASTROPHIZING        # [A-Z0-9_], tối đa 48 ký tự
locale: vi
title: Đoán trước điều tệ nhất
sourceName: Nhóm nội dung mylog (...)
sourceUrl:                           # để trống hoặc https://
ownerTeam: mylog-content
taxonomyVersion: tp-v1
reviewStatus: draft
---
```

Thân bài bắt buộc đủ 6 mục `##`: Đây là gì · Nhận ra qua những câu như · Vì sao nhiều người gặp · Thử từng bước (3 tuần) · Khi nào nên tìm thêm hỗ trợ · Nguồn.

Khi nhập, **mỗi mục (trừ Nguồn) thành đúng một đoạn**, tức một chunk để embed. Mục Nguồn được rút gọn vào `sourceName`. Mỗi mục nên dưới 800 ký tự; dài hơn, backend sẽ cắt đôi.

## Thêm tài liệu của bạn vào `extra/`

1. Kiểm tra quyền sử dụng của tài liệu gốc. Không chép nguyên văn sách hoặc bài có bản quyền; viết lại bằng lời của mylog và ghi nguồn.
2. Tạo một file `.md` theo khuôn trên. Nếu bài thuộc một mã trong danh mục, dùng `topicCode` đó; nếu là chủ đề mới (ví dụ kỹ thuật thở), đặt mã mới không có tiền tố `TP_` và ghi vào danh sách câu hỏi mở của kế hoạch.
3. Không đưa nội dung nhật ký thật, tên người thật hay thông tin cá nhân vào ví dụ.
4. PDF chưa được nhập trực tiếp: cần tóm tắt và viết lại thành bài theo khuôn.

## Quy trình nhập và duyệt

Chạy từ thư mục gốc repository.

### 1. Chuẩn bị hai tài khoản

Backend yêu cầu **người tạo và người duyệt là hai tài khoản khác nhau** ([KNOWLEDGE_M6_API.md](../backend/docs/KNOWLEDGE_M6_API.md)):

- Tài khoản biên tập có role `CONTENT_EDITOR` (quyền `knowledge:write`).
- Tài khoản duyệt có role `CONTENT_APPROVER` (quyền `knowledge:review`), lý tưởng là người có chuyên môn tâm lý.

Gán role bằng câu SQL bootstrap trong KNOWLEDGE_M6_API.md. Thêm thông tin đăng nhập vào `backend/.env` (đã gitignore), không commit:

```properties
MYLOG_KNOWLEDGE_EDITOR_EMAIL=
MYLOG_KNOWLEDGE_EDITOR_PASSWORD=
MYLOG_KNOWLEDGE_APPROVER_EMAIL=
MYLOG_KNOWLEDGE_APPROVER_PASSWORD=
```

### 2. Kiểm tra (không gọi API)

```powershell
node knowledge-content/tools/import-knowledge.mjs
```

Script kiểm tra front matter, đủ 6 mục, slug trùng, độ dài đoạn, và đánh dấu bài có nguồn chưa xác minh.

### 3. Nhập và gửi duyệt

Backend phải đang chạy (`MYLOG_API_URL`, mặc định `http://localhost:8080`).

```powershell
node knowledge-content/tools/import-knowledge.mjs --apply
```

Mỗi bài được tạo ở trạng thái `DRAFT` rồi submit sang `IN_REVIEW` (backend cắt đoạn lúc submit). Script lưu `slug → itemId/version/checksum` ở `scratch/knowledge-import/state.json` (gitignored):

- Chạy lại mà file không đổi: bỏ qua.
- File đã sửa: tạo **version mới** và gửi duyệt lại; nội dung đã duyệt không bị sửa tại chỗ.

### 4. Duyệt

Màn admin tìm bài theo Item ID; script đã ghi danh sách slug/tiêu đề/Item ID/version ở `scratch/knowledge-import/review-list.md`. Người duyệt đăng nhập màn admin (Quản trị → Kiến thức), dán từng Item ID, đọc bài, **xác minh mục Nguồn**, rồi approve hoặc reject. Quy ước nguồn (chốt 2026-12-14): bài tổng hợp từ sách và bài báo khoa học chỉ cần trích dẫn đầy đủ (tác giả, năm, tên, nhà xuất bản/tạp chí) trong mục Nguồn; `sourceUrl` để trống là hợp lệ. Nếu bài ghi dòng "Cần người duyệt xác minh nguồn…", người duyệt không approve khi chưa xử lý dòng đó.

Sau khi approve, `KnowledgeEmbeddingWorker` của backend tự embed các đoạn còn thiếu vector (cần `MYLOG_RAG_EMBEDDING_ENABLED=true`, cờ duyệt provider và chạy ở profile không phải `api`).

### 5. Archive corpus cũ

Lấy danh sách version đang `APPROVED` của corpus cũ bằng truy vấn **chỉ đọc** (Supabase SQL editor), xuất CSV có header `item_id,version`:

```sql
SELECT v.item_id, v.version
FROM knowledge_versions v
JOIN knowledge_items i ON i.id = v.item_id
WHERE i.topic_code = 'RECOMMEND_MODEL_DOCS' AND v.status = 'APPROVED'
ORDER BY v.item_id;
```

Lưu file vào `scratch/` (gitignored), rồi:

```powershell
node knowledge-content/tools/import-knowledge.mjs --archive-legacy scratch/legacy-knowledge.csv          # xem trước
node knowledge-content/tools/import-knowledge.mjs --archive-legacy scratch/legacy-knowledge.csv --apply  # archive
```

Archive dùng tài khoản duyệt, `reasonCode = RETIRED`, có ghi audit. Nội dung và chunk cũ vẫn nằm trong database để giữ lịch sử trích dẫn nhưng không còn được truy xuất. Nên archive **sau khi** các bài mới đã được duyệt, để kho không bị trống giữa chừng.
