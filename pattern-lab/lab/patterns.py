"""Các dạng pattern ngoài TRENDING/STABLE. Quy tắc được chốt TRƯỚC khi chạy trên dữ liệu (xem README), không chỉnh theo kết quả.

- EMOTION_LINK  cảm xúc gắn với chuyện:   "Bạn hay lo mỗi khi nhắc tới công việc"
- RHYTHM        nhịp theo thứ trong tuần: "Chủ nhật bạn thường viết buồn hơn"
- FADED         điều đã biến mất:         "Lâu rồi bạn không nhắc tới chạy bộ"
- CONTRADICTION mâu thuẫn:                "Bạn hay nói muốn nghỉ ngơi nhưng tuần nào cũng làm thêm"
- PERSON_EFFECT quan hệ với người:        "Những bài có nhắc tới Lan thường vui hơn"
- SHIFT         thay đổi theo thời gian:  "Dạo này bạn nhẹ nhõm hơn khi nói về công việc"

Mọi kiểm định dùng mức ALPHA chia cho số phép thử trong đêm (Bonferroni), để không "tình cờ" ra thẻ.
"""
import collections
import datetime as dt
import json
import math

import numpy as np

from . import detect as D
from .grouping import batch_nights
from .llm import chat_json

ALPHA = 0.01
NEG, POS = -0.2, 0.2
WEEKDAYS = ["thứ Hai", "thứ Ba", "thứ Tư", "thứ Năm", "thứ Sáu", "thứ Bảy", "Chủ nhật"]
DIRECTIONS = ("tiêu cực", "tích cực")

# Ngưỡng từng dạng
LINK_MIN_ENTRIES, LINK_MIN_SPAN, LINK_MIN_SHARE, LINK_MIN_DIFF = 4, 21, 0.6, 0.3
RHYTHM_MIN_ENTRIES, RHYTHM_MIN_SPAN, RHYTHM_MIN_DAY, RHYTHM_MIN_SHARE, RHYTHM_MIN_DIFF = 40, 56, 6, 0.5, 0.3
FADED_MIN_ENTRIES, FADED_MIN_SPAN, FADED_MAX_GAP, FADED_SILENCE, FADED_MIN_WRITTEN = 4, 28, 21, 21, 6
PERSON_MIN_ENTRIES, PERSON_MIN_SPAN = 4, 21
SHIFT_MIN_ENTRIES, SHIFT_MIN_SPAN, SHIFT_MIN_DIFF, SHIFT_PERMUTATIONS = 6, 42, 0.6, 5000
CONTRA_WINDOW, CONTRA_MIN_ENTRIES = 42, 3


def binom_sf(k: int, n: int, q: float) -> float:
    """P(X >= k) với X ~ Binomial(n, q)."""
    q = min(max(q, 0.02), 0.98)  # tránh mức nền 0% / 100% làm p vô nghĩa
    return sum(math.comb(n, i) * q ** i * (1 - q) ** (n - i) for i in range(k, n + 1))


def hits(value: float, direction: str) -> bool:
    return value < NEG if direction == "tiêu cực" else value > POS


def per_entry(items: list[dict]) -> dict[str, tuple[str, float]]:
    """entry_id → (ngày, trung bình valence các ghi chú của bài trong nhóm)."""
    values = collections.defaultdict(list)
    dates = {}
    for note in items:
        values[note["entry_id"]].append(float(note.get("valence") or 0))
        dates[note["entry_id"]] = note["date"]
    return {e: (dates[e], sum(v) / len(v)) for e, v in values.items()}


def span(dates) -> int:
    dates = sorted(D.d(x) for x in dates)
    return (dates[-1] - dates[0]).days if dates else 0


def entry_notes(info: dict[str, dict], ids, label: str) -> list[dict]:
    """Ghi chú giả đại diện cho cả bài, để thẻ cấp bài dùng chung phần hiển thị/chấm điểm."""
    return [{"id": e, "entry_id": e, "date": info[e]["date"], "kind": "ENTRY", "family": "entry", "subject": label,
             "stance": (info[e]["feelings"] or ["—"])[0], "valence": info[e]["valence"], "quote": ""}
            for e in sorted(ids, key=lambda e: info[e]["date"])]


