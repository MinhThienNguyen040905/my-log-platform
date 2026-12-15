"""Freeze the reviewed synthetic holdout and evaluate the deployment ONNX artifact."""
import argparse
import csv
import json
import os
import sys

import numpy as np
import torch

from common import LABELS, ROOT, decode, f1_per_label, macro_f1, read_rows, sha256
from check_approval_criteria import CRITERIA, assess
from evaluate import PASS, SHARED, baseline_predict, confusion

FOLDER = ROOT.parent / "classifier-data" / "out" / "emotion-independent-gateway"
MODEL_DIR = ROOT / "runs" / "xlmr-v2" / "onnx"
FIELDS = ["source_id", "id", "lang", "variant", "text", "labels", "provider_model"]


def freeze(folder):
    with (folder / "review.csv").open(encoding="utf-8-sig", newline="") as stream:
        reviewed = list(csv.DictReader(stream))
    if not reviewed or len({r["id"] for r in reviewed}) != len(reviewed):
        raise ValueError("Empty review sheet or duplicate IDs")
    rows = []
    for row in reviewed:
        final = (row["final_labels"] or "").strip().upper()
        if final == "BO":
            continue
        if final == "OK":
            final = row["suggested_labels"].strip().upper()
        labels = [label.strip() for label in final.split("|")]
        if (not 1 <= len(labels) <= 3 or len(labels) != len(set(labels))
                or any(label not in LABELS for label in labels)
                or ("NEUTRAL" in labels and len(labels) > 1)):
            raise ValueError(f"Missing or invalid review labels for {row['id']}")
        rows.append({**{key: row[key] for key in FIELDS if key != "labels"}, "labels": "|".join(labels)})
    if not rows:
        raise ValueError("No retained examples")
    path = folder / "holdout.frozen.csv"
    if path.exists():
        with path.open(encoding="utf-8", newline="") as stream:
            if list(csv.DictReader(stream)) != rows:
                raise ValueError("The review sheet differs from the existing frozen holdout")
    else:
        with path.open("x", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows(rows)
    return path


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--confirmation", action="store_true", help="evaluate the new set against the revised criteria")
    mode.add_argument("--revised", action="store_true", help="rescore the existing frozen set using the revised criteria")
    args = parser.parse_args()
    folder = FOLDER.with_name("emotion-confirmation-gateway") if args.confirmation else FOLDER
    path = freeze(folder)
    rows = read_rows(path)
    os.environ["MYLOG_EMOTION_MODEL_DIR"] = str(MODEL_DIR)
    os.environ["MYLOG_EMOTION_CLASSIFIER_TOKEN"] = "offline-synthetic-eval"
    os.environ["MYLOG_EMOTION_ALLOW_UNAPPROVED"] = "true"
    import serve

    if serve.LABELS != LABELS:
        raise ValueError("Unexpected label order in model metadata")
    print(f"Frozen {len(rows)} rows, SHA-256 {sha256(path)}. Scoring {serve.META['version']}.", flush=True)
    y = np.stack([row["y"] for row in rows]).astype(np.int64)
    probs = np.stack([serve.probabilities(serve.chunk(row["text"])).max(0) for row in rows])
    # Use the established eight-label decoder for the pass criteria. The API has a different output contract.
    pred = decode(probs, serve.THRESHOLDS)
    vi = np.array([row["lang"] == "vi" for row in rows])
    teen = np.array([row["variant"] == "teencode" for row in rows])
    groups = {"vi_goc": vi & ~teen, "en_goc": ~vi & ~teen, "teencode": teen}
    slices = {name: {"rows": int(mask.sum()), "macro_f1": macro_f1(y[mask], pred[mask])}
              for name, mask in groups.items()}
    precision, recall, f1, support = f1_per_label(y, pred)
    print("ONNX scoring done. Running PhoBERT comparison.", flush=True)
    old, _ = baseline_predict(ROOT / "emotion_model", [r["text"] for r, keep in zip(rows, vi) if keep],
                              torch.device("cpu"))
    cols = [LABELS.index(label) for label in SHARED]
    baseline = {"onnx": float(f1_per_label(y[vi][:, cols], pred[vi][:, cols])[2].mean()),
                "phobert": float(f1_per_label(y[vi][:, cols], old[:, cols])[2].mean())}
    overall = macro_f1(y, pred)
    checks = {"macro_f1": overall >= PASS["macro_f1"], "per_label": bool(np.all(f1 >= PASS["label_f1"])),
              "vi_goc": slices["vi_goc"]["macro_f1"] >= PASS["vi_f1"],
              "teencode": slices["teencode"]["macro_f1"] >= PASS["teencode_f1"],
              "phobert": baseline["onnx"] > baseline["phobert"]}
    active = [j for j, label in enumerate(LABELS) if label != "NEUTRAL"]
    api_pred = np.zeros_like(pred)
    for i, scores in enumerate(probs):
        passing = sorted((j for j in active if scores[j] >= serve.THRESHOLDS[j]), key=lambda j: -scores[j])
        api_pred[i, passing[:serve.MAX_EMOTIONS]] = 1
    out = folder / ("eval-revised" if args.revised else "eval")
    out.mkdir(exist_ok=True)
    metrics = {"model": serve.META["version"], "artifact_sha256": serve.META["artifact_sha256"],
               "holdout_sha256": sha256(path), "rows": len(rows), "macro_f1": overall, "slices": slices,
               "per_label_f1": dict(zip(LABELS, map(float, f1))), "baseline": baseline, "checks": checks,
               "passed": all(checks.values()), "api_macro_f1_7_labels": macro_f1(y[:, active], api_pred[:, active]),
               "api_empty_predictions": int((api_pred.sum(1) == 0).sum())}
    lowest_label = f1.min()
    label_line = f"| F1 nhãn thấp nhất | {lowest_label:.3f} | {PASS['label_f1']:.2f} | {checks['per_label']} |"
    macro_threshold = PASS["macro_f1"]
    if args.confirmation or args.revised:
        result = assess(metrics)
        if args.confirmation and result["holdout_seen_when_setting_criteria"]:
            raise ValueError("Confirmation requires a new holdout")
        revised = result["checks"]
        metrics.update(checks=revised, passed=result["passes_numeric_criteria"],
                       criteria_version=result["criteria_version"], thresholds=CRITERIA,
                       holdout_seen_when_setting_criteria=result["holdout_seen_when_setting_criteria"])
        macro_threshold = CRITERIA["macro_f1"]
        label_line = (f"| F1 NEUTRAL | {result['scores']['neutral_f1']:.3f} | {CRITERIA['neutral_f1']:.2f} | {revised['neutral_f1']} |\n"
                      f"| F1 thấp nhất trong 7 nhãn còn lại | {result['scores']['other_label_f1']:.3f} | "
                      f"{CRITERIA['other_label_f1']:.2f} | {revised['other_label_f1']} |")
        checks = {**revised, "phobert": revised["better_than_phobert"]}
    (out / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    lines = [f"# Eval độc lập — {metrics['model']}", "", f"{len(rows)} câu, SHA-256 `{metrics['holdout_sha256']}`.",
             f"Artifact SHA-256 `{metrics['artifact_sha256']}`.", "",
             f"**{'ĐẠT' if metrics['passed'] else 'CHƯA ĐẠT'}** theo ngưỡng đã chốt.", "",
             "| Tiêu chí | Kết quả | Ngưỡng | Đạt |", "|---|---:|---:|:---:|",
             f"| Macro-F1 | {overall:.3f} | {macro_threshold:.2f} | {checks['macro_f1']} |",
             label_line,
             f"| Việt gốc | {slices['vi_goc']['macro_f1']:.3f} | {PASS['vi_f1']:.2f} | {checks['vi_goc']} |",
             f"| Teencode | {slices['teencode']['macro_f1']:.3f} | {PASS['teencode_f1']:.2f} | {checks['teencode']} |",
             f"| 5 nhãn chung trên câu Việt | {baseline['onnx']:.3f} | > {baseline['phobert']:.3f} (PhoBERT) | {checks['phobert']} |",
             "", f"Macro-F1 Anh gốc {slices['en_goc']['macro_f1']:.3f}.",
             f"Đầu ra API 7 nhãn có macro-F1 {metrics['api_macro_f1_7_labels']:.3f} và {metrics['api_empty_predictions']} kết quả rỗng.",
             "", "Điểm dùng xét đạt áp dụng bộ giải mã 8 nhãn của phép chấm cũ cho xác suất ONNX. Service bỏ `NEUTRAL` ở đầu ra API.",
             "", "| Nhãn | Precision | Recall | F1 | Số mẫu |", "|---|---:|---:|---:|---:|"]
    if metrics.get("holdout_seen_when_setting_criteria"):
        lines[7:7] = ["Bộ chấm này đã được xem trước khi chốt ngưỡng sửa. Kết quả là phép chấm lại trên cùng dữ liệu.", ""]
    lines += [f"| {label} | {p:.3f} | {r:.3f} | {f:.3f} | {int(n)} |"
              for label, p, r, f, n in zip(LABELS, precision, recall, f1, support)]
    lines += ["", "## Ma trận nhầm theo nhãn chính", "", *confusion(y, pred, probs)]
    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    with (out / "predictions.csv").open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["id", "lang", "variant", "gold", "predicted", "api_predicted"])
        for row, guess, api_guess in zip(rows, pred, api_pred):
            writer.writerow([row["id"], row["lang"], row["variant"], row["labels"],
                             "|".join(label for label, flag in zip(LABELS, guess) if flag),
                             "|".join(label for label, flag in zip(LABELS, api_guess) if flag)])
    print(json.dumps(metrics, indent=2), flush=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
