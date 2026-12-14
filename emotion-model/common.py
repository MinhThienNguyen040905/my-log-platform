"""Phần dùng chung cho train.py và evaluate.py của model cảm xúc 8 nhãn.

Chỉ dùng dữ liệu synthetic từ classifier-data/; không đưa nhật ký thật vào đây.
"""

import csv
import hashlib
from pathlib import Path

import numpy as np

LABELS = ["JOY", "SADNESS", "ANGER", "FEAR", "CALM", "HOPE", "ANXIETY", "NEUTRAL"]
NEUTRAL = LABELS.index("NEUTRAL")
MAX_LABELS = 3

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT.parent / "classifier-data" / "out" / "emotion"


def read_rows(path: Path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        r["y"] = encode(r["labels"])
    return rows


def encode(labels: str) -> np.ndarray:
    y = np.zeros(len(LABELS), dtype=np.float32)
    for name in labels.split("|"):
        y[LABELS.index(name.strip())] = 1.0
    return y


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def decode(probs: np.ndarray, thresholds: np.ndarray) -> np.ndarray:
    """Xác suất (n, 8) → nhãn 0/1 theo luật dữ liệu: 1–3 nhãn, NEUTRAL chỉ đứng một mình."""
    pred = np.zeros_like(probs, dtype=np.int64)
    for i, p in enumerate(probs):
        chosen = [j for j in np.argsort(-p) if p[j] >= thresholds[j]][:MAX_LABELS]
        if not chosen:
            chosen = [int(np.argmax(p))]
        if NEUTRAL in chosen and len(chosen) > 1:
            chosen = [j for j in chosen if j != NEUTRAL]
        pred[i, chosen] = 1
    return pred


def f1_per_label(y_true: np.ndarray, y_pred: np.ndarray):
    tp = (y_true * y_pred).sum(0)
    fp = ((1 - y_true) * y_pred).sum(0)
    fn = (y_true * (1 - y_pred)).sum(0)
    precision = np.divide(tp, tp + fp, out=np.zeros_like(tp, dtype=float), where=(tp + fp) > 0)
    recall = np.divide(tp, tp + fn, out=np.zeros_like(tp, dtype=float), where=(tp + fn) > 0)
    f1 = np.divide(2 * precision * recall, precision + recall,
                   out=np.zeros_like(tp, dtype=float), where=(precision + recall) > 0)
    support = y_true.sum(0)
    return precision, recall, f1, support


def macro_f1(y_true, y_pred) -> float:
    _, _, f1, support = f1_per_label(y_true, y_pred)
    present = support > 0
    return float(f1[present].mean()) if present.any() else 0.0
