"""G1 (spec 15 §3, B1): đọc MỖI BÀI MỘT LƯỢT, trả về cùng lúc chủ đề + cảm xúc + kiểu suy nghĩ.

Hai chế độ, để so sánh công bằng:
  - `tp`:      bản sao bộ trích của backend (OpenAiPatternExtractor): cùng prompt, cùng schema, chỉ có kiểu suy nghĩ.
  - `unified`: prompt backend giữ NGUYÊN phần kiểu suy nghĩ, thêm phần chủ đề và cảm xúc; một schema strict.

Prompt kiểu suy nghĩ được đọc thẳng từ file Java, nên lab và backend không thể lệch nhau.
Kiểm tra đầu ra là bản Python của PatternSignalValidator (câu trích nguyên văn 8–160 ký tự, mã thuộc tp-v1,
mỗi mã một câu, tối đa 5), cộng luật cho chủ đề (spec 15 §3.2).

Model: MYLOG_PATTERNS_AI_* trong backend/.env (cùng cấu hình với extractor `openai` của backend). Không in key.
Cache: data/read/cache.jsonl (gitignore).
"""
import hashlib
import json
import pathlib
import re
import sys
import textwrap
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from openai import OpenAI

sys.stdout.reconfigure(encoding="utf-8")
ROOT = pathlib.Path(__file__).resolve().parents[2]
DATA = ROOT / "pattern-lab" / "data" / "read"
DATA.mkdir(parents=True, exist_ok=True)
JAVA = ROOT / "backend/src/main/java/com/mylog/analysis/infrastructure/OpenAiPatternExtractor.java"
TAXONOMY_JAVA = ROOT / "backend/src/main/java/com/mylog/analysis/application/ThinkingPatternTaxonomy.java"


def _env(path: pathlib.Path) -> dict[str, str]:
    out = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip().strip('"')
    return out


_cfg = _env(ROOT / "backend" / ".env")
MODEL = _cfg["MYLOG_PATTERNS_AI_MODEL"]
PRICE_IN = float(_cfg.get("MYLOG_PATTERNS_AI_INPUT_USD_PER_MILLION", "2.04"))
PRICE_OUT = float(_cfg.get("MYLOG_PATTERNS_AI_OUTPUT_USD_PER_MILLION", "8.16"))
_client = OpenAI(api_key=_cfg["MYLOG_PATTERNS_AI_API_KEY"],
                 base_url=_cfg["MYLOG_PATTERNS_AI_ENDPOINT"].rsplit("/chat/completions", 1)[0], timeout=120)

# ------------------------------------------------------------------ prompt và taxonomy lấy từ backend
_java = JAVA.read_text(encoding="utf-8")
TP_INSTRUCTIONS = textwrap.dedent(re.search(r'INSTRUCTIONS = """\n(.*?)""";', _java, re.S).group(1))
TP_PROMPT_VERSION = re.search(r'PROMPT_VERSION = "([^"]+)"', _java).group(1)
CODES = re.findall(r'"([A-Z_]{4,})"', re.search(r"CODES = List\.of\((.*?)\);", TAXONOMY_JAVA.read_text(encoding="utf-8"),
                                                re.S).group(1))
assert len(CODES) == 17, CODES

UNIFIED_PROMPT_VERSION = "jr-read-v1"
UNIFIED_EXTRA = """
            PHẦN 2: CHỦ ĐỀ VÀ CẢM XÚC (độc lập với phần kiểu suy nghĩ ở trên)
            7. `topics`: 0–4 chủ đề chính của bài: sự việc, hoạt động, người hoặc nơi chốn CỤ THỂ người viết nhắc tới.
               Cụm danh từ ngắn 1–6 chữ, chữ thường, ví dụ "họp với sếp", "chạy bộ buổi sáng", "thăm bà ở viện".
            8. KHÔNG lấy cảm xúc hay tâm trạng làm chủ đề (sai: "tâm trạng chán", "lo lắng công việc"; đúng: "công việc").
            9. Không ghi chủ đề về chuyện tình cảm yêu đương, bệnh của chính người viết, tôn giáo, chính trị, tiền bạc cá nhân.
            10. Mỗi chủ đề có `valence`: cảm xúc người viết gắn với chủ đề đó TRONG BÀI NÀY, số nguyên -2 (rất tiêu cực)
                đến 2 (rất tích cực), 0 là trung tính; và `quote`: một câu chép NGUYÊN VĂN từ bài có nhắc tới chủ đề.
            11. `valence` ngoài cùng: cảm xúc chung của cả bài, cùng thang -2..2.
            12. Buồn hay lo có lý do chính đáng, cân xứng với sự việc vẫn ghi valence âm, nhưng KHÔNG phải kiểu suy nghĩ.
            """
