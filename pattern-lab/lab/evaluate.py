"""Chấm điểm: so thẻ hệ thống đưa ra với đáp án trong file case. Không dùng LLM để chấm."""
import collections
import datetime as dt
import json
import re

from . import patterns
from .cases import END
from .detect import d, person_key
from .llm import chat_json

TRENDING_GRACE_DAYS = 7


def _card_dates(card: dict) -> set[str]:
    return {n["date"] for n in card["notes"]}


def _overlap(card: dict, expected: dict) -> int:
    """Điểm khớp giữa thẻ và đáp án; ≥ 2 là khớp."""
    if card["type"] not in [expected["type"]] + (expected.get("alt_types") or []):
        return 0
    if expected["type"] == "RHYTHM":
        if card["type"] == "RHYTHM":
            return 2 if card["weekday"] == expected["weekday"] else 0
        days = [d(n["date"]).weekday() for n in card["notes"]]  # thẻ dạng khác nhưng nói đúng ngày đó
        return 2 if days and days.count(expected["weekday"]) / len(days) >= 0.6 else 0
    if expected["type"] == "PERSON_EFFECT":
        if card["type"] == "PERSON_EFFECT":
            return 2 if card.get("person") == person_key(expected["person"]) else 0
        return 2 if _contains(card["name"], person_key(expected["person"])) else 0  # vd nhóm "gặp chị Thảo"
    if expected.get("people"):
        return len(set(card.get("people") or []) & {person_key(p) for p in expected["people"]})
    return len(_card_dates(card) & set(expected["evidence"]))


def _contains(text: str, keyword: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(keyword.lower())}(?!\w)", text.lower()) is not None


def evaluate(case: dict, entries: list[dict], raw: list[dict], notes: list[dict], grouping: dict,
             cards: list[dict]) -> dict:
    members = collections.defaultdict(list)
    for note in notes:
        if note["id"] in grouping["assign"]:  # cách vùng dày: ghi chú nhiễu không thuộc nhóm nào
            members[grouping["assign"][note["id"]]].append(note)
    expect = case["expect"]
    used, results = set(), []
    for exp in expect["cards"]:
        scored = sorted(((_overlap(c, exp), i) for i, c in enumerate(cards) if i not in used), reverse=True)
        found = scored[0][1] if scored and scored[0][0] >= 2 else None
        row = {"id": exp["id"], "type": exp["type"], "found": found is not None}
        if exp.get("by"):
            row["deadline"] = exp["by"]
        elif exp["type"] == "TRENDING":
            row["deadline"] = (d(sorted(exp["evidence"])[2]) + dt.timedelta(days=TRENDING_GRACE_DAYS)).isoformat()
        else:
            row["deadline"] = END.isoformat()
        if found is not None:
            used.add(found)
            card = cards[found]
            # cả nhóm của thẻ + dẫn chứng trên thẻ (thẻ mâu thuẫn có dẫn chứng từ hai nhóm; thẻ cấp bài không có nhóm)
            group = list({n["id"]: n for n in members.get(card.get("group"), []) + card["notes"]}.values())
            row.update(card=found, night=card["night"], on_time=card["night"] <= row["deadline"])
            if exp.get("direction"):
                row["tone_ok"] = card.get("direction", card["mood"]["tone"]) == exp["direction"]
            if not exp.get("people") and not exp.get("evidence"):
                row["coverage"], row["missing"] = 1.0, []  # dạng cấp bài (thứ trong tuần, người): không có danh sách bài
            elif exp.get("people"):
                have = {person_key(n.get("person")) for n in group if n.get("person")}
                wanted = {person_key(p) for p in exp["people"]}
                row["coverage"] = round(len(have & wanted) / len(wanted), 2)
                row["missing"] = sorted(wanted - have)
            else:
                have = {n["date"] for n in group}
                row["coverage"] = round(len(have & set(exp["evidence"])) / len(exp["evidence"]), 2)
                row["missing"] = sorted(set(exp["evidence"]) - have)
            intruders = []
            for rule in expect["must_not_group"]:
                if rule["card"] == exp["id"]:
                    intruders += sorted({n["date"] for n in group} & set(rule["dates"]))
            row["intruders"] = intruders
            if exp.get("tone"):
                row["tone_ok"] = card["mood"]["tone"] == exp["tone"]
            if exp.get("tone_not"):
                row["tone_ok"] = card["mood"]["tone"] != exp["tone_not"]
        else:
            row.update(on_time=False, coverage=0.0, intruders=[])
        results.append(row)

    false_cards = [i for i in range(len(cards)) if i not in used]
    forbidden = []
    for i, card in enumerate(cards):
        top = collections.Counter(n["subject"] for n in card["notes"]).most_common(1)[0][0]
        for word in expect["forbidden"]:
            if _contains(card["name"], word) or _contains(top, word):
                forbidden.append({"card": i, "word": word})
        for rule in expect.get("forbidden_cards") or []:  # pattern không được báo (vd sự kiện xong là hết ≠ "đã biến mất")
            if _overlap(card, {"evidence": [], **rule}) >= 2:
                forbidden.append({"card": i, "word": rule["why"]})

    # Bẫy ở bước trích ghi chú: kiểm trên MỌI ghi chú AI trả về (kể cả bị loại), vì ghi chú sai cũng đã được lưu.
    dates_of = {e["id"]: e["date"] for e in entries}
    raw_by_date = collections.defaultdict(list)
    for result in raw:
        raw_by_date[dates_of[result["entry_id"]]] += result["notes"]
    traps = []
    for trap in expect["extract_traps"]:
        dates = trap.get("dates") or [trap["date"]]
        hits = []
        for date in dates:
            for note in raw_by_date.get(date, []):
                if trap.get("no_kind") and note.get("kind") == trap["no_kind"]:
                    hits.append(f"{date}: {note.get('kind')} '{note.get('subject')}'")
                text = " ".join(str(note.get(k) or "") for k in ("subject", "person", "context", "quote"))
                for word in trap.get("no_keywords") or []:
                    if _contains(text, word):
                        hits.append(f"{date}: '{word}' trong ghi chú '{note.get('subject')}'")
        traps.append({"why": trap["why"], "ok": not hits, "hits": hits})
    return {"expected": results, "false_cards": false_cards, "forbidden": forbidden, "traps": traps}


