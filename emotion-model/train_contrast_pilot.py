"""Evaluate a small output-head update from reviewed contrast pairs and replay data."""
import argparse
import collections
import csv
import hashlib
import json
import os
import random
import sys
from pathlib import Path

import numpy as np
import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from common import DATA_DIR, LABELS, NEUTRAL, ROOT, decode, f1_per_label, macro_f1, read_rows, sha256
from train import split

REVIEW = DATA_DIR.parent / "emotion-train-contrast-v1" / "review.csv"
BASE = ROOT / "runs" / "xlmr-v2"
OUT = ROOT / "runs" / "xlmr-v3-contrast-pilot"
FIELDS = ["text", "labels", "lang", "variant", "source_id", "provider_model"]


def reviewed_pairs():
    grouped = collections.defaultdict(list)
    edits = []
    with REVIEW.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            final = row["final_labels"].strip().upper()
            if final == "BO":
                continue
            if final == "OK":
                final = row["suggested_labels"]
            if final == "NEUTRAK" and row["pair_id"] == "contrast-vi-12" and row["suggested_labels"] == "NEUTRAL":
                edits.append({"pair_id": row["pair_id"], "from": final, "to": "NEUTRAL"})
                final = "NEUTRAL"
            labels = [label.strip() for label in final.split("|")]
            if (not 1 <= len(labels) <= 3 or set(labels) - set(LABELS) or len(set(labels)) != len(labels)
                    or ("NEUTRAL" in labels and len(labels) > 1)):
                raise ValueError(f"Invalid review label for {row['pair_id']}")
            grouped[row["pair_id"]].append({"text": row["text"], "labels": "|".join(labels), "lang": row["lang"],
                                            "variant": "goc", "source_id": row["pair_id"],
                                            "provider_model": "codex-reviewed-contrast-v1"})
    strata = collections.defaultdict(list)
    for pair, rows in sorted(grouped.items()):
        emotions = [r["labels"] for r in rows if r["labels"] != "NEUTRAL"]
        if len(rows) != 2 or len(emotions) != 1 or len({r["lang"] for r in rows}) != 1:
            raise ValueError(f"Expected two comparable examples in {pair}")
        strata[rows[0]["lang"], emotions[0]].append(pair)
    rng = random.Random(42)
    check_ids = set()
    for ids in strata.values():
        if len(ids) < 3:
            raise ValueError("Expected at least three pairs per stratum")
        check_ids.update(rng.sample(ids, 2))
    return ([r for pair, rows in grouped.items() if pair not in check_ids for r in rows],
            [r for pair, rows in grouped.items() if pair in check_ids for r in rows], edits)


def write_rows(path: Path, rows):
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


@torch.no_grad()
def features(rows, model, tokenizer):
    result = []
    for start in range(0, len(rows), 16):
        batch = tokenizer([r["text"] for r in rows[start:start + 16]], padding=True, truncation=True,
                          max_length=128, return_tensors="pt")
        hidden = model.base_model(**batch).last_hidden_state[:, 0, :]
        result.append(model.classifier.dense(hidden).tanh())
    return torch.cat(result).clone(), torch.from_numpy(np.stack([r["y"] for r in rows]))


def score(head, x, y, thresholds):
    with torch.no_grad():
        probs = head(x).sigmoid().numpy()
    actual = y.numpy()
    pred = decode(probs, thresholds)
    emotional = actual[:, NEUTRAL] == 0
    return {"macro_f1": macro_f1(actual, pred), "neutral_f1": float(f1_per_label(actual, pred)[2][NEUTRAL]),
            "false_neutral": int(pred[emotional, NEUTRAL].sum()), "emotional_rows": int(emotional.sum()),
            "exact_matches": int((pred == actual).all(axis=1).sum())}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=OUT)
    out = parser.parse_args().out
    os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
    torch.manual_seed(42)
    torch.set_num_threads(min(6, torch.get_num_threads()))
    meta = json.loads((BASE / "train_meta.json").read_text(encoding="utf-8"))
    train_file = DATA_DIR / "train.csv"
    if sha256(train_file) != meta["train_csv_sha256"]:
        raise ValueError("Original train data does not match xlmr-v2 metadata")
    original = read_rows(train_file)
    train, validation = split(original, float(meta["args"]["val_ratio"]), int(meta["args"]["seed"]))
    if (len(train), len(validation)) != (meta["n_train"], meta["n_val"]):
        raise ValueError("Could not reproduce the original validation split")
    additions, check, edits = reviewed_pairs()
    out.mkdir(parents=True, exist_ok=False)
    write_rows(out / "train.csv", train + additions)
    write_rows(out / "contrast-check.csv", check)
    strata = collections.defaultdict(list)
    for row in train:
        if row["variant"] == "goc":
            strata[row["lang"], row["labels"].split("|")[0]].append(row)
    rng = random.Random(42)
    replay = [row for group in strata.values() for row in rng.sample(group, min(12, len(group)))]
    write_rows(out / "pilot-fit.csv", replay + additions)
    print(f"Merged train {len(train) + len(additions)}, fit {len(replay) + len(additions)}, "
          f"original validation {len(validation)}, contrast check {len(check)}.", flush=True)

    tokenizer = AutoTokenizer.from_pretrained(BASE, local_files_only=True)
    model = AutoModelForSequenceClassification.from_pretrained(BASE, local_files_only=True).eval()
    head = model.classifier.out_proj
    thresholds = np.array([meta["thresholds"][label] for label in LABELS])
    x_fit, y_fit = features(read_rows(out / "pilot-fit.csv"), model, tokenizer)
    x_val, y_val = features(validation, model, tokenizer)
    x_check, y_check = features(read_rows(out / "contrast-check.csv"), model, tokenizer)
    print("Encoder features ready. Updating the final linear layer.", flush=True)
    before = {"original_validation": score(head, x_val, y_val, thresholds),
              "new_contrast_check": score(head, x_check, y_check, thresholds)}
    optimizer = torch.optim.AdamW(head.parameters(), lr=5e-4)
    criterion = torch.nn.BCEWithLogitsLoss()
    losses = []
    for _ in range(5):
        total = 0.0
        for ids in torch.randperm(len(x_fit)).split(16):
            loss = criterion(head(x_fit[ids]), y_fit[ids])
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            total += loss.item() * len(ids)
        losses.append(total / len(x_fit))
    after = {"original_validation": score(head, x_val, y_val, thresholds),
             "new_contrast_check": score(head, x_check, y_check, thresholds)}
    torch.save(head.state_dict(), out / "output-head.pt")
    with (BASE / "model.safetensors").open("rb") as checkpoint:
        checkpoint_hash = hashlib.file_digest(checkpoint, "sha256").hexdigest()
    report = {"version": "xlmr-v3-contrast-pilot", "approved": False, "training": "output projection only",
              "base_checkpoint_sha256": checkpoint_hash, "review_sha256": sha256(REVIEW),
              "review_normalizations": edits, "review_rows": len(additions) + len(check),
              "merged_train_rows": len(train) + len(additions), "contrast_fit_rows": len(additions),
              "replay_rows": len(replay), "original_validation_rows": len(validation),
              "contrast_check_rows": len(check), "loss_by_epoch": losses, "before": before, "after": after}
    (out / "metrics.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
