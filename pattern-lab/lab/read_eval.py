"""G1 eval: bộ đọc gộp có làm giảm chất lượng nhận kiểu suy nghĩ so với prompt backend hiện tại không?

Phần A: 378 câu có nhãn `backend/src/test/resources/thinking-patterns/eval-tp-v1.jsonl`, chạy cả `tp` (prompt backend)
        và `unified` (prompt gộp). Chấm theo câu: precision, recall từng mã; tỉ lệ báo nhầm ở câu HARD_NEGATIVE/NEUTRAL.
        Mục tiêu của backend (THINKING_PATTERN_RECOGNITION_PLAN.md): precision ≥ 0.85, recall ≥ 0.50.
Phần B: chất lượng chủ đề trên nhật ký của journey (bộ đọc cũ vs gộp): tỉ lệ chủ đề là cảm xúc, câu trích bị loại.

Chạy:  python -m lab.read_eval            (trong pattern-lab/)
Kết quả: runs/read-eval-<thời điểm>/report.md
"""
import collections
import datetime as dt
import json
import pathlib
import sys

from lab import read

sys.stdout.reconfigure(encoding="utf-8")
LAB = read.ROOT / "pattern-lab"
EVAL = read.ROOT / "backend/src/test/resources/thinking-patterns/eval-tp-v1.jsonl"
CONF_CARD = 0.70  # ngưỡng tin cậy trung bình của ThinkingPatternRules


def score(rows: list[dict], preds: dict[str, set[str]]) -> dict:
    tp = fp = fn = 0
    per = collections.defaultdict(lambda: [0, 0, 0])
    fp_kind = collections.Counter()
    n_kind = collections.Counter(r["kind"] for r in rows)
    for r in rows:
        gold, got = set(r["labels"]), preds.get(r["id"], set())
        for c in got & gold:
            tp += 1
            per[c][0] += 1
        for c in got - gold:
            fp += 1
            per[c][1] += 1
        for c in gold - got:
            fn += 1
            per[c][2] += 1
        if not gold and got:
            fp_kind[r["kind"]] += 1
    p = tp / (tp + fp) if tp + fp else 0.0
    rc = tp / (tp + fn) if tp + fn else 0.0
    return {"precision": p, "recall": rc, "tp": tp, "fp": fp, "fn": fn, "per": dict(per),
            "fp_rate": {k: (fp_kind[k], n_kind[k]) for k in ("HARD_NEGATIVE", "NEUTRAL")}}


def part_a() -> tuple[list[str], dict]:
    rows = [json.loads(line) for line in EVAL.read_text(encoding="utf-8").splitlines() if line.strip()]
    out, results = [], {}
    for mode in ("tp", "unified"):
        before = dict(read.USAGE)
        got = read.read_many(mode, [(r["id"], "", r["text"]) for r in rows])
        spent = {k: read.USAGE[k] - before[k] for k in read.USAGE}
        failed = sum(1 for v in got.values() if v is None)
        for label, floor in (("mọi tín hiệu", 0.0), (f"tin cậy ≥ {CONF_CARD}", CONF_CARD)):
            preds = {k: {s["code"] for s in v["signals"] if s["confidence"] >= floor} for k, v in got.items() if v}
            results[(mode, label)] = score(rows, preds)
        dropped = sum(v["dropped_signals"] for v in got.values() if v)
        results[(mode, "meta")] = {"failed": failed, "dropped": dropped, "spent": spent}
        print(f"{mode}: xong ({spent['calls']} lượt mới, {spent['cached']} từ cache, {failed} lỗi)", flush=True)

    out += ["## A. Nhận kiểu suy nghĩ trên 378 câu có nhãn (eval-tp-v1)", "",
            "Mục tiêu backend: precision ≥ 0.85, recall ≥ 0.50 (theo câu).", "",
            "| Prompt | Lọc | Precision | Recall | Đúng / Thừa / Sót | Báo nhầm câu HARD_NEGATIVE | Báo nhầm câu NEUTRAL |",
            "|---|---|---|---|---|---|---|"]
    for mode in ("tp", "unified"):
        for label in ("mọi tín hiệu", f"tin cậy ≥ {CONF_CARD}"):
            s = results[(mode, label)]
            hn, ne = s["fp_rate"]["HARD_NEGATIVE"], s["fp_rate"]["NEUTRAL"]
            out.append(f"| {'backend (tp)' if mode == 'tp' else 'gộp (unified)'} | {label} | {s['precision']:.2f} | "
                       f"{s['recall']:.2f} | {s['tp']} / {s['fp']} / {s['fn']} | {hn[0]}/{hn[1]} | {ne[0]}/{ne[1]} |")
    out += ["", "Câu trích bị loại (không nguyên văn), lượt lỗi: "
            + "; ".join(f"{m}: {results[(m, 'meta')]['dropped']} câu trích, {results[(m, 'meta')]['failed']} lỗi"
                        for m in ("tp", "unified")), ""]
    out += ["### Theo mã (mọi tín hiệu): precision / recall", "", "| Mã | backend | gộp |", "|---|---|---|"]
    for code in read.CODES:
        cells = []
        for mode in ("tp", "unified"):
            t, f, n = results[(mode, "mọi tín hiệu")]["per"].get(code, [0, 0, 0])
            cells.append(f"{t / (t + f):.2f} / {t / (t + n):.2f}" if t + f and t + n else
                         f"— / {t / (t + n):.2f}" if t + n else "—")
        out.append(f"| {code} | {cells[0]} | {cells[1]} |")
    return out, results


