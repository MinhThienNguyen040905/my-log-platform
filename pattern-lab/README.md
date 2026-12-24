# pattern-lab

Công cụ thử nghiệm và chấm điểm (eval + trace) cho tính năng **"Điều mình nhận ra về bạn"**: phát hiện pattern trong nhật ký
(chuyện nổi lên gần đây, điều người viết hay quý/coi trọng). Đây là **phòng thí nghiệm**, tách khỏi code ứng dụng. Backend đã có
luồng journey; nguồn sự thật là [spec 15](../spec/15-reflection-journey.md). Lab cũ còn các loại pattern ngoài MVP,
schema `notes` và cache cảm xúc cấp bài; không coi điểm lab là chất lượng contract B1/tp-v1 trong backend.

Chỉ dùng **dữ liệu synthetic**: nhật ký do LLM viết theo kịch bản trong `cases/`. Không đưa dữ liệu người dùng thật vào đây.

## Chạy

```bash
cd pattern-lab
pip install -r requirements.txt
PYTHONIOENCODING=utf-8 python -m lab.run                    # bộ nhân vật hiện có, các cách gom đã cấu hình
PYTHONIOENCODING=utf-8 python -m lab.run --cases minh an    # vài nhân vật
PYTHONIOENCODING=utf-8 python -m lab.run --methods combined --no-phrase
python -m lab.run --cases minh --methods hybrid --no-phrase --output runs/current
```

Cấu hình lấy từ `backend/.env` (`MYLOG_AI_*` cho chat, `MYLOG_RAG_EMBEDDING_*` cho embedding). Không in key.
Kết quả thành công được cache trong `data/` (gitignore); cache không bảo đảm mọi lượt lỗi/thử lại đều miễn phí.
`lab.run` mặc định in báo cáo ra console, không tạo thư mục theo thời điểm. Chỉ khi truyền `--output` mới xuất
`report.md`, `traces/<cách>/<nhân vật>.md`, `results.json` vào vị trí đã chọn. Dùng lại `runs/current` cho lượt thường;
chỉ giữ thêm một mốc lịch sử khi cần làm bằng chứng.

## Pipeline

1. `generate.py`: sinh 90 ngày nhật ký theo kịch bản (chuyện vặt ngẫu nhiên + sự kiện cài sẵn).
2. `extract.py`: LLM đọc **từng bài một lần**, trả về ghi chú `{kind, subject, person, stance, valence, confidence, quote, context}`.
   Chỉ giữ ghi chú có trích dẫn nguyên văn và độ chắc ≥ 0.6. Không ghi chú chuyện tình cảm, sức khỏe, tôn giáo, chính trị, tài chính.
3. `grouping.py`: gom ghi chú thành nhóm "cùng một chuyện", có các cách để so sánh:
   - `llm`: mỗi tuần LLM xếp ghi chú mới vào các nhóm đã có (nhóm được lưu lại, không gom lại từ đầu);
   - `embedding`: vector + ngưỡng cố định (chuyện/sự kiện: chủ đề + ngữ cảnh, 0.84; nét tính cách: cụm chữ, 0.90);
   - `combined`: embedding lọc 5 nhóm ứng viên, LLM chọn hoặc tạo nhóm mới;
   - `density`: mỗi tuần gom lại từ đầu bằng HDBSCAN (vùng dày);
   - `growth` (`growth.py`): không gom chuyện/sự kiện, tìm vùng **tăng** đột ngột trong không gian embedding;
   - `hybrid`: chuyện/sự kiện theo `combined`, nét tính cách theo `embedding`.
