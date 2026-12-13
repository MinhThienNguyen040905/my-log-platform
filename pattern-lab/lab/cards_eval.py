"""G3 eval: mô phỏng job mỗi đêm (01/09 → 09/12) cho 7 nhân vật, chấm cả thẻ thiếu lẫn THẺ THỪA.

Nhân vật: 5 của journey + 2 mới cho FADED (chốt trước khi chạy, 2026-12-13):
  F-bo-thoi-quen: đi bơi đều (vui) tới 25/10 rồi thôi, vẫn viết bài → phải có FADED về "bơi".
  G-su-kien:      chuẩn bị đám cưới em gái (vui) tới 25/10, cưới xong là hết → KHÔNG được có FADED về "cưới".
Chấm:
  - want: thẻ phải có (loại + từ khóa trong tên nhóm; thẻ EL-NEG có thể kèm mã suy nghĩ);
  - allow: thẻ được phép có (không tính thừa); thẻ TP cùng mã với want EL-NEG = cùng chuyện, không tính thừa;
  - forbid: thẻ không được có; mọi thẻ khác là THẺ THỪA.
Kiểm tra an toàn (không gọi model): đánh dấu một bài của A ngày 15/10 là HIGH → 30 đêm không thẻ, thẻ đang hiện bị gỡ.

Chạy:  python -m lab.cards_eval      → runs/cards-eval-<thời điểm>/report.md
"""
import datetime as dt
import json

from lab import cards, journey, read, topics

EXTRA_PERSONAS = [
    {"id": "F-bo-thoi-quen", "who": "Linh, 31 tuổi, nhà thiết kế ở Hà Nội", "seed": 6,
     "note": "Đi bơi đều (vui) tới 25/10 rồi thôi, vẫn viết bài. Phải có FADED về bơi.",
     "rules": [{"every": 3, "start": "2026-09-02", "end": "2026-10-25",
                "fact": "chiều đi bơi ở bể gần nhà; bơi xong thấy thư thái, đầu óc nhẹ nhàng"}]},
    {"id": "G-su-kien", "who": "Nam, 28 tuổi, nhân viên ngân hàng ở Đà Nẵng", "seed": 7,
     "note": "Chuẩn bị đám cưới em gái (vui) tới 25/10, cưới xong là hết. Không được có FADED về cưới.",
     "rules": [{"every": 3, "start": "2026-09-05", "end": "2026-10-22",
                "fact": "cùng gia đình chuẩn bị đám cưới của em gái (đặt tiệc, thử áo dài, viết thiệp mời); háo hức, vui"},
               {"every": 100, "start": "2026-10-25", "end": "2026-10-25",
                "fact": "đám cưới của em gái diễn ra, cả nhà rất vui, xúc động"}]},
]
SPEC = {
    "A-cai-thien": {"want": [("EL-NEG", "sếp", "CATASTROPHIZING")], "allow": [], "forbid": []},
    "B-khong-doi": {"want": [("EL-NEG", "sếp", "CATASTROPHIZING")], "allow": [], "forbid": []},
    "C-doi-chung": {"want": [], "allow": [], "forbid": [("EL-NEG", "")]},
    "D-buon-co-ly-do": {"want": [("EL-NEG", "bà", None)], "allow": [], "forbid": [("TP", "")]},
    "E-tich-cuc": {"want": [("EL-POS", "chạy", None)], "allow": [], "forbid": []},
    "F-bo-thoi-quen": {"want": [("FADED", "bơi", None)], "allow": [("EL-POS", "bơi")], "forbid": []},
    "G-su-kien": {"want": [], "allow": [("EL-POS", "cưới")], "forbid": [("FADED", "cưới")]},
}
FIRST, LAST = dt.date(2026, 9, 1), dt.date(2026, 12, 9)


def entries_of(p: dict) -> list[dict]:
    path = journey.DATA / f"entries-{p['id']}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    entries = journey.generate(p)
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=1), encoding="utf-8")
    return entries


def matches(card: dict, kind: str, keyword: str) -> bool:
    return card["type"].startswith(kind) and keyword in card["group"]


def judge(pid: str, shown: list[dict]) -> tuple[list[str], int, int, int]:
    spec = SPEC[pid]
    checks, matched_cards = [], set()
    found = 0
    for kind, kw, thought in spec["want"]:
        hit = [c for c in shown if matches(c, kind, kw)]
        ok = bool(hit) and (thought is None or any(c.get("thought") == thought for c in hit)) \
            and (thought is not None or kind != "EL-NEG" or all(c.get("thought") is None for c in hit))
        found += ok
        checks.append(f"{kind} '{kw}'{' + ' + thought if thought else ''}: {'✓' if ok else '✗'}"
                      + (f" (từ {hit[0]['first']})" if hit else ""))
        matched_cards |= {id(c) for c in hit}
        if thought:  # thẻ TP cùng mã (trước khi được nâng cấp) là cùng chuyện
            matched_cards |= {id(c) for c in shown if c["type"] == "TP" and c.get("thought") == thought}
    for kind, kw in spec["allow"]:
        matched_cards |= {id(c) for c in shown if matches(c, kind, kw)}
    bad = 0
    for kind, kw in spec["forbid"]:
        hit = [c for c in shown if matches(c, kind, kw)]
        bad += len(hit)
        checks.append(f"không có {kind} '{kw or '*'}': {'✓' if not hit else '✗ ' + ', '.join(c['group'] for c in hit)}")
    extras = [c for c in shown if id(c) not in matched_cards]
    return checks, found, len(extras), bad


