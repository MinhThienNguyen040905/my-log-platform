# classifier-data

## Bộ chấm cảm xúc độc lập mới

`independent_emotion_holdout.py` tạo bộ ứng viên riêng qua ChatGPT gateway có phí
(`GATE_*`). Dữ liệu nằm tại `out/emotion-independent-gateway/`, tách khỏi train và
holdout cũ. Có thể chạy lại lệnh sinh để bổ sung những nhóm còn thiếu:

```powershell
python independent_emotion_holdout.py generate --max-calls 16 --workers 4
python independent_emotion_holdout.py review
```

`review.csv` có `suggested_labels` là **nhãn dự định khi sinh**, chưa phải nhãn
đúng. Người duyệt điền `final_labels` (`ok` để nhận gợi ý, nhãn cách nhau bằng
`|`, hoặc `bo` để bỏ). Script giữ các ô đã duyệt khi xuất lại. Chưa chấm model
trên bộ này trước khi duyệt và đóng băng. `generation_report.json` ghi số mẫu,
token gateway và chi phí ước tính theo cấu hình giá cục bộ.

Script dự kiến 320 câu gốc (20 câu cho mỗi ngôn ngữ × nhãn), thêm tối đa 80 biến
thể teencode.

Thêm `--confirmation` vào cả hai lệnh để tạo bộ xác nhận theo ngưỡng sửa. Dữ liệu
nằm ở `out/emotion-confirmation-gateway/`. Bước xuất bảng so trùng với train, hai
holdout cũ và lô cặp train thử. Sau khi duyệt, chạy `evaluate_independent.py --confirmation`
từ `emotion-model/` để đóng băng và chấm đúng ONNX theo ngưỡng sửa.

Công cụ tạo dữ liệu **synthetic** để fine-tune các classifier nội bộ của mylog (model cảm xúc AI, sau đó là suicide_model). Model **free** sinh mẫu và gán nhãn chéo; **gateway ChatGPT** của backend làm chốt chặn cuối (chỉ tốn token ở bước này). Kế hoạch tổng: [AI_CLASSIFIER_FINETUNE_PLAN.md](../backend/docs/AI_CLASSIFIER_FINETUNE_PLAN.md).

Hiện có nhiệm vụ `emotion` (8 nhãn: `JOY`, `SADNESS`, `ANGER`, `FEAR`, `CALM`, `HOPE`, `ANXIETY`, `NEUTRAL`). Dữ liệu cho suicide_model **chưa có**: chờ rubric 5 mức được duyệt.

Không commit `.env`, thư mục `out/` (dữ liệu sinh ra, bảng duyệt, `train.csv`/`holdout.csv`). Prompt chỉ chứa mô tả synthetic; không đưa nhật ký thật vào đây.

## Chuẩn bị

1. Điền key vào `classifier-data/.env` (đã tạo sẵn, gitignore):
   - **Gemini:** để trống thì tự dùng `MYLOG_RAG_EMBEDDING_API_KEY` trong `backend/.env` (RAG không còn dùng);
   - **OpenRouter** (`OPENROUTER_API_KEY`): tài khoản free;
   - **Chốt chặn** (`GATE_MODEL=gpt-6.1-terra`, `GATE_ENDPOINT`, `GATE_API_KEY`, giá `GATE_USD_IN/OUT`): biến riêng, **không** đọc `MYLOG_AI_*` của backend, vì backend dùng `MYLOG_AI_MODEL` cho luồng tự vấn (Gemma). Thiếu biến thì `gate.py` dừng. Kết quả chấm bằng model khác `GATE_MODEL` bị bỏ qua và `gate.py` chấm lại (ngày 2026-12-10 có 1.020 mẫu bị chấm nhầm bằng Gemma khi `backend/.env` đổi model).
   - Chạy `python models.py` (hoặc `python models.py free`) để xem tên model mà từng key gọi được.
