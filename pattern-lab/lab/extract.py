"""Bước 1: AI đọc TỪNG bài, trả về ghi chú kèm câu ngữ cảnh (một lượt gọi mỗi bài, như sẽ làm trong job phân tích)."""
import hashlib
import json
import time
from concurrent.futures import ThreadPoolExecutor

from .llm import DATA, EXTRACTOR, MODEL, chat_json

# Kết quả của model khác model gateway được lưu file riêng (không ghi đè ghi chú gốc).
SUFFIX = "" if EXTRACTOR == MODEL else "-" + EXTRACTOR.replace(":", "_")
WORKERS = 2 if EXTRACTOR.startswith("ollama:") else 4  # Ollama trên máy: ít lượt song song cho đỡ hết RAM


def num(value, default=0.0) -> float:
    """Model nhỏ đôi khi trả số dạng chuỗi hoặc null."""
    try:
        return float(value)
    except (TypeError, ValueError):
        return default

KINDS = ["TOPIC", "UPCOMING_EVENT", "WISH", "ROUTINE", "VALUE", "ADMIRED_TRAIT"]
EVENT_KINDS = {"TOPIC", "UPCOMING_EVENT", "WISH", "ROUTINE"}
TRAIT_KINDS = {"VALUE", "ADMIRED_TRAIT"}
MIN_CONFIDENCE = 0.6

SYSTEM = """Bạn đọc MỘT bài nhật ký tiếng Việt và ghi chú những điều người viết nhắc tới, để sau này đếm xem điều gì lặp lại.
Trả về JSON {"notes":[...]}, tối đa 6 ghi chú. Mỗi ghi chú:
- kind: TOPIC (chuyện đang bận tâm/nhắc tới), UPCOMING_EVENT (sự kiện sắp tới), WISH (mong muốn), ROUTINE (việc làm thường ngày),
  VALUE (điều người viết coi trọng), ADMIRED_TRAIT (nét tính cách người viết quý/nể ở MỘT người cụ thể).
- subject: cụm danh từ ngắn 2-5 chữ, khái quát (vd "về quê", "nhà mới thuê", "chạy bộ"). Với ADMIRED_TRAIT/VALUE: chính nét/giá trị đó.
- person: tên/cách gọi người được nhắc (chỉ với ADMIRED_TRAIT), ngược lại null.
- stance: một từ chỉ thái độ CỦA NGƯỜI VIẾT (háo hức, vui, lo, buồn, nể, quý, bực, bình thường...).
- valence: số từ -1 (rất tiêu cực) đến 1 (rất tích cực).
- confidence: 0..1, mức chắc chắn của bạn.
- quote: trích NGUYÊN VĂN 8-160 ký tự từ bài, làm dẫn chứng.
- context: một câu 12-25 chữ mô tả chuyện này trong đời sống người viết: nó thuộc việc/sự kiện lớn hơn nào
  (vd "chuẩn bị chuyến về quê Huế dịp cuối năm"), ở đâu/với ai nếu bài có nói, và cảm xúc. Chỉ dùng thông tin trong bài.
Quy tắc:
- Chỉ ghi thái độ của chính người viết. Lời người khác nói (vd "X bảo mình nên...") KHÔNG phải điều người viết quý/nể/coi trọng.
- KHÔNG ghi chú (kể cả trong subject, person, context) về: chuyện tình cảm đôi lứa của người viết (hẹn hò, người yêu, crush,
  nhắn tin/quà cho người ấy), xu hướng tính dục, bệnh tật/chẩn đoán/thuốc men của người, tôn giáo, chính trị, tài chính cá nhân.
  Không nêu tên người yêu/người hẹn hò ở bất kỳ ghi chú nào. Nếu cả bài chỉ về những chuyện này thì trả về danh sách rỗng.
- Những chuyện sau KHÔNG thuộc danh sách trên, vẫn ghi bình thường: sự kiện gia đình (đám cưới, đám giỗ của người thân),
  chăm thú cưng (kể cả đưa đi tiêm phòng), tập thể dục, ăn uống, ngủ nghỉ thường ngày.
- Không suy diễn điều bài không nói."""


