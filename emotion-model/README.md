# emotion-model

Model nhận diện cảm xúc nội bộ của mylog: train, chấm, nén ONNX và service suy luận. Hành vi và hợp đồng: [spec 05](../spec/05-ai-analysis.md) mục 5; quyết định: [ADR-0012](../backend/docs/adr/0012-internal-emotion-classifier.md); kế hoạch, dữ liệu và kết quả: [AI_CLASSIFIER_FINETUNE_PLAN.md](../backend/docs/AI_CLASSIFIER_FINETUNE_PLAN.md).

Chủ dự án đã phê duyệt `xlmr-v2-int8` ngày 2026-12-15 (`approved: true`) cho đúng bản ONNX có hash trong `runs/xlmr-v2/onnx/approval.json`. Hồ sơ dựa trên bộ 400 câu synthetic đã duyệt và ngưỡng sửa. Backend chỉ dùng model khi được bật bằng cấu hình ở môi trường cần triển khai. Chỉ dùng dữ liệu synthetic khi train, chấm và thử.

| File | Việc |
|---|---|
| `train.py` | Fine-tune XLM-R nhiều nhãn (8 nhãn, sigmoid) trên `classifier-data/out/emotion/train.csv`; tách 10% kiểm tra theo `source_id`, chọn epoch và ngưỡng từng nhãn |
| `evaluate.py` | Chấm trên holdout đóng băng (kiểm sha256), so ngưỡng đạt và so với PhoBERT cũ; ra `<run>/eval/` |
| `export_onnx.py` | Xuất ONNX, nén int8 có giữ fp32 các nút nhạy cảm, đo độ khớp và tốc độ; ra `<run>/onnx/` (`model_meta.json` có `version`, `artifact_sha256`, `approved`) |
| `kaggle/` | Notebook train trên GPU Kaggle, khi máy local không đủ bộ nhớ |
| `serve.py`, `requirements-serve.txt`, `Dockerfile.serve` | Service `POST /classify` cho backend (chỉ ONNX Runtime + tokenizers, không torch) |
| `test_serve.py` | Test service với model thật |
| `predict.py`, `Dockerfile` | Chạy thử model PhoBERT 7 nhãn cũ (mốc so sánh) |

Thư mục `runs/` (checkpoint, ONNX, kết quả chấm) và `.venv*/` nằm ngoài Git.

## Train và chấm

```bash
python -m venv .venv-train
.venv-train/Scripts/python -m pip install torch --index-url https://download.pytorch.org/whl/cu126
.venv-train/Scripts/python -m pip install "transformers>=4.40" accelerate safetensors scikit-learn sentencepiece protobuf onnx onnxruntime psutil underthesea fastapi uvicorn tokenizers httpx pytest

.venv-train/Scripts/python train.py --out runs/xlmr-v3              # thêm --train-embeddings nếu đủ bộ nhớ
.venv-train/Scripts/python evaluate.py --run runs/xlmr-v3
.venv-train/Scripts/python export_onnx.py --run runs/xlmr-v3
```

- GPU không dùng được (driver cũ) thì đặt `CUDA_VISIBLE_DEVICES=-1` để chạy CPU.
- Mặc định `train.py` đóng băng embedding từ vựng (~70% tham số) để vừa RAM; train toàn bộ cần ~6 GB, dùng [Kaggle](kaggle/README.md).
- Chỉ chấm holdout khi đã chốt model; không chỉnh model theo kết quả holdout.

Sau khi duyệt `classifier-data/out/emotion-independent-gateway/review.csv`, chạy
`.venv-train/Scripts/python evaluate_independent.py` từ `emotion-model/` để đóng băng
bộ chấm và đánh giá `xlmr-v2-int8`. Báo cáo và dự đoán theo ID nằm trong thư mục
`eval/` cạnh bảng duyệt. Báo cáo có điểm theo quy tắc 8 nhãn của lần chấm trước
và điểm riêng theo 7 nhãn API.

Thêm `--revised` để chạy lại bộ 400 câu cũ theo ngưỡng đã sửa và ghi kết quả vào
`eval-revised/`. Chế độ này chạy lại suy luận trên ONNX và PhoBERT local. Báo cáo
gốc trong `eval/` vẫn ghi kết quả theo ngưỡng ban đầu.

## Chạy service

```powershell
$env:MYLOG_EMOTION_MODEL_DIR="runs/xlmr-v2/onnx"
$env:MYLOG_EMOTION_CLASSIFIER_TOKEN="<secret>"
.venv-train/Scripts/python -m uvicorn serve:app --host 127.0.0.1 --port 8092 --no-access-log
```

Backend: `MYLOG_EMOTION_CLASSIFIER_URL=http://127.0.0.1:8092/classify` và cùng token (`MYLOG_EMOTION_CLASSIFIER_TOKEN`). Để trống URL thì cảm xúc lấy từ provider như cũ.

Production: image `Dockerfile.serve`, mount thư mục model chỉ đọc, đặt sau TLS, không mở ra internet, token từ secret manager; **không** đặt `MYLOG_EMOTION_ALLOW_UNAPPROVED`. Service từ chối khởi động khi sha256 model không khớp hoặc model chưa `approved: true`. Chạy tách tiến trình với `safety-model`.

Kiểm thử: `.venv-train/Scripts/python -m pytest test_serve.py -q`.

Kiểm thử trọn luồng local từ thư mục gốc bằng `powershell -NoProfile -File .\emotion-model\run-local-e2e.ps1`.
Cần Docker đang chạy, môi trường Python ở `.venv-train`, các dependency của web và Chromium Playwright.
Kịch bản dùng PostgreSQL và Redis thử nghiệm, bài synthetic, ONNX thật và adapter phản chiếu `LOCAL_FAKE`.
Log web nằm tại `backend/target/local-emotion-web.log`.

Xem [hướng dẫn đóng gói và triển khai](DEPLOYMENT.md) để tạo gói artifact đã duyệt,
build image và kiểm chứng staging.