2. Mở `providers.json` (cấu hình ngày 2026-12-09):

   | Model | `roles` | `label` | Việc |
   |---|---|---|---|
   | `gemini-3.5-flash`, `3.7-flash`, `3-flash-preview`, `3.8-flash` (2 tài khoản: `gemini`, `gemini2` = `temp_GEMINI_API_KEY`) | `train` | không | sinh mẫu train, xoay vòng |
   | `nvidia/nemotron-3-ultra-550b-a55b:free` (OpenRouter) | `train` | không | sinh mẫu train thêm (chậm ~30–90 giây/lượt); thử 2026-12-10: 21/24 đạt chất lượng |
   | `gemini-3.5-flash-lite`, `3.1-flash-lite` | — | có | gán nhãn chéo |
   | `meta/muse-ember-1.1:free` (OpenRouter) | `holdout` | có | sinh bộ chấm (khác họ Gemini) |
   | `qwen3:4b` (Ollama, trên máy) | — | có | gán nhãn chéo dự phòng khi model free hết lượt (chậm hơn, khớp kém hơn) |
   | `GATE_MODEL` (gpt-6.1-terra) | `gate` | không | chốt chặn cuối |

   - **Hạn mức free thật của Gemini: 20 lượt/ngày mỗi model**, reset khoảng 15:00 giờ VN. Vì vậy sinh đủ bộ cảm xúc mất khoảng 4–6 ngày. Khi nhà cung cấp báo hết lượt ngày, script ghi thời điểm được gọi lại vào `out/blocked.json` (theo "retry in …" của nhà cung cấp) và chuyển model khác; model quá tải (503) bị bỏ qua trong lần chạy đó.
   - Ô nào chưa có model cho vai trò của nó thì bị bỏ qua. Model gán nhãn luôn khác model đã sinh mẫu.
   - `gemini-2.5-flash` không còn mở cho key mới (404).
3. Đọc điều khoản của từng nhà cung cấp về việc dùng output để huấn luyện model khác.
4. Ollama đang chạy và có model `bge-m3`, dùng để loại câu gần trùng.
5. Cài thư viện: `python -m pip install openai numpy`.

## Các bước

Mỗi ngày (sau ~15:00) chạy một lệnh cho cả chuỗi; log ở `out/run-*.log`, báo cáo ở `out/emotion/report.md`:

```powershell
cd classifier-data; .\run_daily.ps1
```

Hoặc chạy từng bước:

```powershell
python generate.py --task emotion --dry-run        # số ô, số mẫu, số lượt gọi dự kiến, 1 prompt mẫu
python generate.py --task emotion --max-calls 20   # thử ít trước, xem chất lượng trong out/emotion/gen/
python generate.py --task emotion                  # chạy tiếp; hết hạn mức ngày thì tự dừng, mai chạy lại
python clean.py --task emotion                     # loại lỗi, trùng, gần trùng; tách holdout khỏi train
python label.py --task emotion                     # gán nhãn chéo (model free)
python gate.py --task emotion --max-calls 4        # chốt chặn gateway thử 4 lô, xem báo cáo nhiễu + chi phí thật
python gate.py --task emotion                      # chốt chặn phần còn lại
python label.py --task emotion --export-only       # xuất bảng duyệt theo luật quyết định
#  → duyệt out/emotion/review_holdout.csv (bắt buộc) và review_train_disagree.csv (tuỳ chọn)
python report.py --task emotion                    # báo cáo tiến độ, chất lượng, đồng thuận nhãn, chi phí
python build.py --task emotion                     # dựng train.csv / holdout.csv + biến thể teencode
python teencode.py "câu bất kỳ"                    # xem thử script teencode
```

Mỗi lần chạy chỉ làm phần còn thiếu, nên dừng giữa chừng hoặc chạy nhiều ngày đều được. Số lượt gọi trong ngày lưu ở `out/usage.json`; token cộng dồn theo model ở `out/tokens.json`.

