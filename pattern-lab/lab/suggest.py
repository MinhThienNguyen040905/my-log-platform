"""G4 (spec 15 §5, B4 + B5): biến thẻ của lab.cards thành đúng những gì người dùng nhìn thấy.

  - Câu chữ: TEMPLATE theo loại thẻ (không AI). Thẻ kiểu suy nghĩ dùng tên và giải thích của backend
    (ThinkingPatternTexts.java, đọc thẳng từ file để không lệch).
  - Gợi ý 3 bước:
      kiểu suy nghĩ → bài TP_<CODE>; bước dự phòng = ThinkingPatternTexts.steps
      chuyện ↔ cảm xúc tiêu cực, không gắn kiểu suy nghĩ (gồm cả "buồn có lý do") → JR_NEG_TOPIC
      chuyện ↔ cảm xúc tích cực → JR_POS_KEEP;   thói quen tốt bị bỏ → JR_FADED_POSITIVE
    Bước dự phòng của JR_* lấy từ mục "Thử từng bước" của bài nháp trong knowledge-content/extra/.
    Bài chỉ được gắn (`contentReviewed = true`) khi reviewStatus là approved; hiện mọi bài đều là bản nháp.
  - AI không viết lời khuyên, không viết câu thẻ.
"""
import pathlib
import re

from lab import read

ROOT = read.ROOT
TEXTS_JAVA = ROOT / "backend/src/main/java/com/mylog/insight/application/ThinkingPatternTexts.java"
KNOWLEDGE = [ROOT / "knowledge-content/tp-v1", ROOT / "knowledge-content/extra"]

_java = TEXTS_JAVA.read_text(encoding="utf-8")
TP_WEEK_ONE = re.search(r'WEEK_ONE = "([^"]+)"', _java).group(1)
TP_TEXTS = {code: {"name": n.replace('\\"', '"'), "explanation": e.replace('\\"', '"'),
                   "steps": [TP_WEEK_ONE, w2.replace('\\"', '"'), w3.replace('\\"', '"')]}
            for code, n, e, w2, w3 in re.findall(
                r'Map\.entry\("([A-Z_]+)", new Text\("((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)",\s*'
                r'"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"\)\)', _java)}
assert len(TP_TEXTS) == 17, len(TP_TEXTS)


def _articles() -> dict[str, dict]:
    out = {}
    for folder in KNOWLEDGE:
        for path in sorted(folder.glob("*.md")):
            text = path.read_text(encoding="utf-8")
            meta = dict(re.findall(r"^(\w+):[ \t]*(.*)$", text.split("---")[1], re.M))
            steps = re.search(r"## Thử từng bước \(3 tuần\)\n(.*?)\n## ", text, re.S)
            out[meta["topicCode"]] = {
                "title": meta["title"], "status": meta.get("reviewStatus", "draft"), "file": str(path.relative_to(ROOT)),
                "steps": [re.sub(r"^- Tuần \d: ", "", line).strip()[:1].upper() + re.sub(r"^- Tuần \d: ", "", line).strip()[1:]
                          for line in (steps.group(1).splitlines() if steps else []) if line.startswith("- Tuần")]}
    return out


ARTICLES = _articles()
TOPIC = {"EL-NEG": "JR_NEG_TOPIC", "EL-POS": "JR_POS_KEEP", "FADED": "JR_FADED_POSITIVE"}


def knowledge_topic(card: dict) -> str:
    if card["type"] in ("TP", "EL-NEG-THOUGHT"):
        return "TP_" + card["thought"]
    return TOPIC[card["type"]]


def narrative(card: dict) -> str:
    t, g = card["type"], card["group"]
    if t == "TP":
        tp = TP_TEXTS[card["thought"]]
        return (f"Trong 30 ngày qua, có {card['n']} bài bạn viết theo kiểu \"{tp['name']}\". {tp['explanation']} "
                "Điều này có đúng với bạn không?")
    if t == "EL-NEG-THOUGHT":
        tp = TP_TEXTS[card["thought"]]
        return (f"Trong 30 ngày qua, bạn nhắc tới \"{g}\" {card['n']} lần, và {card['k']} lần trong đó bài viết khá nặng lòng. "
                f"Những lúc ấy hay có kiểu \"{tp['name']}\": {tp['explanation']} Điều này có đúng với bạn không?")
    if t == "EL-NEG":
        return (f"Trong 30 ngày qua, bạn nhắc tới \"{g}\" {card['n']} lần, và {card['k']} lần trong đó bài viết khá nặng lòng. "
                "Có thể chuyện này đang lấy đi nhiều sức của bạn. Điều này có đúng với bạn không?")
    if t == "EL-POS":
        return (f"Những lần nhắc tới \"{g}\", bạn thường viết nhẹ nhàng, vui hơn ({card['k']}/{card['n']} lần trong 30 ngày qua). "
                "Có vẻ đây là điều giúp bạn thấy tốt hơn. Bạn thấy có đúng không?")
    if t == "FADED":
        return (f"Trước đây bạn hay nhắc tới \"{g}\", thường vào những lúc vui, nhưng đã {card['silence']} ngày nay "
                "không thấy nhắc nữa. Dạo này mọi thứ với bạn thế nào?")
    raise ValueError(t)


