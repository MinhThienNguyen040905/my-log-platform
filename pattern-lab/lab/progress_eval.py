"""G5 eval: theo dõi trước/sau (B6). Không gọi model (dùng lại bài đã đọc và kho nhóm có cache từ G1–G3).

Kịch bản và đáp án (chốt trước khi chạy, 2026-12-13). Người dùng bắt đầu kế hoạch ngày 01/11 với thẻ đang sống;
kiểm tra sau 7, 14, 21, 28 ngày.
  A-cai-thien  (thẻ "sếp"):  kết luận cuối TOT_LEN.
  B-khong-doi  (thẻ "sếp"):  kết luận cuối CHUA_DOI; không lần kiểm tra nào ra TOT_LEN.
  D-buon-co-ly-do (thẻ "bà"): bà vẫn ốm, buồn có lý do → cuối CHUA_DOI; không lần nào TOT_LEN.
  A-ngung-viet: như A nhưng sau 01/11 chỉ còn 2 bài nhắc tới nhóm của thẻ → cuối CHUA_DU (không đoán khi thiếu bài).
Thêm:
  - Mô phỏng ngẫu nhiên "không đổi gì": tỉ lệ ra TOT_LEN nhầm phải ≤ 5% (kiểm tra Fisher một phía + ngưỡng giảm 30 điểm).
  - Mọi câu chữ qua suggest.check_text (không từ chẩn đoán/trách móc), không chứa "nhờ", "lỗi", "thất bại".

Chạy:  python -m lab.progress_eval   → runs/progress-eval-<thời điểm>/report.md
"""
import datetime as dt
import random

from lab import cards, cards_eval, journey, progress, read, suggest, topics

PLAN = dt.date.fromisoformat(journey.PLAN_START)
CHECKPOINTS = [7, 14, 21, 28]
BLAME = ("nhờ", "lỗi", "thất bại", "không cố", "chưa cố", "lười")
CASES = [
    {"id": "A-cai-thien", "persona": "A-cai-thien", "kw": "sếp", "final": "TOT_LEN", "never": None},
    {"id": "B-khong-doi", "persona": "B-khong-doi", "kw": "sếp", "final": "CHUA_DOI", "never": "TOT_LEN"},
    {"id": "D-buon-co-ly-do", "persona": "D-buon-co-ly-do", "kw": "bà", "final": "CHUA_DOI", "never": "TOT_LEN"},
    {"id": "A-ngung-viet", "persona": "A-cai-thien", "kw": "sếp", "final": "CHUA_DU", "never": "TOT_LEN", "keep_after": 2},
]


