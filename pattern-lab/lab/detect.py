"""Bước 3-4: mỗi đêm đếm từng nhóm, chọn tối đa một thẻ mới mỗi 7 ngày. Quy tắc giống prototype v2."""
import collections
import datetime as dt
import math
import re

from .cases import END, START

ALPHA = 0.01                # ngưỡng ý nghĩa, chia cho số nhóm được thử mỗi đêm (Bonferroni)
RECENT_DAYS = 14
MIN_RECENT_ENTRIES = 3
MIN_BASELINE_DAYS = 28
MIN_LIFT = 3
STABLE_WINDOW = 90
STABLE_MIN_SPAN = 28
STABLE_MIN_PEOPLE = 3
CARD_COOLDOWN = 7


def d(value: str) -> dt.date:
    return dt.date.fromisoformat(value)


def poisson_sf(k: int, lam: float) -> float:
    """P(X >= k) với X ~ Poisson(lam)."""
    return 1 - sum(math.exp(-lam) * lam ** i / math.factorial(i) for i in range(k))


def person_key(name: str | None) -> str:
    return re.sub(r"^((chị|anh|em|bạn|cô|chú|thầy|bà|ông|bé)\s+)+", "", (name or "").strip().lower())


def mood(notes: list[dict]) -> dict:
    """Sắc thái tính theo BÀI (trung bình các ghi chú của bài), để vài câu "hy vọng" không lấn cảm xúc chính của bài."""
    values = [float(n.get("valence") or 0) for n in notes]
    per_entry = collections.defaultdict(list)
    for note, value in zip(notes, values):
        per_entry[note["entry_id"]].append(value)
    entry_values = [sum(v) / len(v) for v in per_entry.values()]
    positive = sum(v > 0.2 for v in entry_values) / len(entry_values)
    negative = sum(v < -0.2 for v in entry_values) / len(entry_values)
    tone = "tích cực" if positive >= 0.6 else "tiêu cực" if negative >= 0.6 else "lẫn lộn"
    stances = collections.Counter(n.get("stance") for n in notes).most_common(3)
    return {"tone": tone, "avg_valence": round(sum(values) / len(values), 2), "stances": stances}


def view(notes: list[dict], grouping: dict, night: dt.date) -> dict[str, list[dict]]:
    """Các nhóm như job nhìn thấy vào đêm `night` (chỉ ghi chú đã được gom tới lúc đó)."""
    by_group = collections.defaultdict(list)
    assign = grouping["assign"]
    if grouping.get("snapshots"):  # cách gom lại từ đầu mỗi tuần: dùng kết quả của tuần gần nhất
        assign = {}
        for snap_night, snap in grouping["snapshots"]:
            if d(snap_night) <= night:
                assign = snap
    for note in notes:
        if note["id"] in assign and d(grouping["available"][note["id"]]) <= night:
            by_group[assign[note["id"]]].append(note)
    return by_group


def detect(notes: list[dict], grouping: dict, night: dt.date) -> list[dict]:
    by_group = view(notes, grouping, night)
    recent_from = night - dt.timedelta(days=RECENT_DAYS - 1)
    tested = max(1, sum(1 for items in by_group.values() if items[0]["family"] == "event"))
    candidates = []
    for gid, items in by_group.items():
        if items[0]["family"] == "event":
            recent = [n for n in items if d(n["date"]) >= recent_from]
            recent_entries = {n["entry_id"] for n in recent}
            prior = {n["entry_id"] for n in items if d(n["date"]) < recent_from}
            prior_days = (recent_from - max(START, night - dt.timedelta(days=STABLE_WINDOW - 1))).days
            if prior_days < MIN_BASELINE_DAYS or len(recent_entries) < MIN_RECENT_ENTRIES:
                continue
            lam = (len(prior) + 0.5) / prior_days * RECENT_DAYS  # +0.5: tránh chia cho 0 khi trước đó chưa từng nhắc
            p = poisson_sf(len(recent_entries), lam)
            if p < ALPHA / tested and len(recent_entries) / lam >= MIN_LIFT:
                candidates.append({"type": "TRENDING", "group": gid, "entries": len(recent_entries), "prior": len(prior),
                                   "expected": round(lam, 2), "p": p, "notes": recent})
        else:
            window = [n for n in items if d(n["date"]) > night - dt.timedelta(days=STABLE_WINDOW)]
            entries = {n["entry_id"] for n in window}
            people = sorted({person_key(n.get("person")) for n in window
                             if n["kind"] == "ADMIRED_TRAIT" and n.get("person")})
            dates = sorted(d(n["date"]) for n in window)
            # Nhóm chủ yếu là "nét quý ở người khác" thì cần nhiều người; nhóm chủ yếu là giá trị của chính người viết thì không.
            needs_people = sum(n["kind"] == "ADMIRED_TRAIT" for n in window) * 2 > len(window)
            if (len(entries) >= 3 and (not needs_people or len(people) >= STABLE_MIN_PEOPLE)
                    and (dates[-1] - dates[0]).days >= STABLE_MIN_SPAN):
                candidates.append({"type": "STABLE", "group": gid, "entries": len(entries), "people": people,
                                   "span_days": (dates[-1] - dates[0]).days, "notes": window})
    return candidates


def _order(card: dict) -> int:
    """Hòa điểm thì chọn nhóm lập sớm hơn (số nhỏ hơn), như trước."""
    group = str(card.get("group") or "")
    return int(group[1:]) if group[1:].isdigit() else 10 ** 9


def _repeats(card: dict, shown: list[dict]) -> bool:
    """Cùng một chuyện nhìn từ dạng khác (vd 'lo khi họp' và 'bài có sếp thường tiêu cực'): ≥ 50% số bài trùng thẻ đã hiện."""
    entries = {n["entry_id"] for n in card["notes"]}
    return any(len(entries & {n["entry_id"] for n in old["notes"]}) * 2 >= len(entries) for old in shown)


SCORE_BONUS = {"STABLE": 1, "TRENDING": 0}  # dạng mới (patterns.py) xếp sau 1 điểm: ưu tiên hai dạng gốc khi ngang nhau


def simulate(notes: list[dict], grouping: dict, extra=None) -> list[dict]:
    """Chạy như job hằng đêm: mỗi pattern (key) chỉ thành thẻ một lần, tối đa 1 thẻ mới mỗi CARD_COOLDOWN ngày.

    `extra(night)` trả thêm ứng viên của các dạng pattern khác (patterns.py); mỗi ứng viên có `key` riêng.
    """
    cards, shown, last = [], set(), None
    night = START + dt.timedelta(days=MIN_BASELINE_DAYS - 1)
    while night <= END:
        fresh = detect(notes, grouping, night) + (extra(night) if extra else [])
        fresh = [c for c in fresh if c.get("key", c.get("group")) not in shown and not _repeats(c, cards)]
        if fresh and (last is None or (night - last).days >= CARD_COOLDOWN):
            best = max(fresh, key=lambda c: (c["entries"] + SCORE_BONUS.get(c["type"], -1), -_order(c)))
            name = best.get("name") or grouping["names"][best["group"]]
            cards.append({**best, "night": night.isoformat(), "name": name, "mood": mood(best["notes"])})
            shown.add(best.get("key", best.get("group")))
            last = night
        night += dt.timedelta(days=1)
    return cards
