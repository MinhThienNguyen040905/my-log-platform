# 15 — Hành trình "Điều mình nhận ra" (nhận ra → hiểu → thử → theo dõi)

> Spec là nguồn sự thật duy nhất về feature này. Khi feature thay đổi, cập nhật file này trong cùng commit/PR. Xem [quy ước](README.md).
>
> **Trạng thái spec:** đã xác nhận (2026-12-13). Pattern-lab G1–G7 xong (G6 được chấp nhận với 2 điểm yếu đã biết); thiết kế backend ở mục 7 đã được xác nhận. Backend xong (PR #62); web và mobile đã làm, đã chạy thật ở local với tài khoản synthetic (mục 10). Chạy với dữ liệu thật còn chờ câu hỏi mở 5 (duyệt bài kiến thức) và 6 (provider).

Từ nhật ký 30 ngày gần nhất, giúp người dùng **nhận ra** chuyện gì hay đi kèm cảm xúc tiêu cực (hoặc tích cực), **hiểu** kiểu suy nghĩ lặp lại (nếu có), **thử** một gợi ý từ kiến thức đã duyệt, rồi **theo dõi** xem có đỡ hơn không.

- **Module backend:** — (dự kiến mở rộng `analysis` cho bước đọc bài và `insight` cho thẻ, như [06](06-thinking-patterns.md))
- **API gốc:** — (dự kiến mở rộng `/api/v1/patterns`)
- **Web / Mobile:** mục "Điều mình nhận ra về bạn" ở Góc thấu hiểu (web `features/insights`, mobile `src/features/insights`)
- **Migration:** —
- **Phòng thí nghiệm:** [`pattern-lab/`](../pattern-lab/README.md): `lab/journey.py` (hành trình 4 bước), `lab/run.py`, `lab/extract.py`, `lab/grouping.py`, `lab/patterns.py` (pattern mở)
- **Liên quan:** [06-thinking-patterns](06-thinking-patterns.md) (bước 2 dùng lại), [05-ai-analysis](05-ai-analysis.md), [11-knowledge](11-knowledge.md) (bước 3), [08-safety](08-safety/README.md), [10-companion](10-companion.md) §3a

## 1. Mục tiêu và phạm vi

- **Mục tiêu:** từ "app ghi lại" thành "app giúp mình hiểu và thay đổi một chút", bằng câu chữ dạng câu hỏi, có dẫn chứng là chính câu người dùng đã viết, không chẩn đoán.
- **Trong phạm vi MVP (đã chốt 2026-12-12):**
  1. **EMOTION_LINK**: một chủ đề hay đi kèm cảm xúc tiêu cực (`NEG`) hoặc tích cực (`POS`). Ví dụ "Mỗi lần nhắc tới họp với sếp, bạn hay viết lo lắng".
  2. **Kiểu suy nghĩ** tp-v1 gắn vào thẻ EMOTION_LINK `NEG` (dùng lại taxonomy và luật kiểm câu trích của [06](06-thinking-patterns.md)).
  3. **FADED**: điều tích cực từng nhắc đều rồi im. Ví dụ "Lâu rồi bạn không nhắc tới chạy bộ".
  4. Gợi ý từ kho kiến thức đã duyệt; thiếu bài thì dùng 3 bước viết sẵn.
  5. Theo dõi trước/sau khi bắt đầu kế hoạch.
- **Ngoài phạm vi MVP (để sau):** TRENDING, STABLE/nét tính cách, RHYTHM, PERSON_EFFECT, SHIFT, CONTRADICTION (đã có thử trong lab, xem `pattern-lab/README.md`); companion dùng thẻ; model tự huấn luyện cho bước đọc bài.

## 2. Use case

Chưa có UC trong catalog. Đề xuất khi được duyệt: "Nhận ra chuyện hay đi kèm cảm xúc", "Thử gợi ý và theo dõi tiến bộ".

## 3. Luồng và model đảm nhiệm từng phần

### 3.1 Sơ đồ

```
 Bài nhật ký đã lưu (risk NORMAL/LOW, đủ consent)
        │
        ▼
 [B1] ĐỌC BÀI ─────────── gpt-6.1-terra (1 lượt/bài) ──► chủ đề + cảm xúc + kiểu suy nghĩ, kèm câu trích
        │                                                 code kiểm câu trích nguyên văn
        ▼
 [B2] GOM CHỦ ĐỀ ──────── bge-m3 (embedding, local, đã chốt) lọc 5 nhóm ứng viên
        │                 gpt-6.1-terra chọn nhóm có sẵn hoặc đặt nhóm mới (nhóm lưu bền)
        │                 mỗi tuần: gpt-6.1-terra xét gộp các nhóm là cùng một chuyện (chỉ gộp, không tách)
        ▼
 [B3] ĐẾM VÀ RA THẺ ───── code (không model): luật thống kê ngưỡng chốt trước, luật hiện thẻ, chặn safety
        │
        ▼
 [B4] CÂU CHỮ THẺ ─────── template viết sẵn + tên nhóm (do gpt đặt ở B2, đã qua kiểm tra)
        │
        ▼
 [B5] GỢI Ý ───────────── kho kiến thức đã duyệt (chọn theo mã, không vector search)
        │                 thiếu bài → 3 bước viết sẵn. AI không viết lời khuyên.
        ▼
 [B6] THEO DÕI ────────── code (không model): so 28 ngày trước và sau khi bắt đầu kế hoạch
```

### 3.2 Bảng phân vai

| Bước | Ai làm | Đầu vào | Đầu ra | Ghi chú |
|---|---|---|---|---|
| B0 Sàng lọc an toàn | safety screening hiện có ([08](08-safety/README.md)); sau này classifier nội bộ | bài | `risk_level` | Chỉ bài `NORMAL`/`LOW` đi tiếp |
| B1 Đọc bài | **gpt-6.1-terra** qua gateway OpenAI-compatible (`mylog.patterns.ai.*`) | tiêu đề + nội dung (không ID, email, ngày) | `{topics:[{subject, valence, quote}], thoughts:[{code, confidence, quote}]}` | Gộp 3 lượt hiện có (ghi chú pattern-lab, đọc bài của journey, extractor tp-v1) thành 1 lượt. `json_schema` strict, `store:false` |
| B1 kiểm tra | **code** (`PatternSignalValidator` mở rộng) | đầu ra B1 + bài | tín hiệu hợp lệ | Câu trích nguyên văn 8–160 ký tự; mã thuộc tp-v1; `subject` không phải từ chỉ cảm xúc; bỏ chủ đề riêng tư (tình cảm, sức khỏe, tôn giáo, chính trị, tài chính) |
| B2 Embedding | **bge-m3** chạy local (Ollama); người phụ trách chốt 2026-12-12 | `subject` + ngữ cảnh ngắn | vector | Không gửi ra ngoài. Không dùng Gemini embedding cho phần này |
| B2 Chọn nhóm | **gpt-6.1-terra** | chủ đề mới + 5 nhóm ứng viên (tên + vài ví dụ) | nhóm có sẵn hoặc nhóm mới kèm tên ngắn | Nhóm **lưu bền**, không gom lại từ đầu (gpt không ổn định giữa các lần); chỉ thêm dần và **được gộp** (mục 4) |
| B2 Gộp nhóm | **bge-m3** lọc cặp + **gpt-6.1-terra** (1 lượt/tuần, chỉ khi có cặp) | nhóm vừa có bài trong 28 ngày + nhóm giống nó (tên + vài ví dụ) | cặp nào là cùng một chuyện | Thêm 2026-12-13 sau G6 dev; chỉ gộp, không tách |
| B3 Thống kê | **code**; riêng FADED thêm **gpt-6.1-terra** trả lời một câu "thói quen hay sự kiện" | nhóm + cảm xúc theo chủ đề + kiểu suy nghĩ | thẻ | Ngưỡng ở mục 4. Câu hỏi FADED gửi tên nhóm, chủ đề, câu trích và các bài trong thời gian im (cùng provider và consent với B1, vốn đã đọc các bài này); chỉ hỏi khi code đã thấy đủ điều kiện |
| B4 Câu chữ | **template** + tên nhóm | ứng viên thẻ | thẻ | Tên nhóm qua kiểm tra: ≤ 6 từ, không phải cảm xúc, không từ chẩn đoán |
| B5 Gợi ý | **kho kiến thức** ([11](11-knowledge.md)), dự phòng **template** | loại thẻ, mã suy nghĩ | gợi ý + kế hoạch | Bài `APPROVED`, `vi`, còn hiệu lực |
| B6 Theo dõi | **code** | nhóm (giữ nguyên sau khi bắt đầu kế hoạch) + cảm xúc bài mới | `TOT_LEN` / `CHUA_DOI` / `CHUA_DU` | Bài mới chỉ gán vào nhóm đã lưu của thẻ |
| Eval: sinh nhật ký synthetic | **Gemini flash** (free) hoặc **Nemotron**: model **khác** model đọc bài | kịch bản (chỉ ý, không câu mẫu) | nhật ký giả | Tránh cùng model vừa viết vừa đọc |
| Eval: chấm | **code** so với đáp án | kết quả + `expect` | điểm | Không dùng LLM làm giám khảo |

**Hướng sau MVP (không thuộc phạm vi):** cảm xúc từng bài có thể lấy từ classifier cảm xúc nội bộ (XLM-R, đang chuẩn bị dữ liệu ở `classifier-data/`) thay cho `valence` do gpt trả; B1 có thể thay bằng model local (đã thử `qwen3:4b`: đạt trên 1 nhân vật sau khi chỉnh harness, khoảng 44 giây/bài, chưa đủ để dùng).

## 4. Business rule (đề xuất)

Ngưỡng chốt **trước** khi chạy eval, không chỉnh theo kết quả của bộ held-out.

- **Cửa sổ:** 30 ngày gần nhất cho EMOTION_LINK và kiểu suy nghĩ; 90 ngày cho FADED.
- **Gộp nhóm** (quyết định 2026-12-13, cách 1 sau G6 dev: cùng một chuyện kể nhiều kiểu bị chia thành nhiều nhóm nhỏ, không nhóm nào đủ điều kiện):
  - mỗi tuần, với các nhóm có bài trong 28 ngày qua, bge-m3 (nhúng "chủ đề: câu trích") tìm 3 nhóm giống nó nhất, không dùng ngưỡng (tên chủ đề như "góp ý nuôi con" không chứa "mẹ chồng"; ngữ cảnh nằm ở câu trích); hỏi gpt một lượt, gửi kèm câu trích: cặp nào là cùng một chuyện (cùng việc lặp lại, các bước của một sự kiện, hoặc cùng một người cụ thể trong cùng kiểu tình huống);
  - **chỉ gộp, không bao giờ tách**; nhóm giữ lại là nhóm cũ nhất; gpt đặt tên cho cả chuyện sau gộp (qua kiểm tra tên như B4, không trùng tên nhóm khác; không hợp lệ thì giữ tên cũ), vì tên nhóm cũ nhất thường chỉ là một khía cạnh (G6 dev: "góp ý nuôi con" cho chuyện mẹ chồng);
  - gộp có hiệu lực từ đêm gộp trở đi, không tính lại các đêm trước;
  - thẻ đang hiện hoặc đang có kế hoạch trên nhóm bị gộp **đi theo** nhóm giữ lại, giữ nguyên tên hiển thị; hai thẻ cùng rơi vào một nhóm thì giữ thẻ có kế hoạch, không thì thẻ cũ hơn; thời gian chờ 30 ngày cũng đi theo;
  - theo dõi tiến bộ tính trên nhóm sau gộp (cả 28 ngày trước và sau).
- **Cảm xúc tính theo chủ đề:** dùng `valence` của chủ đề trong bài đó, không dùng cảm xúc cả bài (một bài vừa "họp căng" vừa "tối ăn ngon" chỉ tiêu cực cho chuyện họp). Mức nền = các lần nhắc chủ đề khác trong cửa sổ.
- **EMOTION_LINK:**
  - nhóm có ≥ 4 bài khác nhau, bài đầu–cuối cách ≥ 21 ngày;
  - ≥ 60% lần nhắc cùng chiều cảm xúc, cao hơn mức nền ≥ 30 điểm %;
  - kiểm định nhị thức, alpha 0,01 chia cho số nhóm được xét (Bonferroni).
- **Kiểu suy nghĩ trên thẻ `NEG`:** một mã tp-v1 có mặt ở ≥ 50% bài của nhóm và ≥ 3 bài; nếu không thì thẻ không gắn kiểu suy nghĩ. Thẻ kiểu suy nghĩ độc lập vẫn theo [06](06-thinking-patterns.md).
- **Buồn có lý do** (mất mát, người thân ốm…): vẫn có thẻ liên hệ nhưng **không gắn kiểu suy nghĩ**, gợi ý thuộc nhóm tự chăm sóc. B1 không gán mã khi có căn cứ thực tế (quy tắc 3 của prompt tp-v1).
- **FADED:** chủ đề tích cực (≥ 60% lần nhắc tích cực) từng nhắc đều (≥ 4 bài, trải ≥ 28 ngày, không ngắt > 21 ngày), rồi im ≥ 21 ngày trong khi người dùng vẫn viết ≥ 6 bài; xác suất im chừng ấy nếu vẫn nhắc đều `exp(-tần suất × số ngày im)` < 0,01 chia số ứng viên. Tần suất = số lần nhắc / số ngày từ đầu dữ liệu (đầu cửa sổ 90 ngày hoặc bài đầu tiên của người dùng, lấy ngày muộn hơn) tới lần nhắc cuối; không tính từ lần nhắc đầu, vì như vậy tần suất bị thổi phồng (sửa 2026-12-13 sau G6 dev: việc vặt tình cờ nhắc dồn một tháng thành FADED). Đủ điều kiện mới hỏi gpt, trong **một lượt**, hai câu: "thói quen hay sự kiện" (sự kiện như cưới, ôn thi, chuyến đi… không thành thẻ) và "trong các bài viết từ lần nhắc cuối, người viết còn nhắc tới việc này như việc vẫn đang làm không, kể cả thoáng qua" (còn nhắc → không thành thẻ; nhắc rằng đã thôi không làm thì vẫn tính là đã vắng). Gửi tên nhóm, chủ đề, câu trích và nội dung tối đa 20 bài gần nhất trong thời gian im (mỗi bài cắt 600 ký tự, không ID, không ngày). Kết quả giữ 7 ngày rồi mới hỏi lại. Thêm 2026-12-13 sau G6 holdout: bước đọc bài bỏ sót lần nhắc phụ ("pha ấm trà") nên code tưởng đã im.
- **Luật hiện thẻ:** chung với [06](06-thinking-patterns.md):
  - tối đa 3 thẻ đang hiện (tính chung mọi loại), 1 thẻ mới mỗi 7 ngày;
  - mỗi nhóm chủ đề và mỗi mã suy nghĩ chỉ một thẻ sống;
  - mã/nhóm đã ẩn không hiện lại; `NOT_REALLY` im lặng 60 ngày;
  - thẻ trùng ≥ 50% số bài với thẻ đang hiện thì bỏ, **trừ nâng cấp**: thẻ EMOTION_LINK tiêu cực cùng mã suy nghĩ với một thẻ kiểu suy nghĩ đang hiện thì thay thẻ đó;
  - ưu tiên khi chọn thẻ mới: EMOTION_LINK tiêu cực có kiểu suy nghĩ → EMOTION_LINK tiêu cực → kiểu suy nghĩ → FADED → EMOTION_LINK tích cực; cùng mức thì nhiều bài hơn trước;
  - có bài `HIGH`/`CRITICAL` trong 30 ngày → gỡ mọi thẻ, không hiện thẻ nào.
- **Giữ thẻ (chống nhấp nháy):** điều kiện giữ một thẻ đang hiện lỏng hơn điều kiện hiện thẻ mới:
  - EMOTION_LINK còn ≥ 2 lần nhắc cùng chiều và ≥ 50% cùng chiều trong cửa sổ;
  - kiểu suy nghĩ còn ≥ 2 bài;
  - FADED còn im.
  Hết điều kiện giữ (và không có kế hoạch) thì thẻ bị thay; thẻ cùng nhóm/mã **30 ngày** không hiện lại. Thẻ tiêu cực không tự đổi thành tích cực: chiều cảm xúc đổi thì coi là hết điều kiện. Luật giữ thẻ này khác [06](06-thinking-patterns.md) (06 thay thẻ ngay khi hết điều kiện hiện). Backend (đợt 4, người phụ trách xác nhận 2026-12-13): người đã đồng ý `jr-v1` dùng luật hành trình cho mọi loại thẻ, kể cả thẻ kiểu suy nghĩ; người chỉ đồng ý bản cũ vẫn theo 06.
- **Khác bản lab khi chuyển sang backend** (đợt 4, 2026-12-13; ngưỡng không đổi):
  - Job chạy cho đêm hôm nay, nên thẻ đi theo nhóm theo trạng thái gộp hiện tại (lab mô phỏng lại từng đêm theo ngày gộp).
  - Mỗi nhóm chỉ một thẻ sống, dù là EMOTION_LINK hay FADED (lab tách khóa theo loại); ẩn, `NOT_REALLY` và thời gian chờ tính theo nhóm với thẻ chủ đề, theo mã với thẻ kiểu suy nghĩ.
  - Mỗi mã chỉ một thẻ sống ở mọi loại (unique index của V25). Thẻ EMOTION_LINK có mã đã nằm trên thẻ khác: thay thẻ kiểu suy nghĩ đó nếu nó chưa có kế hoạch (nâng cấp), nếu không thì thẻ mới **không gắn kiểu suy nghĩ**. Thẻ kiểu suy nghĩ đang có kế hoạch không bị nâng cấp. Thẻ kiểu suy nghĩ mới trùng mã với thẻ đang hiện thì bỏ.
  - Bảng thẻ không lưu lý do bị thay, nên thẻ bị gỡ vì bất kỳ lý do nào (kể cả an toàn, nâng cấp) đều chờ 30 ngày (lab chỉ chờ khi hết điều kiện).
  - Thẻ chỉ còn nhờ luật giữ thẻ giữ nguyên số liệu cũ; riêng FADED cập nhật số ngày im mỗi đêm.
  - Câu chữ không qua kiểm tra tự động (mục 5) thì không tạo/không cập nhật thẻ. Kiểm tra chạy trên template với tên chủ đề giữ chỗ, vì tên chủ đề là lời của người dùng.
  - Thẻ chủ đề mất nhóm (dữ liệu chủ đề đã xóa khi tắt consent) bị gỡ khi job chạy lại.
  - Câu hỏi FADED không gửi ngày (mục 6).
  - Theo dõi chỉ tính cho thẻ đang hiện có kế hoạch; dòng đã chốt (`final`) không bị ghi đè.
- **Theo dõi:** so tỉ lệ lần nhắc `NEG` (valence theo chủ đề) của nhóm đã lưu trong 28 ngày trước ngày bắt đầu kế hoạch với từ ngày bắt đầu tới hôm nay (tối đa 28 ngày); cần ≥ 4 lần nhắc sau. Nhóm giữ nguyên: bài mới chỉ vào nhóm có sẵn.
  - Giảm ≥ 30 điểm % và Fisher một phía p < 0,05 → `TOT_LEN`.
  - Đủ bài nhưng không đạt → `CHUA_DOI`.
  - Thiếu bài → `CHUA_DU`.
  - Thẻ kiểu suy nghĩ (chốt 2026-12-13): tỉ lệ bài có mã đó trên mọi bài đã viết, cùng ngưỡng. Thẻ EMOTION_LINK tích cực và FADED không theo dõi "tốt lên".
  - Hiện kết luận **càng sớm càng tốt** (chốt 2026-12-13): tính lại mỗi đêm, có kết luận ngay khi đủ 4 lần nhắc sau; trước đó hiện `CHUA_DU`. Kết luận có thể đổi (ví dụ `TOT_LEN` → `CHUA_DOI` khi tái lại); câu chữ chỉ nói hiện trạng, không nhắc kết luận cũ. Sau 28 ngày kết luận chốt.
  - Câu chữ (template, `pattern-lab/lab/progress.py`): không trách móc, không nói "nhờ kế hoạch" (không chứng minh được nhân quả); `TOT_LEN` nêu số trước/sau rồi hỏi "Điều gì đã giúp bạn?"; `CHUA_DOI` nói "cũng bình thường" và hỏi tiếp tục / thử bước khác / tạm dừng; `CHUA_DU` hẹn so sánh khi có thêm bài.

## 5. Câu chữ và gợi ý

- Câu thẻ dùng template theo loại (bản lab: `pattern-lab/lab/suggest.py`), kết thúc bằng câu hỏi, chỉ nói "đi kèm", không nói "gây ra":

  | Loại | Tiêu đề | Câu thẻ |
  |---|---|---|
  | kiểu suy nghĩ | tên kiểu (ThinkingPatternTexts) | như [06](06-thinking-patterns.md) |
  | EMOTION_LINK tiêu cực có kiểu suy nghĩ | "Một chuyện hay làm bạn nặng lòng" | "Trong 30 ngày qua, bạn nhắc tới "{nhóm}" {n} lần, và {k} lần trong đó bài viết khá nặng lòng. Những lúc ấy hay có kiểu "{tên kiểu}": {giải thích} Điều này có đúng với bạn không?" |
  | EMOTION_LINK tiêu cực | "Một chuyện hay làm bạn nặng lòng" | "… {k} lần trong đó bài viết khá nặng lòng. Có thể chuyện này đang lấy đi nhiều sức của bạn. Điều này có đúng với bạn không?" |
  | EMOTION_LINK tích cực | "Điều giúp bạn thấy tốt hơn" | "Những lần nhắc tới "{nhóm}", bạn thường viết nhẹ nhàng, vui hơn ({k}/{n} lần trong 30 ngày qua). Có vẻ đây là điều giúp bạn thấy tốt hơn. Bạn thấy có đúng không?" |
  | FADED | "Một điều bạn từng thích" | "Trước đây bạn hay nhắc tới "{nhóm}", thường vào những lúc vui, nhưng đã {số ngày} ngày nay không thấy nhắc nữa. Dạo này mọi thứ với bạn thế nào?" |

- Tối đa 2 câu trích kèm ngày, mới nhất trước; thẻ có kiểu suy nghĩ ưu tiên câu trích của kiểu đó.
- **Kho kiến thức giữ nguyên vai trò** (quyết định 2026-12-12: giữ kho, nội dung bổ sung dần):
  - kiểu suy nghĩ → bài `TP_<CODE>` (19 bài nháp ở `knowledge-content/tp-v1/`);
  - EMOTION_LINK tiêu cực không có kiểu suy nghĩ → `JR_NEG_TOPIC`. Gộp cả "buồn có lý do" (quyết định thiết kế 2026-12-13: code không phân biệt chắc chắn hai trường hợp, nên bài viết theo hướng tự chăm sóc, không phán xét, dùng được cho cả hai; bỏ mã `JR_SAD_WITH_REASON`);
  - EMOTION_LINK tích cực → `JR_POS_KEEP`; FADED → `JR_FADED_POSITIVE`.
  - Ba bài `JR_*` có bản nháp ở `knowledge-content/extra/` (2026-12-13), qua kiểm tra khuôn của `tools/import-knowledge.mjs`; nguồn chưa xác minh.
- Chưa có bài `APPROVED` → 3 bước dự phòng: kiểu suy nghĩ lấy từ `ThinkingPatternTexts`; `JR_*` lấy từ mục "Thử từng bước" của bản nháp; `contentReviewed = false`.
- Kế hoạch: mục tiêu "Thử từng bước với "{nhóm}"" (thẻ kiểu suy nghĩ: "Thử từng bước: {tên kiểu}"), 21 ngày; thói quen hằng ngày "Ghi lại khi nhận ra mình đang {tên kiểu}" nếu thẻ có kiểu suy nghĩ, ngược lại "Mỗi ngày ghi một dòng về bước đang thử".
- Kiểm tra tự động mọi câu chữ: không từ chẩn đoán/bệnh, không từ gợi ý nhân quả, không số điện thoại hay link, câu thẻ là câu hỏi, đủ 3 bước, ≤ 420 ký tự.
- Câu viết sẵn vẫn phải được người trong team đọc lại trước khi lên môi trường thật.
- **Không** để AI tự viết lời khuyên.

## 6. Safety, quyền riêng tư và consent

- Cần `AI_PROCESSING` + **`THINKING_PATTERNS` dùng chung** (quyết định 2026-12-12, cách A). Kiểm tra lại trước mỗi lượt gọi provider.
  - Nút đổi tên hiển thị thành "Điều mình nhận ra về bạn"; lời mô tả nêu rõ AI đọc bài để tìm chủ đề, cảm xúc đi kèm và kiểu suy nghĩ lặp lại.
  - Phạm vi rộng hơn bản cũ, nên người **đã bật** nút cũ phải được hỏi lại một lần với lời mô tả mới. Chưa đồng ý lại thì chỉ chạy phần kiểu suy nghĩ như [06](06-thinking-patterns.md). Cách lưu phiên bản đồng ý (ví dụ tăng `version` của consent) viết ở mục 7 khi thiết kế backend.
- Chỉ đọc bài `NORMAL`/`LOW`. Provider B1/B2 chỉ nhận tiêu đề và nội dung bài, hoặc chủ đề đã trích; không nhận ID, email, ngày. B2 cần biết các lần nhắc gần nhau hay xa nhau, nên prompt gom nhóm ghi **số ngày tương đối** ("ngày 0" là ngày cũ nhất trong lượt hỏi), và mã nhóm là mã tạm `G0`, `G1`… theo thứ tự tạo, không phải ID (2026-12-13, khi nối backend; lab gửi ngày thật, chưa đo lại với cách ghi này).
- Câu trích và tên chủ đề là dữ liệu nhạy cảm: mã hóa khi lưu, không ghi log, không đưa vào export dạng câu trích (như [06](06-thinking-patterns.md)).
- Xóa bài: xóa tín hiệu và dẫn chứng của bài, **giữ thẻ**, đếm lại từ dẫn chứng còn lại.
- gpt-6.1-terra mới được dùng ở profile `local` với dữ liệu synthetic. **Chưa được duyệt cho dữ liệu người dùng thật** ([06](06-thinking-patterns.md) §8 câu 2).

## 7. API contract và dữ liệu

**Bản thiết kế G7, người phụ trách xác nhận 2026-12-13.** Mở rộng feature của [06](06-thinking-patterns.md), không làm hệ thống song song: cùng endpoint `/patterns`, cùng bảng thẻ `pattern_recognitions`, cùng consent `THINKING_PATTERNS`. Mọi thay đổi schema nằm trong **một migration mới** (số kế tiếp, hiện là `V25`); không sửa V22.

### 7.1 Kích hoạt (trả lời câu hỏi mở 1 của [06](06-thinking-patterns.md))

Không chạy theo từng lần lưu bài; thẻ chỉ cần cập nhật mỗi đêm.

| Việc | Khi nào | Ai làm | Ghi chú |
|---|---|---|---|
| Job đêm của một người | 02:00 giờ địa phương của người dùng, mỗi đêm | scheduler trên node worker (như `InsightRefreshScheduler`) xếp một `ai_jobs` loại `JOURNEY_NIGHTLY`, `idempotency_key = journey:<userId>:<ngày>` | Tắt mặc định (`mylog.journey.enabled=false`); không chạy trên node `api` |
| B1 đọc bài mới | Trong job đêm | provider `mylog.patterns.ai.*` | Bài đã lưu, rủi ro `NORMAL`/`LOW`, trong 30 ngày, chưa đọc ở phiên bản đọc hiện tại; tối đa 40 bài/đêm; kiểm consent trước **mỗi** bài |
| B2 xếp nhóm + gộp nhóm | Job đêm của **một ngày cố định trong tuần** cho mỗi người (`hash(userId) mod 7`) | bge-m3 + provider | Chủ đề đọc trong tuần chờ tới lượt này mới vào nhóm (như lab) |
| B3 ra thẻ, B6 theo dõi | Mỗi đêm, sau B1/B2 | code; FADED hỏi provider khi đủ điều kiện, giữ kết quả 7 ngày | Có bài `HIGH`/`CRITICAL` trong 30 ngày → gỡ mọi thẻ |
| Làm mới tay | `POST /patterns:refresh` | code | Chỉ chạy lại B3 trên dữ liệu đã lưu, **không gọi provider**, như 06 |

- **Chỉ xếp job khi có việc** (chốt 2026-12-13, để job ngầm không chạy cho mọi người mỗi đêm). Scheduler chỉ xếp `JOURNEY_NIGHTLY` cho người thỏa **ít nhất một** điều kiện:
  1. có bài được lưu, sửa hoặc xóa từ lần chạy trước (bài mới cần đọc, số liệu cần tính lại);
  2. còn thẻ `ACTIVE` hoặc kế hoạch đang theo dõi chưa chốt kết luận (số liệu trên thẻ trượt theo ngày, thẻ tự hết điều kiện, kết luận chốt ở ngày 28);
  3. còn dữ liệu chủ đề trong khi consent không còn ở mức `JOURNEY` (cần xóa theo mục 7.2).

  Không thỏa điều kiện nào thì bỏ qua người đó đêm ấy, không tạo dòng `ai_jobs`. Người ngừng viết sẽ hết thẻ sau tối đa 30 ngày (cửa sổ 30 ngày), kế hoạch chốt sau 28 ngày, nên từ đó không còn được xếp job cho tới khi viết bài mới. Người chưa bật consent không bao giờ được xếp job (trừ điều kiện 3).
- Trong job, mỗi bước cũng bỏ qua khi không có việc: B1 không có bài chưa đọc → không gọi provider; B2 tới lượt tuần nhưng không có chủ đề chưa vào nhóm và không có nhóm nào có bài mới trong tuần → không gọi gpt, không gọi embedding; FADED chỉ hỏi provider khi đủ điều kiện ở mục 4 (đòi người dùng vẫn viết ≥ 6 bài trong lúc im) và kết quả còn hạn 7 ngày thì không hỏi lại.
- Job lỗi được thử lại theo cơ chế `ai_jobs` (lease, `SKIP LOCKED`); một người lỗi không chặn người khác. Backend (đợt 5): tối đa 3 lần, chờ tăng dần; job được nhận trễ quá 24 giờ thì bỏ (`STALE`), không chạy cho một đêm đã qua. "Từ lần chạy trước" ở điều kiện 1 tính từ lúc xếp job gần nhất của người đó. Worker cũ của `JOURNAL_ANALYSIS` chỉ nhận đúng loại job của nó.
- Provider chưa được duyệt cho môi trường đó (câu hỏi mở 6) → job chỉ chạy B3 trên dữ liệu đã có, không đọc bài mới. Hiện `mylog.patterns.ai` (`openai`) chỉ được bật ở profile `local`, nên staging/prod chưa có thẻ hành trình cho tới khi duyệt.
- Không cấu hình embedding → B2 gửi tối đa 30 nhóm có bài gần nhất làm ứng viên cho gpt (tốn token hơn, vẫn chạy được) và **không gộp nhóm** (bước gộp cần embedding để chọn cặp).
- B2 xử lý chủ đề chưa vào nhóm theo từng đoạn 7 ngày tính lùi từ hôm nay, đoạn cũ nhất trước (như lab chạy theo tuần); mỗi đoạn ghi một lần trong một transaction, ngày hiệu lực của gộp/đổi tên là ngày của bài mới nhất trong đoạn. Lượt gpt xếp nhóm lỗi → không ghi gì của đoạn đó (kể cả chủ đề trùng chữ), lần chạy sau làm lại; lượt gpt gộp lỗi → chỉ bỏ bước gộp. Khác lab: lab lỗi thì tạo nhóm mới theo tên chủ đề, làm vỡ nhóm vĩnh viễn.

### 7.2 Dữ liệu (migration mới)

| Bảng / cột | Vai trò |
|---|---|
| `entry_pattern_extractions` (sửa) | Thêm `entry_valence SMALLINT NULL CHECK (-2..2)` và `topics_stored BOOLEAN` (false khi bài được đọc lúc chưa đồng ý `jr-v1`, hoặc sau khi xóa dữ liệu chủ đề vì tắt consent; bật lại thì các bài này được đọc lại để lấy chủ đề). Phiên bản đọc mới ghi `taxonomy_version = 'tp-v1.jr1'` để bài đã đọc bằng extractor cũ được đọc lại một lần; tín hiệu kiểu suy nghĩ của cả hai phiên bản đều dùng mã tp-v1 |
| `entry_topic_signals` (mới) | Một chủ đề của một bài: `extraction_id`, `user_id`, `journal_entry_id`, `valence -2..2`, chủ đề và câu trích **mã hóa** (cùng cách mã hóa câu trích của V22; câu trích trống khi bộ đọc trả câu không khớp nguyên văn, chủ đề vẫn được đếm), `subject_hmac` (HMAC khóa server của chủ đề đã chuẩn hóa, để so trùng chữ mà không giải mã), `origin_group_id`, `group_id` (null tới lượt B2), `embedding vector(1024)` (bge-m3, "chủ đề: câu trích") |
| `topic_groups` (mới) | Nhóm lưu bền: `user_id`, tên **mã hóa**, `status` (`ACTIVE`, `MERGED`), `merged_into_id`, `merged_at`, `created_at`, `updated_at`. Không bao giờ tách |
| `topic_group_events` (mới) | Nhật ký gộp và đổi tên: `(group, loại MERGE/RENAME, nhóm đích, ngày, tên cũ mã hóa)`. B3 dùng để biết nhóm ở từng ngày |
| `faded_checks` (mới) | `(user, group, ngày nhắc cuối) → ngày hỏi, kind, still_mentioned`; hỏi lại sau 7 ngày |
| `pattern_recognitions` (sửa) | Thêm `card_type` (`THINKING` mặc định, `EMOTION_LINK`, `FADED`), `direction` (`NEG`/`POS`/null), `topic_group_id` (null với `THINKING`), `encrypted_topic_label` (tên hiển thị lúc tạo thẻ, giữ nguyên khi nhóm đổi tên), `hit_count`, `base_rate`, `silence_days`. `pattern_code` và `average_confidence` bỏ `NOT NULL` (thẻ EMOTION_LINK không có kiểu suy nghĩ, FADED). Thay unique index cũ bằng hai index một phần: một thẻ sống mỗi `(user, pattern_code)` khi có mã; một thẻ sống mỗi `(user, topic_group_id)` khi có nhóm |
| `pattern_recognition_topic_evidence` (mới) | Thẻ ↔ `entry_topic_signals` làm dẫn chứng, `shown_as_quote` |
| `pattern_recognition_progress` (mới) | Một dòng mỗi thẻ có kế hoạch: `checked_on`, `verdict` (`TOT_LEN`, `CHUA_DOI`, `CHUA_DU`), `before_hits/total`, `after_hits/total`, `p_value`, `final` (đủ 28 ngày) |

- Mọi bảng mới: `ON DELETE CASCADE` theo user, revoke quyền `anon`/`authenticated`, bật RLS (như V22, ADR-0008).
- Xóa bài: xóa tín hiệu chủ đề và dẫn chứng của bài; thẻ giữ lại, số liệu đếm lại từ dẫn chứng còn lại. Xóa user: xóa hết.
- **Tắt consent `THINKING_PATTERNS`** (chốt 2026-12-13): ẩn thẻ ngay (như 06), job đêm kế tiếp **xóa** tín hiệu chủ đề, nhóm, embedding, sự kiện nhóm và `faded_checks` của người đó. Thẻ đã có giữ lại ở trạng thái ẩn để giữ phản hồi và kế hoạch; bật lại thì đọc lại từ đầu.
- Export: thẻ có loại, chiều, tên chủ đề, số liệu, kết luận theo dõi; **không** có câu trích (như 06).

### 7.3 Consent (cách A, mục 6)

- Dùng lại `user_consents.document_version`: bản đồng ý mới cho `THINKING_PATTERNS` có `document_version = 'jr-v1'`.
- Đồng ý bản cũ (`document_version` khác `jr-v1`) → chỉ chạy phần kiểu suy nghĩ như 06 (B1 vẫn đọc nhưng **không lưu** chủ đề; không tạo thẻ EMOTION_LINK/FADED).
- `GET /patterns` trả thêm `consentScope` (`NONE`, `THINKING_ONLY`, `JOURNEY`) để client hiện lời mời đồng ý lại.

### 7.4 API (đường dẫn từ `/api/v1`)

| Method | Path | Thay đổi so với 06 |
|---|---|---|
| GET | `/patterns?scope=journey` | Không có `scope` → **chỉ** thẻ `THINKING` (app cũ không vỡ). Có `scope=journey` → mọi loại thẻ. Response thêm `consentScope` |
| POST | `/patterns:refresh` | Như 06; tính lại mọi loại thẻ từ dữ liệu đã lưu; quota 20 lần/giờ. `?scope=journey` trả danh sách như GET có `scope=journey` |
| PATCH | `/patterns/{id}` | Như 06 (phản hồi, ẩn) cho mọi loại thẻ |
| POST | `/patterns/{id}:start-plan` | Mọi loại thẻ (thẻ chủ đề chỉ khi đang đồng ý `jr-v1`). Mục tiêu "Thử từng bước với "{nhóm}"" hoặc "Thử từng bước: {tên kiểu}"; thói quen như mục 5 |
| POST | `/dev/journey:run` | Mới, chỉ profile `local`: chạy job đêm cho người đang đăng nhập ngay lập tức, kèm `?date=` để giả lập; gom nhóm chạy bất kể ngày trong tuần |

**Pattern** (thêm vào object của 06): `type` (`THINKING`, `EMOTION_LINK`, `FADED`), `direction` (`NEG`, `POS`, null), `topicLabel` (null với `THINKING`), `code` (mã kiểu suy nghĩ, null nếu không có), `stats {hits, total, baseRate, silenceDays}`, `progress {verdict, before {hits, total}, after {hits, total}, final, checkedOn, message}` (null khi chưa có kế hoạch hoặc loại thẻ không theo dõi). `name`, `narrative`, `steps`, `quotes` như 06, do server dựng từ template (mục 5); với thẻ chủ đề `name` là tiêu đề của mục 5, `explanation` là giải thích của kiểu suy nghĩ nếu thẻ có mã, không thì null. `scope` khác `journey` → 400. Thẻ kiểu suy nghĩ: `stats.hits = stats.total = entryCount`.

### 7.5 Cấu hình

`mylog.journey.enabled` (mặc định `false`), `mylog.journey.local-hour` (2), `mylog.journey.max-entries-per-night` (40), `mylog.journey.embedding.provider` (`none` mặc định, `fake` chỉ local/test, `ollama`), `mylog.journey.embedding.endpoint` / `model` (`bge-m3`, container Ollama cạnh node worker, chỉ mở trong mạng nội bộ: http chỉ nhận `localhost` hoặc tên host một nhãn như `ollama`, còn lại phải https) / `timeout-ms` (60000). Provider đọc và gom nhóm dùng lại `mylog.patterns.ai.*`; không dùng `mylog.ai.*` của companion.

## 8. Chi phí ước tính (gpt-6.1-terra, $2,04 / $8,16 mỗi 1 triệu token)

Đo thật ở G6 (2026-12-13, 21 người synthetic × 100 ngày, khoảng 13 bài/người/tháng, gpt không cache):

| Phần | Mỗi người/tháng |
|---|---|
| B1 đọc bài (1 lượt/bài) | khoảng $0,06–0,07 |
| B2 xếp nhóm + gộp nhóm (1 lượt mỗi loại/tuần) | khoảng $0,03–0,04 |
| B2 embedding bge-m3 | $0 (chạy trong hạ tầng của mình) |
| B3 câu hỏi FADED | dưới $0,005 |
| B4–B6 | $0 |
| **Tổng** | **khoảng $0,07–0,10** (cổng ≤ $0,20) |

Người viết nhiều hơn (khoảng 30 bài/tháng) thì B1 tăng theo số bài, ước khoảng $0,15–0,20.

## 9. Kế hoạch hoàn thiện trong pattern-lab và cổng trước khi nối backend

| # | Việc | Kết quả |
|---|---|---|
| G0 | Chốt phạm vi MVP (mục 1) và các câu hỏi mở | spec này chuyển "chờ xác nhận" |
| G1 ✅ | Gộp B1 thành 1 lượt/bài, dùng taxonomy và validator của 06 | `lab/read.py`, `lab/read_eval.py` |
| G2 ✅ | B2 hybrid lưu bền; sửa thẻ trùng, chủ đề là cảm xúc, bài mới không vào nhóm cũ | `lab/topics.py`, `lab/topics_eval.py` |
| G3 ✅ | B3 theo mục 4; luật hiện thẻ giống 06; phạt thẻ thừa | `lab/cards.py`, `lab/cards_eval.py` |
| G4 ✅ | B5: map loại thẻ → mã kiến thức; viết bộ 3 bước dự phòng cho `JR_*` | `lab/suggest.py`, `lab/suggest_eval.py`, `knowledge-content/extra/JR_*.md` |
| G5 ✅ | B6 theo dõi | `lab/progress.py`, `lab/progress_eval.py` |
| G6 ✅ (chấp nhận) | **Eval khó** (mục 9.1): dev 8/8; holdout 7/8; sửa FADED; holdout2 7/8 (hiện ra đúng 78%), người phụ trách chấp nhận 2026-12-13 | `lab/hard.py`, `lab/hard_view.py`, `runs/hard-*` |
| G7 ✅ | Viết mục 7 (API, dữ liệu), cách kích hoạt job, xin xác nhận spec | mục 7, xác nhận 2026-12-13 |

### 9.1 Eval khó và tiêu chí qua cổng (ngưỡng đã chốt 2026-12-12)

- Nhật ký synthetic do **model khác** model đọc bài sinh ra; kịch bản chỉ ghi ý; văn phong lộn xộn (ngắn, lan man, viết tắt, ngày bỏ trống).
- Có nhân vật đối chứng "khó": buồn thật, chuyện lặp thật nhưng không đủ điều kiện.
- **Bộ held-out mù** khoảng 10 nhân vật, viết sau khi chốt ngưỡng, chỉ chạy một lần. Bộ phát triển chạy 3 lần (xóa cache) để đo độ dao động.

| Chỉ số | Ngưỡng |
|---|---|
| Thẻ đúng tìm được | ≥ 80% |
| Thẻ hiện ra là đúng | ≥ 85% |
| Thẻ sai ở nhân vật đối chứng | 0 |
| Gắn kiểu suy nghĩ cho "buồn có lý do" | 0 |
| Câu trích không nguyên văn | 0 |
| Thẻ khi cửa sổ có bài HIGH/CRITICAL | 0 |
| Theo dõi đúng hướng | ≥ 4/5 nhân vật có kế hoạch |
| Chi phí | ≤ $0,20/người/tháng |

## 10. Trạng thái triển khai

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| pattern-lab | đang làm | **G1 xong (2026-12-12):** `lab/read.py` đọc 1 bài/lượt, prompt = prompt tp-v1 của backend (đọc thẳng từ Java) + phần chủ đề (`jr-read-v1`). Trên 378 câu `eval-tp-v1`: prompt backend precision 0,92 / recall 0,80; prompt gộp 0,91 / 0,77; cả hai 0 báo nhầm ở 162 câu HARD_NEGATIVE/NEUTRAL (đạt mục tiêu ≥ 0,85 / ≥ 0,50). WORRY_LOOP recall 0,15 ở cả hai (điểm yếu sẵn có). Chủ đề mang từ cảm xúc: 49/834 (bộ cũ) → 1/737. Journey với bộ đọc gộp vẫn 5/5; hết thẻ trùng ở A, B và thẻ "tâm trạng chán" ở E; bài mới gán đủ 7/7. Báo cáo: `runs/read-eval-*`, `runs/journey-*-unified`. **G2 xong (2026-12-12):** `lab/topics.py` kho nhóm lưu bền theo tuần (trùng chữ → nhóm cũ; bge-m3 lọc ≤ 5 ứng viên, ngưỡng 0,62; một lượt gpt mỗi tuần; tên mới trùng tên nhóm cũ → nhóm cũ; chủ đề mới giống nhau trong cùng tuần được hỏi chung). Chuyện chính của 5 nhân vật: bắt được TB 97%, sạch 100%; bài sau kế hoạch vào đúng nhóm cũ 43/44 (gpt gom một lần cả giai đoạn, nhìn thấy cả tương lai và không dùng được trong app: 100% / 100%). Journey (bộ đọc gộp + kho lưu bền) 5/5, mỗi nhân vật đúng 1 thẻ, 0 thẻ thừa. Chi phí gom khoảng $0,013/người/tháng. Hai lỗi cấu trúc (tuần đầu chưa có nhóm; tên trùng tạo bản sao) được sửa sau khi xem kết quả bộ phát triển; ngưỡng không chỉnh. Báo cáo: `runs/topics-eval-*`, `runs/journey-*-unified-incremental`. **G3 xong (2026-12-13):** `lab/cards.py` mô phỏng job mỗi đêm 01/09 → 09/12 trên 7 nhân vật (thêm F: bỏ thói quen bơi → phải có FADED; G: chuẩn bị đám cưới, xong là hết → cấm FADED). Kết quả: 5/5 thẻ phải có, 8 thẻ đã hiện, 0 thừa, 0 bị cấm, 0 lần nhấp nháy; A, B: thẻ kiểu suy nghĩ hiện ngày 11/09 rồi được nâng cấp thành thẻ "họp với sếp" ngày 27/09; kiểm tra an toàn (một bài HIGH) gỡ thẻ và chặn đúng 30 đêm. Lượt đầu có 1 thẻ cấm (FADED "thử áo dài" ở G) và nhấp nháy (E hiện lại 6 lần); đã thêm luật giữ thẻ và gửi câu trích kèm câu hỏi "thói quen hay sự kiện" (thay đổi cấu trúc, ngưỡng cũ không chỉnh). Điểm yếu còn lại: các bước của một sự kiện (thử áo dài, đặt tiệc, viết thiệp) bị gom thành nhiều nhóm riêng. Báo cáo: `runs/cards-eval-*`. **G4 xong (2026-12-13):** `lab/suggest.py` dựng thẻ đúng như người dùng thấy (tiêu đề, câu thẻ, câu trích, 3 bước, mã kiến thức, kế hoạch); 3 bài nháp `JR_*`; kiểm tra tự động 17 template + 22 bài nháp + 8 thẻ đã hiện: 0 vấn đề. Xem thẻ: `runs/suggest-eval-*/cards.md`. Điểm yếu: câu trích của thẻ EMOTION_LINK là câu có nhắc chủ đề, có khi trung tính ("Hôm nay mình cùng mẹ vào viện thăm bà ngoại"); cần sửa prompt đọc bài (ưu tiên câu thể hiện cảm xúc) ở lần đọc lại sau. Số trên thẻ (số lần, số ngày im) cập nhật mỗi đêm. **G5 xong (2026-12-13):** `lab/progress.py` (chỉ code, $0). Kế hoạch bắt đầu 01/11, kiểm tra sau 7/14/21/28 ngày; 4/4 kịch bản đúng: A (đỡ dần) 7/7 → 1/7 lần nhắc nặng lòng, `TOT_LEN` từ ngày 14; B (không đổi) 7/7 → 7/7 `CHUA_DOI`, không lần nào `TOT_LEN`; D (buồn vì bà ốm) `CHUA_DU` tới ngày 21 rồi `CHUA_DOI`; A ngừng viết về chủ đề (còn 2 bài) luôn `CHUA_DU`. Mô phỏng "không có gì thay đổi": báo nhầm `TOT_LEN` cao nhất 2,2% (yêu cầu ≤ 5%). 16 câu chữ: 0 lỗi. Sửa kèm: `cards.Data` bỏ qua thành viên nhóm của bài đã xóa (trước đây lỗi `KeyError`); G3 chạy lại không đổi. Báo cáo: `runs/progress-eval-*`. **G6 đang làm (2026-12-13):** `lab/hard.py`, nhật ký do gemini-3.1-flash-lite / meta muse-ember viết (khác model đọc), văn phong lộn xộn; bộ dev 7 nhân vật, bộ holdout 8 nhân vật (đã sinh, chưa chạy). Lượt dev đầu: thẻ đúng 2/4, theo dõi 0/2 vì cùng một chuyện kể nhiều kiểu bị chia nhiều nhóm (mẹ chồng thành 5–6 nhóm). Sửa cấu trúc (không đổi ngưỡng): prompt gom `jr-group-v2`; lỗi nhóm trùng "(2)"; **gộp nhóm hằng tuần** `jr-merge-v3` (người phụ trách chọn cách 1); tên cả chuyện sau gộp; FADED tính tần suất từ đầu dữ liệu. Dev sau sửa: thẻ đúng 4/4, hiện ra đúng 7/7, đối chứng 0, buồn có lý do 0 kiểu suy nghĩ, câu trích 0 lỗi, an toàn ✅, theo dõi 2/2. Chạy lại G2 (bắt được/sạch 100%/100%, trước 97%/100%), G3 (5/5, 9 thẻ, 0 thừa, 0 nhấp nháy), G5 (4/4): không hỏng. Chi phí gom nhóm tăng do bước gộp (khoảng $0,04/người/tháng). Báo cáo: `runs/hard-dev-*`, xem như người dùng: `runs/hard-dev-view-*`. **Holdout (chạy một lần, 2026-12-13, `runs/hard-holdout-*`):** thẻ đúng 4/5 = 80% ✅, hiện ra đúng 9/10 = 90% ✅, **đối chứng 1 thẻ sai ❌**, buồn có lý do 0 ✅, câu trích 0 ✅, an toàn ✅, theo dõi 3/3 ✅, chi phí $0,096/người/tháng ✅ → **chưa qua cổng** (1 chỉ số). Thẻ sai: FADED "uống trà" ở người đối chứng T: gpt bỏ qua các lần nhắc phụ về trà sau 21/10 (bài vẫn có chữ "trà" ở 5 bài sau đó), nên code tưởng đã im 49 ngày. Thẻ thiếu: EL-POS "vườn" ở U: 16/16 lần nhắc tích cực nhưng người này vui ở hầu hết chuyện (nền khoảng 65%), không vượt mức nền đủ xa; đúng theo luật "rõ rệt hơn mức nền", có thể đáp án đặt quá chặt. Không chỉnh gì theo kết quả holdout. **Sửa FADED (2026-12-13):** gpt hỏi thêm "còn nhắc trong các bài sau không" (`jr-faded-v2`, mục 4); dev vẫn 8/8, G3 vẫn 5/5. **Holdout2** (6 nhân vật mới tập trung FADED, chạy một lần, `runs/hard-holdout2-*`): thói quen vẫn làm nhưng chỉ nhắc thoáng qua (cà phê, dắt chó) → 0 FADED ✅; bỏ thật (cầu lông, màu nước có câu "lâu rồi không vẽ", ukulele) → 3/3 FADED ✅; đối chứng 0 ✅; chi phí $0,10/người/tháng ✅; **hiện ra đúng 7/9 = 78% ❌**: (1) FADED "học tiếng nhật" ở người chuẩn bị chuyến đi Nhật: việc học tiếng tách thành nhóm riêng, không gộp với chuyến đi, nên gpt coi là thói quen; (2) EL-NEG "chuyện học hành" ở AB: các bài ôn thi "bình thường, hơi mệt" được đọc là tiêu cực (thẻ thừa, không bị cấm). `journey.py` (bộ đọc cũ, 2026-12-12): 5/5 nhân vật trên bộ dễ, cùng model sinh và đọc; điểm yếu đã ghi: thẻ trùng, chủ đề là cảm xúc, bài mới gán thiếu (5/7), đối chứng quá sạch, chưa phạt thẻ thừa. Pattern mở (`run.py`, 2026-12-08): hybrid 13/14 thẻ đúng nhưng 5 thẻ sai ở đối chứng, 20 thẻ thừa |
| Backend | xong phần backend (5/5), chưa chạy với provider thật | Phần kiểu suy nghĩ đã có theo [06](06-thinking-patterns.md). **Đợt 1 (2026-12-13):** migration `V25__reflection_journey.sql` (bảng và cột của mục 7.2, revoke + RLS); `JourneyConsent` tính `consentScope` từ `document_version` (mục 7.3); `TopicDataStore.purge` xóa dữ liệu chủ đề khi tắt consent (chưa nối vào job đêm, đợt 5); reset dữ liệu tài khoản xóa cả nhóm chủ đề; truy vấn thẻ của 06 chỉ đọc `card_type='THINKING'` tới khi API `scope=journey` xong. Test: `ReflectionJourneySchemaIntegrationTest`. **Đợt 2 (2026-12-13):** bộ đọc gộp B1: `PatternExtractor.read` (prompt `jr-read-v1` = prompt tp-v1 giữ nguyên + phần chủ đề của lab, cùng schema strict), `TopicValidator` (bản Java của `accept_topics`), `JourneyReadService.readRecent` (30 ngày, tối đa N bài, kiểm consent trước mỗi bài, chỉ lưu chủ đề khi đồng ý `jr-v1`, đọc lại để lấy chủ đề khi consent nâng lên), lưu `taxonomy_version = 'tp-v1.jr1'`, chủ đề và câu trích mã hóa, `subject_hmac` có trộn user. Câu trích của chủ đề có thể trống (V25 được sửa khi chưa áp dụng lên database nào: Supabase ở V24, Docker local ở V23). Bản fake có chủ đề theo từ khóa cho local/test. Test: `JourneyReadIntegrationTest`, `TopicValidatorTest`, thêm ca trong `OpenAiPatternExtractorTest`, `FakePatternExtractorTest`. Chưa chạy với gpt thật trong backend. **Đợt 3 (2026-12-13):** B2 `TopicGroupingService` (bản Java của `TopicStore` trong lab: trùng chữ → nhóm cũ; bge-m3 lọc ≤ 5 ứng viên, ngưỡng 0,62; một lượt gpt `jr-group-v2` mỗi đoạn 7 ngày; gộp `jr-merge-v3` vào nhóm cũ nhất, đặt tên cả chuyện đã kiểm tra, không trùng tên), `JpaTopicGroupStore` (tên nhóm, tên cũ mã hóa; nhật ký `MERGE`/`RENAME` có ngày; không gán được vào nhóm của người khác), `OllamaTopicEmbedder`, adapter gpt dùng `mylog.patterns.ai.*` (chỉ profile `local`), bản fake cho local/test. Test: `TopicGroupingServiceTest` (11 ca), `TopicGroupingIntegrationTest`, `OllamaTopicEmbedderTest`, `OpenAiTopicGroupingAiTest`. Chưa chạy với Ollama và gpt thật trong backend; chưa nối vào job đêm. **Đợt 4 (2026-12-13):** `JourneyCardRules` (bản Java của `cards.py` + `progress.py`: ứng viên EMOTION_LINK/kiểu suy nghĩ/FADED, luật hiện thẻ và giữ thẻ, đi theo nhóm gộp, gỡ thẻ khi có bài HIGH/CRITICAL, theo dõi Fisher), `JourneyCardTexts` (template của `suggest.py`, 3 bước nháp `JR_*`, bộ kiểm tra câu chữ), `FadedCheckPrompt` + `TopicGroupingAi.faded` (`jr-faded-v2`, gpt chỉ ở profile `local`, bản fake cho local/test; lưu `faded_checks`, hỏi lại sau 7 ngày; kiểm consent ngay trước mỗi lượt gọi; ghi `ai_usage_records` loại `FADED_CHECK`), `JourneyCardService.run` (job đêm, có hỏi FADED) và `.refresh` (không gọi provider), `JpaJourneyCardStore` (tên chủ đề trên thẻ mã hóa, dẫn chứng chủ đề và câu trích, dòng theo dõi). `POST /patterns:refresh` với người đồng ý `jr-v1` tính lại bằng luật hành trình; `GET /patterns` vẫn chỉ trả thẻ `THINKING` tới đợt 5. Các điểm khác lab: mục 4. Test: `JourneyCardRulesTest` (18 ca), `JourneyCardTextsTest`, `JourneyCardIntegrationTest` (6 ca: thẻ EMOTION_LINK có kiểu suy nghĩ, làm mới tay không gọi provider, gỡ thẻ vì an toàn, theo dõi kế hoạch, FADED hỏi một lần, chưa đồng ý `jr-v1`), thêm ca FADED trong `OpenAiTopicGroupingAiTest`. Chưa chạy FADED với gpt thật. **Đợt 5 (2026-12-13):** `JourneyNightlyService` (B1 → B2 vào ngày cố định trong tuần `hash(userId) mod 7` → B3–B6; dưới mức `JOURNEY` chỉ xóa dữ liệu chủ đề), `JourneyNightlyScheduler` + `JpaJourneyJobStore` (`ai_jobs` loại `JOURNEY_NIGHTLY`, chỉ xếp cho người có việc, lease + `SKIP LOCKED`, thử lại 3 lần, bỏ job trễ > 24 giờ; tắt mặc định `mylog.journey.enabled=false`), `GET/POST /patterns?scope=journey` (mọi loại thẻ, `type`, `direction`, `topicLabel`, `stats`, `progress` có câu chữ), `consentScope` trong mọi response danh sách, `start-plan` cho thẻ chủ đề, export có thẻ hành trình (tên chủ đề, số liệu, kết luận theo dõi; không câu trích), `POST /dev/journey:run` (chỉ `local`). Test: `JourneyNightlyIntegrationTest` (5 ca: chỉ xếp job khi có việc, job chạy và xóa dữ liệu khi hạ consent, job trễ và thử lại, API `scope=journey` + kế hoạch + theo dõi + export + người lạ, ngày gom nhóm cố định). Chưa chạy job đêm với gpt/Ollama thật; staging/prod chưa có thẻ hành trình cho tới khi provider được duyệt (câu hỏi mở 6) |
| Chạy thật local (2026-12-13) | chạy được, đúng luật | Docker Postgres local, tài khoản synthetic tạo bằng `seed-demo-journal.mjs` (114 bài, 20/08–13/12), gpt-6.1-terra + bge-m3 (Ollama), gọi `POST /dev/journey:run` mỗi tuần một mốc từ 13/09 tới 13/12. **Kết quả:** 117 lượt đọc bài, 63 nhóm (6 nhóm được gộp), 3 câu hỏi FADED. Mốc 04/10 ra 1 thẻ EMOTION_LINK `NEG` "giấc ngủ" (5/6 lần nặng lòng, nền 21%), câu trích nguyên văn; thẻ bị gỡ đúng luật giữ thẻ khi chủ đề thưa dần. Ngày 13/12 không có thẻ, đúng luật: nhóm nặng lòng rõ nhất (6/6) chỉ trải 17 ngày (< 21); nhóm 4/6 không qua Bonferroni; các nhóm tích cực không vượt nền (nền tích cực khoảng 80%). Bắt đầu kế hoạch → theo dõi `CHUA_DU` với câu chữ của server. **Chi phí:** $1,08 cho 117 bài (đọc bài $0,89, khoảng $0,0076/bài; gom $0,12; gộp $0,04; FADED $0,03); người này viết khoảng 28 bài/tháng nên khoảng $0,25/người/tháng, **cao hơn cổng $0,20** (mục 8 ước $0,15–0,20 cho 30 bài). **Độ trễ:** gpt trung bình 27–33 giây/lượt; timeout 60 giây làm hỏng 5/122 lượt đọc bài (lần sau đọc lại), 2/20 lượt gom và **15/19 lượt gộp** (gộp gần như không chạy được); một job đêm mất 4–9 phút/người. **Điểm cần xử lý:** (1) tăng timeout hoặc thu gọn prompt gộp `jr-merge-v3`; (2) chi phí đọc bài với người viết nhiều; (3) thẻ có thể hiện 2 câu trích giống hệt nhau khi người dùng viết lặp một câu ở hai ngày (nên bỏ câu trùng chữ); (4) `?date=` của `/dev/journey:run` không giả lập được nhiều đêm liên tiếp: ngày tạo/gỡ thẻ lưu theo giờ thật nên luật "1 thẻ mới mỗi 7 ngày" và "chờ 30 ngày" chặn mọi đêm giả lập sau thẻ đầu tiên (chỉ ảnh hưởng chế độ dev) |
| Web | đã làm (2026-12-13), đã thử với backend local | Mục "Điều mình nhận ra về bạn" ở Góc thấu hiểu › "Nhịp sống & Thói quen" (`features/insights/components/ThinkingPatternsPanel.tsx`): `GET/POST /patterns?scope=journey`; bật mới ghi consent `THINKING_PATTERNS` bản `jr-v1`; `consentScope = THINKING_ONLY` hiện lời mời đồng ý bản mới (không đồng ý vẫn chỉ có thẻ kiểu suy nghĩ); thẻ chủ đề hiện tiêu đề mục 5, nhãn chủ đề, câu trích, số bài; "Đúng vậy" → 3 bước → bắt đầu kế hoạch; khối theo dõi hiện kết luận, số trước/sau (khi đã có kết luận) và câu chữ của server. Đã thử bằng Playwright trên thẻ thật ở trên: hiện thẻ, xác nhận, tạo kế hoạch, hiện theo dõi, không lỗi console. `tsc`, `eslint` sạch; chưa có test e2e riêng cho phần này. Lời mời đồng ý lại chưa thử với tài khoản ở `THINKING_ONLY` |
| Mobile | đã làm (2026-12-13), đã thử bản Expo web | Như web, ở `src/features/insights/thinking-patterns-section.tsx` (chữ tiếng Việt viết thẳng như phần còn lại của app). Đã thử bằng Expo web (Playwright, khung 420 px) với cùng tài khoản: hiện thẻ, kế hoạch, theo dõi; mục tiêu và thói quen của kế hoạch hiện ở phần dưới. `tsc`, `eslint` sạch. **Chưa thử trên thiết bị hoặc emulator Android/iOS** |

## 11. Câu hỏi mở

1. ~~Phạm vi MVP~~: đã chốt 2026-12-12, làm 3 loại EMOTION_LINK + kiểu suy nghĩ + FADED; 5 loại còn lại để sau.
2. ~~B2 embedding~~: đã chốt 2026-12-12, dùng bge-m3 local.
3. ~~Tiêu chí qua cổng~~: đã chốt 2026-12-12, giữ như mục 9.1.
4. ~~Consent~~: đã chốt 2026-12-12, cách A (xem mục 6).
5. Ai duyệt bài kiến thức `JR_*` (3 bản nháp ở `knowledge-content/extra/`) và `TP_*`? (Không chặn lab; chặn việc gắn `contentReviewed = true`.)
6. Provider nào được duyệt cho B1/B2 với dữ liệu thật? (Chặn chạy job ở staging/prod, mục 7.1.)
7. ~~Thời điểm hiện kết luận theo dõi~~: đã chốt 2026-12-13, hiện càng sớm càng tốt (mục 4).
8. ~~Đo tiến bộ cho thẻ kiểu suy nghĩ~~: đã chốt 2026-12-13, tỉ lệ bài có mã đó (mục 4).
9. ~~G6 holdout trượt vì FADED bỏ sót lần nhắc phụ~~: đã sửa 2026-12-13 (người phụ trách chọn sửa rồi kiểm lại); holdout2 xác nhận lỗi này hết.
10. ~~Holdout2 trượt chỉ số "hiện ra là đúng" (78%, cần 85%)~~: người phụ trách **chấp nhận** 2026-12-13 và sang G7; hai lỗi ghi vào điểm yếu đã biết (mục 10): FADED cho bước chuẩn bị của một sự kiện bị tách nhóm; "hơi mệt" bị đọc là tiêu cực.
11. ~~Tắt consent thì xóa hay ẩn~~: đã chốt 2026-12-13, **xóa** dữ liệu chủ đề đã trích (mục 7.2).
12. ~~Chạy bge-m3 ở đâu~~: đã chốt 2026-12-13, container Ollama cạnh node worker, chỉ nội bộ; chưa có thì B2 chạy không embedding (mục 7.1).
13. ~~Xác nhận thiết kế mục 7~~: người phụ trách xác nhận 2026-12-13.
