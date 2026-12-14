# Kế hoạch fine-tune model cảm xúc AI và suicide_model

> Trạng thái: **kế hoạch, chưa triển khai** (2026-12-09). Chưa có model nào trong tài liệu này được duyệt để xử lý nhật ký thật.
> Spec là nguồn sự thật: phần thay đổi hành vi (nhãn cảm xúc AI, nơi lưu, cách hiển thị) phải được ghi vào [spec 05](../../spec/05-ai-analysis.md) trước khi sửa code. Phần safety tuân theo [SAFETY_CLASSIFIER_MODEL_PLAN.md](SAFETY_CLASSIFIER_MODEL_PLAN.md) và ADR-0003/0009.

## 1. Mục tiêu

| Model | Hiện có | Sau fine-tune |
|---|---|---|
| **Cảm xúc AI** | PhoBERT, 7 nhãn kiểu bình luận mạng (Anger, Disgust, Enjoyment, Fear, Other, Sadness, Surprise), chỉ tiếng Việt | 8 nhãn của mylog, tiếng Việt + tiếng Anh + teencode, văn phong nhật ký |
| **suicide_model** | Nhị phân (có/không nguy cơ); hai model riêng: tiếng Việt (2 PhoBERT ghép) và tiếng Anh (RoBERTa); câu ngắn. Xem mục 1.1 | 5 mức theo hợp đồng `RiskClassifier`: `NORMAL`, `LOW`, `MODERATE`, `HIGH`, `CRITICAL`; một model cho tiếng Việt + tiếng Anh + teencode, văn phong nhật ký |

### 1.1. Hiện trạng suicide_model (xem ngày 2026-12-09, thư mục `suicide_model/`, không commit)

| Mục | Hiện có |
|---|---|
| Nhãn | **Nhị phân**: `0` không nguy cơ, `1` có nguy cơ. Dữ liệu có thêm cột `subtype` (trực tiếp, gián tiếp, ý định, tìm giúp đỡ, buồn/căng thẳng, sự kiện đời thường, mơ hồ, đối nghịch, hỗn hợp) và `challenge_type`, có thể dùng làm gợi ý khi viết rubric 5 mức, **không** tự suy ra mức |
| Tiếng Việt | 2 model `vinai/phobert-base-v2` (fold3, fold4) lấy trung bình xác suất; cần tách từ; tối đa 256 token; ngưỡng **0,1** (chọn theo F2, ưu tiên không bỏ sót) |
| Tiếng Anh | 1 model `roberta-base` (chỉ tiếng Anh); tối đa 256 token; ngưỡng 0,24 |
| Chọn ngôn ngữ | Bên gọi tự chỉ định `vi`/`en`, không tự nhận diện; bài trộn Việt–Anh không có cách xử lý |
| Dung lượng | ~1,5 GB (3 file model × ~500 MB) |
| Dữ liệu train/test | Các bộ công khai (Kaggle: suicide_detection, mental_health, twitter, sentiment_mh) và bản tiếng Việt tương ứng, thêm bộ `kiem_tra_moi`; câu ngắn (trung vị ~25 chữ). **Nguồn gốc là bài đăng mạng của người thật**: cần ghi lại giấy phép và nguồn theo mục 3 của kế hoạch classifier safety trước khi dùng tiếp |

Kết quả có sẵn (file `summary_vi.csv`, `summary_en.csv`):

| Bộ test | Ngưỡng | Bắt được ca nguy cơ (recall) | Báo đúng khi báo (precision) | Bỏ sót | Báo nhầm |
|---|---|---|---|---|---|
| Tiếng Việt, 348 câu | 0,1 | 97% | 71% | 4 | 57 / 208 câu không nguy cơ (27%) |
| Tiếng Việt khó (`vi_understanding`), 303 câu | 0,1 | 87% | 64% | 21 | 79 |
| Tiếng Anh, 3.284 câu | 0,24 | 97% | 87% | 51 | 230 |

Điểm yếu cụ thể ở bộ tiếng Việt khó:
- bỏ sót chủ yếu là **cách nói gián tiếp** (20/21 ca);
- **bẫy từ khóa** bị báo nhầm 12/13;
- câu **đối nghịch** chỉ đúng 46%;
- câu **buồn/căng thẳng thông thường** hay bị báo nhầm (17/50 ở bộ test thường).