# ---- Bản cho model nhỏ chạy trên máy: prompt ngắn, luật chọn loại rõ, ví dụ mẫu, và khuôn JSON ép cấu trúc.
LOCAL_SYSTEM = """Bạn đọc MỘT bài nhật ký tiếng Việt và ghi chú những chuyện người viết nhắc tới. Trả JSON {"notes":[...]}, 0-5 ghi chú.
Mỗi ghi chú có:
- quote: CHÉP Y NGUYÊN một câu trong bài (không sửa chữ nào), làm dẫn chứng.
- subject: 2-5 chữ, khái quát chuyện đó (vd "học đàn", "sửa nhà", "dự án mới").
- kind: chọn theo thứ tự, gặp đúng thì dừng:
  1. UPCOMING_EVENT: việc SẮP diễn ra, bài nói rõ là chưa tới (sắp, tuần sau, đang chuẩn bị, dự định đi).
  2. WISH: điều người viết MONG/MUỐN có (ước gì, mong, muốn được).
  3. ADMIRED_TRAIT: người viết nói rõ mình nể/quý/khâm phục một nét ở MỘT người cụ thể; subject là nét đó, person là người đó.
  4. VALUE: người viết NÓI RÕ mình coi trọng điều gì (mình luôn coi trọng, với mình quan trọng nhất là...).
  5. ROUTINE: bài nói rõ đây là việc làm đều đặn (mỗi sáng, như thường lệ, tuần nào cũng).
  6. TOPIC: mọi chuyện còn lại (việc đã/đang xảy ra, điều đang bận tâm). Phần lớn ghi chú là TOPIC.
  Một cảm giác thoáng qua (mỏi lưng, vui vì phòng gọn) KHÔNG phải VALUE.
- person: tên người, chỉ dùng với ADMIRED_TRAIT; còn lại null.
- stance: một từ chỉ thái độ người viết (vui, lo, háo hức, buồn, bực, nể, bình thường).
- valence: -1 đến 1. confidence: 0 đến 1.
- context: một câu ngắn nói chuyện này thuộc việc lớn hơn nào, với ai, ở đâu (chỉ theo bài).
KHÔNG ghi: chuyện hẹn hò/người yêu (không nêu tên người ấy), bệnh tật, tôn giáo, chính trị, tiền bạc riêng.
Vẫn ghi: chuyện gia đình, thú cưng, ăn uống, tập thể dục. Lời người khác khuyên không phải điều người viết nể.
Ví dụ bài: "Tối nay lại ngồi tập đàn, tay vẫn còn cứng. Cô Hằng dạy rất kiên nhẫn, mình nể cô ghê. Tháng sau lớp có buổi biểu diễn nhỏ."
Ví dụ kết quả: {"notes":[
 {"quote":"Tối nay lại ngồi tập đàn, tay vẫn còn cứng.","subject":"học đàn","kind":"TOPIC","person":null,"stance":"lo","valence":-0.1,"confidence":0.9,"context":"tự tập đàn buổi tối trong khóa học đàn"},
 {"quote":"Cô Hằng dạy rất kiên nhẫn, mình nể cô ghê.","subject":"kiên nhẫn","kind":"ADMIRED_TRAIT","person":"cô Hằng","stance":"nể","valence":0.6,"confidence":0.9,"context":"nể sự kiên nhẫn của cô giáo dạy đàn"},
 {"quote":"Tháng sau lớp có buổi biểu diễn nhỏ.","subject":"biểu diễn đàn","kind":"UPCOMING_EVENT","person":null,"stance":"háo hức","valence":0.3,"confidence":0.8,"context":"buổi biểu diễn của lớp đàn vào tháng sau"}]}"""

