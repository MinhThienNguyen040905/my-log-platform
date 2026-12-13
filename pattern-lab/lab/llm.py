"""Gọi chat LLM (gateway tương thích OpenAI) và embedding (Gemini) bằng cấu hình trong backend/.env.

Không in, không ghi log key. Mọi kết quả được cache trong `pattern-lab/data/` (đã gitignore) để chạy lại không tốn thêm.
"""
import hashlib
import json
import os
import pathlib
import threading
import time
import urllib.error
import urllib.request

from openai import OpenAI

ROOT = pathlib.Path(__file__).resolve().parents[2]
LAB = ROOT / "pattern-lab"
DATA = LAB / "data"
DATA.mkdir(exist_ok=True)


def _env() -> dict[str, str]:
    values = {}
    for line in (ROOT / "backend" / ".env").read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip('"').strip("'")
    return values


_cfg = _env()
MODEL = _cfg["MYLOG_AI_MODEL"]
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434")
# Model cho bước "đọc bài → ghi chú" và "thông tin cấp bài". Mặc định: model gateway. Vd "ollama:qwen3:4b" để chạy trên máy.
EXTRACTOR = os.environ.get("PATTERN_LAB_EXTRACTOR", MODEL)
# Model cho bước gom nhóm hằng tuần (cách llm/combined/hybrid). Mặc định: model gateway.
GROUPER = os.environ.get("PATTERN_LAB_GROUPER", MODEL)
EMBED_MODEL = _cfg["MYLOG_RAG_EMBEDDING_MODEL"]
_client = OpenAI(api_key=_cfg["MYLOG_AI_API_KEY"], base_url=_cfg["MYLOG_AI_ENDPOINT"].rsplit("/chat/completions", 1)[0],
                 timeout=180)
_lock = threading.Lock()
_embed_lock = threading.Lock()


class Usage:
    """Đếm lượt gọi và token theo nhãn (ví dụ 'extract', 'group:llm') để so chi phí giữa các cách."""

    def __init__(self):
        self.by_label: dict[str, dict[str, int]] = {}

    def add(self, label: str, **counts: int):
        with _lock:
            row = self.by_label.setdefault(label, {"calls": 0, "prompt": 0, "completion": 0, "cached": 0, "embed_items": 0})
            for key, value in counts.items():
                row[key] += value


USAGE = Usage()

# ---------------------------------------------------------------- cache chung (khóa = hash của đầu vào)
_CACHE_PATH = DATA / "llm_cache.jsonl"
_cache: dict[str, dict] = {}
if _CACHE_PATH.exists():
    for line in _CACHE_PATH.read_text(encoding="utf-8").splitlines():
        if line.strip():
            row = json.loads(line)
            _cache[row["key"]] = row


def _remember(key: str, value: dict, usage: dict):
    row = {"key": key, "value": value, "usage": usage}
    with _lock:
        _cache[key] = row
        with _CACHE_PATH.open("a", encoding="utf-8") as file:
            file.write(json.dumps(row, ensure_ascii=False) + "\n")


# Chống model nhỏ lặp từ mãi không dừng: giới hạn độ dài trả lời và phạt lặp.
OLLAMA_OPTIONS = {"temperature": 0, "num_predict": 1200, "repeat_penalty": 1.15, "repeat_last_n": 128}


def _chat_ollama(model: str, system: str, user: str, schema: dict | None = None) -> tuple[dict, dict]:
    """Model chạy trên máy qua Ollama: ép JSON (theo `schema` nếu có), tắt chế độ "suy nghĩ", nhiệt độ 0."""
    body = {"model": model, "stream": False, "format": schema or "json", "think": False, "options": OLLAMA_OPTIONS,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    request = urllib.request.Request(f"{OLLAMA_URL}/api/chat", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=900) as response:
            result = json.load(response)
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:200]
        raise urllib.error.URLError(f"Ollama {error.code}: {detail}") from None
    usage = {"prompt": result.get("prompt_eval_count", 0), "completion": result.get("eval_count", 0),
             "seconds": round(result.get("total_duration", 0) / 1e9, 1)}
    return json.loads(result["message"]["content"]), usage


