"""Fine-tune model cảm xúc 8 nhãn (nhiều nhãn, sigmoid) trên dữ liệu synthetic.

Ví dụ:
  .venv-train/Scripts/python train.py                         # xlm-roberta-base, ra runs/xlmr-v1
  .venv-train/Scripts/python train.py --epochs 1 --limit 200  # chạy thử nhanh

Tách 10% train làm tập kiểm tra (theo source_id, để câu gốc và bản teencode luôn cùng phía);
tập này dùng chọn epoch và ngưỡng từng nhãn. Holdout KHÔNG được dùng ở đây.
"""

import argparse
import json
import math
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader
from transformers import AutoModelForSequenceClassification, AutoTokenizer, get_linear_schedule_with_warmup

from common import DATA_DIR, LABELS, ROOT, decode, f1_per_label, macro_f1, read_rows, sha256


def pick_device(name: str) -> torch.device:
    """auto: dùng GPU nếu cấp phát được (driver cũ có thể báo có GPU nhưng không dùng được)."""
    if name != "auto":
        return torch.device(name)
    if torch.cuda.is_available():
        try:
            torch.zeros(1, device="cuda")
            return torch.device("cuda")
        except Exception as e:  # noqa: BLE001
            print(f"không dùng được GPU ({str(e).splitlines()[0]}), chuyển sang CPU")
    return torch.device("cpu")


def split(rows, val_ratio, seed):
    """Tách theo source_id, phân tầng theo nhãn đầu tiên của câu gốc."""
    by_source = {}
    for r in rows:
        by_source.setdefault(r["source_id"], []).append(r)
    strata = {}
    for sid, group in by_source.items():
        strata.setdefault(group[0]["labels"].split("|")[0], []).append(sid)
    rng = random.Random(seed)
    val_ids = set()
    for sids in strata.values():
        sids.sort()
        rng.shuffle(sids)
        val_ids.update(sids[: max(1, round(len(sids) * val_ratio))])
    train = [r for r in rows if r["source_id"] not in val_ids]
    val = [r for r in rows if r["source_id"] in val_ids]
    return train, val


def batches(rows, tokenizer, max_len, batch_size, shuffle):
    def collate(items):
        enc = tokenizer([r["text"] for r in items], truncation=True, max_length=max_len,
                        padding=True, return_tensors="pt")
        enc["labels"] = torch.tensor(np.stack([r["y"] for r in items]))
        return enc
    return DataLoader(rows, batch_size=batch_size, shuffle=shuffle, collate_fn=collate)


@torch.no_grad()
def predict_probs(model, loader, device):
    model.eval()
    out = []
    for batch in loader:
        batch = {k: v.to(device) for k, v in batch.items() if k != "labels"}
        with torch.autocast(device_type=device.type, dtype=torch.float16, enabled=device.type == "cuda"):
            logits = model(**batch).logits
        out.append(torch.sigmoid(logits.float()).cpu().numpy())
    return np.concatenate(out)


