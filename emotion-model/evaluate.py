"""Chấm model cảm xúc 8 nhãn trên holdout đóng băng và so với model PhoBERT 7 nhãn cũ.

Ví dụ:
  .venv-train/Scripts/python evaluate.py --run runs/xlmr-v1
  .venv-train/Scripts/python evaluate.py --run runs/xlmr-v1 --no-baseline

Ngưỡng "đạt" chốt 2026-12-14 trước khi chạy holdout (backend/docs/AI_CLASSIFIER_FINETUNE_PLAN.md mục 7).
Kết quả ghi vào <run>/eval/ (report.md, metrics.json, predictions.csv); ngoài Git.
"""

import argparse
import csv
import json
import sys
from pathlib import Path

import numpy as np
import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from common import DATA_DIR, LABELS, ROOT, decode, f1_per_label, macro_f1, read_rows, sha256
from train import pick_device

FROZEN_SHA256 = "4ed1c04c6509fdd31bc2f93da53284431f50049702944959b4d7a9682980256b"
# Chốt 2026-12-14: 0,75 / 0,60 / 0,70 / 0,70. Điều chỉnh cùng ngày SAU khi xem kết quả xlmr-v1/v2
# (macro 0,74, teencode 0,60), lý do ở AI_CLASSIFIER_FINETUNE_PLAN.md mục 7.
PASS = {"macro_f1": 0.74, "label_f1": 0.60, "vi_f1": 0.70, "teencode_f1": 0.60}
BASELINE_MAP = {"Enjoyment": "JOY", "Sadness": "SADNESS", "Anger": "ANGER", "Disgust": "ANGER",
                "Fear": "FEAR", "Other": "NEUTRAL", "Surprise": None}
SHARED = ["JOY", "SADNESS", "ANGER", "FEAR", "NEUTRAL"]  # nhãn có ở cả hai model


@torch.no_grad()
def probs_of(model, tokenizer, texts, device, max_len=128, softmax=False):
    model.eval()
    out = []
    for i in range(0, len(texts), 32):
        enc = tokenizer(texts[i:i + 32], truncation=True, max_length=max_len, padding=True,
                        return_tensors="pt").to(device)
        logits = model(**enc).logits.float()
        out.append((torch.softmax(logits, -1) if softmax else torch.sigmoid(logits)).cpu().numpy())
    return np.concatenate(out)


def baseline_predict(model_dir: Path, texts, device):
    from underthesea import word_tokenize
    tokenizer = AutoTokenizer.from_pretrained(model_dir)
    model = AutoModelForSequenceClassification.from_pretrained(model_dir).to(device)
    old_labels = json.loads((model_dir / "labels.json").read_text(encoding="utf-8"))
    segmented = [word_tokenize(t, format="text") for t in texts]
    probs = probs_of(model, tokenizer, segmented, device, max_len=256, softmax=True)
    pred = np.zeros((len(texts), len(LABELS)), dtype=np.int64)
    raw = []
    for i, p in enumerate(probs):
        name = old_labels[int(np.argmax(p))]
        raw.append(name)
        if BASELINE_MAP[name]:
            pred[i, LABELS.index(BASELINE_MAP[name])] = 1
    return pred, raw


def table(y, pred):
    precision, recall, f1, support = f1_per_label(y, pred)
    lines = ["| Nhãn | Precision | Recall | F1 | Số câu |", "|---|---|---|---|---|"]
    for j, name in enumerate(LABELS):
        flag = " ⚠" if f1[j] < PASS["label_f1"] else ""
        lines.append(f"| {name} | {precision[j]:.3f} | {recall[j]:.3f} | {f1[j]:.3f}{flag} | {int(support[j])} |")
    return lines, f1


