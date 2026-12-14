"""Phần dùng chung: đọc key, danh sách model free, giới hạn lượt gọi, gọi API trả JSON, đọc/ghi JSONL.

Không in key. Không ghi prompt/response thô ra log: chỉ lưu mẫu đã tách vào out/.
"""
import datetime as dt
import json
import os
import pathlib
import re
import threading
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / "out"


def _read_env(path: pathlib.Path) -> dict[str, str]:
    values = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip('"')
    return values


def load_env():
    for key, value in _read_env(ROOT / ".env").items():
        if value:
            os.environ.setdefault(key, value)
    # Key Gemini: nếu .env ở đây để trống thì dùng key Gemini đã có trong backend/.env (RAG không còn dùng).
    if not os.environ.get("GEMINI_API_KEY"):
        backend_key = _read_env(ROOT.parent / "backend" / ".env").get("MYLOG_RAG_EMBEDDING_API_KEY", "")
        if backend_key:
            os.environ["GEMINI_API_KEY"] = backend_key


load_env()
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434")


def read_jsonl(path: pathlib.Path) -> list[dict]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def append_jsonl(path: pathlib.Path, rows: list[dict]):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")


# ---------------------------------------------------------------- model free và hạn mức
class Slot:
    """Một model của một nhà cung cấp, kèm hạn mức lượt/phút và lượt/ngày (đếm lưu trong out/usage.json).

    roles: "train" (sinh mẫu train), "holdout" (sinh bộ chấm), "gate" (chốt chặn cuối). Một model có thể có nhiều vai trò.
    """

    def __init__(self, provider: dict, spec: dict):
        roles = spec.get("roles", spec.get("role", ["train"]))
        self.provider, self.model = provider["name"], spec["model"]
        self.roles = set([roles] if isinstance(roles, str) else roles)
        self.can_label = spec.get("label", False)
        self.rpm, self.rpd = spec.get("rpm", 5), spec.get("rpd", 100)
        # Model gateway (gpt-6.x) không nhận temperature tuỳ chỉnh; dùng chế độ JSON của API.
        self.temperature, self.json_mode = spec.get("temperature", True), spec.get("json_mode", False)
        self.extra = spec.get("extra", {})  # tham số thêm cho API, vd Ollama: {"reasoning_effort": "none"} để tắt suy nghĩ
        # Ollama trên máy không cần key
        self.key = os.environ.get(provider["key_env"], "") or ("local" if provider.get("no_key") else "")
        self.base_url = provider["base_url"].replace("$OLLAMA_URL", os.environ.get("OLLAMA_URL", "http://localhost:11434"))
        self.timeout = spec.get("timeout", 180)
        self.calls: list[float] = []
        self._client = None

    @property
    def id(self) -> str:
        return f"{self.provider}/{self.model}"

    @property
    def usable(self) -> bool:
        return bool(self.key) and not self.model.startswith("SỬA:")

    def client(self):
        if self._client is None:
            from openai import OpenAI
            self._client = OpenAI(base_url=self.base_url, api_key=self.key, timeout=self.timeout)
        return self._client


def _gateway_provider(provider: dict) -> dict:
    """Chốt chặn: đọc GATE_ENDPOINT / GATE_MODEL / GATE_API_KEY trong classifier-data/.env.

    Cố ý KHÔNG đọc MYLOG_AI_* của backend: backend có thể đổi model cho luồng khác (vd tự vấn) và làm
    chốt chặn của dataset đổi model giữa chừng. Thiếu biến nào thì chốt chặn không chạy.
    """
    endpoint = os.environ.get("GATE_ENDPOINT", "").rstrip("/")
    model = os.environ.get("GATE_MODEL", "")
    return {**provider, "base_url": endpoint.rsplit("/chat/completions", 1)[0] if model else "",
            "models": [{**m, "model": model if m["model"] == "$GATE_MODEL" else m["model"]}
                       for m in provider["models"]] if model and endpoint else []}


def gate_model_id() -> str:
    """Id slot chốt chặn mong muốn ("gateway/<GATE_MODEL>"), để biết mẫu nào đã chấm bằng model khác."""
    return f"gateway/{os.environ.get('GATE_MODEL', '')}"