UNIFIED_INSTRUCTIONS = TP_INSTRUCTIONS + textwrap.dedent(UNIFIED_EXTRA)

_SIGNAL = {"type": "object", "additionalProperties": False,
           "properties": {"code": {"type": "string", "enum": CODES}, "quote": {"type": "string"},
                          "confidence": {"type": "number"}},
           "required": ["code", "quote", "confidence"]}
TP_SCHEMA = {"type": "object", "additionalProperties": False,
             "properties": {"signals": {"type": "array", "items": _SIGNAL}}, "required": ["signals"]}
_VALENCE = {"type": "integer", "enum": [-2, -1, 0, 1, 2]}
UNIFIED_SCHEMA = {"type": "object", "additionalProperties": False,
                  "properties": {
                      "topics": {"type": "array", "items": {
                          "type": "object", "additionalProperties": False,
                          "properties": {"subject": {"type": "string"}, "valence": _VALENCE, "quote": {"type": "string"}},
                          "required": ["subject", "valence", "quote"]}},
                      "valence": _VALENCE,
                      "signals": {"type": "array", "items": _SIGNAL}},
                  "required": ["topics", "valence", "signals"]}
MODES = {"tp": (TP_INSTRUCTIONS, TP_SCHEMA, TP_PROMPT_VERSION, "thinking_pattern_signals"),
         "unified": (UNIFIED_INSTRUCTIONS, UNIFIED_SCHEMA, UNIFIED_PROMPT_VERSION, "journal_reading")}
MAX_TEXT_LENGTH = 12000

# ------------------------------------------------------------------ validator (bản Python của PatternSignalValidator)
MAX_SIGNALS, MAX_QUOTE, MIN_QUOTE = 5, 160, 8
_WRAP = "\"'“”‘’«»"
MAX_TOPICS, MAX_TOPIC_WORDS = 4, 6
# Chủ đề không được BẮT ĐẦU bằng từ chỉ cảm xúc/tâm trạng (spec 15 §3.2).
EMOTION_HEADS = ("tâm trạng", "cảm xúc", "cảm giác", "buồn", "vui", "lo", "sợ", "giận", "bực", "chán", "mệt", "căng thẳng",
                 "stress", "áp lực", "hạnh phúc", "hồi hộp", "thất vọng", "cô đơn", "nhẹ nhõm", "khó chịu", "tủi")
PRIVATE_WORDS = ("người yêu", "bạn trai", "bạn gái", "chia tay", "hẹn hò", "crush", "chùa", "nhà thờ", "cầu nguyện",
                 "đảng", "bầu cử", "chính trị", "nợ", "vay", "lương", "chứng khoán", "tiền nhà")


def _norm(text: str | None) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def _unwrap(quote: str) -> str:
    while len(quote) >= 2 and quote[0] in _WRAP and quote[-1] in _WRAP:
        quote = quote[1:-1].strip()
    return quote


def _shorten(quote: str) -> str:
    return quote if len(quote) <= MAX_QUOTE else quote[:MAX_QUOTE - 1].rstrip() + "…"


def accept_signals(raw: list, title: str, text: str) -> tuple[list[dict], int]:
    source = _norm(f"{title or ''}\n{text or ''}")
    best, dropped = {}, 0
    for s in raw or []:
        code, conf = s.get("code"), s.get("confidence")
        quote = _unwrap(_norm(s.get("quote")))
        if code not in CODES or not isinstance(conf, (int, float)) or not 0 <= conf <= 1 \
                or len(quote) < MIN_QUOTE or quote not in source:
            dropped += 1
            continue
        item = {"code": code, "confidence": round(float(conf), 4), "quote": _shorten(quote)}
        if code not in best or item["confidence"] > best[code]["confidence"]:
            best[code] = item
    out = sorted(best.values(), key=lambda x: (-x["confidence"], x["code"]))
    return out[:MAX_SIGNALS], dropped