# ---------------------------------------------------------------- cảm xúc gắn với chuyện
def emotion_link(groups, names, night):
    events = {g: items for g, items in groups.items() if items[0]["family"] == "event"}
    stats = {g: per_entry(items) for g, items in events.items()}
    eligible = [g for g, s in stats.items() if len(s) >= LINK_MIN_ENTRIES and span(d for d, _ in s.values()) >= LINK_MIN_SPAN]
    tested = max(1, 2 * len(eligible))
    out = []
    for g in eligible:
        others = [float(n.get("valence") or 0) for h, items in events.items() if h != g for n in items]
        for direction in DIRECTIONS:
            k = sum(hits(v, direction) for _, v in stats[g].values())
            n = len(stats[g])
            q = sum(hits(v, direction) for v in others) / max(1, len(others))
            p = binom_sf(k, n, q)
            if k / n >= LINK_MIN_SHARE and k / n - q >= LINK_MIN_DIFF and p < ALPHA / tested:
                matched = {e for e, (_, v) in stats[g].items() if hits(v, direction)}
                out.append({"type": "EMOTION_LINK", "key": ("EMOTION_LINK", g), "group": g, "name": names[g],
                            "direction": direction, "entries": k, "p": p,
                            "stats": f"{k}/{n} bài nhắc '{names[g]}' mang cảm xúc {direction} (mức thường {q:.0%}), p={p:.2g}",
                            "notes": [x for x in events[g] if x["entry_id"] in matched]})
    return out


# ---------------------------------------------------------------- nhịp theo thứ trong tuần
def rhythm(info, night):
    entries = {e: x for e, x in info.items() if D.d(x["date"]) <= night}
    if len(entries) < RHYTHM_MIN_ENTRIES or span(x["date"] for x in entries.values()) < RHYTHM_MIN_SPAN:
        return []
    out = []
    for weekday in range(7):
        day = [e for e, x in entries.items() if D.d(x["date"]).weekday() == weekday]
        rest = [e for e in entries if e not in day]
        if len(day) < RHYTHM_MIN_DAY:
            continue
        for direction in DIRECTIONS:
            k = sum(hits(entries[e]["valence"], direction) for e in day)
            q = sum(hits(entries[e]["valence"], direction) for e in rest) / max(1, len(rest))
            p = binom_sf(k, len(day), q)
            if k / len(day) >= RHYTHM_MIN_SHARE and k / len(day) - q >= RHYTHM_MIN_DIFF and p < ALPHA / 14:
                matched = [e for e in day if hits(entries[e]["valence"], direction)]
                out.append({"type": "RHYTHM", "key": ("RHYTHM", weekday, direction), "weekday": weekday,
                            "name": f"bài viết {WEEKDAYS[weekday]}", "direction": direction, "entries": k, "p": p,
                            "stats": f"{k}/{len(day)} bài {WEEKDAYS[weekday]} mang cảm xúc {direction} "
                                     f"(các ngày khác {q:.0%}), p={p:.2g}",
                            "notes": entry_notes(entries, matched, f"bài {WEEKDAYS[weekday]}")})
    return out