def read_gates(folder: pathlib.Path) -> dict[str, dict]:
    """Kết quả chốt chặn theo id, chỉ của model GATE_MODEL hiện tại (dòng sau đè dòng trước).
    Mẫu từng chấm bằng model khác coi như chưa qua chốt chặn cho đến khi gate.py chấm lại."""
    wanted = gate_model_id()
    return {r["id"]: r for r in read_jsonl(folder / "gate.jsonl") if r.get("gate_model") == wanted}


def load_slots() -> list[Slot]:
    config = json.loads((ROOT / "providers.json").read_text(encoding="utf-8"))
    providers = [_gateway_provider(p) if p.get("source") == "gate_env" else p for p in config["providers"]]
    slots = [Slot(p, m) for p in providers for m in p["models"]]
    return [s for s in slots if s.usable]


def gateway_price() -> tuple[float, float]:
    """Giá USD / 1 triệu token (vào, ra) của chốt chặn: GATE_USD_IN / GATE_USD_OUT trong .env;
    mặc định là ước tính gpt-6.1-terra từ một dòng log gateway ngày 2026-12-09 (831 vào / 237 ra = $0,003628)."""
    values = []
    for env, default in (("GATE_USD_IN", 2.04), ("GATE_USD_OUT", 8.16)):
        raw = os.environ.get(env, "")
        try:
            value = float(raw)
        except ValueError:
            value = 0.0
        values.append(value if value > 0 else default)
    return values[0], values[1]


_usage_lock = threading.Lock()
_USAGE = OUT / "usage.json"


def _today() -> str:
    return dt.date.today().isoformat()


def used_today(slot: Slot) -> int:
    data = json.loads(_USAGE.read_text(encoding="utf-8")) if _USAGE.exists() else {}
    return data.get(_today(), {}).get(slot.id, 0)


_TOKENS = OUT / "tokens.json"


def _count(slot: Slot, prompt_tokens: int = 0, completion_tokens: int = 0):
    """Đếm lượt gọi trong ngày (hạn mức) và cộng dồn token theo model (out/tokens.json)."""
    with _usage_lock:
        OUT.mkdir(exist_ok=True)
        data = json.loads(_USAGE.read_text(encoding="utf-8")) if _USAGE.exists() else {}
        day = data.setdefault(_today(), {})
        day[slot.id] = day.get(slot.id, 0) + 1
        _USAGE.write_text(json.dumps(data, indent=1), encoding="utf-8")
        tokens = json.loads(_TOKENS.read_text(encoding="utf-8")) if _TOKENS.exists() else {}
        row = tokens.setdefault(slot.id, {"calls": 0, "prompt": 0, "completion": 0})
        row["calls"] += 1
        row["prompt"] += prompt_tokens
        row["completion"] += completion_tokens
        _TOKENS.write_text(json.dumps(tokens, indent=1), encoding="utf-8")


def token_totals() -> dict:
    return json.loads(_TOKENS.read_text(encoding="utf-8")) if _TOKENS.exists() else {}


_BLOCKED = OUT / "blocked.json"  # model → thời điểm (epoch) được gọi lại, theo lời nhà cung cấp


def blocked_until(slot: Slot) -> float:
    data = json.loads(_BLOCKED.read_text(encoding="utf-8")) if _BLOCKED.exists() else {}
    return data.get(slot.id, 0.0)


def has_quota(slot: Slot) -> bool:
    return used_today(slot) < slot.rpd and time.time() >= blocked_until(slot)