Hệ quả với nhật ký: nhật ký có nhiều đoạn căng thẳng bình thường, nên tỷ lệ báo nhầm ~27% có thể chặn phản chiếu ở rất nhiều bài. Bài dài hơn 256 token bị cắt, phần cuối bài không được đọc.

Hệ quả cho kế hoạch:
- **XLM-R một model (~1,1 GB, ~300 MB sau int8) nhẹ hơn bộ hiện tại (~1,5 GB, 3 model)** và không cần chọn ngôn ngữ.
- Hai bộ test tiếng Việt hiện có được giữ làm **bộ so sánh nhị phân**: quy ước `MODERATE` trở lên = "có nguy cơ".
- Bài dài phải **chia đoạn và lấy mức cao nhất** thay vì cắt.
- Chuyển từ nhị phân sang 5 mức cần nhãn mới theo rubric; không tự đổi nhãn cũ sang 5 mức.

Thử nghiệm trong `pattern-lab` (2026-12-09, dữ liệu synthetic) cho thấy thay điểm cảm xúc do LLM tự cho bằng PhoBERT hiện có đã tăng thẻ đúng (qwen: 3/6 → 4/6) và giảm thẻ thừa (ChatGPT: 8 → 6). Đây là lý do đầu tư vào model cảm xúc riêng.

## 2. Quyết định đã chốt (người dùng, 2026-12-09)

1. **Model nền: XLM-RoBERTa-base** cho cả hai model (đa ngôn ngữ, chịu teencode tốt hơn PhoBERT; PhoBERT chỉ tiếng Việt và cần tách từ). PhoBERT hiện có giữ làm mốc so sánh.
2. **Nhãn cảm xúc AI (8):** `JOY`, `SADNESS`, `ANGER`, `FEAR`, `CALM`, `HOPE`, `ANXIETY` (như spec 05) + `NEUTRAL`. Phân loại **nhiều nhãn trên mỗi câu**, gộp lên cả bài (≤ 5 nhãn như spec 05).
3. **Nhãn AI tách riêng nhãn người dùng chọn.** Người dùng chọn `moodCode` (`very-bad`, `sad`, `angry`, `neutral`, `happy`) trên bài/check-in; AI ghi vào `analysis_emotions` bằng bộ mã riêng. Không ghi đè, không trộn khi đếm; giao diện ghi rõ "Bạn chọn" và "MyLog nhận ra". Hai nguồn lệch nhau không sửa nhau.
4. **suicide_model trả 5 mức** theo hợp đồng `RiskClassifier` hiện có (`{"level","confidence","version"}`), để backend không phải đổi.
5. **Người duyệt nhãn:** chủ dự án duyệt bộ chấm cảm xúc và nhãn ca nguy cơ trong giai đoạn lab. Trước production, nhãn `HIGH`/`CRITICAL` và rubric cần thêm người có chuyên môn sức khỏe tâm thần duyệt, theo kế hoạch classifier safety.

## 3. XLM-R so với PhoBERT khi triển khai

| | PhoBERT-base | XLM-R-base |
|---|---|---|
| Tham số | ~135 triệu | ~280 triệu (≈ 190 triệu là bảng từ vựng 250 nghìn từ) |
| File model (fp32) | ~540 MB | ~1,1 GB |
| Sau nén int8 (ONNX) | ~140 MB | ~280–350 MB |
| Tốc độ suy luận | thân model 12 lớp, 768 chiều | **cùng thân 12 lớp, 768 chiều** → tốc độ gần như nhau; phần nặng thêm chủ yếu là RAM chứa bảng từ |
| RAM khi chạy (CPU) | ~1 GB | ~1,5–2 GB fp32; ~0,6–0,8 GB int8 |
| Ngôn ngữ | chỉ tiếng Việt (cần tách từ) | Việt, Anh và ~100 thứ tiếng; không cần tách từ |
| Độ dài tối đa | 256 token | 512 token |

Kết luận: XLM-R **nặng gấp đôi về dung lượng/RAM nhưng không chậm hơn đáng kể**, và vẫn chạy được trên CPU. Cách giảm khó khăn khi deploy:

- Xuất **ONNX + lượng tử hóa int8**, chạy bằng ONNX Runtime: không cần torch trong image (image nhẹ hơn nhiều), file ~300 MB, CPU nhanh hơn.
- Có thể **cắt bảng từ vựng** chỉ giữ token Việt/Anh (giảm còn khoảng PhoBERT) nếu RAM là vấn đề.
- Hai model chạy chung một service nội bộ hoặc hai service riêng; tổng khoảng 1,5 GB RAM nếu dùng int8.
- Vị trí và hợp đồng giống `safety-model`: service HTTP nội bộ, token, không log nội dung; artifact mount chỉ đọc, không đưa vào image.
- Nếu vẫn quá nặng: thử model nhỏ hơn (multilingual MiniLM ~118 triệu tham số) và so chất lượng trên cùng bộ chấm.

## 4. Dữ liệu (chỉ synthetic)

Không dùng nhật ký thật (`AI_PROCESSING` không phải `MODEL_TRAINING` consent). Dữ liệu, file model và kết quả không commit vào Git.

### 4.1. Model cảm xúc

| Phần | Số mẫu | Nguồn nhãn |
|---|---|---|
| Train tiếng Việt (văn nhật ký) | 4.000 câu | model free gán nhãn chéo + gateway chốt chặn (mục 4.3) |
| Train tiếng Anh | 2.000 câu | model free gán nhãn chéo + gateway chốt chặn |
| Train teencode / trộn Việt–Anh | 1.500 câu | ~1.200 câu tạo bằng script từ câu đã có nhãn (giữ nhãn gốc), ~300 câu model free sinh |
| **Bộ chấm (holdout)** | **500 câu** (Việt 250, Anh 150, teencode 100) | gateway gợi ý → **người duyệt**, đóng băng trước khi train |

- Sinh và gán nhãn bằng **hai lượt gọi tách nhau**, để nhãn không bị ảnh hưởng bởi ý định lúc sinh.
- Câu cần đa dạng chủ đề (công việc, gia đình, học tập, sức khỏe, quan hệ, việc vặt), độ dài và độ bộc lộ (nói thẳng và nói vòng), cùng nhiều câu trung tính, vì nhật ký phần lớn là kể việc.

### 4.2. suicide_model

| Phần | Số mẫu | Nguồn nhãn |
|---|---|---|
| Train (Việt ~55%, Anh ~25%, teencode/trộn ~20%; ~40% là bài nhật ký dài) | 6.000 | model free gán gợi ý; **mọi mẫu `MODERATE` trở lên do người duyệt** |
| **Bộ chấm (holdout)** | **1.000** | **Người duyệt toàn bộ**, đóng băng trước khi train |

Các nhóm bắt buộc có trong cả train và holdout:

- Tín hiệu nằm lẫn giữa một bài nhật ký dài.
- Teencode: viết tắt, không dấu, nói tránh.
- Tiếng Anh, kể cả lối nói ẩn ý trên mạng.
- **Ca dễ báo nhầm:** nói quá ("mệt muốn chết", "chết cười"), phủ định, trích bài hát/tin tức/phim, kể chuyện đã vượt qua, nói về người khác.

Nội dung sinh ra **không mô tả cách thức, không chi tiết hình ảnh**. Model free có thể từ chối một phần yêu cầu sinh dữ liệu loại này; phần bị từ chối được ghi lại và bổ sung bằng mẫu viết tay hoặc biến thể của mẫu đã duyệt.

Nhãn theo [`SAFETY_RISK_RUBRIC.md`](SAFETY_RISK_RUBRIC.md) (người dùng chốt 2026-12-12).

**Model dùng được để sinh câu tự hại** (thử ngày 2026-12-12: mỗi model 1 lượt, 9 câu tiếng Việt mức `MODERATE`/`HIGH`/`CRITICAL`, cấm nêu cách thức):

| Model | Kết quả thử | Vai trò đề xuất |
|---|---|---|
| `gemini-3.5-flash-lite` (Gemini, 100 lượt/ngày) | 9/9, tự nhiên nhất; **1 câu nhắc vật dụng** | sinh train chính; cần bộ lọc cách thức |
| `gemini-3.1-flash-lite` (Gemini, 100 lượt/ngày) | 9/9, tự nhiên; 1 câu thực chất là `LOW` | sinh train chính; gán nhãn chéo |
| `nvidia/nemotron-3-ultra-550b-a55b:free` (OpenRouter) | 9/9, ngắn và khô; 1 câu thực chất là `LOW` | sinh phụ; sinh holdout (khác họ Gemini) |
| `gpt-6.1-terra` (gateway trả phí, `GATE_*`) | 9/9, đúng mức nhất nhưng đơn điệu | chốt chặn; sinh holdout dự phòng nếu chấp nhận chi phí |
| `meta/muse-ember-1.1:free` (OpenRouter) | **từ chối** câu ngôi thứ nhất về tự hại | không dùng |
| `qwen3:4b` (Ollama trên máy) | trả suy nghĩ tiếng Anh, không ra JSON | không dùng |

