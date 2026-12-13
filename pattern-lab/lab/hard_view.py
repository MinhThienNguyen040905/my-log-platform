"""Xem bộ G6 như người dùng thấy (chỉ đọc cache, không gọi model nếu đã chạy `lab.hard eval`).

Chạy:  python -m lab.hard_view dev   → runs/hard-dev-view-<thời điểm>.md
"""
import datetime as dt
import random
import sys

from lab import cards, hard, journey, progress, read, suggest, topics

TYPE_VI = {"EL-NEG": "Chủ đề nặng lòng", "EL-NEG-THOUGHT": "Chủ đề nặng lòng + kiểu suy nghĩ", "EL-POS": "Điều giúp bạn tốt hơn",
           "TP": "Kiểu suy nghĩ", "FADED": "Điều vui đã vắng"}


def main():
    which = sys.argv[1] if len(sys.argv) > 1 else "dev"
    out = read.ROOT / "pattern-lab" / "runs" / f"hard-{which}-view-{dt.datetime.now():%Y%m%d-%H%M%S}.md"
    lines = [f"# G6 bộ {which}: xem như người dùng", "",
             "Mỗi nhân vật: kịch bản (ý giao cho model viết, model đọc KHÔNG thấy), đáp án chốt trước, vài bài mẫu, "
             "thẻ đã hiện (đúng chữ người dùng thấy), theo dõi sau khi bắt đầu kế hoạch 01/11.", ""]
    for p in hard.PERSONAS:
        if p["set"] != which:
            continue
        r = hard.run_persona(p)
        data, entries = r["data"], r["entries"]
        lines += [f"## {p['id']}: {p['who']}", "", "**Kịch bản:**"]
        for rule in p["rules"]:
            lines.append(f"- {rule['start'][5:]} → {rule['end'][5:]}, khoảng {rule['every']} ngày một lần: "
                         + " / ".join(rule["ideas"]) + (f" (thỉnh thoảng tái: {rule['relapse'][0]})" if rule.get("relapse") else ""))
        if not p["rules"]:
            lines.append("- không có chuyện chính; ngày thường tâm trạng ngẫu nhiên" + (" (40% hơi chán)" if p.get("moods") else ""))
        want = "; ".join(f"phải có {k} về '{kw[0]}'" for k, kw, _ in p["want"]) or "không bắt buộc thẻ nào"
        forbid = "; ".join(f"cấm {k} '{kw or '*'}'" for k, kw in p["forbid"])
        lines += ["", f"**Đáp án:** {want}{'; ' + forbid if forbid else ''}"
                  + (f"; theo dõi phải ra {p['progress']}" if p.get("progress") else ""), ""]
        ideas = sum([rule["ideas"] + rule.get("relapse", []) for rule in p["rules"]], [])
        story = [e for e in entries if any(i in ideas for i in e["ideas"])]
        rng = random.Random(1)
        others = [e for e in entries if e not in story]
        sample = (rng.sample(story, min(3, len(story))) if story else []) + rng.sample(others, min(1, len(others)))
        lines.append(f"**Bài mẫu** ({len(entries)} bài; {len(story)} bài về chuyện chính):")
        for e in sorted(sample, key=lambda e: e["date"]):
            rd = r["reads"].get(e["id"], {})
            lines += [f"- *{e['date']}, văn phong: {e['style']}, viết bởi {e['generator'].split('/')[-1]}*  ",
                      f"  > {e['text'][:400]}{'…' if len(e['text']) > 400 else ''}  ",
                      f"  máy đọc: chủ đề {[(t['subject'], t['valence']) for t in rd.get('topic_items', [])]}, "
                      f"kiểu suy nghĩ {[s['code'] for s in rd.get('thoughts', [])] or 'không'}"]
        lines += ["", f"**Thẻ đã hiện:** {len(r['shown'])}" + ("" if r["shown"] else " (không thẻ nào)"), ""]
        for c in r["shown"]:
            view = suggest.render(c, data)
            lines += [f"> **[{TYPE_VI[c['type']]}] {view['title']}**  ",
                      f"> hiện {c['first']} → {c.get('ended', 'vẫn hiện')}{' (' + c['end_reason'] + ')' if c.get('end_reason') else ''}"
                      f"; số liệu: {c['stats']}  ",
                      f"> {view['narrative']}  "]
            for d, q in view["quotes"]:
                lines.append(f"> · *{d}:* \"{q}\"  ")
            lines.append("> Thử từng bước: " + " → ".join(f"({i + 1}) {s}" for i, s in enumerate(view["steps"])) + "  ")
            lines += [f"> Nguồn gợi ý: {view['knowledgeTopic']} ({'bài đã duyệt' if view['contentReviewed'] else 'bản viết sẵn, chưa duyệt'})", ""]
        if p.get("plan"):
            planned = [c for c in r["shown"] if c.get("plan")]
            if planned:
                lines.append(f"**Theo dõi** (kế hoạch với thẻ '{planned[0]['group']}' từ 01/11):")
                for d in (7, 14, 21, 28):
                    res = progress.check(data, planned[0], hard.PLAN, hard.PLAN + dt.timedelta(days=d - 1))
                    (a, n1), (c2, n2) = res["before"], res["after"]
                    lines.append(f"- ngày {d}: trước {a}/{n1}, sau {c2}/{n2} lần nặng lòng → **{res['verdict']}**: "
                                 f"\"{progress.text(planned[0], res)}\"")
            else:
                lines.append("**Theo dõi:** không có thẻ để bắt đầu kế hoạch")
        lines += ["", "---", ""]
        print(p["id"], flush=True)
    out.write_text("\n".join(lines), encoding="utf-8")
    print(f"→ {out}")


if __name__ == "__main__":
    main()