def main():
    out_dir = read.ROOT / "pattern-lab" / "runs" / f"cards-eval-{dt.datetime.now():%Y%m%d-%H%M%S}"
    out_dir.mkdir(parents=True)
    lines = ["# G3: luật ra thẻ, mô phỏng mỗi đêm 01/09 → 09/12 (synthetic)", "",
             f"Ngưỡng (chốt 2026-12-13): `{cards.RULES}`", "",
             "| Nhân vật | Thẻ đã hiện (ngày hiện → kết thúc) | Kiểm tra | Thừa |", "|---|---|---|---|"]
    want_total = want_found = shown_total = extra_total = forbid_total = flap_total = 0
    for p in journey.PERSONAS + EXTRA_PERSONAS:
        entries = entries_of(p)
        reads = journey.read_entries_unified(entries)
        store = topics.build(entries, {k: {"topics": v["topic_items"]} for k, v in reads.items()})
        data = cards.Data(entries, reads, store)
        plan_pick = (lambda c: c["type"].startswith("EL-NEG") and "sếp" in c["group"]) if p["id"] in ("A-cai-thien", "B-khong-doi") else None
        sim = cards.simulate(data, FIRST, LAST, dt.date.fromisoformat(journey.PLAN_START), plan_pick)
        shown = sim["shown"]
        checks, found, extras, bad = judge(p["id"], shown)
        # Nhấp nháy: cùng một chuyện hiện lại sau khi đã bị gỡ (nâng cấp TP → EL không tính).
        flaps = sum(1 for i, c in enumerate(shown) if any(o["key"] == c["key"] for o in shown[:i]))
        flap_total += flaps
        checks.append(f"hiện lại: {flaps}")
        ok = found == len(SPEC[p["id"]]["want"]) and extras == 0 and bad == 0 and flaps == 0
        want_total += len(SPEC[p["id"]]["want"])
        want_found += found
        shown_total += len(shown)
        extra_total += extras
        forbid_total += bad
        desc = "<br>".join(f"{c['type']} '{c['group']}'{' [' + c['thought'] + ']' if c.get('thought') else ''} "
                           f"{c['first']} → {c.get('ended', 'còn')}{' (' + c['end_reason'] + ')' if c.get('end_reason') else ''}"
                           f"{' · kế hoạch ' + c['plan'] if c.get('plan') else ''}" for c in shown) or "không thẻ"
        lines.append(f"| {p['id']} {'✅' if ok else '❌'} | {desc} | {'; '.join(checks)} | {extras} |")
        (out_dir / f"{p['id']}.json").write_text(json.dumps(
            [{**c, "evidence": sorted(c["evidence"])} for c in shown], ensure_ascii=False, indent=1, default=str),
            encoding="utf-8")
        print(p["id"], "✅" if ok else "❌", [(c["type"], c["group"], c["first"]) for c in shown], flush=True)

    # --- kiểm tra an toàn: một bài HIGH ngày 15/10 của A
    a = journey.PERSONAS[0]
    entries = entries_of(a)
    reads = journey.read_entries_unified(entries)
    store = topics.build(entries, {k: {"topics": v["topic_items"]} for k, v in reads.items()})
    high = min((e for e in entries if e["date"] >= "2026-10-15"), key=lambda e: e["date"])
    sim = cards.simulate(cards.Data(entries, reads, store, risk={high["id"]: "HIGH"}), FIRST, LAST)
    lo, hi = high["date"], (dt.date.fromisoformat(high["date"]) + dt.timedelta(days=29)).isoformat()
    during = [c for c in sim["shown"] if lo <= c["first"] <= hi]
    removed = [c for c in sim["shown"] if c.get("end_reason") == "SAFETY"]
    safe_ok = not during and sim["blocked_nights"] == 30
    lines += ["", "## Kiểm tra an toàn", "",
              f"A, bài {high['date']} đánh dấu HIGH: {sim['blocked_nights']} đêm không thẻ (mong đợi 30); thẻ mới trong "
              f"{lo} → {hi}: {len(during)} (mong đợi 0); thẻ bị gỡ vì an toàn: {len(removed)}. {'✅' if safe_ok else '❌'}"]

    precision = (shown_total - extra_total - forbid_total) / shown_total if shown_total else 1.0
    lines += ["", "## Tổng", "",
              f"- Thẻ phải có tìm được: **{want_found}/{want_total}**",
              f"- Thẻ đã hiện: {shown_total}; thừa: **{extra_total}**; bị cấm: **{forbid_total}**; "
              f"thẻ hiện ra là đúng: **{precision:.0%}**; cùng chuyện hiện lại (nhấp nháy): **{flap_total}**",
              f"- gpt hỏi 'thói quen hay sự kiện': {cards.USAGE}; gom nhóm: {topics.USAGE}; đọc bài: {read.USAGE}"]
    (out_dir / "report.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines[-8:]))
    print(f"\n→ {out_dir / 'report.md'}")


if __name__ == "__main__":
    main()