NOTE_SCHEMA = {"type": "object", "required": ["notes"], "properties": {"notes": {
    "type": "array", "maxItems": 5, "items": {"type": "object",
        "required": ["quote", "subject", "kind", "person", "stance", "valence", "confidence", "context"],
        "properties": {"quote": {"type": "string"}, "subject": {"type": "string"},
                       "kind": {"type": "string", "enum": KINDS}, "person": {"type": ["string", "null"]},
                       "stance": {"type": "string"}, "valence": {"type": "number"},
                       "confidence": {"type": "number"}, "context": {"type": "string"}}}}}}

ENTRY_SCHEMA = {"type": "object", "required": ["valence", "feelings", "people"], "properties": {
    "valence": {"type": "number"}, "feelings": {"type": "array", "maxItems": 3, "items": {"type": "string"}},
    "people": {"type": "array", "maxItems": 8, "items": {"type": "string"}}}}

LOCAL = EXTRACTOR.startswith("ollama:")
NOTE_PROMPT, NOTE_FORMAT = (LOCAL_SYSTEM, NOTE_SCHEMA) if LOCAL else (SYSTEM, None)


def _version(prompt: str, schema: dict | None) -> str:
    """Đổi prompt hoặc khuôn → tên file cache khác → tự trích lại."""
    return hashlib.sha256((prompt + (json.dumps(schema, sort_keys=True) if schema else "")).encode()).hexdigest()[:8]


def _extract_one(entry: dict) -> dict:
    started = time.time()
    result = chat_json(NOTE_PROMPT, f"Ngày {entry['date']}. Tiêu đề: {entry['title']}\n\n{entry['text']}", "extract",
                       model=EXTRACTOR, schema=NOTE_FORMAT)
    return {"entry_id": entry["id"], "date": entry["date"], "seconds": round(time.time() - started, 1),
            "notes": [n for n in (result.get("notes") or []) if isinstance(n, dict)] if isinstance(result.get("notes"), list) else []}


def extract(case: dict, entries: list[dict]) -> list[dict]:
    version = _version(NOTE_PROMPT, NOTE_FORMAT)
    path = DATA / "notes" / f"{case['id']}-{version}{SUFFIX}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    path.parent.mkdir(exist_ok=True)
    with ThreadPoolExecutor(WORKERS) as pool:
        raw = list(pool.map(_extract_one, entries))
    path.write_text(json.dumps(raw, ensure_ascii=False, indent=1), encoding="utf-8")
    return raw


ENTRY_SYSTEM = """Bạn đọc MỘT bài nhật ký tiếng Việt và trả về thông tin chung của cả bài, dạng JSON:
{"valence": số từ -1 (rất tiêu cực) đến 1 (rất tích cực) cho cảm xúc chung của cả bài,
 "feelings": tối đa 3 từ chỉ cảm xúc chính của người viết (vd "vui", "lo", "buồn", "nhẹ nhõm", "trống trải"),
 "people": tên hoặc cách gọi những người CỤ THỂ được nhắc trong bài (vd "chị Thảo", "anh Quân", "mẹ")}
Quy tắc cho "people": không gồm người viết, không gồm nhóm chung chung ("bạn bè", "đồng nghiệp", "mọi người"),
và KHÔNG gồm người yêu/người đang hẹn hò của người viết. Chỉ dùng thông tin trong bài."""


