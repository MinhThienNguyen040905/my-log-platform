# Train model cảm xúc trên Kaggle

Dùng khi máy local không đủ bộ nhớ để train toàn bộ XLM-R (GPU 4 GB, hoặc CPU thiếu bộ nhớ ảo). Kaggle cho mượn GPU miễn phí (cần tài khoản đã xác minh số điện thoại).

Chỉ đưa lên Kaggle **dữ liệu train synthetic** và script. **Không** đưa holdout lên: chấm điểm luôn chạy trên máy local bằng `evaluate.py`, để bộ chấm không lộ ra ngoài.

## 1. Tạo gói dữ liệu (trên máy)

```bash
cd emotion-model
mkdir -p runs/kaggle/mylog-emotion-train
cp ../classifier-data/out/emotion/train.csv common.py train.py runs/kaggle/mylog-emotion-train/
python -c "import shutil; shutil.make_archive('runs/kaggle/mylog-emotion-train', 'zip', 'runs/kaggle/mylog-emotion-train')"
```

Gói nằm ở `runs/kaggle/mylog-emotion-train.zip` (ngoài Git).

## 2. Tải dữ liệu lên Kaggle

1. kaggle.com → **Create → New Dataset**.
2. Kéo thả `mylog-emotion-train.zip`. Tên dataset: `mylog-emotion-train`.
3. Để **Private**. Bấm **Create**.

## 3. Chạy notebook

1. **Create → New Notebook → File → Import Notebook** → chọn `kaggle/train_xlmr_v2.ipynb`.
2. Thanh bên phải:
   - **Add Input → Your Datasets → mylog-emotion-train**;
   - **Settings → Accelerator → GPU T4 x2** (không chọn P100: torch mới không còn hỗ trợ);
   - **Settings → Internet → On** (để tải `xlm-roberta-base`).
3. **Run All**. Train mất khoảng 10–20 phút. Ô cuối in ra điểm từng epoch.

## 4. Tải model về máy

1. Bên phải: **Output → `xlmr-v2.zip`** → tải về (~1 GB).
2. Giải nén vào `emotion-model/runs/xlmr-v2/` (trong thư mục phải thấy `train_meta.json`, `model.safetensors`, `config.json`, tokenizer).

## 5. Chấm điểm (trên máy)

```bash
cd emotion-model
CUDA_VISIBLE_DEVICES=-1 .venv-train/Scripts/python evaluate.py --run runs/xlmr-v2
```

Kết quả: `runs/xlmr-v2/eval/report.md`. Ngưỡng đạt: `backend/docs/AI_CLASSIFIER_FINETUNE_PLAN.md` mục 7. Model giữ `approved: false`.