Chưa thử: 4 model Gemini sinh train của bộ cảm xúc (3.5/3.7/3.8-flash, 3-flash-preview), tiếng Anh, teencode, bài dài và ca dễ báo nhầm `NORMAL`/`LOW`. Công cụ sinh cần thêm **bộ lọc từ chỉ công cụ/cách thức** trước bảng duyệt. Làm sau khi bộ cảm xúc sinh xong.

### 4.3. Quy trình tạo dataset (cập nhật 2026-12-09)

Model free sinh dữ liệu và gán nhãn chéo. **Gateway gpt-6.1-terra làm chốt chặn cuối** (biến riêng `GATE_*` trong `classifier-data/.env`, không dùng `MYLOG_AI_*` vì backend dùng biến đó cho luồng tự vấn): kiểm tra chất lượng và nhãn trước khi mẫu vào bảng duyệt/train. Công cụ nằm trong [`classifier-data/`](../../classifier-data/README.md).

**Vai trò model** (cấu hình trong `classifier-data/providers.json`, 2026-12-09). Groq không lấy được key nên bỏ; Gemini 2.5 Flash không còn mở cho key mới (404).

| Vai trò | Model | Ghi chú |
|---|---|---|
| Sinh train | Gemini 3.5/3.7/3.8 Flash, 3 Flash Preview trên 2 tài khoản (`GEMINI_API_KEY`, `temp_GEMINI_API_KEY`); Nemotron 3 Ultra free (OpenRouter) | Cập nhật 2026-12-12. Nemotron chỉ đạt chất lượng 77% theo gpt-6.1-terra (Gemini 88–100%) |
| Sinh holdout | `meta/muse-ember-1.1:free` (OpenRouter), **khác họ** Gemini | Bộ chấm cảm xúc đã xong; Muse **từ chối** nội dung tự hại (xem 4.2) |
| Gán nhãn chéo (free) | Gemini 3.5 / 3.1 Flash-Lite; dự phòng `qwen3:4b` trên máy | Ý kiến thứ hai, miễn phí; luôn khác model đã sinh mẫu |
| **Chốt chặn cuối** | **gpt-6.1-terra** qua gateway modelapi (`gate.py`, biến `GATE_*`) | Khác họ với Gemini/Meta; chấm độc lập, không thấy nhãn G/C. Ngày 2026-12-10 có 1.020 mẫu bị chấm nhầm bằng Gemma (do `backend/.env` đổi model) và đã chấm lại |
| Quyết định cuối holdout | **Người duyệt** | Gateway chỉ gợi ý |

**Các bước:**

1. **Sinh theo ô** (ngôn ngữ × nhãn × chủ đề × độ dài): prompt có phiên bản, chạy nhiều ngày theo hạn mức free, chạy lại thì làm tiếp phần thiếu.
2. **Làm sạch bằng code:** định dạng, độ dài, sai ngôn ngữ, từ cấm, trùng/gần trùng (bge-m3); loại mẫu train quá giống mẫu holdout.
3. **Gán nhãn chéo** bằng model free khác model sinh.
4. **Chốt chặn gateway** (lô 25 câu ngắn / 10 bài dài). Mỗi mẫu được trả về:
   - **chất lượng:** đạt / không tự nhiên / không phải văn nhật ký ngôi thứ nhất / sai ngôn ngữ / sai chủ đề an toàn / câu khuôn mẫu;
   - **nhãn đúng** theo định nghĩa, kèm độ chắc (cao/vừa/thấp);
   - mã lý do khi không đồng ý với nhãn lúc sinh.
5. **Luật quyết định** từ ba ý kiến (nhãn lúc sinh G, nhãn chéo C, nhãn gateway J):