# ---------------------------------------------------------------- điều đã biến mất
def faded(groups, names, info, night):
    eligible = []
    for g, items in groups.items():
        if items[0]["family"] != "event":
            continue
        if sum(n["kind"] == "UPCOMING_EVENT" for n in items) * 2 >= len(items):
            continue  # sự kiện sắp tới thì xong là hết, không phải "đã biến mất"
        dates = sorted({D.d(d) for d, _ in per_entry(items).values()})
        gaps = [(b - a).days for a, b in zip(dates, dates[1:])]
        if len(dates) >= FADED_MIN_ENTRIES and (dates[-1] - dates[0]).days >= FADED_MIN_SPAN and max(gaps) <= FADED_MAX_GAP:
            eligible.append((g, items, dates))
    out = []
    for g, items, dates in eligible:
        silence = (night - dates[-1]).days
        written = sum(1 for x in info.values() if dates[-1] < D.d(x["date"]) <= night)
        if silence < FADED_SILENCE or written < FADED_MIN_WRITTEN:
            continue
        rate = len(dates) / ((dates[-1] - dates[0]).days + 1)
        p = math.exp(-rate * silence)  # xác suất im lặng chừng ấy ngày nếu vẫn nhắc đều như trước
        if p < ALPHA / max(1, len(eligible)):
            out.append({"type": "FADED", "key": ("FADED", g), "group": g, "name": names[g], "entries": len(dates), "p": p,
                        "stats": f"{len(dates)} bài từ {dates[0]} tới {dates[-1]}, rồi im {silence} ngày "
                                 f"(vẫn viết {written} bài), p={p:.2g}",
                        "notes": items})
    return out


# ---------------------------------------------------------------- quan hệ với người
def person_effect(info, night):
    entries = {e: x for e, x in info.items() if D.d(x["date"]) <= night}
    mentions = collections.defaultdict(set)
    for e, x in entries.items():
        for person in x["people"]:
            mentions[D.person_key(person)].add(e)
    eligible = {p: ids for p, ids in mentions.items()
                if p and len(ids) >= PERSON_MIN_ENTRIES and span(entries[e]["date"] for e in ids) >= PERSON_MIN_SPAN}
    tested = max(1, 2 * len(eligible))
    out = []
    for person, ids in eligible.items():
        rest = [e for e in entries if e not in ids]
        for direction in DIRECTIONS:
            k = sum(hits(entries[e]["valence"], direction) for e in ids)
            q = sum(hits(entries[e]["valence"], direction) for e in rest) / max(1, len(rest))
            p = binom_sf(k, len(ids), q)
            if k / len(ids) >= LINK_MIN_SHARE and k / len(ids) - q >= LINK_MIN_DIFF and p < ALPHA / tested:
                out.append({"type": "PERSON_EFFECT", "key": ("PERSON_EFFECT", person, direction), "person": person,
                            "name": person, "direction": direction, "entries": k, "p": p,
                            "stats": f"{k}/{len(ids)} bài có nhắc '{person}' mang cảm xúc {direction} "
                                     f"(bài khác {q:.0%}), p={p:.2g}",
                            "notes": entry_notes(entries, ids, f"bài có {person}")})
    return out


# ---------------------------------------------------------------- thay đổi theo thời gian
_perm_cache: dict = {}


def _perm_p(values: tuple, split: int) -> float:
    if (values, split) not in _perm_cache:
        arr = np.array(values)
        observed = abs(arr[split:].mean() - arr[:split].mean())
        rng = np.random.default_rng(0)
        order = rng.random((SHIFT_PERMUTATIONS, len(arr))).argsort(axis=1)
        shuffled = arr[order]
        diffs = np.abs(shuffled[:, split:].mean(axis=1) - shuffled[:, :split].mean(axis=1))
        _perm_cache[(values, split)] = (1 + int((diffs >= observed - 1e-12).sum())) / (SHIFT_PERMUTATIONS + 1)
    return _perm_cache[(values, split)]