def mark_exhausted(slot: Slot, message: str = ""):
    """Nhà cung cấp báo hết hạn mức ngày. Ngày của họ không trùng ngày giờ VN (Gemini reset ~15:00 VN, OpenRouter
    07:00 VN), nên lưu thời điểm được gọi lại: lấy từ "retry in 18h15m" nếu có, không thì nửa đêm UTC kế tiếp."""
    match = re.search(r"retry in (?:(\d+)h)?(?:(\d+)m)?", message)
    if match and (match.group(1) or match.group(2)):
        until = time.time() + int(match.group(1) or 0) * 3600 + (int(match.group(2) or 0) + 2) * 60
    else:
        now = dt.datetime.now(dt.timezone.utc)
        until = (now + dt.timedelta(days=1)).replace(hour=0, minute=5, second=0, microsecond=0).timestamp()
    with _usage_lock:
        OUT.mkdir(exist_ok=True)
        data = json.loads(_BLOCKED.read_text(encoding="utf-8")) if _BLOCKED.exists() else {}
        data[slot.id] = until
        _BLOCKED.write_text(json.dumps(data, indent=1), encoding="utf-8")
    print(f"  {slot.id}: gọi lại được sau {dt.datetime.fromtimestamp(until):%d/%m %H:%M}", flush=True)


def _wait_rpm(slot: Slot):
    now = time.time()
    slot.calls = [t for t in slot.calls if now - t < 60]
    if len(slot.calls) >= slot.rpm:
        time.sleep(60 - (now - slot.calls[0]) + 0.5)
    slot.calls.append(time.time())


class QuotaExhausted(Exception):
    pass


class ModelUnavailable(RuntimeError):
    """Model lỗi liên tục (503 quá tải, lỗi mạng…): bỏ qua model này trong lần chạy hiện tại."""


def parse_json(text: str):
    """Model free hay bọc JSON trong ```json ... ``` hoặc thêm lời dẫn: lấy khối { } ngoài cùng."""
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    start, end = text.find("{"), text.rfind("}")
    return json.loads(text[start:end + 1] if start >= 0 else text)


def call_json(slot: Slot, system: str, user: str, temperature: float = 0.0, retries: int = 4) -> dict:
    """Gọi chat, trả JSON. 429/hết hạn mức ngày → chờ hoặc báo QuotaExhausted; lỗi khác thử lại vài lần.
    Sinh dữ liệu dùng nhiệt độ cao (đa dạng), gán nhãn dùng 0 (ổn định)."""
    for attempt in range(retries):
        if not has_quota(slot):
            raise QuotaExhausted(slot.id)
        _wait_rpm(slot)
        try:
            options = {"temperature": temperature} if slot.temperature else {}
            if slot.json_mode:
                options["response_format"] = {"type": "json_object"}
            response = slot.client().chat.completions.create(
                model=slot.model, **options, **slot.extra,
                messages=[{"role": "system", "content": system}, {"role": "user", "content": user}])
            usage = response.usage
            _count(slot, getattr(usage, "prompt_tokens", 0) or 0, getattr(usage, "completion_tokens", 0) or 0)
            return parse_json(response.choices[0].message.content or "")
        except json.JSONDecodeError:
            print(f"  ! {slot.id}: trả về không phải JSON, thử lại", flush=True)
        except Exception as error:  # noqa: BLE001 — SDK của từng nhà cung cấp ném lỗi khác nhau
            status = getattr(error, "status_code", None)
            text = str(error).lower()
            # Hết lượt trong NGÀY (Gemini: "requests per day"; OpenRouter: "free-models-per-day") → đánh dấu cả ngày.
            # 429 theo phút cũng có chữ "quota", nên chỉ chờ rồi thử lại.
            if status == 429 and re.search(r"per[ -]?day|daily|perday", text):
                mark_exhausted(slot, str(error))
                raise QuotaExhausted(slot.id) from None
            wait = 30 * (attempt + 1) if status == 429 else 5 * (attempt + 1)
            print(f"  ! {slot.id}: lỗi {status or type(error).__name__}, chờ {wait}s", flush=True)
            time.sleep(wait)
    raise ModelUnavailable(f"{slot.id}: hết số lần thử")


# ---------------------------------------------------------------- embedding để loại câu gần trùng
def embed(texts: list[str]) -> list[list[float]]:
    vectors = []
    for i in range(0, len(texts), 32):
        body = json.dumps({"model": "bge-m3", "input": texts[i:i + 32]}).encode()
        request = urllib.request.Request(f"{OLLAMA_URL}/api/embed", data=body,
                                         headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(request, timeout=300) as response:
            vectors.extend(json.load(response)["embeddings"])
    return vectors