def chat_json(system: str, user: str, label: str, retries: int = 8, model: str | None = None,
              schema: dict | None = None) -> dict:
    """Gọi chat, trả JSON. `model` = None: model gateway (MYLOG_AI_MODEL); "ollama:<tên>": model chạy trên máy.

    Lượt lấy từ cache vẫn cộng token đã tốn lần đầu, để bảng chi phí không đổi giữa các lần chạy lại.
    """
    model = model or MODEL
    tag = model
    if model.startswith("ollama:") and (schema or OLLAMA_OPTIONS):
        tag += "\n" + json.dumps([schema, OLLAMA_OPTIONS], sort_keys=True)  # đổi khuôn/tham số → gọi lại
    key = hashlib.sha256(f"{tag}\n{system}\n{user}".encode()).hexdigest()
    if key in _cache:
        usage = _cache[key].get("usage") or {}
        USAGE.add(label, cached=1, prompt=usage.get("prompt", 0), completion=usage.get("completion", 0))
        return _cache[key]["value"]
    if model.startswith("ollama:"):
        for attempt in range(5):
            try:
                value, usage = _chat_ollama(model.split(":", 1)[1], system, user, schema)
                USAGE.add(label, calls=1, prompt=usage["prompt"], completion=usage["completion"])
                _remember(key, value, usage)
                return value
            except (json.JSONDecodeError, urllib.error.URLError, TimeoutError) as error:
                print(f"  ! {label}: lỗi {str(error)[:160]}", flush=True)
                if attempt == 2:
                    # Model trên máy hỏng ổn định với bài này (nhiệt độ 0 → lần nào cũng như nhau): ghi nhận, không cache,
                    # trả rỗng để cả lượt chạy không dừng. Đếm trong USAGE để báo cáo.
                    USAGE.add(label + " (model lỗi)", calls=1)
                    return {}
                time.sleep(15 * (attempt + 1))  # vd model bị tắt vì hết RAM: chờ Ollama nạp lại
        raise RuntimeError("unreachable")
    for attempt in range(retries):
        try:
            res = _client.chat.completions.create(
                model=MODEL, response_format={"type": "json_object"},
                messages=[{"role": "system", "content": system}, {"role": "user", "content": user}])
            value = json.loads(res.choices[0].message.content)
            usage = {"prompt": res.usage.prompt_tokens if res.usage else 0,
                     "completion": res.usage.completion_tokens if res.usage else 0}
            USAGE.add(label, calls=1, **usage)
            _remember(key, value, usage)
            return value
        except Exception as error:  # noqa: BLE001 - công cụ thử nghiệm: thử lại rồi báo lỗi
            if attempt == retries - 1:
                raise
            # Gateway quá tải (429/5xx) khuyên chờ ≥ 60 giây; lỗi khác thử lại nhanh hơn.
            transient = getattr(error, "status_code", None) in (429, 500, 502, 503, 504)
            wait = 60 + 30 * attempt if transient else 3 * (attempt + 1)
            print(f"  ! {label}: thử lại sau {wait}s vì lỗi {type(error).__name__}", flush=True)
            time.sleep(wait)
    raise RuntimeError("unreachable")


# ---------------------------------------------------------------- embedding
# Chọn model bằng biến môi trường PATTERN_LAB_EMBEDDER:
#   "gemini" (mặc định, cấu hình RAG trong backend/.env) hoặc "ollama:<model>" (vd "ollama:bge-m3", chạy trên máy).
# Mỗi model có cache riêng: vector của model này không so được với model khác.
EMBEDDER = os.environ.get("PATTERN_LAB_EMBEDDER", "gemini")
_EMB_PATH = DATA / ("embed_cache.json" if EMBEDDER == "gemini" else f"embed_cache-{EMBEDDER.replace(':', '_')}.json")
_emb: dict[str, list[float]] = json.loads(_EMB_PATH.read_text(encoding="utf-8")) if _EMB_PATH.exists() else {}


def _embed_ollama(texts: list[str], label: str):
    model = EMBEDDER.split(":", 1)[1]
    for start in range(0, len(texts), 32):
        chunk = texts[start:start + 32]
        request = urllib.request.Request(f"{OLLAMA_URL}/api/embed", data=json.dumps({"model": model, "input": chunk}).encode(),
                                         headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(request, timeout=300) as response:
            for text, vector in zip(chunk, json.load(response)["embeddings"]):
                _emb[text] = vector
        USAGE.add(label, embed_items=len(chunk))
    _EMB_PATH.write_text(json.dumps(_emb), encoding="utf-8")


def embed(texts: list[str], label: str = "embed") -> list[list[float]]:
    missing = [t for t in dict.fromkeys(texts) if t not in _emb]
    if missing and EMBEDDER.startswith("ollama:"):
        with _embed_lock:  # khóa riêng: USAGE.add bên trong dùng _lock, dùng chung sẽ tự khóa chết
            _embed_ollama([t for t in missing if t not in _emb], label)
        return [_emb[t] for t in texts]
    for start in range(0, len(missing), 20):
        chunk = missing[start:start + 20]
        body = {"requests": [{"model": f"models/{EMBED_MODEL}", "content": {"parts": [{"text": t}]},
                              "taskType": "SEMANTIC_SIMILARITY", "outputDimensionality": 768} for t in chunk]}
        for attempt in range(30):
            request = urllib.request.Request(
                f"{_cfg['MYLOG_RAG_EMBEDDING_ENDPOINT']}/models/{EMBED_MODEL}:batchEmbedContents",
                data=json.dumps(body).encode(), method="POST",
                headers={"Content-Type": "application/json", "x-goog-api-key": _cfg["MYLOG_RAG_EMBEDDING_API_KEY"]})
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    for text, item in zip(chunk, json.load(response)["embeddings"]):
                        _emb[text] = item["values"]
                break
            except urllib.error.HTTPError as error:
                detail = error.read().decode("utf-8", "replace")
                if error.code == 429 and "PerDay" in detail:
                    _EMB_PATH.write_text(json.dumps(_emb), encoding="utf-8")
                    raise RuntimeError("Hết quota embedding trong ngày (free tier); phần đã nhúng được giữ trong cache, "
                                       "chạy lại sau khi quota hồi.") from None
                if error.code != 429 or attempt == 29:
                    raise
                time.sleep(15)
        USAGE.add(label, embed_items=len(chunk))
        _EMB_PATH.write_text(json.dumps(_emb), encoding="utf-8")
    return [_emb[t] for t in texts]