EMOTION_HINTS = ("tâm trạng", "cảm xúc", "buồn", "vui", "lo lắng", "lo âu", "mệt", "chán", "căng thẳng", "áp lực")


def part_b() -> list[str]:
    from lab import journey
    out = ["", "## B. Chủ đề trên nhật ký journey (5 nhân vật)", "",
           "| Bộ đọc | Bài | Chủ đề | Chủ đề mang từ cảm xúc | Bị validator loại (cảm xúc / riêng tư / hình dạng) | Câu trích chủ đề không nguyên văn |",
           "|---|---|---|---|---|---|"]
    old_topics, new_topics, entries_n = [], [], 0
    rejects = collections.Counter()
    for p in journey.PERSONAS:
        path = journey.DATA / f"entries-{p['id']}.json"
        if not path.exists():
            continue
        entries = json.loads(path.read_text(encoding="utf-8"))
        entries_n += len(entries)
        old = journey.read_entries(entries)  # cache của lượt 2026-12-12
        old_topics += [t for r in old.values() for t in r["topics"]]
        got = read.read_many("unified", [(e["id"], "", e["text"]) for e in entries])
        for r in got.values():
            if r:
                new_topics += [t["subject"] for t in r["topics"]]
                rejects.update(r["topic_rejects"])
    emo = lambda ts: sum(any(h in t for h in EMOTION_HINTS) for t in ts)
    out.append(f"| cũ (5 bài/lượt) | {entries_n} | {len(old_topics)} | {emo(old_topics)} | — | — |")
    out.append(f"| gộp | {entries_n} | {len(new_topics)} | {emo(new_topics)} | {rejects['emotion']} / {rejects['private']} / "
               f"{rejects['shape']} | {rejects['quote']} |")
    return out


def main():
    out_dir = LAB / "runs" / f"read-eval-{dt.datetime.now():%Y%m%d-%H%M%S}"
    out_dir.mkdir(parents=True)
    lines = ["# G1: bộ đọc bài gộp (synthetic)", "", f"Model `{read.MODEL}`; prompt backend `{read.TP_PROMPT_VERSION}`, "
             f"prompt gộp `{read.UNIFIED_PROMPT_VERSION}` (= prompt backend + phần chủ đề). 1 bài/lượt, json_schema strict.", ""]
    a, results = part_a()
    lines += a
    lines += part_b()
    u = read.USAGE
    lines += ["", "## Chi phí lượt này (không tính cache)", "",
              f"{u['calls']} lượt, vào {u['in']:,} / ra {u['out']:,} token (trong đó suy luận {u['reasoning']:,}) ≈ ${read.cost():.2f}; "
              f"{u['cached']} từ cache; {u['failed']} lỗi."]
    (out_dir / "report.md").write_text("\n".join(lines), encoding="utf-8")
    (out_dir / "results.json").write_text(json.dumps({f"{k[0]}|{k[1]}": v for k, v in results.items()},
                                                     ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print("\n".join(lines))
    print(f"\n→ {out_dir / 'report.md'}")


if __name__ == "__main__":
    main()