def accept_topics(raw: list, title: str, text: str) -> tuple[list[dict], dict]:
    source = _norm(f"{title or ''}\n{text or ''}")
    out, why = [], {"emotion": 0, "private": 0, "shape": 0, "quote": 0, "duplicate": 0}
    seen = set()
    for t in raw or []:
        subject = _norm(t.get("subject")).lower().strip(" .,:;\"'")
        words = subject.split()
        if not 1 <= len(words) <= MAX_TOPIC_WORDS:
            why["shape"] += 1
            continue
        if any(subject == h or subject.startswith(h + " ") for h in EMOTION_HEADS):
            why["emotion"] += 1
            continue
        if any(w in subject for w in PRIVATE_WORDS):
            why["private"] += 1
            continue
        if subject in seen:
            why["duplicate"] += 1
            continue
        seen.add(subject)
        quote = _unwrap(_norm(t.get("quote")))
        if len(quote) < MIN_QUOTE or quote not in source:
            why["quote"] += 1
            quote = None  # chủ đề vẫn được đếm, chỉ không có câu trích để hiện
        valence = t.get("valence")
        out.append({"subject": subject, "valence": valence if valence in (-2, -1, 0, 1, 2) else 0,
                    "quote": _shorten(quote) if quote else None})
    return out[:MAX_TOPICS], why


# ------------------------------------------------------------------ gọi model (1 bài / lượt, như backend)
_lock = threading.Lock()
_CACHE = DATA / "cache.jsonl"
_cache = {}
if _CACHE.exists():
    for _line in _CACHE.read_text(encoding="utf-8").splitlines():
        if _line.strip():
            _row = json.loads(_line)
            _cache[_row["key"]] = _row
USAGE = {"calls": 0, "cached": 0, "in": 0, "out": 0, "reasoning": 0, "failed": 0}
SALT = ""  # khác rỗng → bỏ qua cache cũ (đo độ dao động khi chạy lại, G6)


def _call(mode: str, title: str, text: str) -> dict | None:
    instructions, schema, version, name = MODES[mode]
    text = (text or "")[:MAX_TEXT_LENGTH]
    user = json.dumps({"title": title or "", "journalText": text}, ensure_ascii=False)
    key = hashlib.sha256((f"{MODEL}\n{version}\n{instructions}\n{user}" + (f"\n#salt={SALT}" if SALT else "")).encode()).hexdigest()
    if key in _cache:
        with _lock:
            USAGE["cached"] += 1
        return _cache[key]["value"]
    for attempt in range(4):
        try:
            res = _client.chat.completions.create(
                model=MODEL, store=False,
                messages=[{"role": "system", "content": instructions}, {"role": "user", "content": user}],
                response_format={"type": "json_schema", "json_schema": {"name": name, "strict": True, "schema": schema}})
            choice = res.choices[0]
            if choice.finish_reason != "stop" or getattr(choice.message, "refusal", None):
                raise ValueError(f"finish_reason={choice.finish_reason}")
            value = json.loads(choice.message.content)
            u = res.usage
            with _lock:
                USAGE["calls"] += 1
                USAGE["in"] += u.prompt_tokens if u else 0
                USAGE["out"] += u.completion_tokens if u else 0
                details = getattr(u, "completion_tokens_details", None) if u else None
                USAGE["reasoning"] += (getattr(details, "reasoning_tokens", 0) or 0) if details else 0
                _cache[key] = {"key": key, "value": value}
                with _CACHE.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(_cache[key], ensure_ascii=False) + "\n")
            return value
        except Exception as error:  # noqa: BLE001 - công cụ thử nghiệm
            if attempt == 3:
                with _lock:
                    USAGE["failed"] += 1
                print(f"  ! {mode}: bỏ bài sau 4 lần lỗi ({type(error).__name__})", flush=True)
                return None
            time.sleep(4 * (attempt + 1))
    return None


def read_one(mode: str, title: str, text: str) -> dict | None:
    """Kết quả đã qua kiểm tra; None nếu gọi model thất bại (backend: bài được đọc lại lần sau)."""
    raw = _call(mode, title, text)
    if raw is None:
        return None
    signals, dropped_signals = accept_signals(raw.get("signals"), title, text)
    out = {"signals": signals, "dropped_signals": dropped_signals}
    if mode == "unified":
        topics, why = accept_topics(raw.get("topics"), title, text)
        valence = raw.get("valence")
        out.update(topics=topics, topic_rejects=why, valence=valence if valence in (-2, -1, 0, 1, 2) else 0,
                   raw_topics=[_norm(t.get("subject")).lower() for t in raw.get("topics") or []])
    return out


def read_many(mode: str, items: list[tuple[str, str, str]], workers: int = 6) -> dict[str, dict | None]:
    """items: (id, title, text)."""
    with ThreadPoolExecutor(workers) as pool:
        results = pool.map(lambda it: (it[0], read_one(mode, it[1], it[2])), items)
        return dict(results)


def cost(usage: dict = USAGE) -> float:
    return (usage["in"] * PRICE_IN + usage["out"] * PRICE_OUT) / 1e6