def tune_thresholds(probs, y):
    """Chọn ngưỡng từng nhãn trên tập kiểm tra (0,20–0,80), giữ luật decode."""
    thr = np.full(len(LABELS), 0.5)
    grid = np.round(np.arange(0.20, 0.81, 0.05), 2)
    for _ in range(2):
        for j in range(len(LABELS)):
            best = (-1.0, thr[j])
            for t in grid:
                trial = thr.copy()
                trial[j] = t
                score = macro_f1(y, decode(probs, trial))
                if score > best[0] + 1e-9:
                    best = (score, t)
            thr[j] = best[1]
    return thr


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", default="xlm-roberta-base")
    p.add_argument("--train-csv", type=Path, default=DATA_DIR / "train.csv")
    p.add_argument("--out", type=Path, default=ROOT / "runs" / "xlmr-v1")
    p.add_argument("--epochs", type=int, default=5)
    p.add_argument("--lr", type=float, default=3e-5)
    p.add_argument("--batch-size", type=int, default=16)
    p.add_argument("--max-len", type=int, default=128)
    p.add_argument("--val-ratio", type=float, default=0.1)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--limit", type=int, default=0, help="chỉ lấy N câu đầu (chạy thử)")
    p.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    p.add_argument("--train-embeddings", action="store_true",
                   help="train cả lớp embedding từ vựng (~70%% tham số XLM-R); mặc định đóng băng để vừa RAM")
    args = p.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")

    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    device = pick_device(args.device)

    rows = read_rows(args.train_csv)
    if args.limit:
        rows = rows[: args.limit]
    train_rows, val_rows = split(rows, args.val_ratio, args.seed)
    print(f"thiết bị: {device}; train {len(train_rows)}, kiểm tra {len(val_rows)}")

    tokenizer = AutoTokenizer.from_pretrained(args.model)
    model = AutoModelForSequenceClassification.from_pretrained(
        args.model, num_labels=len(LABELS), problem_type="multi_label_classification",
        id2label=dict(enumerate(LABELS)), label2id={l: i for i, l in enumerate(LABELS)}).to(device)
    if not args.train_embeddings:
        for param in model.base_model.embeddings.parameters():
            param.requires_grad = False
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    print(f"tham số được train: {trainable / 1e6:.0f}M / {sum(p.numel() for p in model.parameters()) / 1e6:.0f}M")

    y_train = np.stack([r["y"] for r in train_rows])
    pos = y_train.sum(0)
    pos_weight = torch.tensor(np.sqrt((len(y_train) - pos) / pos), dtype=torch.float32, device=device)
    loss_fn = torch.nn.BCEWithLogitsLoss(pos_weight=pos_weight)

    train_loader = batches(train_rows, tokenizer, args.max_len, args.batch_size, True)
    val_loader = batches(val_rows, tokenizer, args.max_len, args.batch_size * 2, False)
    y_val = np.stack([r["y"] for r in val_rows])

    optimizer = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=args.lr, weight_decay=0.01)
    total = len(train_loader) * args.epochs
    scheduler = get_linear_schedule_with_warmup(optimizer, math.ceil(total * 0.1), total)
    scaler = torch.amp.GradScaler(enabled=device.type == "cuda")

    args.out.mkdir(parents=True, exist_ok=True)
    history, best = [], (-1.0, 0)
    start = time.time()
    for epoch in range(1, args.epochs + 1):
        model.train()
        running = 0.0
        for step, batch in enumerate(train_loader, 1):
            labels = batch.pop("labels").to(device)
            batch = {k: v.to(device) for k, v in batch.items()}
            with torch.autocast(device_type=device.type, dtype=torch.float16, enabled=device.type == "cuda"):
                logits = model(**batch).logits
            loss = loss_fn(logits.float(), labels)
            optimizer.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(optimizer)
            scaler.update()
            scheduler.step()
            running += loss.item()
            if step % 50 == 0:
                print(f"  epoch {epoch} bước {step}/{len(train_loader)} loss {running / step:.4f}", flush=True)

        probs = predict_probs(model, val_loader, device)
        score = macro_f1(y_val, decode(probs, np.full(len(LABELS), 0.5)))
        history.append({"epoch": epoch, "train_loss": running / len(train_loader), "val_macro_f1@0.5": score})
        print(f"epoch {epoch}: loss {running / len(train_loader):.4f}, macro-F1 kiểm tra {score:.4f} "
              f"({(time.time() - start) / 60:.1f} phút)", flush=True)
        if score > best[0]:
            best = (score, epoch)
            model.save_pretrained(args.out)
            tokenizer.save_pretrained(args.out)

    # Ngưỡng từng nhãn chọn trên tập kiểm tra, với checkpoint tốt nhất.
    model = AutoModelForSequenceClassification.from_pretrained(args.out).to(device)
    probs = predict_probs(model, val_loader, device)
    thr = tune_thresholds(probs, y_val)
    pred = decode(probs, thr)
    _, _, f1, _ = f1_per_label(y_val, pred)
    meta = {
        "base_model": args.model,
        "labels": LABELS,
        "thresholds": dict(zip(LABELS, map(float, thr))),
        "best_epoch": best[1],
        "val_macro_f1@0.5": best[0],
        "val_macro_f1@tuned": macro_f1(y_val, pred),
        "val_f1_per_label": dict(zip(LABELS, map(float, f1))),
        "history": history,
        "train_csv_sha256": sha256(args.train_csv),
        "n_train": len(train_rows), "n_val": len(val_rows),
        "args": {k: str(v) for k, v in vars(args).items()},
        "minutes": round((time.time() - start) / 60, 1),
        "approved": False,
    }
    (args.out / "train_meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: meta[k] for k in ("best_epoch", "val_macro_f1@0.5", "val_macro_f1@tuned", "thresholds")},
                     ensure_ascii=False, indent=2))
    print(f"→ {args.out}")


if __name__ == "__main__":
    main()
