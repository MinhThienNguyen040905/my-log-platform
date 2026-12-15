"""Diagnose XLM-R thresholds on the original training validation split only."""
import json
import os
import sys

import numpy as np

from common import DATA_DIR, LABELS, NEUTRAL, ROOT, decode, f1_per_label, macro_f1, read_rows, sha256
from train import split, tune_thresholds


def score(y, probs, thresholds):
    predicted = decode(probs, thresholds)
    non_neutral = y[:, NEUTRAL] == 0
    emotion_cols = [i for i in range(len(LABELS)) if i != NEUTRAL]
    api_empty = ~(probs[:, emotion_cols] >= thresholds[emotion_cols]).any(axis=1)
    _, _, f1, _ = f1_per_label(y, predicted)
    return {"macro_f1": macro_f1(y, predicted), "neutral_f1": float(f1[NEUTRAL]),
            "false_neutral": int(predicted[non_neutral, NEUTRAL].sum()),
            "api_empty_when_non_neutral": int(api_empty[non_neutral].sum())}


def main():
    run = ROOT / "runs" / "xlmr-v2"
    meta = json.loads((run / "train_meta.json").read_text(encoding="utf-8"))
    train_file = DATA_DIR / "train.csv"
    digest = sha256(train_file)
    if digest != meta["train_csv_sha256"]:
        raise ValueError("Train CSV does not match the model's original input")
    fit, validation = split(read_rows(train_file), float(meta["args"]["val_ratio"]), int(meta["args"]["seed"]))
    if len(fit) != meta["n_train"] or len(validation) != meta["n_val"]:
        raise ValueError("Unexpected training or validation size")
    # Preserve source groups, including teencode variants, when separating threshold selection and check.
    calibrate, check = split(validation, 0.5, 42)
    os.environ["MYLOG_EMOTION_MODEL_DIR"] = str(run / "onnx")
    os.environ["MYLOG_EMOTION_CLASSIFIER_TOKEN"] = "offline-validation-only"
    os.environ["MYLOG_EMOTION_ALLOW_UNAPPROVED"] = "true"
    import serve

    if serve.LABELS != LABELS or serve.META["train_csv_sha256"] != digest:
        raise ValueError("Unexpected artifact label order or training data")

    def inputs(rows):
        return (np.stack([r["y"] for r in rows]).astype(np.int64),
                np.stack([serve.probabilities(serve.chunk(r["text"])).max(axis=0) for r in rows]))

    print(f"Validation {len(validation)} rows. Selection {len(calibrate)}, check {len(check)}.", flush=True)
    y_cal, p_cal = inputs(calibrate)
    y_check, p_check = inputs(check)
    current = serve.THRESHOLDS
    neutral_only = current.copy()
    best = score(y_cal, p_cal, current)["macro_f1"]
    for value in np.round(np.arange(0.20, 0.81, 0.05), 2):
        trial = current.copy()
        trial[NEUTRAL] = value
        result = score(y_cal, p_cal, trial)["macro_f1"]
        if result > best + 1e-9:
            best, neutral_only = result, trial
    candidates = {"current": current, "neutral_only": neutral_only, "retune_all": tune_thresholds(p_cal, y_cal)}
    report = {"model": serve.META["version"], "artifact_sha256": serve.META["artifact_sha256"],
              "train_sha256": digest, "validation_rows": len(validation), "calibration_rows": len(calibrate),
              "check_rows": len(check), "check_non_neutral_rows": int((y_check[:, NEUTRAL] == 0).sum()),
              "original_validation_used_for_checkpoint_selection": True,
              "variants": {name: {"thresholds": dict(zip(LABELS, map(float, thresholds))),
                                   "calibration": score(y_cal, p_cal, thresholds),
                                   "check": score(y_check, p_check, thresholds)}
                           for name, thresholds in candidates.items()}}
    destination = run / "threshold-validation.json"
    destination.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
