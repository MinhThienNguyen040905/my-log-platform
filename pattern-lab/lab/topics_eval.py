"""G2 eval: kho nhóm lưu bền (bge-m3 + gpt theo tuần) so với cách cũ (gpt gom một lần cả giai đoạn).

Đáp án lấy từ kịch bản journey: bài "thuộc chuyện chính" là bài được cài một `fact` của nhân vật (họp với sếp, thăm bà,
chạy bộ). Với mỗi cách gom, "nhóm chính" = nhóm chứa nhiều bài thuộc chuyện chính nhất.
  - bắt được (coverage): bài thuộc chuyện chính nằm trong nhóm chính / tổng bài thuộc chuyện chính;
  - sạch (purity): bài thuộc chuyện chính / tổng bài trong nhóm chính;
  - sau kế hoạch: coverage chỉ tính bài từ PLAN_START (bài mới phải vào đúng nhóm cũ);
  - số nhóm, số nhóm chỉ có 1 bài.
Cần đã chạy `python -m lab.journey --reader=unified` (đọc bài nằm trong cache).

Chạy:  python -m lab.topics_eval      → runs/topics-eval-<thời điểm>/report.md
"""
import collections
import datetime as dt
import json

from lab import journey, read, topics


def story_entries(p: dict, entries: list[dict]) -> set[str]:
    facts = {r[k] for r in p["rules"] for k in ("fact", "relapse") if k in r}
    return {e["id"] for e in entries if any(f in facts for f in e["facts"])}


def measure(entry_groups: dict[str, set[str]], story: set[str], entries: list[dict]) -> dict:
    count = collections.Counter(g for eid in story for g in entry_groups.get(eid, ()))
    if not count:
        return {"main": None, "coverage": 0.0, "purity": 0.0, "after": "0/0"}
    main = count.most_common(1)[0][0]
    members = {eid for eid, gs in entry_groups.items() if main in gs}
    after = [e["id"] for e in entries if e["id"] in story and e["date"] >= journey.PLAN_START]
    hit_after = sum(1 for eid in after if main in entry_groups.get(eid, ()))
    return {"main": main, "coverage": count[main] / len(story), "purity": len(members & story) / len(members),
            "after": f"{hit_after}/{len(after)}"}


def main():
    out_dir = read.ROOT / "pattern-lab" / "runs" / f"topics-eval-{dt.datetime.now():%Y%m%d-%H%M%S}"
    out_dir.mkdir(parents=True)
    lines = ["# G2: gom chủ đề (synthetic, 5 nhân vật journey)", "",
             f"Đọc bài: `lab/read.py` (gộp). Embedding: `{topics.EMBED_MODEL}` (Ollama, trên máy). Chọn nhóm: `{read.MODEL}`.", "",
             "| Nhân vật | Cách gom | Nhóm chính | Bắt được | Sạch | Sau kế hoạch | Số nhóm | Nhóm 1 bài |",
             "|---|---|---|---|---|---|---|---|"]
    totals = collections.defaultdict(lambda: [0.0, 0.0, 0])
    stats = collections.Counter()
    for p in journey.PERSONAS:
        entries = json.loads((journey.DATA / f"entries-{p['id']}.json").read_text(encoding="utf-8"))
        reads = journey.read_entries_unified(entries)
        story = story_entries(p, entries)
        # Cách cũ: gpt gom một lần trên cả giai đoạn (nhìn thấy cả tương lai, nên là mốc "dễ" để so).
        subjects = sorted({t for r in reads.values() for t in r["topics"]})
        old_map = journey.group_topics(subjects)
        old = collections.defaultdict(set)
        for eid, r in reads.items():
            for t in r["topics"]:
                old[eid].add(old_map[t])
        # Cách mới: kho lưu bền, theo tuần.
        store = topics.build(entries, {k: {"topics": v["topic_items"]} for k, v in reads.items()})
        stats.update(store.stats)
        new = topics.entry_groups(store)
        (out_dir / f"{p['id']}-groups.json").write_text(json.dumps(store.to_json(), ensure_ascii=False, indent=1),
                                                       encoding="utf-8")
        for label, groups in (("cũ: gpt gom 1 lần", old), ("mới: kho lưu bền", new)):
            m = measure(groups, story, entries)
            sizes = collections.Counter(g for gs in groups.values() for g in gs)
            lines.append(f"| {p['id']} | {label} | {m['main']} | {m['coverage']:.0%} | {m['purity']:.0%} | {m['after']} | "
                         f"{len(sizes)} | {sum(1 for v in sizes.values() if v == 1)} |")
            totals[label][0] += m["coverage"]
            totals[label][1] += m["purity"]
            totals[label][2] += 1
        print(p["id"], "xong", flush=True)
    lines += ["", "| Cách gom | Bắt được (TB) | Sạch (TB) |", "|---|---|---|"]
    for label, (c, pu, n) in totals.items():
        lines.append(f"| {label} | {c / n:.0%} | {pu / n:.0%} |")
    u = topics.USAGE
    lines += ["", f"Quyết định của kho mới (cộng 5 nhân vật): {dict(stats)}", "",
              f"Lượt gpt gom nhóm (mới): {u['calls']} lượt mới, {u['cached']} từ cache; vào {u['in']:,} / ra {u['out']:,} token "
              f"≈ ${(u['in'] * read.PRICE_IN + u['out'] * read.PRICE_OUT) / 1e6:.3f}."]
    (out_dir / "report.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines))
    print(f"\n→ {out_dir / 'report.md'}")


if __name__ == "__main__":
    main()
