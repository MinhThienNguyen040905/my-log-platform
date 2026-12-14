# emotion-model

Model nhận diện cảm xúc nội bộ của mylog: train, chấm, nén ONNX và service suy luận. Hành vi và hợp đồng: [spec 05](../spec/05-ai-analysis.md) mục 5; quyết định: [ADR-0012](../backend/docs/adr/0012-internal-emotion-classifier.md); kế hoạch, dữ liệu và kết quả: [AI_CLASSIFIER_FINETUNE_PLAN.md](../backend/docs/AI_CLASSIFIER_FINETUNE_PLAN.md).

Model hiện có `xlmr-v2-int8` **chưa được duyệt** (`approved: false`) để xử lý nhật ký thật. Chỉ dùng dữ liệu synthetic khi train, chấm và thử.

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

## Chạy service

```powershell
$env:MYLOG_EMOTION_MODEL_DIR="runs/xlmr-v2/onnx"
$env:MYLOG_EMOTION_CLASSIFIER_TOKEN="<secret>"
$env:MYLOG_EMOTION_ALLOW_UNAPPROVED="true"   # CHỈ local + dữ liệu synthetic
.venv-train/Scripts/python -m uvicorn serve:app --host 127.0.0.1 --port 8092 --no-access-log
```

Backend: `MYLOG_EMOTION_CLASSIFIER_URL=http://127.0.0.1:8092/classify` và cùng token (`MYLOG_EMOTION_CLASSIFIER_TOKEN`). Để trống URL thì cảm xúc lấy từ provider như cũ.

Production: image `Dockerfile.serve`, mount thư mục model chỉ đọc, đặt sau TLS, không mở ra internet, token từ secret manager; **không** đặt `MYLOG_EMOTION_ALLOW_UNAPPROVED`. Service từ chối khởi động khi sha256 model không khớp hoặc model chưa `approved: true`. Chạy tách tiến trình với `safety-model`.

Kiểm thử: `.venv-train/Scripts/python -m pytest test_serve.py -q`.