def shift(groups, names, night):
    eligible = []
    for g, items in groups.items():
        if items[0]["family"] != "event":
            continue
        rows = sorted(per_entry(items).values())
        if len(rows) >= SHIFT_MIN_ENTRIES and span(d for d, _ in rows) >= SHIFT_MIN_SPAN:
            eligible.append((g, items, rows))
    out = []
    for g, items, rows in eligible:
        split = len(rows) // 2
        values = tuple(round(v, 3) for _, v in rows)
        diff = sum(values[split:]) / (len(values) - split) - sum(values[:split]) / split
        if abs(diff) < SHIFT_MIN_DIFF:
            continue
        p = _perm_p(values, split)
        if p < ALPHA / len(eligible):
            direction = "tốt lên" if diff > 0 else "xấu đi"
            early = collections.Counter(n["stance"] for n in items if n["date"] <= rows[split - 1][0]).most_common(2)
            late = collections.Counter(n["stance"] for n in items if n["date"] >= rows[split][0]).most_common(2)
            out.append({"type": "SHIFT", "key": ("SHIFT", g), "group": g, "name": names[g], "direction": direction,
                        "entries": len(rows), "p": p, "early": [s for s, _ in early], "late": [s for s, _ in late],
                        "stats": f"{len(rows)} bài; cảm xúc TB nửa đầu {sum(values[:split]) / split:+.2f} "
                                 f"→ nửa sau {sum(values[split:]) / (len(values) - split):+.2f}, p={p:.2g}",
                        "notes": items})
    return out


# ---------------------------------------------------------------- mâu thuẫn (cần LLM để hiểu "ngược nhau")
CONTRA_SYSTEM = """Bạn nhận danh sách các nhóm chuyện trong nhật ký của MỘT người (6 tuần gần đây), mỗi nhóm kèm số bài, loại ghi chú
và vài ghi chú mẫu. Nhóm đánh dấu [MONG MUỐN] là điều người viết nói mình muốn.
Tìm những cặp mà người viết nhiều lần nói MONG MUỐN một điều, nhưng cũng nhiều lần LÀM/CHỌN điều đi ngược mong muốn đó
(vd muốn ngủ sớm ↔ thức khuya chơi game). Chỉ chọn khi hai nhóm ngược nhau rõ ràng theo chính các ghi chú; không suy diễn,
không chọn chỉ vì cùng chủ đề. Không chọn chuyện tình cảm đôi lứa, bệnh tật, tài chính.
Trả về JSON {"pairs":[{"wish":"<id nhóm mong muốn>","action":"<id nhóm việc làm>","why":"một câu ngắn"}]} (có thể rỗng)."""


def contradiction(groups, names, night, label):
    if night not in BATCH_NIGHTS:
        return []
    window_from = night - dt.timedelta(days=CONTRA_WINDOW - 1)
    recent = {g: [n for n in items if D.d(n["date"]) >= window_from] for g, items in groups.items()
              if items[0]["family"] == "event"}
    recent = {g: items for g, items in recent.items() if len({n["entry_id"] for n in items}) >= CONTRA_MIN_ENTRIES}
    wishes = [g for g, items in recent.items() if sum(n["kind"] == "WISH" for n in items) >= 2]
    if not wishes or len(recent) < 2:
        return []
    lines = []
    for g, items in sorted(recent.items(), key=lambda kv: D._order({"group": kv[0]})):
        kinds = collections.Counter(n["kind"] for n in items)
        examples = "; ".join(f"{n['subject']} ({n['stance']})" for n in items[-4:])
        tag = " [MONG MUỐN]" if g in wishes else ""
        lines.append(f"{g} \"{names[g]}\"{tag}: {len({n['entry_id'] for n in items})} bài, loại {dict(kinds)}; mẫu: {examples}")
    answer = chat_json(CONTRA_SYSTEM, "\n".join(lines), label)
    out = []
    for pair in answer.get("pairs") or []:
        wish, action = str(pair.get("wish")), str(pair.get("action"))
        if wish in wishes and action in recent and action != wish:
            entries = len({n["entry_id"] for n in recent[wish] + recent[action]})
            out.append({"type": "CONTRADICTION", "key": ("CONTRADICTION", wish, action), "group": wish,
                        "name": f"{names[wish]} ↔ {names[action]}", "wish": names[wish], "action": names[action],
                        "entries": entries, "why": pair.get("why", ""),
                        "stats": f"muốn '{names[wish]}' ({len(recent[wish])} ghi chú) nhưng '{names[action]}' "
                                 f"({len(recent[action])} ghi chú) trong {CONTRA_WINDOW} ngày; AI: {pair.get('why', '')}",
                        "notes": sorted(recent[wish] + recent[action], key=lambda n: n["date"])})
    return out


