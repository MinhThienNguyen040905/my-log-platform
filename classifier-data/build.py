"""Bước 4: dựng train.csv và holdout.csv từ nhãn đã gán và bảng đã duyệt, thêm biến thể teencode.

  python build.py --task emotion

- holdout: CHỈ mẫu đã duyệt trong review_holdout.csv (final_labels = "ok" / nhãn mới / "bo").
- train: dòng đã duyệt (review_train_keep / _dropped / _disagree.csv) theo người duyệt; còn lại theo luật
  decision.py: "keep" lấy nhãn chốt chặn, "review" chưa duyệt / chất lượng không đạt / chưa qua chốt chặn thì bỏ.
- teencode: tạo từ mẫu đã có nhãn (giữ nhãn), train ~1.200 (vi 900, en 300), holdout ~100 (vi 70, en 30).
Cột: text, labels (cách nhau "|"), lang, variant (goc/teencode), source_id, provider_model.
"""
import argparse
import collections
import csv
import random

import emotion_task
import teencode
from common import OUT, read_gates, read_jsonl
from decision import decide

TASKS = {"emotion": emotion_task}
TEEN = {"train": {"vi": 900, "en": 300}, "holdout": {"vi": 70, "en": 30}}


def reviewed(path, labels: list[str]) -> dict[str, list[str] | None]:
    """id → nhãn cuối (None = bỏ). Dòng chưa điền final_labels không có trong kết quả."""
    out = {}
    if not path.exists():
        return out
    with path.open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            final = (row.get("final_labels") or "").strip()
            if not final:
                continue
            if final.lower() == "bo":
                out[row["id"]] = None
            elif final.lower() == "ok":
                out[row["id"]] = row["ai_labels"].split("|")
            else:
                values = [v.strip().upper() for v in final.split("|") if v.strip().upper() in labels]
                out[row["id"]] = values or None
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--task", choices=TASKS, required=True)
    ap.add_argument("--seed", type=int, default=13)
    args = ap.parse_args()
    task, folder = TASKS[args.task], OUT / args.task
    rows = {r["id"]: r for r in read_jsonl(folder / "clean.jsonl")}
    ai = {r["id"]: r["ai_labels"] for r in read_jsonl(folder / "labels.jsonl")}
    gates = read_gates(folder)
    hold_review = reviewed(folder / "review_holdout.csv", task.LABELS)
    # người duyệt có thể sửa / bỏ câu "keep" và cứu câu "drop_quality"; ô trống = theo luật decision.py
    train_review = {}
    for sheet in ("review_train_keep.csv", "review_train_dropped.csv", "review_train_disagree.csv"):
        train_review.update(reviewed(folder / sheet, task.LABELS))

    data = {"train": [], "holdout": []}
    skipped = collections.Counter()
    for rid, row in rows.items():
        if row["split"] == "holdout":
            if rid not in hold_review:
                skipped["holdout chưa duyệt"] += 1
                continue
            labels = hold_review[rid]
        else:
            result = decide(row, ai.get(rid), gates.get(rid))
            if result["decision"] == "pending":
                skipped["train chưa qua chốt chặn"] += 1
                continue
            if rid in train_review:  # người đã duyệt thì theo người
                labels = train_review[rid]
            elif result["decision"] == "drop_quality":
                skipped["train chất lượng không đạt"] += 1
                continue
            elif result["decision"] == "review":
                skipped["train chốt chặn không chắc, chưa duyệt"] += 1
                continue
            else:
                labels = result["labels"]
        if not labels:
            skipped["bị bỏ khi duyệt"] += 1
            continue
        data[row["split"]].append({"text": row["text"], "labels": "|".join(labels), "lang": row["lang"],
                                   "variant": "goc", "source_id": rid, "provider_model": row["provider_model"]})

    for split, quota in TEEN.items():
        # mỗi phần một bộ số ngẫu nhiên riêng: train có thêm mẫu thì teencode của holdout (đã đóng băng) không đổi
        rng = random.Random(f"{args.seed}-{split}")
        data[split].sort(key=lambda r: r["source_id"])
        for lang, n in quota.items():
            pool = [r for r in data[split] if r["lang"] == lang]
            for base in rng.sample(pool, min(n, len(pool))):
                data[split].append({**base, "text": teencode.convert(base["text"], lang, rng), "variant": "teencode"})

    for split, items in data.items():
        random.Random(f"{args.seed}-{split}-order").shuffle(items)
        path = folder / f"{split}.csv"
        with path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=["text", "labels", "lang", "variant", "source_id", "provider_model"])
            writer.writeheader()
            writer.writerows(items)
        counts = collections.Counter(label for r in items for label in r["labels"].split("|"))
        print(f"{split}: {len(items)} mẫu → {path}")
        print("   ", dict(sorted(counts.items())), dict(collections.Counter((r['lang'], r['variant']) for r in items)))
    if skipped:
        print("không đưa vào:", dict(skipped))


if __name__ == "__main__":
    main()