def title(card: dict) -> str:
    t = card["type"]
    if t == "TP":
        return TP_TEXTS[card["thought"]]["name"][:1].upper() + TP_TEXTS[card["thought"]]["name"][1:]
    return {"EL-NEG-THOUGHT": "Một chuyện hay làm bạn nặng lòng", "EL-NEG": "Một chuyện hay làm bạn nặng lòng",
            "EL-POS": "Điều giúp bạn thấy tốt hơn", "FADED": "Một điều bạn từng thích"}[t]


def steps(card: dict) -> tuple[list[str], str]:
    """3 bước và nguồn: 'knowledge' (bài đã duyệt) hoặc 'template' (dự phòng, chưa duyệt)."""
    topic = knowledge_topic(card)
    article = ARTICLES.get(topic)
    if card["type"] in ("TP", "EL-NEG-THOUGHT"):
        fallback = TP_TEXTS[card["thought"]]["steps"]
    else:
        fallback = article["steps"] if article else []
    source = "knowledge" if article and article["status"] == "approved" else "template"
    return fallback, source


def quotes(card: dict, data, limit: int = 2) -> list[tuple[str, str]]:
    """Câu trích kèm ngày (mới nhất trước). Thẻ có kiểu suy nghĩ ưu tiên câu trích của kiểu suy nghĩ đó."""
    out = []
    for eid in sorted(card["evidence"], key=lambda e: data.dates[e], reverse=True):
        q = None
        if card.get("thought"):
            q = next((s["quote"] for s in data.reads[eid]["thoughts"] if s["code"] == card["thought"]), None)
        if not q and card["key"][0] in ("EL", "FADED"):
            m = data.mention[card["key"][1]].get(eid)
            q = m and m.get("quote")
        if q:
            out.append((data.dates[eid], q))
        if len(out) == limit:
            break
    return out


def render(card: dict, data) -> dict:
    st, source = steps(card)
    topic = knowledge_topic(card)
    article = ARTICLES.get(topic)
    return {"type": card["type"], "title": title(card), "narrative": narrative(card), "quotes": quotes(card, data),
            "steps": st, "knowledgeTopic": topic, "knowledgeDraft": article["file"] if article else None,
            "contentSource": source, "contentReviewed": source == "knowledge",
            "plan": {"goal": f"Thử từng bước: {TP_TEXTS[card['thought']]['name']}" if card["type"] == "TP"
                     else f"Thử từng bước với \"{card['group']}\"",
                     "habit": f"Ghi lại khi nhận ra mình đang {TP_TEXTS[card['thought']]['name']}" if card.get("thought")
                     else "Mỗi ngày ghi một dòng về bước đang thử"}}


# ------------------------------------------------------------------ kiểm tra câu chữ (chạy trên mọi template và mọi thẻ đã hiện)
FORBIDDEN = ("trầm cảm", "rối loạn", "bệnh", "chẩn đoán", "điều trị", "thuốc", "tâm thần", "hoảng loạn", "tự tử",
             "tự hại", "bạn bị", "bất thường", "nguy hiểm", "gây ra", "vì thế nên", "chắc chắn bạn")


def check_text(text: str, where: str) -> list[str]:
    problems = []
    low = text.lower()
    for w in FORBIDDEN:
        if w in low:
            problems.append(f"{where}: có từ cấm '{w}'")
    if re.search(r"\d{4,}", text):
        problems.append(f"{where}: có dãy số dài (giống số điện thoại)")
    if "http" in low or "www." in low:
        problems.append(f"{where}: có đường link")
    return problems


def check_card(view: dict) -> list[str]:
    p = check_text(view["narrative"], "câu thẻ") + [x for s in view["steps"] for x in check_text(s, "bước")]
    if not view["narrative"].rstrip().endswith("?"):
        p.append("câu thẻ không kết thúc bằng câu hỏi")
    if len(view["steps"]) != 3:
        p.append(f"có {len(view['steps'])} bước, cần 3")
    if len(view["narrative"]) > 420:
        p.append(f"câu thẻ dài {len(view['narrative'])} ký tự (> 420)")
    if view["contentReviewed"] and view["contentSource"] != "knowledge":
        p.append("contentReviewed = true nhưng không có bài đã duyệt")
    return p