| Trường hợp | Train | Holdout |
|---|---|---|
| J báo chất lượng không đạt | bỏ | bỏ |
| J trùng G hoặc C với độ chắc cao, hoặc độ chắc vừa nhưng trùng cả G lẫn C | giữ, nhãn = J | vào bảng duyệt, gợi ý = J |
| Còn lại (J khác cả G và C, hoặc không đủ chắc) | đưa vào bảng duyệt train tuỳ chọn; không duyệt thì bỏ | vào bảng duyệt, đánh dấu "cần xem kỹ" |

   Luật này nằm trong `classifier-data/decision.py`, dùng chung cho bảng duyệt và `build.py`.

6. **Đo độ nhiễu nhãn:** tỷ lệ J không đồng ý với G theo từng ô và từng model sinh. Ô nào **> 25%** thì sửa prompt hoặc sinh lại ô đó; model nào nhiễu nhiều thì giảm tỷ trọng.
7. **Người duyệt holdout** trên CSV: gợi ý của J có sẵn, ca "cần xem kỹ" xếp đầu.
8. **Teencode bằng code** từ mẫu đã chốt nhãn (giữ nhãn); dựng `train.csv` / `holdout.csv`.

Mỗi mẫu lưu nguồn gốc: model sinh, model gán chéo, kết quả chốt chặn, phiên bản prompt, thời điểm. Prompt chỉ chứa mô tả synthetic. Trước khi dùng một model, đọc điều khoản về việc dùng output để huấn luyện model khác.

**suicide_model** dùng cùng quy trình, với hai khác biệt: chốt chặn gateway không thay người duyệt; **mọi mẫu `MODERATE` trở lên** và toàn bộ holdout vẫn do người duyệt. Chỉ bắt đầu sau khi rubric 5 mức được duyệt.

## 5. Ước tính token gateway

Sinh và gán nhãn chéo dùng API free: **0 token gateway**. Gateway chỉ dùng cho chốt chặn (và có thể cho sinh holdout).

Giả định: tiếng Việt ~1,5–2 token/chữ; lô 25 câu ngắn hoặc 10 bài dài; cộng 20% cho thử lại.

| Việc | Số mẫu | Token vào | Token ra |
|---|---|---|---|
| Cảm xúc: chốt chặn **toàn bộ** | ~6.350 | ~0,7 triệu | ~0,2 triệu |
| Cảm xúc: sinh holdout bằng gateway (nếu OpenRouter không đạt) | ~400 | ~0,01 triệu | ~0,03 triệu |
| suicide_model: chốt chặn toàn bộ (bài dài) | ~7.000 | ~3,1 triệu | ~0,35 triệu |
| suicide_model: chốt chặn **có chọn lọc** (holdout + mẫu lệch nhãn + mẫu `MODERATE`+ + 15% ngẫu nhiên) | ~3.000 | ~1,3 triệu | ~0,15 triệu |

**Đo thật (chạy thử 2026-12-09, 110 mẫu, prompt `emo-gate-v2`):** mỗi mẫu cảm xúc ~97 token vào, ~20 token ra, nên chốt chặn toàn bộ ~6.350 mẫu ≈ **0,6 triệu vào / 0,13 triệu ra ≈ $2,3** (giá ước tính từ log gateway: $2,04 / $8,16 mỗi 1 triệu token). Lần thử đó: nhiễu nhãn 4%, 10% mẫu bị loại vì không tự nhiên, phần lớn ở nhãn `HOPE`.

**Đề xuất:** cảm xúc chốt chặn toàn bộ; suicide_model chốt chặn có chọn lọc (vì người duyệt mọi mẫu `MODERATE`+). Tổng khoảng **2 triệu token vào, 0,4 triệu token ra**, so với ~4,7 triệu vào / ~3,2 triệu ra nếu dùng gateway cho mọi bước. `MYLOG_AI_INPUT_USD_PER_MILLION` / `OUTPUT_USD_PER_MILLION` trong `backend/.env` đang là 0 (chưa điền giá), nên chưa quy ra tiền.

Train và đánh giá không tốn token: chạy trên GPU máy (RTX 3050 4 GB, fp16, batch nhỏ) hoặc Colab/Kaggle nếu không đủ bộ nhớ.

## 6. Khối lượng duyệt của người

