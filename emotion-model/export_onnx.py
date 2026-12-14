"""Xuất model cảm xúc sang ONNX, lượng tử hóa int8, rồi kiểm tra độ khớp và tốc độ trên CPU.

Ví dụ:
  CUDA_VISIBLE_DEVICES=-1 .venv-train/Scripts/python export_onnx.py --run runs/xlmr-v2

Kết quả trong <run>/onnx/: model.int8.onnx, tokenizer, model_meta.json (nhãn, ngưỡng, approved: false)
và benchmark.json. Bản fp32 trung gian bị xóa sau khi lượng tử hóa (thêm --keep-fp32 để giữ).
Chỉ dùng câu synthetic từ holdout; không đưa nhật ký thật vào đây.
"""

import argparse
import csv
import hashlib
import json
import os
import statistics
import sys
import time
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import psutil
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from common import DATA_DIR, LABELS, ROOT, decode, macro_f1, read_rows


def export(run: Path, out: Path) -> Path:
    tokenizer = AutoTokenizer.from_pretrained(run)
    model = AutoModelForSequenceClassification.from_pretrained(run).eval()
    sample = tokenizer(["xin chào", "hôm nay trời đẹp quá"], padding=True, return_tensors="pt")
    fp32 = out / "model.fp32.onnx"
    with torch.no_grad():
        torch.onnx.export(
            model, (sample["input_ids"], sample["attention_mask"]), str(fp32),
            input_names=["input_ids", "attention_mask"], output_names=["logits"],
            dynamic_axes={"input_ids": {0: "batch", 1: "seq"}, "attention_mask": {0: "batch", 1: "seq"},
                          "logits": {0: "batch"}},
            opset_version=17, dynamo=False)
    tokenizer.save_pretrained(out)
    return fp32