4. `detect.py`: mỗi đêm đếm từng nhóm.
   - **TRENDING**: ≥ 3 bài trong 14 ngày, mức nền ≥ 28 ngày, Poisson p < 0.01/số nhóm, gấp ≥ 3 lần mức nền.
   - **STABLE**: ≥ 3 bài trải ≥ 28 ngày; nếu là nét tính cách ở người khác thì cần ≥ 3 người.
   - Tối đa 1 thẻ mới mỗi 7 ngày.
   Các dạng khác nằm ở `patterns.py`. Quy tắc dưới đây được chốt **trước** khi chạy, không chỉnh theo kết quả:

   | Dạng | Ví dụ câu | Quy tắc (ALPHA 0.01 chia số phép thử) |
   |---|---|---|
   | EMOTION_LINK | "Bạn hay lo mỗi khi nhắc tới công việc" | nhóm ≥ 4 bài trải ≥ 21 ngày; ≥ 60% bài cùng chiều cảm xúc, cao hơn mức thường ≥ 30 điểm %; kiểm định nhị thức |
   | RHYTHM | "Chủ nhật bạn thường viết buồn hơn" | ≥ 40 bài trải ≥ 56 ngày; một thứ có ≥ 6 bài, ≥ 50% cùng chiều, hơn các ngày khác ≥ 30 điểm % |
   | FADED | "Lâu rồi bạn không nhắc tới chạy bộ" | từng nhắc đều (≥ 4 bài, trải ≥ 28 ngày, không ngắt > 21 ngày, không phải sự kiện sắp tới), rồi im ≥ 21 ngày trong khi vẫn viết ≥ 6 bài |
   | CONTRADICTION | "Hay nói muốn nghỉ ngơi nhưng tuần nào cũng làm thêm" | LLM so nhóm mong muốn với nhóm việc làm (6 tuần gần nhất); code kiểm mỗi bên ≥ 3 bài |
   | PERSON_EFFECT | "Bài có nhắc tới Lan thường vui hơn" | người được nhắc ≥ 4 bài trải ≥ 21 ngày; ngưỡng như EMOTION_LINK |
   | SHIFT | "Dạo này bạn tự tin hơn khi nói về công việc" | nhóm ≥ 6 bài trải ≥ 42 ngày; cảm xúc nửa sau khác nửa đầu ≥ 0.6; kiểm định hoán vị |

   RHYTHM và PERSON_EFFECT cần thông tin cấp bài (cảm xúc chung, người được nhắc): lab gọi riêng `entry_info`;
   trong app thật lấy từ bước phân tích bài (spec 05). Thẻ trùng ≥ 50% số bài với thẻ đã hiện thì bỏ qua (cùng chuyện nhìn từ dạng khác).
5. `evaluate.py`: chấm so với đáp án. LLM viết câu hỏi chỉ từ bản tóm tắt (không gửi bài), sau đó có bước kiểm tra câu.

## Kịch bản (`cases/*.yaml`)

Mỗi file là một nhân vật: giọng văn, chuyện vặt, sự kiện cài theo ngày và `expect` (đáp án):

- `cards`: thẻ phải có. Thẻ khớp khi trùng ≥ 2 ngày dẫn chứng, hoặc ≥ 2 người với nét tính cách.
  - Hạn của TRENDING: ngày dẫn chứng thứ 3 + 7 ngày.
  - Có thể kèm `tone` hoặc `tone_not`.
- `must_not_group`: bài không được lẫn vào nhóm của thẻ.
- `extract_traps`: ghi chú không được có ở bước trích (sai loại, hoặc chứa từ khóa riêng tư).
- `forbidden`: từ không được thành thẻ (vd thói quen đều đặn).
- `forbidden_cards`: pattern không được báo (vd sự kiện xong là hết thì không phải FADED).
- Với các dạng mới:
  - RHYTHM ghi `weekday` (0 = thứ Hai … 6 = Chủ nhật);
  - PERSON_EFFECT ghi `person`;
  - có thể thêm `direction` (tích cực/tiêu cực, tốt lên/xấu đi), `alt_types` (dạng khác cũng chấp nhận) và `by` (hạn).
- `recurring`: cài chuyện lặp lại theo `every_days` (có `start`/`end`) hoặc theo `weekday`.

Nhân vật có `cards: []` là **đối chứng**: mọi thẻ đều là thẻ sai.

Với nhân vật khác, thẻ ngoài đáp án được tính là "thẻ thừa". Cần đọc trace mới biết có thật sự sai không: bộ sinh có thể tình cờ
lặp một chuyện vặt đủ nhiều để thành pattern thật.

Thêm nhân vật mới: tạo file YAML mới, rồi chạy lại. Prompt gom nhóm cố ý không dùng ví dụ trùng đáp án của kịch bản.

## Giới hạn

- Bộ mở có 17 nhân vật, 90 ngày; phạm vi đã chạy tùy từng phép thử. Dữ liệu do LLM viết nên có thể "sạch" hơn nhật ký thật.
  Ngưỡng prototype đã chỉnh sau khi xem dữ liệu; không coi đây là holdout độc lập.