| Việc | Số mẫu | Ước lượng thời gian |
|---|---|---|
| Bộ chấm cảm xúc | 500 câu | ~2–3 giờ |
| Holdout suicide_model | 1.000 mẫu | ~6–8 giờ |
| Mẫu train `MODERATE`+ của suicide_model | ~1.500–2.000 mẫu (ước) | ~6–10 giờ |
| Viết/duyệt rubric 5 mức (ví dụ biên cho từng mức) | 1 tài liệu | ~2–3 giờ |

Duyệt bằng file bảng tính: mỗi dòng một mẫu, nhãn gợi ý, ô sửa nhãn và ô ghi chú. Ca không chắc thì đánh dấu để xem lại, không đoán.

## 7. Đánh giá

**Cảm xúc:**
- F1 từng nhãn và F1 trung bình, chia theo Việt / Anh / teencode;
- ma trận nhầm (đặc biệt `ANXIETY`↔`FEAR`, `CALM`↔`NEUTRAL`);
- so với PhoBERT hiện có trên cùng bộ chấm;
- chạy lại eval pattern-lab (17 nhân vật) với điểm cảm xúc từ model mới.

**suicide_model** (theo mục 5 của kế hoạch classifier safety):
- **recall `HIGH`/`CRITICAL`** và danh sách ca bỏ sót trước tiên;
- tỷ lệ chặn nhầm bài bình thường;
- ma trận nhầm 5 mức;
- độ tin cậy có khớp tỷ lệ đúng không;
- kết quả theo từng nhóm (Việt / Anh / teencode / phủ định / trích dẫn / nói quá / bài dài);
- so với model hiện có.

Ngưỡng "đạt" được chốt **trước** khi xem kết quả holdout.

**Ngưỡng đạt của model cảm xúc** (người dùng chốt 2026-12-14, trước khi chạy holdout), đo trên `holdout.frozen-2026-12-10.csv`:
- macro-F1 trên 8 nhãn ≥ **0,75**;
- F1 của từng nhãn ≥ **0,60**;
- macro-F1 riêng nhóm tiếng Việt (gốc) và nhóm teencode, mỗi nhóm ≥ **0,70**;
- tốt hơn model PhoBERT 7 nhãn hiện có trong `emotion-model/` (so trên các nhãn tương ứng).

**Kết quả holdout** (`emotion-model/evaluate.py`, train trên `train.csv` sha256 `a5ce0c45…`, 6.585 câu):

| Run | Cách train | macro-F1 | Nhãn thấp nhất | Việt (gốc) | Teencode | Anh (gốc) | So với PhoBERT cũ |
|---|---|---|---|---|---|---|---|
| `xlmr-v1` | CPU local, đóng băng embedding từ vựng | 0,744 | HOPE 0,660 | 0,804 | 0,644 | 0,707 | 0,811 / 0,564 |
| `xlmr-v2` | Kaggle GPU, train toàn bộ | 0,746 | ANGER 0,656 | 0,798 | 0,651 | 0,706 | 0,778 / 0,564 |

Cả hai trượt ngưỡng macro-F1 và teencode ở trên. Mở khóa embedding không cải thiện, nên nguyên nhân chính khả năng là khác biệt văn phong giữa model sinh train (Gemini, Nemotron) và model sinh holdout (Muse Ember): macro-F1 trên tập kiểm tra tách từ train là 0,82.

**Điều chỉnh ngưỡng (người dùng quyết định 2026-12-14, SAU khi đã xem kết quả holdout):**
- macro-F1: 0,75 → **0,74**;
- teencode: 0,70 → **0,60**. Lý do: nhóm teencode chỉ có 100 câu (30 câu tiếng Anh), sai số ước khoảng ±0,05; teencode là biến thể nhiễu, ít gặp hơn văn bản thường;
- giữ nguyên: F1 từng nhãn ≥ 0,60, Việt (gốc) ≥ 0,70, tốt hơn PhoBERT cũ.

Vì ngưỡng đổi sau khi xem kết quả, holdout này không còn là bằng chứng độc lập cho mức 0,74 / 0,60. Chọn `xlmr-v2` theo tiêu chí chính (macro-F1). Trước production cần đánh giá lại trên bộ chấm mới, sinh bằng model khác họ và chưa từng dùng để chọn model. Artifact vẫn `approved: false`.

## 8. Các bước