## Chốt chặn và luật quyết định

Gateway chấm **độc lập** (không thấy nhãn lúc sinh G hay nhãn chéo C): chất lượng (`ok` / `unnatural` / `not_diary` / `wrong_language` / `unsafe` / `template`), 1–3 nhãn J và độ chắc. Luật trong [`decision.py`](decision.py):

| Trường hợp | Train | Holdout |
|---|---|---|
| Chất lượng không đạt | bỏ | bỏ |
| J trùng G hoặc C, độ chắc cao (hoặc vừa nhưng trùng cả G lẫn C) | giữ, nhãn = J | vào bảng duyệt, gợi ý = J |
| Còn lại | vào bảng duyệt train (tuỳ chọn; không duyệt thì bỏ) | vào bảng duyệt, đánh dấu `XEM KỸ` |

`gate.py` in độ nhiễu (J khác G) theo model sinh, theo nhãn và theo ô: ô nào **> 25%** thì sửa prompt hoặc sinh lại ô đó. Chi phí quy đổi theo giá ước tính từ log gateway ($2,04 / $8,16 mỗi 1 triệu token vào / ra); đặt `GATE_USD_IN` / `GATE_USD_OUT` nếu biết giá thật.

## Cách duyệt bảng (Excel)

Cột `ai_labels` là gợi ý của chốt chặn; `intended` là nhãn lúc sinh, `cross_labels` là nhãn chéo. Cột `final_labels`:
- `ok`: nhận gợi ý `ai_labels`;
- nhãn mới, cách nhau bằng `|`, ví dụ `ANXIETY|HOPE` (1–3 nhãn; `NEUTRAL` chỉ đứng một mình);
- `bo`: bỏ mẫu (câu kỳ, không tự nhiên, sai ngôn ngữ…);
- để trống: chưa duyệt. Mẫu holdout chưa duyệt sẽ **không** vào bộ chấm.

Bảng train (trong `out/emotion/`):

| Bảng | Câu | Ô `final_labels` để trống thì |
|---|---|---|
| `review_train_disagree.csv` | gateway không chắc / các bên không thống nhất | **không** vào train |
| `review_train_keep.csv` | cả ba bên đồng ý, tự giữ | vào train với nhãn `ai_labels` (duyệt để sửa hoặc `bo`) |
| `review_train_dropped.csv` | gateway chấm không đạt (cột `gate_quality`) | bị loại (điền `ok`/nhãn để cứu lại) |

Dòng `XEM KỸ` xếp đầu, rồi theo ngôn ngữ và nhãn lúc sinh. Mỗi lần xuất lại (`run_daily.ps1` hoặc `label.py --export-only`), bảng giữ nguyên `final_labels` / `note` đã điền và thêm câu mới; bản trước được sao lưu thành `*.bak.csv`. File đang mở trong Excel thì bị bỏ qua lần đó: đóng Excel trước khi chạy. Bảng holdout đã đóng băng nên không ghi lại.

## Thiết kế dữ liệu cảm xúc

| | Số mẫu | Nguồn |
|---|---|---|
| Train tiếng Việt | ~3.960 | 8 nhãn × 10 chủ đề × 2 độ dài; `NEUTRAL` gấp đôi |
| Train tiếng Anh | ~1.980 | như trên |
| Holdout | ~250 vi + ~150 en | model `roles: holdout`, chủ đề trộn |
| Teencode | ~1.200 train + ~100 holdout | `teencode.py` tạo từ mẫu đã có nhãn |

- Khoảng một nửa số mẫu có cảm xúc **không gọi tên cảm xúc**, để model học cách nhận ra qua chi tiết, giống văn nhật ký thật.
- Mẫu train quá giống mẫu holdout bị loại, để tránh rò rỉ bộ chấm vào train.
- Đổi prompt thì tăng `PROMPT_VERSION` trong `emotion_task.py`.