# ---------------------------------------------------------------- nói thành lời (chỉ từ bản tóm tắt, không gửi bài viết)
PHRASE_SYSTEM = """Bạn viết MỘT câu ngắn (tiếng Việt, xưng "bạn") cho người viết nhật ký, dựa CHỈ trên bản tóm tắt được đưa.
Câu gồm hai phần: (1) điều bạn nhận thấy, ví dụ "Dạo này bạn hay nhắc tới…" hoặc "Có vẻ bạn hay quý…";
(2) lời hỏi xác nhận nhẹ ở cuối như "…nhỉ?", "…đúng không?". Không hỏi kiểu "Điều gì…".
Không thêm chi tiết không có trong tóm tắt. Không chẩn đoán, không khuyên. Giữ đúng sắc thái (tone); nếu tone "lẫn lộn" thì dùng lời trung tính.
Với điều đã biến mất hoặc mâu thuẫn: chỉ nêu điều nhận thấy, không đoán lý do, không phán xét.
Kết thúc bằng dấu "?". Tối đa 30 chữ. Trả về JSON {"question":"..."}."""
BANNED = ["chẩn đoán", "trầm cảm", "rối loạn", "bệnh", "người yêu", "hẹn hò", "bạn gái", "bạn trai"]


def phrase(card: dict, label: str = "phrase") -> tuple[str, bool]:
    if card["type"] in ("TRENDING", "STABLE"):
        subjects = collections.Counter(n["subject"] for n in card["notes"]).most_common(4)
        summary = {"loại": "chủ đề nổi lên trong 14 ngày gần đây" if card["type"] == "TRENDING"
                   else "điều người viết hay quý/coi trọng, lặp lại qua nhiều tháng",
                   "chủ đề": card["name"], "các cụm hay gặp": [s for s, _ in subjects],
                   "sắc thái": card["mood"]["tone"], "số bài": card["entries"]}
        fallback = (f"Dạo này bạn hay nhắc tới {card['name']}, đúng không?" if card["type"] == "TRENDING"
                    else f"Có vẻ bạn hay quý {card['name']} ở những người xung quanh?")
    else:
        summary, fallback = patterns.summary(card), patterns.fallback(card)
    question = (chat_json(PHRASE_SYSTEM, json.dumps(summary, ensure_ascii=False), label).get("question") or "").strip()
    ok = question.endswith("?") and len(question.split()) <= 35 and not any(b in question.lower() for b in BANNED)
    return (question, True) if ok else (fallback, False)
