# pattern-lab

Công cụ thử nghiệm và chấm điểm (eval + trace) cho tính năng **"Điều mình nhận ra về bạn"**: phát hiện pattern trong nhật ký
(chuyện nổi lên gần đây, điều người viết hay quý/coi trọng). Đây là **phòng thí nghiệm**, không phải code chạy thật. Tính năng chưa
có spec và chưa được triển khai ở backend.

Chỉ dùng **dữ liệu synthetic**: nhật ký do LLM viết theo kịch bản trong `cases/`. Không đưa dữ liệu người dùng thật vào đây.

## Chạy

```bash
cd pattern-lab
pip install -r requirements.txt
PYTHONIOENCODING=utf-8 python -m lab.run                    # 10 nhân vật × 3 cách gom nhóm
PYTHONIOENCODING=utf-8 python -m lab.run --cases minh an    # vài nhân vật
PYTHONIOENCODING=utf-8 python -m lab.run --methods combined --no-phrase
```

Cấu hình lấy từ `backend/.env` (`MYLOG_AI_*` cho chat, `MYLOG_RAG_EMBEDDING_*` cho embedding). Không in key.
Mọi lượt gọi được cache trong `data/` (gitignore), nên chạy lại chỉ tốn tiền cho phần prompt/ngưỡng vừa đổi.
Kết quả ghi vào `runs/<thời điểm>/`: `report.md` (bảng so sánh), `traces/<cách>/<nhân vật>.md` (từng bước), `results.json`.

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

- Dữ liệu nhỏ (10 nhân vật, 90 ngày), do LLM viết nên "sạch" hơn nhật ký thật. Ngưỡng đã chỉnh sau khi xem dữ liệu prototype.
- Kết quả LLM không cố định; cache giữ kết quả lần đầu. Muốn đo độ dao động thì xóa cache và chạy nhiều lần.
- Chưa được duyệt để xử lý dữ liệu người dùng thật (cần consent riêng và duyệt provider).