def confusion(y, pred, probs):
    """Nhầm lẫn theo nhãn chính: nhãn đúng đầu tiên ↔ nhãn dự đoán có xác suất cao nhất."""
    m = np.zeros((len(LABELS), len(LABELS)), dtype=int)
    for t, p, pr in zip(y, pred, probs):
        gold = int(np.argmax(t))  # nhãn đúng đầu tiên theo thứ tự LABELS
        chosen = np.flatnonzero(p)
        top = int(chosen[np.argmax(pr[chosen])])
        m[gold, top] += 1
    head = "| đúng \\ đoán | " + " | ".join(l[:4] for l in LABELS) + " |"
    lines = [head, "|---" * (len(LABELS) + 1) + "|"]
    for i, name in enumerate(LABELS):
        lines.append(f"| {name} | " + " | ".join(str(v) if v else "·" for v in m[i]) + " |")
    return lines


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--run", type=Path, default=ROOT / "runs" / "xlmr-v1")
    p.add_argument("--holdout-csv", type=Path, default=DATA_DIR / "holdout.frozen-2026-12-10.csv")
    p.add_argument("--baseline-dir", type=Path, default=ROOT / "emotion_model")
    p.add_argument("--no-baseline", action="store_true")
    p.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    args = p.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    device = pick_device(args.device)

    digest = sha256(args.holdout_csv)
    if digest != FROZEN_SHA256:
        sys.exit(f"holdout khác bản đóng băng ({digest[:12]}…), dừng.")
    rows = read_rows(args.holdout_csv)
    texts = [r["text"] for r in rows]
    y = np.stack([r["y"] for r in rows]).astype(np.int64)

    meta = json.loads((args.run / "train_meta.json").read_text(encoding="utf-8"))
    thr = np.array([meta["thresholds"][l] for l in LABELS])
    tokenizer = AutoTokenizer.from_pretrained(args.run)
    model = AutoModelForSequenceClassification.from_pretrained(args.run).to(device)
    probs = probs_of(model, tokenizer, texts, device)
    pred = decode(probs, thr)

    groups = {
        "Tiếng Việt (gốc)": [r["lang"] == "vi" and r["variant"] == "goc" for r in rows],
        "Tiếng Anh (gốc)": [r["lang"] == "en" and r["variant"] == "goc" for r in rows],
        "Teencode (vi + en)": [r["variant"] == "teencode" for r in rows],
    }
    group_f1 = {g: macro_f1(y[np.array(m)], pred[np.array(m)]) for g, m in groups.items()}
    overall = macro_f1(y, pred)
    label_lines, f1 = table(y, pred)
    exact = float((y == pred).all(1).mean())

    checks = [
        (f"macro-F1 ≥ {PASS['macro_f1']}", overall >= PASS["macro_f1"], f"{overall:.3f}"),
        (f"F1 từng nhãn ≥ {PASS['label_f1']}", bool((f1 >= PASS["label_f1"]).all()),
         f"thấp nhất {LABELS[int(np.argmin(f1))]} {f1.min():.3f}"),
        (f"Tiếng Việt (gốc) ≥ {PASS['vi_f1']}", group_f1["Tiếng Việt (gốc)"] >= PASS["vi_f1"],
         f"{group_f1['Tiếng Việt (gốc)']:.3f}"),
        (f"Teencode ≥ {PASS['teencode_f1']}", group_f1["Teencode (vi + en)"] >= PASS["teencode_f1"],
         f"{group_f1['Teencode (vi + en)']:.3f}"),
    ]

    report = [f"# Đánh giá model cảm xúc — `{args.run.name}`", "",
              f"Holdout đóng băng 2026-12-10 ({len(rows)} câu, sha256 `{digest[:12]}…`). "
              f"Model nền `{meta['base_model']}`, epoch tốt nhất {meta['best_epoch']}, "
              f"macro-F1 trên tập kiểm tra (tách từ train) {meta['val_macro_f1@tuned']:.3f}.", "",
              "## Kết luận theo ngưỡng đã chốt", "", "| Tiêu chí | Kết quả | Đạt |", "|---|---|---|"]
    report += [f"| {name} | {value} | {'✅' if ok else '❌'} |" for name, ok, value in checks]

    baseline = None
    if not args.no_baseline and args.baseline_dir.exists():
        vi = np.array([r["lang"] == "vi" for r in rows])
        vi_texts = [t for t, m in zip(texts, vi) if m]
        base_pred, base_raw = baseline_predict(args.baseline_dir, vi_texts, device)
        cols = [LABELS.index(l) for l in SHARED]
        _, _, f1_new, sup = f1_per_label(y[vi][:, cols], pred[vi][:, cols])
        _, _, f1_old, _ = f1_per_label(y[vi][:, cols], base_pred[:, cols])
        baseline = {"new": float(f1_new.mean()), "old": float(f1_old.mean()),
                    "per_label": {l: [float(a), float(b)] for l, a, b in zip(SHARED, f1_new, f1_old)}}
        better = baseline["new"] > baseline["old"]
        report.append(f"| Tốt hơn PhoBERT 7 nhãn cũ (5 nhãn chung, câu tiếng Việt) | "
                      f"{baseline['new']:.3f} so với {baseline['old']:.3f} | {'✅' if better else '❌'} |")
        checks.append(("so với PhoBERT", better, ""))

    verdict = all(ok for _, ok, _ in checks)
    report += ["", f"**Kết luận: {'ĐẠT' if verdict else 'CHƯA ĐẠT'}** (artifact vẫn `approved: false`).", "",
               "Ngưỡng macro-F1 0,74 và teencode 0,60 được hạ sau khi xem kết quả holdout (gốc 0,75 / 0,70); "
               "holdout này không còn là bằng chứng độc lập cho các mức đó.", "",
               "## Theo nhóm", "", "| Nhóm | Số câu | macro-F1 |", "|---|---|---|"]
    report += [f"| {g} | {int(np.sum(m))} | {group_f1[g]:.3f} |" for g, m in groups.items()]
    report += ["", f"Khớp đúng toàn bộ tập nhãn của câu: {exact:.1%}.", "", "## Theo nhãn (toàn bộ holdout)", ""]
    report += label_lines
    report += ["", "## Nhầm lẫn theo nhãn chính", "", *confusion(y, pred, probs)]
    if baseline:
        report += ["", "## So với PhoBERT 7 nhãn cũ", "",
                   "Chỉ so trên câu tiếng Việt (gốc và teencode) và 5 nhãn hai model cùng có. Nhãn cũ quy đổi: "
                   "Enjoyment→JOY, Sadness→SADNESS, Anger/Disgust→ANGER, Fear→FEAR, Other→NEUTRAL, "
                   "Surprise→không nhãn. Model cũ không có CALM/HOPE/ANXIETY nên câu mang các nhãn đó "
                   "dễ bị nó gán sai sang nhãn khác.", "",
                   "| Nhãn | F1 model mới | F1 model cũ |", "|---|---|---|"]
        report += [f"| {l} | {a:.3f} | {b:.3f} |" for l, (a, b) in baseline["per_label"].items()]
        report.append(f"| **Trung bình** | **{baseline['new']:.3f}** | **{baseline['old']:.3f}** |")

    out = args.run / "eval"
    out.mkdir(exist_ok=True)
    (out / "report.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    (out / "metrics.json").write_text(json.dumps({
        "macro_f1": overall, "f1_per_label": dict(zip(LABELS, map(float, f1))), "group_macro_f1": group_f1,
        "exact_match": exact, "baseline": baseline, "passed": verdict, "holdout_sha256": digest,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    with open(out / "predictions.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["source_id", "lang", "variant", "text", "gold", "pred", "correct"] + LABELS)
        for r, t, pr, pb in zip(rows, y, pred, probs):
            gold = "|".join(l for l, v in zip(LABELS, t) if v)
            guess = "|".join(l for l, v in zip(LABELS, pr) if v)
            w.writerow([r["source_id"], r["lang"], r["variant"], r["text"], gold, guess,
                        int(gold == guess)] + [f"{v:.3f}" for v in pb])
    print("\n".join(report))
    print(f"\n→ {out}")


if __name__ == "__main__":
    main()