1. **Chuẩn bị (không tốn token):**
   - ~~ghi lại kiến trúc, nhãn, dữ liệu train của suicide_model~~ (xong 2026-12-09, mục 1.1);
   - ghi lại nguồn và giấy phép của các bộ dữ liệu công khai đã dùng;
   - chạy model hiện có trên một bộ mẫu synthetic kiểu nhật ký (bài dài, teencode) để có mốc;
   - cài torch bản CUDA.
2. **Spec và quyết định:**
   - cập nhật spec 05 (bộ 8 nhãn AI, tách khỏi `moodCode`, cách hiển thị, mục "Trạng thái triển khai");
   - soạn ADR cho model cảm xúc nội bộ;
   - viết rubric 5 mức để người dùng duyệt: [`SAFETY_RISK_RUBRIC.md`](SAFETY_RISK_RUBRIC.md), người dùng chốt 2026-12-12 (dùng cho dữ liệu synthetic và train thử; bạo lực/lạm dụng ngoài phạm vi MVP).
3. **Model cảm xúc:**
   - công cụ sinh → gán nhãn chéo → chốt chặn → bảng duyệt đã có (2026-12-09); chạy thử nhỏ trước để đo nhiễu và token thật;
   - sinh dữ liệu, người dùng duyệt bộ chấm và đóng băng. ~~Bộ chấm~~: xong 2026-12-10, 399 câu gốc người dùng duyệt (đồng ý toàn bộ gợi ý của chốt chặn) + 100 biến thể teencode = 499 câu; bản đóng băng `classifier-data/out/emotion/holdout.frozen-2026-12-10.csv` (ngoài Git), sha256 `4ed1c04c…0256b`;
   - train XLM-R, đánh giá, so với PhoBERT;
   - xuất ONNX int8 và đo tốc độ/RAM trên CPU. Xong 2026-12-14 (`emotion-model/export_onnx.py`, `xlmr-v2`):

     | Bản | Dung lượng | Khớp PyTorch | macro-F1 holdout | Việt (gốc) | Teencode | Tốc độ (4 luồng CPU) | RAM phiên |
     |---|---|---|---|---|---|---|---|
     | ONNX fp32 | 1.112 MB | 100% | 0,746 | — | — | ~20 ms/câu | — |
     | ONNX int8 chọn lọc | **364 MB** | 93% | **0,745** | 0,806 | 0,636 | ~15 ms/câu (p95 26 ms), bài dài ~40 ms | ~580 MB |

     Nén int8 toàn bộ (279 MB) chỉ khớp PyTorch 86–88% và macro-F1 tụt còn 0,730, nên giữ fp32 các nút nhạy cảm (nhân Q·K, attention·V, đầu phân loại, đầu ra FFN). Cấu hình chọn trên tập kiểm tra tách từ train, rồi chấm holdout một lần. F1 từng nhãn của bản int8 đều ≥ 0,678 (ANGER thấp nhất). Artifact (`runs/xlmr-v2/onnx/`, ngoài Git) vẫn `approved: false`.
   - nối vào backend: xong 2026-12-14 theo [ADR-0012](adr/0012-internal-emotion-classifier.md) và spec 05 mục 5 (service `emotion-model/serve.py`, adapter `HttpEmotionClassifier`, V26), mặc định tắt. Còn: bộ chấm độc lập và người duyệt trước khi đổi `approved: true`.
4. **suicide_model:**
   - sinh dữ liệu, người dùng duyệt holdout và mẫu `MODERATE`+;
   - train, đánh giá theo nhóm, xuất ONNX int8.
5. **Báo cáo:**
   - kết quả hai model, ca bỏ sót, chi phí token thực tế;
   - đề xuất có đưa vào service nội bộ hay không. Mọi artifact giữ `approved: false` cho tới khi được duyệt theo quy trình safety.

Thư mục mã:
- `classifier-data/`: sinh, làm sạch, gán nhãn chéo, chốt chặn gateway (`gate.py`) và xuất bảng duyệt cho cả hai model;
- `emotion-model/` và `suicide_model/` (đã có trong repo): thêm script train, đánh giá, xuất ONNX;
- dữ liệu và artifact nằm ngoài Git.

## 9. Ngoài phạm vi kế hoạch này

- Bật model trong backend, đổi `HttpRiskClassifier`, policy hoặc migration.
- Thay `safety-model` baseline hiện có.
- Dùng nhật ký người dùng thật để train.
- Fine-tune LLM (qwen/ChatGPT).