def onnx_probs(session, tokenizer, texts, batch=32, max_len=128):
    out = []
    for i in range(0, len(texts), batch):
        enc = tokenizer(texts[i:i + batch], truncation=True, max_length=max_len, padding=True, return_tensors="np")
        logits = session.run(["logits"], {"input_ids": enc["input_ids"].astype(np.int64),
                                          "attention_mask": enc["attention_mask"].astype(np.int64)})[0]
        out.append(1 / (1 + np.exp(-logits)))
    return np.concatenate(out)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--run", type=Path, default=ROOT / "runs" / "xlmr-v2")
    p.add_argument("--holdout-csv", type=Path, default=DATA_DIR / "holdout.frozen-2026-12-10.csv")
    p.add_argument("--threads", type=int, default=4, help="số luồng CPU khi đo tốc độ (giống máy chủ nhỏ)")
    p.add_argument("--keep-fp32", action="store_true")
    args = p.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")

    out = args.run / "onnx"
    out.mkdir(exist_ok=True)
    meta = json.loads((args.run / "train_meta.json").read_text(encoding="utf-8"))
    thr = np.array([meta["thresholds"][l] for l in LABELS])

    print("1/4 xuất ONNX fp32…", flush=True)
    fp32 = export(args.run, out)
    print("2/4 lượng tử hóa int8…", flush=True)
    int8 = out / "model.int8.onnx"
    # Giữ fp32 các nút nhạy cảm (chọn 2026-12-14 trên tập kiểm tra tách từ train, không dùng holdout):
    # nhân Q·K và attention·V (cả hai đầu vào là activation), đầu phân loại, đầu ra FFN mỗi tầng.
    # Nén toàn bộ chỉ khớp PyTorch 88%; cấu hình này khớp ~94%, 364 MB, ~12 ms/câu (4 luồng).
    graph = onnx.load(str(fp32), load_external_data=False).graph
    keep = [n.name for n in graph.node if n.op_type in ("MatMul", "Gemm") and (
        n.name.endswith(("/self/MatMul", "/self/MatMul_1")) or n.name.startswith("/classifier")
        or (n.name.endswith("/output/dense/MatMul") and "attention" not in n.name))]
    quantize_dynamic(str(fp32), str(int8), weight_type=QuantType.QInt8, per_channel=True, nodes_to_exclude=keep)
    sizes = {"pytorch_mb": round((args.run / "model.safetensors").stat().st_size / 1e6),
             "onnx_fp32_mb": round(fp32.stat().st_size / 1e6), "onnx_int8_mb": round(int8.stat().st_size / 1e6)}
    print(sizes, flush=True)

    print("3/4 kiểm tra độ khớp trên holdout…", flush=True)
    tokenizer = AutoTokenizer.from_pretrained(out)
    rows = read_rows(args.holdout_csv)
    texts = [r["text"] for r in rows]
    y = np.stack([r["y"] for r in rows]).astype(np.int64)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = args.threads
    proc = psutil.Process(os.getpid())
    rss_before = proc.memory_info().rss
    session = ort.InferenceSession(str(int8), opts, providers=["CPUExecutionProvider"])
    pred = decode(onnx_probs(session, tokenizer, texts), thr)
    fp32_pred = decode(onnx_probs(ort.InferenceSession(str(fp32), providers=["CPUExecutionProvider"]),
                                  tokenizer, texts), thr)
    with open(args.run / "eval" / "predictions.csv", encoding="utf-8-sig") as f:
        torch_pred = [r["pred"] for r in csv.DictReader(f)]
    int8_pred = ["|".join(l for l, v in zip(LABELS, row) if v) for row in pred]
    agree = float(np.mean([a == b for a, b in zip(torch_pred, int8_pred)]))
    groups = {"vi_goc": [r["lang"] == "vi" and r["variant"] == "goc" for r in rows],
              "teencode": [r["variant"] == "teencode" for r in rows]}
    quality = {"macro_f1": macro_f1(y, pred), "agree_with_pytorch": agree, "fp32_macro_f1": macro_f1(y, fp32_pred),
               **{f"{g}_macro_f1": macro_f1(y[np.array(m)], pred[np.array(m)]) for g, m in groups.items()}}
    print(quality, flush=True)

    print(f"4/4 đo tốc độ ({args.threads} luồng CPU)…", flush=True)
    single = []
    for t in texts[:200]:
        start = time.perf_counter()
        onnx_probs(session, tokenizer, [t], batch=1)
        single.append((time.perf_counter() - start) * 1000)
    long_text = " ".join(texts[:12])  # bài dài ~250 chữ, bị cắt ở 128 token như lúc train
    long_ms = []
    for _ in range(20):
        start = time.perf_counter()
        onnx_probs(session, tokenizer, [long_text], batch=1)
        long_ms.append((time.perf_counter() - start) * 1000)
    single.sort()
    speed = {"threads": args.threads,
             "ms_per_text_median": round(statistics.median(single), 1),
             "ms_per_text_p95": round(single[int(len(single) * 0.95)], 1),
             "ms_long_text_median": round(statistics.median(long_ms), 1),
             "session_rss_mb": round((proc.memory_info().rss - rss_before) / 1e6)}
    print(speed, flush=True)

    if not args.keep_fp32:
        fp32.unlink()
    # serve.py đọc file này: kiểm sha256 của model và từ chối model chưa duyệt (approved chỉ người duyệt đổi).
    (out / "model_meta.json").write_text(json.dumps({
        "version": f"{args.run.name}-int8", "model_file": int8.name,
        "artifact_sha256": hashlib.sha256(int8.read_bytes()).hexdigest(),
        "base_model": meta["base_model"], "labels": LABELS,
        "thresholds": meta["thresholds"], "max_length": 128, "activation": "sigmoid",
        "train_csv_sha256": meta["train_csv_sha256"], "approved": False,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    (out / "benchmark.json").write_text(json.dumps({"sizes": sizes, "quality": quality, "speed": speed},
                                                    ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"→ {out}")


if __name__ == "__main__":
    main()