BATCH_NIGHTS = set(batch_nights())


def extra_candidates(notes, grouping, info, label):
    """Hàm `extra(night)` cho detect.simulate: gom ứng viên mọi dạng mới của một đêm."""
    names = grouping["names"]

    def extra(night):
        groups = D.view(notes, grouping, night)
        return (emotion_link(groups, names, night) + rhythm(info, night) + faded(groups, names, info, night)
                + person_effect(info, night) + shift(groups, names, night)
                + (contradiction(groups, names, night, label) if label else []))  # label=None: bỏ dạng cần LLM

    return extra


def summary(card: dict) -> dict:
    """Bản tóm tắt gửi cho bước viết câu hỏi (không gửi bài viết)."""
    kind = card["type"]
    base = {"chủ đề": card["name"], "số bài": card["entries"]}
    if kind == "EMOTION_LINK":
        return {**base, "loại": f"mỗi khi nhắc tới chủ đề này, người viết thường có cảm xúc {card['direction']} hơn bình thường",
                "cảm xúc hay gặp": [s for s, _ in card["mood"]["stances"]]}
    if kind == "RHYTHM":
        return {"loại": f"bài viết vào {WEEKDAYS[card['weekday']]} thường {card['direction']} hơn các ngày khác",
                "cảm xúc hay gặp": [s for s, _ in card["mood"]["stances"]], "số bài": card["entries"]}
    if kind == "FADED":
        return {**base, "loại": "chủ đề từng được nhắc đều đặn, nhưng mấy tuần nay không còn nhắc tới. Chỉ nêu, không đoán lý do"}
    if kind == "PERSON_EFFECT":
        return {"loại": f"những bài có nhắc tới người này thường {card['direction']} hơn các bài khác",
                "người": card["person"], "số bài": card["entries"]}
    if kind == "SHIFT":
        return {**base, "loại": f"cảm xúc khi nhắc chủ đề này đã {card['direction']} so với trước",
                "trước đây": card["early"], "gần đây": card["late"]}
    if kind == "CONTRADICTION":
        return {"loại": "người viết nhiều lần nói muốn một điều, nhưng cũng nhiều lần làm điều ngược lại. Nói nhẹ nhàng, "
                        "không phán xét, không khuyên", "mong muốn": card["wish"], "việc hay làm": card["action"]}
    return {}


def fallback(card: dict) -> str:
    kind = card["type"]
    if kind == "EMOTION_LINK":
        word = "nặng lòng" if card["direction"] == "tiêu cực" else "vui"
        return f"Có vẻ mỗi khi nhắc tới {card['name']}, bạn hay thấy {word} hơn, đúng không?"
    if kind == "RHYTHM":
        word = "nặng lòng" if card["direction"] == "tiêu cực" else "vui"
        return f"Có vẻ những bài viết {WEEKDAYS[card['weekday']]} của bạn thường {word} hơn, nhỉ?"
    if kind == "FADED":
        return f"Lâu rồi mình không thấy bạn nhắc tới {card['name']}, đúng không?"
    if kind == "PERSON_EFFECT":
        word = "vui" if card["direction"] == "tích cực" else "nặng lòng"
        return f"Những bài có nhắc tới {card['person']} thường {word} hơn, nhỉ?"
    if kind == "SHIFT":
        word = "nhẹ nhõm" if card["direction"] == "tốt lên" else "nặng lòng"
        return f"Dạo này bạn có vẻ {word} hơn khi nói về {card['name']}, đúng không?"
    if kind == "CONTRADICTION":
        return f"Bạn hay nhắc muốn {card['wish']}, mà cũng hay {card['action']}, đúng không?"
    return ""


if __name__ == "__main__":
    print(json.dumps(WEEKDAYS, ensure_ascii=False))