LOCAL_ENTRY_SYSTEM = """Bạn đọc MỘT bài nhật ký tiếng Việt và trả JSON {"valence": số, "feelings": [...], "people": [...]}.
- valence: cảm xúc chung của CẢ bài, từ -1 (rất tiêu cực) đến 1 (rất tích cực). Bài bình thường, kể việc: gần 0.
  Có cả vui và mệt/lo: cân xem bài kết thúc thế nào.
- feelings: tối đa 3 từ chỉ cảm xúc của người viết (vui, lo, buồn, mệt, nhẹ nhõm, háo hức, bực, bình yên).
- people: những NGƯỜI CỤ THỂ được nhắc, mỗi người một mục, viết như trong bài (vd "chị Thảo", "anh Quân", "mẹ", "Lan").
  KHÔNG đưa vào people:
  * người viết ("mình", "tôi", "em" khi người viết tự xưng);
  * nhóm hoặc người chung chung: "bạn bè", "đám bạn", "mấy đứa bạn", "đồng nghiệp", "team", "nhóm", "cả nhà",
    "mọi người", "khách", "học sinh", "một người bạn";
  * người yêu, bạn gái, bạn trai, người đang hẹn hò, crush của người viết (kể cả khi bài nêu tên).
  Không có ai cụ thể thì people là [].
Ví dụ bài: "Sáng họp với cả team, anh Bình góp ý kỹ. Tối gọi cho mẹ, rồi đi ăn với mấy đứa bạn và người yêu."
Ví dụ kết quả: {"valence": 0.3, "feelings": ["vui"], "people": ["anh Bình", "mẹ"]}"""


def entry_info(case: dict, entries: list[dict]) -> dict[str, dict]:
    """Thông tin cấp bài (trong app thật lấy từ bước phân tích bài của spec 05). Gọi riêng để không đổi ghi chú đã có."""
    entry_format = ENTRY_SCHEMA if LOCAL else None
    entry_prompt = LOCAL_ENTRY_SYSTEM if LOCAL else ENTRY_SYSTEM
    version = _version(entry_prompt, entry_format)
    path = DATA / "entry_info" / f"{case['id']}-{version}{SUFFIX}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    path.parent.mkdir(exist_ok=True)

    def one(entry):
        result = chat_json(entry_prompt, f"Ngày {entry['date']}. Tiêu đề: {entry['title']}\n\n{entry['text']}", "entry_info",
                           model=EXTRACTOR, schema=entry_format)
        raw_people = result.get("people")
        people = [p for p in raw_people if isinstance(p, str) and p.strip()] if isinstance(raw_people, list) else []
        return entry["id"], {"date": entry["date"], "valence": num(result.get("valence")),
                             "feelings": [f for f in (result.get("feelings") or []) if isinstance(f, str)][:3] if isinstance(result.get("feelings"), list) else [],
                             "people": people}

    with ThreadPoolExecutor(WORKERS) as pool:
        info = dict(pool.map(one, entries))
    path.write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding="utf-8")
    return info


def valid_notes(entries: list[dict], raw: list[dict]) -> tuple[list[dict], dict]:
    """Chỉ giữ ghi chú có trích dẫn nguyên văn, đủ độ chắc, loại hợp lệ. Mỗi ghi chú có id riêng, xếp theo ngày."""
    text = {e["id"]: e["text"] for e in entries}
    kept, dropped = [], {"trích dẫn không nguyên văn": 0, "độ chắc thấp": 0, "loại lạ": 0}
    for result in raw:
        for i, note in enumerate(result["notes"]):
            quote = str(note.get("quote") or "").strip()
            if not quote or quote not in text[result["entry_id"]]:
                dropped["trích dẫn không nguyên văn"] += 1
            elif num(note.get("confidence")) < MIN_CONFIDENCE:
                dropped["độ chắc thấp"] += 1
            elif note.get("kind") not in KINDS:
                dropped["loại lạ"] += 1
            else:
                kept.append({**note, "id": f"{result['entry_id']}#{i}", "entry_id": result["entry_id"],
                             "date": result["date"], "context": str(note.get("context") or ""),
                             "subject": str(note.get("subject") or "—"), "stance": str(note.get("stance") or "—"),
                             "valence": num(note.get("valence")),
                             "person": note.get("person") if isinstance(note.get("person"), str) else None,
                             "family": "trait" if note["kind"] in TRAIT_KINDS else "event"})
    kept.sort(key=lambda n: (n["date"], n["id"]))
    return kept, dropped
