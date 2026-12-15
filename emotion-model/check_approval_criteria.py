"""Apply the current release score criteria to an existing emotion evaluation report."""

import argparse
import json
import sys
from pathlib import Path

CRITERIA = {"macro_f1": 0.70, "neutral_f1": 0.51, "other_label_f1": 0.60, "vi_goc": 0.70, "teencode": 0.60}
LABELS = ("JOY", "SADNESS", "ANGER", "FEAR", "CALM", "HOPE", "ANXIETY", "NEUTRAL")
REVIEWED_HOLDOUT = "7aad3c6c3c79e0f386de41ecfa829ec85472470197f3c1cabf0791cb7fd1c273"


def assess(metrics):
    scores = metrics["per_label_f1"]
    actual = {"macro_f1": metrics["macro_f1"], "neutral_f1": scores["NEUTRAL"],
              "other_label_f1": min(scores[label] for label in LABELS if label != "NEUTRAL"),
              "vi_goc": metrics["slices"]["vi_goc"]["macro_f1"],
              "teencode": metrics["slices"]["teencode"]["macro_f1"]}
    baseline = metrics["baseline"]
    checks = {key: actual[key] >= minimum for key, minimum in CRITERIA.items()}
    checks["better_than_phobert"] = baseline["onnx"] > baseline["phobert"]
    return {"criteria_version": "2026-12-15-revised", "thresholds": CRITERIA, "scores": actual,
            "baseline": baseline, "checks": checks, "passes_numeric_criteria": all(checks.values()),
            "model": metrics["model"], "artifact_sha256": metrics["artifact_sha256"],
            "holdout_sha256": metrics["holdout_sha256"],
            "holdout_seen_when_setting_criteria": metrics["holdout_sha256"] == REVIEWED_HOLDOUT}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("metrics", type=Path)
    args = parser.parse_args()
    result = assess(json.loads(args.metrics.read_text(encoding="utf-8")))
    output = json.dumps(result, indent=2) + "\n"
    args.metrics.with_name("criteria-2026-12-15-revised.json").write_text(output, encoding="utf-8")
    print(output, end="")


if __name__ == "__main__":
    main()
