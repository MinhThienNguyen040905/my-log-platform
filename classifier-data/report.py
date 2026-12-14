"""Báo cáo chất lượng bộ dữ liệu: số lượng, chất lượng, độ đồng thuận G/C/J, phân bố nhãn sẽ vào train, chi phí.

  python report.py --task emotion      # in ra và ghi out/<task>/report.md

Không in nội dung mẫu (chỉ số đếm), để báo cáo chia sẻ được.
"""
import argparse
import collections
import csv
import datetime as dt

import emotion_task
from common import OUT, gateway_price, read_gates, read_jsonl, token_totals
from decision import agrees_with_cross, decide

TASKS = {"emotion": emotion_task}


def pct(a, b):
    return f"{a}/{b} ({a / b:.0%})" if b else "0/0"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--task", choices=TASKS, required=True)
    args = ap.parse_args()
    task, folder = TASKS[args.task], OUT / args.task
    gen = [r for p in sorted((folder / "gen").glob("*.jsonl")) for r in read_jsonl(p)]
    rows = read_jsonl(folder / "clean.jsonl")
    cross = {r["id"]: r["ai_labels"] for r in read_jsonl(folder / "labels.jsonl")}
    gates = read_gates(folder)
    planned = collections.Counter()
    for cell in task.cells():
        planned[(cell["split"], cell["lang"])] += cell["n"]
    lines = [f"# Báo cáo dữ liệu `{args.task}` — {dt.datetime.now():%Y-%m-%d %H:%M}", ""]
    add = lines.append

    add("## 1. Tiến độ")
    add("| Phần | Kế hoạch | Đã sinh | Sau làm sạch | Có nhãn chéo | Qua chốt chặn |")
    add("|---|---|---|---|---|---|")
    for split in ("train", "holdout"):
        for lang in ("vi", "en"):
            g = sum(1 for r in gen if r["split"] == split and r["lang"] == lang)
            c = [r for r in rows if r["split"] == split and r["lang"] == lang]
            add(f"| {split} {lang} | {planned[(split, lang)]} | {g} | {len(c)} | "
                f"{sum(r['id'] in cross for r in c)} | {sum(r['id'] in gates for r in c)} |")
    add(f"\nLàm sạch loại {len(gen) - len(rows)} / {len(gen)} mẫu (độ dài, ngôn ngữ, từ cấm, trùng, gần trùng).")

    gated = [r for r in rows if r["id"] in gates]
    results = {r["id"]: decide(r, cross.get(r["id"]), gates[r["id"]]) for r in gated}
    add("\n## 2. Chất lượng (chốt chặn gateway)")
    by_model = collections.defaultdict(collections.Counter)
    for r in gated:
        by_model[r["provider_model"]][gates[r["id"]]["quality"]] += 1
    add("| Model sinh | Mẫu | ok | không tự nhiên | không phải nhật ký | sai ngôn ngữ | không an toàn | khuôn mẫu |")
    add("|---|---|---|---|---|---|---|---|")
    for model, q in by_model.items():
        n = sum(q.values())
        add(f"| {model} | {n} | " + " | ".join(f"{q[k] / n:.0%}" for k in task.QUALITY) + " |")
    bad_label = collections.Counter()
    all_label = collections.Counter()
    for r in gated:
        key = (r["lang"], r["intended"])
        all_label[key] += 1
        bad_label[key] += gates[r["id"]]["quality"] != "ok"
    worst = sorted(all_label, key=lambda k: -bad_label[k] / all_label[k])[:5]
    add("\nTỷ lệ không đạt cao nhất theo ngôn ngữ × nhãn: " +
        ", ".join(f"{k[0]} {k[1]} {bad_label[k] / all_label[k]:.0%}" for k in worst))

    add("\n## 3. Độ đồng thuận nhãn (mẫu đạt chất lượng)")
    ok_rows = [r for r in gated if gates[r["id"]]["quality"] == "ok" and gates[r["id"]]["emotions"]]
    gc = sum(1 for r in ok_rows if r["id"] in cross and agrees_with_cross(cross[r["id"]], [r["intended"]]))
    gj = sum(1 for r in ok_rows if results[r["id"]]["agree_g"])
    cj = sum(1 for r in ok_rows if results[r["id"]]["agree_c"])
    all3 = sum(1 for r in ok_rows if results[r["id"]]["agree_g"] and results[r["id"]]["agree_c"])
    add(f"- Nhãn lúc sinh ↔ nhãn chéo: {pct(gc, len(ok_rows))}")
    add(f"- Nhãn lúc sinh ↔ gateway: {pct(gj, len(ok_rows))}")
    add(f"- Nhãn chéo ↔ gateway: {pct(cj, len(ok_rows))}")
    add(f"- Cả ba đồng ý: {pct(all3, len(ok_rows))}")
    conf = collections.Counter(gates[r["id"]]["confidence"] for r in ok_rows)
    add(f"- Độ chắc của gateway: " + ", ".join(f"{k} {conf[k]}" for k in task.CONFIDENCE))
    add("\n| Ngôn ngữ × nhãn lúc sinh | Mẫu | Gateway khác nhãn lúc sinh | Gateway đổi thành (nhiều nhất) |")
    add("|---|---|---|---|")
    groups = collections.defaultdict(list)
    for r in ok_rows:
        groups[(r["lang"], r["intended"])].append(r)
    for key in sorted(groups):
        items = groups[key]
        moved = collections.Counter(gates[r["id"]]["emotions"][0] for r in items if not results[r["id"]]["agree_g"])
        n_bad = sum(moved.values())
        flag = " ⚠" if n_bad / len(items) > 0.25 else ""
        add(f"| {key[0]} {key[1]} | {len(items)} | {n_bad / len(items):.0%}{flag} | "
            + ", ".join(f"{k} {v}" for k, v in moved.most_common(3)) + " |")

    add("\n## 4. Kết quả theo luật quyết định")
    dec = collections.Counter((r["split"], results[r["id"]]["decision"]) for r in gated)
    for split in ("train", "holdout"):
        add(f"- {split}: " + ", ".join(f"{d} {n}" for (s, d), n in sorted(dec.items()) if s == split))
    careful = sum(1 for r in gated if r["split"] == "holdout" and results[r["id"]]["decision"] == "review"
                  and results[r["id"]]["careful"])
    add(f"- holdout cần người duyệt: {dec[('holdout', 'review')]} (trong đó XEM KỸ: {careful})")
    final = collections.Counter()
    for r in gated:
        if r["split"] == "train" and results[r["id"]]["decision"] == "keep":
            for label in results[r["id"]]["labels"]:
                final[(r["lang"], label)] += 1
    add("\nNhãn của mẫu train được giữ (một mẫu có thể nhiều nhãn):")
    add("| Nhãn | vi | en |")
    add("|---|---|---|")
    for label in task.LABELS:
        add(f"| {label} | {final[('vi', label)]} | {final[('en', label)]} |")
    multi = sum(1 for r in gated if results[r["id"]]["decision"] == "keep" and len(results[r["id"]]["labels"]) > 1)
    add(f"\nMẫu train giữ có từ 2 nhãn trở lên: {multi}")

    add("\n## 4b. Tiến độ người duyệt")
    for sheet in ("review_holdout.csv", "review_train_disagree.csv", "review_train_keep.csv", "review_train_dropped.csv"):
        path = folder / sheet
        if not path.exists():
            continue
        with path.open(encoding="utf-8-sig") as f:
            values = [(r.get("final_labels") or "").strip().lower() for r in csv.DictReader(f)]
        done = [v for v in values if v]
        kinds = collections.Counter("ok" if v == "ok" else "bo" if v == "bo" else "sửa nhãn" for v in done)
        add(f"- {sheet}: đã duyệt {pct(len(done), len(values))}" + (f" — {dict(kinds)}" if done else ""))

    add("\n## 5. Lượt gọi và chi phí")
    price_in, price_out = gateway_price()
    for model, t in token_totals().items():
        cost = f" ≈ ${(t['prompt'] * price_in + t['completion'] * price_out) / 1e6:.2f}" if model.startswith("gateway/") else " (free)"
        add(f"- {model}: {t['calls']} lượt, {t['prompt']:,} vào / {t['completion']:,} ra{cost}")
    add(f"\nGiá gateway ước tính ${price_in} / ${price_out} mỗi 1 triệu token (vào / ra).")

    text = "\n".join(lines)
    (folder / "report.md").write_text(text + "\n", encoding="utf-8")
    print(text)
    print(f"\n→ {folder / 'report.md'}")


if __name__ == "__main__":
    main()
