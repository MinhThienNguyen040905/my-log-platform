"""G4 eval: dựng lại thẻ của G3 (cache, không gọi model) thành đúng những gì người dùng thấy, rồi kiểm tra câu chữ.

Kiểm tra (spec 15 §5–6): không từ chẩn đoán/bệnh, không gợi ý nhân quả, không số điện thoại hay link, câu thẻ kết thúc
bằng câu hỏi, đủ 3 bước, không đánh dấu "đã duyệt" khi chưa có bài approved; mọi loại thẻ đều có bài kiến thức nháp.
Chạy:  python -m lab.suggest_eval      → runs/suggest-eval-<thời điểm>/cards.md (xem như người dùng) + report.md
"""
import datetime as dt
import json

from lab import cards, cards_eval, journey, suggest, topics


def main():
    out_dir = suggest.ROOT / "pattern-lab" / "runs" / f"suggest-eval-{dt.datetime.now():%Y%m%d-%H%M%S}"
    out_dir.mkdir(parents=True)
    problems, view_lines, rendered = [], ["# Thẻ người dùng sẽ thấy (synthetic, G4)", ""], 0
    # 1. Mọi template và bài nháp
    for code, t in suggest.TP_TEXTS.items():
        for i, s in enumerate(t["steps"] + [t["explanation"]]):
            problems += suggest.check_text(s, f"TP {code} #{i}")
        if "TP_" + code not in suggest.ARTICLES:
            problems.append(f"thiếu bài nháp TP_{code}")
    for topic in suggest.TOPIC.values():
        a = suggest.ARTICLES.get(topic)
        if not a:
            problems.append(f"thiếu bài nháp {topic}")
            continue
        if len(a["steps"]) != 3:
            problems.append(f"{topic}: {len(a['steps'])} bước trong bài nháp, cần 3")
        problems += [x for s in a["steps"] for x in suggest.check_text(s, topic)]
    # 2. Thẻ đã hiện trong mô phỏng G3
    for p in journey.PERSONAS + cards_eval.EXTRA_PERSONAS:
        entries = cards_eval.entries_of(p)
        reads = journey.read_entries_unified(entries)
        store = topics.build(entries, {k: {"topics": v["topic_items"]} for k, v in reads.items()})
        data = cards.Data(entries, reads, store)
        plan_pick = (lambda c: c["type"].startswith("EL-NEG") and "sếp" in c["group"]) \
            if p["id"] in ("A-cai-thien", "B-khong-doi") else None
        sim = cards.simulate(data, cards_eval.FIRST, cards_eval.LAST, dt.date.fromisoformat(journey.PLAN_START), plan_pick)
        view_lines += [f"## {p['id']}", "", f"_{p['note']}_", ""]
        if not sim["shown"]:
            view_lines += ["(không có thẻ)", ""]
        for c in sim["shown"]:
            v = suggest.render(c, data)
            rendered += 1
            issues = suggest.check_card(v)
            problems += [f"{p['id']} {c['type']} '{c['group']}': {x}" for x in issues]
            view_lines += [f"### {v['title']}  ·  hiện {c['first']}" + (f" → {c['ended']} ({c['end_reason']})" if c.get("ended") else ""),
                           "", v["narrative"], ""]
            view_lines += [f"> \"{q}\"  ({d})" for d, q in v["quotes"]] + [""]
            view_lines += [f"{i + 1}. {s}" for i, s in enumerate(v["steps"])]
            view_lines += ["", f"`kiến thức: {v['knowledgeTopic']}` · `nguồn bước: {v['contentSource']}` · "
                               f"`đã duyệt: {v['contentReviewed']}` · kế hoạch: \"{v['plan']['goal']}\" + thói quen \"{v['plan']['habit']}\"",
                           "", "[Đúng vậy] [Không hẳn] [Ẩn] [Bắt đầu kế hoạch]", ""]
    (out_dir / "cards.md").write_text("\n".join(view_lines), encoding="utf-8")
    report = ["# G4: gợi ý và câu chữ thẻ", "",
              f"- Template kiểu suy nghĩ: {len(suggest.TP_TEXTS)} (từ ThinkingPatternTexts.java)",
              f"- Bài kiến thức nháp: {len(suggest.ARTICLES)} ({', '.join(sorted(k for k in suggest.ARTICLES if k.startswith('JR_')))} + TP_*); "
              f"đã duyệt: {sum(a['status'] == 'approved' for a in suggest.ARTICLES.values())}",
              f"- Thẻ dựng lại từ mô phỏng G3: {rendered}", f"- Vấn đề: **{len(problems)}**", ""]
    report += [f"- {x}" for x in problems] or ["Không có vấn đề."]
    report += ["", "Xem thẻ như người dùng: `cards.md`."]
    (out_dir / "report.md").write_text("\n".join(report), encoding="utf-8")
    print("\n".join(report))
    print(f"\n→ {out_dir}")


if __name__ == "__main__":
    main()