def null_false_positive(trials: int = 20000, seed: int = 13) -> list[tuple]:
    """Không có thay đổi thật: trước và sau cùng xác suất 'xấu' p0. Đếm tỉ lệ ra TOT_LEN."""
    rng = random.Random(seed)
    rows = []
    for p0 in (0.5, 0.7, 0.9):
        for n1, n2 in ((7, 4), (7, 7), (14, 14)):
            fp = 0
            for _ in range(trials // 9):
                a = sum(rng.random() < p0 for _ in range(n1))
                c = sum(rng.random() < p0 for _ in range(n2))
                drop = a / n1 - c / n2
                if drop >= progress.RULES["drop"] and progress.fisher_less(a, n1 - a, c, n2 - c) < progress.RULES["alpha"]:
                    fp += 1
            rows.append((p0, n1, n2, fp / (trials // 9)))
    return rows


def main():
    out_dir = read.ROOT / "pattern-lab" / "runs" / f"progress-eval-{dt.datetime.now():%Y%m%d-%H%M%S}"
    out_dir.mkdir(parents=True)
    personas = {p["id"]: p for p in journey.PERSONAS}
    lines = ["# G5: theo dõi trước/sau khi bắt đầu kế hoạch (synthetic)", "",
             f"Ngưỡng (chốt 2026-12-13): `{progress.RULES}`. Bắt đầu kế hoạch {PLAN}; kiểm tra sau {CHECKPOINTS} ngày.", "",
             "| Kịch bản | Thẻ | Từng lần kiểm tra (trước → sau) | Đáp án | Đạt |", "|---|---|---|---|---|"]
    passed, texts = 0, []
    for case in CASES:
        p = personas[case["persona"]]
        entries = cards_eval.entries_of(p)
        reads = journey.read_entries_unified(entries)
        store = topics.build(entries, {k: {"topics": v["topic_items"]} for k, v in reads.items()})
        if case.get("keep_after") is not None:
            # Bỏ bớt bài SAU ngày bắt đầu có nhắc tới nhóm của thẻ (kho nhóm giữ nguyên, như người dùng ngừng viết về nó).
            full = cards.Data(entries, reads, store)
            gid = next(g for g, n in store.names.items() if case["kw"] in n and full.mention[g])
            after = sorted((e for e in full.mention[gid] if full.dates[e] >= PLAN.isoformat()), key=full.dates.get)
            drop_ids = set(after[case["keep_after"]:])
            entries = [e for e in entries if e["id"] not in drop_ids]
        data = cards.Data(entries, reads, store)
        pick = lambda c, kw=case["kw"]: c["type"].startswith("EL-NEG") and kw in c["group"]
        sim = cards.simulate(data, cards_eval.FIRST, PLAN + dt.timedelta(days=CHECKPOINTS[-1]), PLAN, pick)
        planned = [c for c in sim["shown"] if c.get("plan")]
        if not planned:
            lines.append(f"| {case['id']} ❌ | không có thẻ sống để bắt đầu kế hoạch | | {case['final']} | ✗ |")
            print(case["id"], "❌ không có thẻ", flush=True)
            continue
        card = planned[0]
        steps, verdicts = [], []
        for d in CHECKPOINTS:
            res = progress.check(data, card, PLAN, PLAN + dt.timedelta(days=d - 1))
            verdicts.append(res["verdict"])
            (a, n1), (c, n2) = res["before"], res["after"]
            extra = f", giảm {res['drop']:+.0%}, p={res['p']:.3f}" if "p" in res else ""
            steps.append(f"ngày {d}: {a}/{n1} → {c}/{n2}{extra} → **{res['verdict']}**")
            msg = progress.text(card, res)
            texts.append((case["id"], d, res["verdict"], msg))
        ok = verdicts[-1] == case["final"] and (case["never"] is None or case["never"] not in verdicts)
        passed += ok
        lines.append(f"| {case['id']} | {card['type']} '{card['group']}' (hiện {card['first']}) | {'<br>'.join(steps)} | "
                     f"cuối {case['final']}{', không ' + case['never'] if case['never'] else ''} | {'✅' if ok else '❌'} |")
        print(case["id"], "✅" if ok else "❌", verdicts, flush=True)

    # --- câu chữ
    problems = []
    for cid, d, v, msg in texts:
        problems += [f"{cid} ngày {d}: {x}" for x in suggest.check_text(msg, "theo dõi")]
        problems += [f"{cid} ngày {d}: có từ '{w}'" for w in BLAME if w in msg.lower()]
    lines += ["", "## Câu chữ người dùng thấy (lần kiểm tra cuối)", ""]
    for cid, d, v, msg in texts:
        if d == CHECKPOINTS[-1]:
            lines.append(f"- **{cid}** ({v}): {msg}")
    seen = {}
    for cid, d, v, msg in texts:
        if v == "CHUA_DU" and not msg.startswith("Bốn tuần"):
            seen.setdefault("CHUA_DU (đang chờ)", f"{cid} ngày {d}: {msg}")
    lines += [f"- **{k}**: {m}" for k, m in seen.items()]
    lines += ["", f"Kiểm tra câu chữ: {len(texts)} câu, lỗi: {len(problems)}"] + [f"  - {x}" for x in problems]

    # --- báo nhầm khi không có thay đổi
    rows = null_false_positive()
    worst = max(r[3] for r in rows)
    lines += ["", "## Báo nhầm TOT_LEN khi không có gì thay đổi (mô phỏng ngẫu nhiên)", "",
              "| p xấu | bài trước | bài sau | tỉ lệ ra TOT_LEN |", "|---|---|---|---|"]
    lines += [f"| {p0} | {n1} | {n2} | {fp:.2%} |" for p0, n1, n2, fp in rows]
    lines += ["", f"Cao nhất {worst:.2%} (yêu cầu ≤ 5%): {'✅' if worst <= 0.05 else '❌'}"]

    lines += ["", "## Tổng", "", f"- Kịch bản đạt: **{passed}/{len(CASES)}**", f"- Lỗi câu chữ: **{len(problems)}**",
              f"- Gọi model lần này: đọc bài {read.USAGE}, gom nhóm {topics.USAGE}, thói quen/sự kiện {cards.USAGE}"]
    (out_dir / "report.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines[-4:]))
    print(f"\n→ {out_dir / 'report.md'}")


if __name__ == "__main__":
    main()