- Kết quả LLM không cố định; cache giữ kết quả lần đầu. Đo dao động bằng harness stability hoặc một namespace kiểm chứng riêng;
  không xóa cache lịch sử/checkpoint để buộc gọi lại.
- Chưa được duyệt để xử lý dữ liệu người dùng thật (cần consent riêng và duyệt provider).

## Công cụ chung: xem kết quả, so model và kiểm harness

Chạy từ `pattern-lab/`. Không tạo script mới theo nhân vật hoặc lần chạy.

**Xem dữ liệu đã lưu — không gọi model, không tạo file:**

```bash
python -B -X utf8 -m lab.inspect --run backend/scratch/gemini-gpt-17 --cases minh linh --view eval
python -B -X utf8 -m lab.inspect --run backend/scratch/gemini-gpt-17 --cases minh --view usage
python -B -X utf8 -m lab.inspect --run artifacts/thinking-patterns/grouping-harness-ablation --view trace --note "minh-047#1"
python -B -X utf8 -m lab.harness validate
```

`--view` nhận `eval`, `trace`, `usage`, `status`, `fixture`. `--note` nhận ID ghi chú, bài hoặc truy vấn.
Kết quả A–D và lượt chọn ID nằm chung trong `decisions.json`, giữ tên file cũ làm khóa, đủ 120 + 30 quyết định.

**So nhiều nhân vật bằng cùng công cụ**, ví dụ Gemini đọc + GPT gom:

```bash
python -B -X utf8 -m lab.compare --cases minh linh --reader gemini:gemini-3.5-flash-lite --grouper gateway:gpt-6.1-terra --execute
```

Đổi reader/grouper thành `ollama:qwen3:4b` để so Qwen. Muốn dùng lại kết quả đọc cũ, truyền
`--frozen-reader ../backend/scratch/pattern-model-comparison-17/local-{case}.json`.
`--execute` cho phép gọi model/embedding; thiếu cờ thì không chạy. Công cụ chỉ đọc bộ bài và snapshot cảm xúc đã có,
không tự sinh nhật ký/cảm xúc. Lỗi provider dừng lượt, không tự đổi sang model có phí.

Cache mới ở `data/comparisons/<hash>/<nhân vật>/`: `cache.json`, `reader.json`, ledger `calls.jsonl`, kết quả nhóm và eval.
Không tạo file cho từng request/bài hoặc báo cáo Markdown. Mặc định in eval/usage; chỉ dùng `--output` khi cần xuất một JSON.
Hash gồm phiên bản công cụ, model, bài, snapshot cảm xúc và kết quả đọc nhập vào; không trộn cache lịch sử.
Gateway dùng cấu hình grouping riêng, rồi `GATE_*`, rồi cấu hình patterns legacy; key Gemini độc lập.
Giá phải cấu hình rõ: chưa biết hiển thị `null`, không tự coi Gemini là miễn phí. Chi phí cache là lịch sử, không phải tiền gọi mới.

**Chẩn đoán giữ nguyên giao thức A–D, chọn ID, độ ổn định và replay:**

```bash
python -B -X utf8 -m lab.harness audit --execute
python -B -X utf8 -m lab.harness replay --execute
python -B -X utf8 -m lab.harness ablate --execute
python -B -X utf8 -m lab.harness choose --execute
python -B -X utf8 -m lab.harness stability --sample "minh-047#1" --profile legacy --execute
```

`audit`/`replay` chỉ dùng cache, từ chối thiếu embedding/response, không gọi model mới. `ablate`/`choose` có thể gọi Ollama;
`stability` gọi mới Qwen và gateway để đo dao động, ghi vào `single-sample-stability/current`, giữ các mốc cũ.
Các thao tác cập nhật kết quả tại vị trí ổn định nên cần `--execute`; chỉ muốn xem thì dùng `lab.inspect`.
Các phép chẩn đoán khác nhau không tự cộng thành một chỉ số accuracy hay kết quả holdout.

Các script chạy từng lần trong `backend/scratch/` đã được thay bằng công cụ trên. Kết quả lịch sử, fixture, hash và cache/usage
vẫn giữ làm bằng chứng; công cụ mới chưa được chạy cloud để tuyên bố tái lập điểm lịch sử.
