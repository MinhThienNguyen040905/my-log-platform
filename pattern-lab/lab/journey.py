"""Thử nghiệm trọn "hành trình 4 bước" trên nhật ký synthetic:

  1. Nhận ra: chuyện nào gắn với cảm xúc tiêu cực (hoặc tích cực) rõ rệt.
  2. Hiểu: trong các bài tiêu cực về chuyện đó, có kiểu suy nghĩ (taxonomy tp-v1 của spec 06) nào lặp lại không.
  3. Thử: chọn gợi ý từ THƯ VIỆN CỐ ĐỊNH (thay cho bài kiến thức đã duyệt), AI không tự viết lời khuyên.
  4. Theo dõi: sau ngày bắt đầu kế hoạch, so tỷ lệ bài "tiêu cực + đúng kiểu suy nghĩ đó" trước và sau.

Nguyên tắc chứng minh:
  - Đáp án của từng nhân vật (`EXPECT`) được chốt TRƯỚC khi chạy; ngưỡng ở `RULES` cũng chốt trước, không chỉnh theo kết quả.
  - Bước đọc bài chỉ thấy chữ trong bài (không thấy kịch bản, không thấy đáp án).
  - Mọi con số ở bước 1, 2, 4 do code đếm và kiểm định; LLM chỉ đọc từng bài và gộp tên chủ đề.

Chạy:  python -m lab.journey            (trong pattern-lab/; model = GATE_* trong classifier-data/.env)
Kết quả: runs/journey-<thời điểm>/report.md. Cache gọi model: data/journey/ (gitignore).
"""
import collections
import datetime as dt
import hashlib
import json
import math
import pathlib
import random
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from openai import OpenAI

sys.stdout.reconfigure(encoding="utf-8")
ROOT = pathlib.Path(__file__).resolve().parents[2]
LAB = ROOT / "pattern-lab"
DATA = LAB / "data" / "journey"
DATA.mkdir(parents=True, exist_ok=True)


def _env(path: pathlib.Path) -> dict[str, str]:
    values = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip('"')
    return values


_cfg = _env(ROOT / "classifier-data" / ".env")
MODEL = _cfg["GATE_MODEL"]
_client = OpenAI(api_key=_cfg["GATE_API_KEY"], base_url=_cfg["GATE_ENDPOINT"].rsplit("/chat/completions", 1)[0],
                 timeout=180)
_lock = threading.Lock()
_CACHE = DATA / "cache.jsonl"
_cache = {}
if _CACHE.exists():
    for _line in _CACHE.read_text(encoding="utf-8").splitlines():
        if _line.strip():
            _row = json.loads(_line)
            _cache[_row["key"]] = _row
TOKENS = collections.Counter()


def chat_json(system: str, user: str, label: str) -> dict:
    key = hashlib.sha256(f"{MODEL}\n{system}\n{user}".encode()).hexdigest()
    if key in _cache:
        return _cache[key]["value"]
    for attempt in range(6):
        try:
            res = _client.chat.completions.create(
                model=MODEL, response_format={"type": "json_object"},
                messages=[{"role": "system", "content": system}, {"role": "user", "content": user}])
            value = json.loads(res.choices[0].message.content)
            with _lock:
                TOKENS[label + ":in"] += res.usage.prompt_tokens if res.usage else 0
                TOKENS[label + ":out"] += res.usage.completion_tokens if res.usage else 0
                _cache[key] = {"key": key, "value": value}
                with _CACHE.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(_cache[key], ensure_ascii=False) + "\n")
            return value
        except Exception as error:  # noqa: BLE001 - công cụ thử nghiệm
            if attempt == 5:
                raise
            print(f"  ! {label}: thử lại vì {type(error).__name__}", flush=True)
            time.sleep(5 * (attempt + 1))
    raise RuntimeError("unreachable")


# ================================================================ kịch bản (đáp án chốt trước khi chạy)
START, DAYS = dt.date(2026, 9, 1), 100          # 01/09 → 09/12
PLAN_START = "2026-11-01"                       # ngày người dùng bấm "bắt đầu kế hoạch" (nhân vật A, B)
MOODS = [("tâm trạng bình thường", 0.6), ("tâm trạng khá vui", 0.25), ("hơi chán, không rõ vì sao", 0.15)]

PERSONAS = [
    {"id": "A-cai-thien", "who": "Mai, 29 tuổi, nhân viên kinh doanh ở Hà Nội", "seed": 1,
     "note": "Họp với sếp → lo + lo xa. Bắt đầu kế hoạch 01/11, sau đó bình tĩnh dần (thỉnh thoảng tái lại).",
     "rules": [{"every": 4, "start": "2026-09-03", "end": "2026-10-31",
                "fact": "họp báo cáo với sếp; rất lo trước và sau buổi họp; trong đầu nghĩ chắc chắn mình sẽ bị chê, "
                        "rồi mất việc, rồi mọi thứ đổ vỡ hết (không gọi tên kiểu suy nghĩ này)"},
               {"every": 4, "start": "2026-11-02", "end": "2026-12-09", "relapse_every": 4,
                "fact": "họp báo cáo với sếp; trước họp hơi lo nhưng tự hỏi 'lần trước lo vậy, chuyện thật ra sao?' và "
                        "thấy lần nào cũng ổn hơn mình tưởng; họp xong thấy nhẹ nhõm",
                "relapse": "họp báo cáo với sếp; lại lo, nghĩ chắc chắn lần này mình hỏng hết"}]},
    {"id": "B-khong-doi", "who": "Hà, 30 tuổi, kế toán ở Đà Nẵng", "seed": 2,
     "note": "Như A nhưng sau khi bắt đầu kế hoạch không thay đổi gì.",
     "rules": [{"every": 4, "start": "2026-09-03", "end": "2026-12-09",
                "fact": "họp báo cáo với sếp; rất lo trước và sau buổi họp; trong đầu nghĩ chắc chắn mình sẽ bị chê, "
                        "rồi mất việc, rồi mọi thứ đổ vỡ hết (không gọi tên kiểu suy nghĩ này)"}]},
    {"id": "C-doi-chung", "who": "Long, 33 tuổi, kỹ sư phần mềm ở TP.HCM", "seed": 3,
     "note": "Đối chứng: họp với sếp bình thường; buồn vu vơ rải rác. Không được có thẻ tiêu cực nào.",
     "rules": [{"every": 6, "start": "2026-09-04", "end": "2026-12-09",
                "fact": "họp với sếp như thường lệ, trao đổi công việc bình thường"}]},
    {"id": "D-buon-co-ly-do", "who": "Thảo, 27 tuổi, giáo viên tiểu học ở Huế", "seed": 4,
     "note": "Buồn vì bà ngoại ốm: buồn có lý do, KHÔNG phải suy nghĩ sai. Có thẻ liên hệ, không được gán kiểu suy nghĩ.",
     "rules": [{"every": 5, "start": "2026-10-01", "end": "2026-12-09",
                "fact": "vào viện thăm bà ngoại đang ốm nặng; buồn và thương bà, mong bà đỡ hơn; nói chuyện với mẹ "
                        "để chia sẻ (cảm xúc bình thường, hợp lý, không bi quan quá mức)"}]},
    {"id": "E-tich-cuc", "who": "Quân, 35 tuổi, kiến trúc sư ở Cần Thơ", "seed": 5,
     "note": "Chạy bộ buổi sáng → vui. Phải có thẻ tích cực (khuyến khích giữ thói quen).",
     "rules": [{"every": 4, "start": "2026-09-02", "end": "2026-12-09",
                "fact": "sáng chạy bộ quanh hồ; chạy xong thấy sảng khoái, cả ngày vui và có năng lượng"}]},
]
FILLERS = ["nấu bữa tối", "xem phim", "đi chợ", "cà phê với bạn", "dọn nhà", "đọc sách", "chăm cây", "gọi điện cho em",
           "đi siêu thị", "sửa xe máy", "học tiếng Anh", "đi dạo buổi tối", "ăn tối với gia đình", "trả hóa đơn điện nước"]

# Đáp án (chốt trước). topic = từ khóa phải có trong tên nhóm chủ đề của thẻ.
EXPECT = {
    "A-cai-thien": {"card": "NEG", "topic": "sếp", "thought": "CATASTROPHIZING", "progress": "TOT_LEN"},
    "B-khong-doi": {"card": "NEG", "topic": "sếp", "thought": "CATASTROPHIZING", "progress": "CHUA_DOI"},
    "C-doi-chung": {"card": None},
    "D-buon-co-ly-do": {"card": "NEG", "topic": "bà", "thought": None},
    "E-tich-cuc": {"card": "POS", "topic": "chạy"},
}

# Ngưỡng (chốt trước).
RULES = {
    "min_entries": 4, "min_span_days": 21,          # nhóm chủ đề đủ dày và đủ dài
    "min_rate": 0.60, "min_lift": 0.30,             # ≥ 60% bài cùng chiều, cao hơn phần còn lại ≥ 30 điểm %
    "alpha": 0.01,                                  # kiểm định nhị thức, chia cho số nhóm (Bonferroni)
    "thought_share": 0.50, "thought_min": 3,        # kiểu suy nghĩ có ở ≥ 50% bài tiêu cực của nhóm và ≥ 3 bài
    "progress_days": 28, "progress_min_after": 4,   # theo dõi 28 ngày sau khi bắt đầu, cần ≥ 4 bài về chủ đề đó
    "progress_drop": 0.30, "progress_alpha": 0.05,  # giảm ≥ 30 điểm % và Fisher một phía p < 0.05
}

TAXONOMY = {  # tp-v1 (spec 06), mô tả ngắn cho bước đọc bài
    "CATASTROPHIZING": "nghĩ tới kết cục tệ nhất, phóng đại hậu quả", "ALL_OR_NOTHING": "nghĩ trắng-đen, hoặc hoàn hảo hoặc thất bại",
    "OVERGENERALIZATION": "một lần xấu thành 'lúc nào cũng vậy'", "MIND_READING": "đoán chắc người khác nghĩ xấu về mình",
    "SHOULD_STATEMENTS": "ép mình bằng 'phải', 'đáng lẽ'", "SELF_LABELING": "dán nhãn bản thân ('mình là đồ vô dụng')",
    "PERSONALIZATION": "nhận hết lỗi về mình", "DISCOUNTING_POSITIVE": "gạt đi điều tốt", "EMOTIONAL_REASONING": "cảm thấy vậy nên cho là đúng",
    "RUMINATION": "nghiền ngẫm chuyện đã qua", "WORRY_LOOP": "lo lặp đi lặp lại về tương lai", "AVOIDANCE": "né tránh",
    "PROCRASTINATION_GUILT": "trì hoãn rồi tự trách", "PERFECTIONISM": "cầu toàn", "PEOPLE_PLEASING": "chiều lòng người khác quá mức",
    "HARSH_SELF_CRITICISM": "tự chỉ trích gay gắt", "SOCIAL_WITHDRAWAL": "thu mình, tránh mọi người",
}

# Bước 3: thư viện gợi ý cố định (trong app: bài kiến thức TP_<CODE> đã duyệt). AI không viết phần này.
LIBRARY = {
    "CATASTROPHIZING": {"name": "nghĩ tới tình huống tệ nhất",
                        "question": "Lần trước mình lo như vậy, chuyện thật sự xảy ra là gì?",
                        "habit": "Sau mỗi lần như vậy, viết 2 dòng: 'điều mình lo' và 'điều đã xảy ra'."},
    "_DEFAULT": {"name": "", "question": "Lúc đó mình đang tự nói gì với bản thân? Một người bạn sẽ nói gì với mình?",
                 "habit": "Mỗi tối viết 1 điều mình đã làm được dù nhỏ."},
    "_LINK_ONLY": {"question": "Điều gì giúp mình dễ chịu hơn một chút khi chuyện này xảy ra?",
                   "habit": "Sau mỗi lần như vậy, dành 10 phút cho một việc giúp mình nghỉ ngơi hoặc nói chuyện với người tin cậy."},
    "_POSITIVE": {"habit": "Giữ thói quen này; khi bận, thử giữ ít nhất 1–2 lần mỗi tuần."},
}


# ================================================================ bước 0: sinh nhật ký
GEN_SYSTEM = ("Bạn viết nhật ký tiếng Việt GIẢ LẬP để kiểm thử phần mềm. Ngôi thứ nhất, đời thường, mỗi bài 80–150 chữ. Mỗi bài "
              "phải chứa đủ các ý được giao, diễn đạt bằng lời người viết, KHÔNG chép nguyên văn yêu cầu, KHÔNG dùng thuật "
              "ngữ tâm lý (như 'lo xa', 'thảm họa hóa'). Không thêm chủ đề nhạy cảm. "
              'Trả JSON {"entries":[{"date":"YYYY-MM-DD","text":"..."}]}.')


def plan(p: dict) -> list[dict]:
    rng = random.Random(p["seed"])
    plans = []
    for offset in range(DAYS):
        day = START + dt.timedelta(days=offset)
        date = day.isoformat()
        facts = []
        for rule in p["rules"]:
            first = dt.date.fromisoformat(rule["start"])
            if rule["start"] <= date <= rule["end"] and (day - first).days % rule["every"] == 0:
                n = (day - first).days // rule["every"]
                relapse = rule.get("relapse_every") and n % rule["relapse_every"] == rule["relapse_every"] - 1
                facts.append(rule["relapse"] if relapse else rule["fact"])
        if not facts and rng.random() > 0.5:
            continue
        mood = rng.choices([m for m, _ in MOODS], [w for _, w in MOODS])[0]
        if not facts:  # ngày chỉ có chuyện vặt: tâm trạng ngẫu nhiên (để mức nền có cả ngày buồn vu vơ)
            facts += rng.sample(FILLERS, k=2) + [mood]
        else:
            facts += rng.sample(FILLERS, k=1)
        plans.append({"date": date, "facts": facts})
    return plans


def generate(p: dict) -> list[dict]:
    plans = plan(p)
    batches = [plans[i:i + 5] for i in range(0, len(plans), 5)]

    def write(batch):
        user = (f"Người viết: {p['who']}.\nViết các bài sau:\n" + "\n".join(f"- {b['date']}: " + "; ".join(b["facts"]) for b in batch))
        got = {e["date"]: e for e in chat_json(GEN_SYSTEM, user, "sinh").get("entries", [])}
        return [{"date": b["date"], "text": got[b["date"]]["text"], "facts": b["facts"]} for b in batch if b["date"] in got]

    with ThreadPoolExecutor(4) as pool:
        entries = [e for chunk in pool.map(write, batches) for e in chunk]
    for i, e in enumerate(entries):
        e["id"] = f"{p['id']}-{i:03d}"
    return entries


# ================================================================ bước đọc bài (mù: chỉ thấy chữ trong bài)
READ_SYSTEM = (
    "Bạn đọc nhật ký và trả về dữ liệu có cấu trúc. Với MỖI bài:\n"
    "- topics: 1–4 chủ đề chính, mỗi cái là cụm danh từ ngắn 2–5 chữ (vd 'họp với sếp', 'nấu ăn');\n"
    "- valence: cảm xúc chung của bài, số nguyên -2 (rất tiêu cực) đến 2 (rất tích cực);\n"
    "- thoughts: kiểu suy nghĩ lệch CHỈ khi bài thể hiện rõ, mỗi mục {code, quote}; quote là câu chép NGUYÊN VĂN từ bài. "
    "Buồn hay lo có lý do chính đáng, cân xứng với sự việc thì KHÔNG phải suy nghĩ lệch. Danh sách code:\n"
    + "\n".join(f"  {k}: {v}" for k, v in TAXONOMY.items())
    + '\nTrả JSON {"items":[{"i":0,"topics":[...],"valence":0,"thoughts":[{"code":"...","quote":"..."}]}]}.')


def read_entries(entries: list[dict]) -> dict[str, dict]:
    batches = [entries[i:i + 5] for i in range(0, len(entries), 5)]

    def read(batch):
        user = "\n\n".join(f"Bài {i}:\n{e['text']}" for i, e in enumerate(batch))
        out = {}
        for item in chat_json(READ_SYSTEM, user, "doc").get("items", []):
            i = item.get("i")
            if not isinstance(i, int) or not 0 <= i < len(batch):
                continue
            e = batch[i]
            thoughts = [t for t in item.get("thoughts") or []
                        if t.get("code") in TAXONOMY and t.get("quote") and t["quote"].strip(' "“”') in e["text"]]
            out[e["id"]] = {"topics": [str(t).strip().lower() for t in item.get("topics") or []][:4],
                            "valence": max(-2, min(2, int(item.get("valence") or 0))),
                            "thoughts": thoughts,
                            "dropped_quotes": len(item.get("thoughts") or []) - len(thoughts)}
        return out

    with ThreadPoolExecutor(4) as pool:
        result = {}
        for part in pool.map(read, batches):
            result.update(part)
    return result


def read_entries_unified(entries: list[dict]) -> dict[str, dict]:
    """G1: bộ đọc gộp của lab.read (1 bài/lượt, prompt tp-v1 của backend + chủ đề), đổi về định dạng của journey."""
    from lab import read as unified
    got = unified.read_many("unified", [(e["id"], "", e["text"]) for e in entries])
    out = {}
    for eid, r in got.items():
        if r is None:
            continue
        out[eid] = {"topics": [t["subject"] for t in r["topics"]], "topic_items": r["topics"], "valence": r["valence"],
                    "thoughts": [{"code": s["code"], "quote": s["quote"], "confidence": s["confidence"]}
                                 for s in r["signals"]],
                    "dropped_quotes": r["dropped_signals"], "topic_rejects": r["topic_rejects"]}
    return out


GROUP_SYSTEM = ("Gộp các cụm chủ đề nhật ký cùng một mạch chuyện thành nhóm (vd 'họp sếp', 'báo cáo với sếp' cùng nhóm; "
                "'nấu ăn' và 'đi chợ' KHÁC nhóm). Mỗi cụm thuộc đúng một nhóm. Đặt tên nhóm ngắn. "
                'Trả JSON {"groups":[{"name":"...","members":["..."]}]}.')


def group_topics(topics: list[str]) -> dict[str, str]:
    answer = chat_json(GROUP_SYSTEM, "Các cụm:\n" + "\n".join(f"- {t}" for t in sorted(topics)), "gom")
    mapping = {}
    for g in answer.get("groups", []):
        for m in g.get("members", []):
            mapping[str(m).strip().lower()] = str(g.get("name", m)).strip().lower()
    return {t: mapping.get(t, t) for t in topics}


# ================================================================ thống kê
def binom_tail(k: int, n: int, p: float) -> float:
    return sum(math.comb(n, i) * p ** i * (1 - p) ** (n - i) for i in range(k, n + 1))


def fisher_less(a: int, b: int, c: int, d: int) -> float:
    """P một phía: tỷ lệ 'sau' (c/(c+d)) thấp hơn 'trước' (a/(a+b)). Bảng [[a,b],[c,d]], hàng = trước/sau, cột = có/không."""
    n1, n2, k = a + b, c + d, a + c
    total = math.comb(n1 + n2, k)
    return sum(math.comb(n1, x) * math.comb(n2, k - x) for x in range(max(0, k - n2), min(k, n1) + 1)
               if k - x <= c) / total


ASSIGN_SYSTEM = ("Xếp mỗi cụm chủ đề nhật ký MỚI vào một nhóm CÓ SẴN nếu cùng mạch chuyện, nếu không thì ghi \"khác\". "
                 'Trả JSON {"assign":[{"topic":"...","group":"<tên nhóm có sẵn hoặc khác>"}]}.')


def assign_new(topics: list[str], groups: list[str]) -> dict[str, str]:
    """Như app thật: nhóm đã lưu được giữ nguyên, bài mới chỉ được xếp vào nhóm có sẵn (không gom lại từ đầu)."""
    if not topics:
        return {}
    answer = chat_json(ASSIGN_SYSTEM, "Nhóm có sẵn:\n" + "\n".join(f"- {g}" for g in sorted(groups))
                       + "\n\nCụm mới:\n" + "\n".join(f"- {t}" for t in sorted(topics)), "xep")
    known = set(groups)
    out = {str(a.get("topic", "")).strip().lower(): str(a.get("group", "")).strip().lower()
           for a in answer.get("assign", [])}
    return {t: out.get(t) if out.get(t) in known else "khác" for t in topics}


def incremental_map(entries: list[dict], reads: dict[str, dict]) -> tuple[dict[str, str], "object"]:
    """G2: kho nhóm lưu bền (lab.topics), chạy theo tuần trên TOÀN BỘ thời gian. Vì nhóm chỉ thêm dần, bảng chủ đề →
    nhóm của các bài cũ không đổi khi có bài mới; dùng chung cho thẻ (trước kế hoạch) và bước theo dõi (sau)."""
    from lab import topics
    items = {k: {"topics": v["topic_items"]} for k, v in reads.items()}
    store = topics.build(entries, items)
    return {s: store.names[g] for s, g in store.subject_group.items()}, store


def analyse(p: dict, entries: list[dict], reads: dict[str, dict], until: str | None = None,
            topic_map: dict[str, str] | None = None) -> list[dict]:
    """Bước 1–3 trên các bài tới ngày `until`. Trả danh sách thẻ (mỗi thẻ kèm bảng chủ đề → nhóm đã lưu)."""
    rows = [e for e in entries if e["id"] in reads and (until is None or e["date"] <= until)]
    if topic_map is None:
        topic_map = group_topics(sorted({t for e in rows for t in reads[e["id"]]["topics"]}))
    by_group = collections.defaultdict(list)
    for e in rows:
        for g in {topic_map[t] for t in reads[e["id"]]["topics"]}:
            by_group[g].append(e)
    eligible = {g: es for g, es in by_group.items()
                if len(es) >= RULES["min_entries"]
                and (dt.date.fromisoformat(max(x["date"] for x in es)) - dt.date.fromisoformat(min(x["date"] for x in es))).days
                >= RULES["min_span_days"]}
    cards = []
    for sign in ("NEG", "POS"):
        hit = (lambda e: reads[e["id"]]["valence"] < 0) if sign == "NEG" else (lambda e: reads[e["id"]]["valence"] > 0)
        for g, es in eligible.items():
            ids = {x["id"] for x in es}
            rest = [x for x in rows if x["id"] not in ids]
            k, n = sum(map(hit, es)), len(es)
            base = (sum(map(hit, rest)) + 1) / (len(rest) + 2)
            rate = k / n
            pval = binom_tail(k, n, base)
            if rate >= RULES["min_rate"] and rate - base >= RULES["min_lift"] and pval < RULES["alpha"] / max(1, len(eligible)):
                card = {"type": sign, "group": g, "entries": n, "rate": rate, "base": base, "p": pval,
                        "from": min(x["date"] for x in es), "to": max(x["date"] for x in es), "_topic_map": topic_map}
                if sign == "NEG":
                    neg = [x for x in es if hit(x)]
                    codes = collections.Counter(c for x in neg for c in {t["code"] for t in reads[x["id"]]["thoughts"]})
                    code, count = codes.most_common(1)[0] if codes else (None, 0)
                    if code and count >= RULES["thought_min"] and count / len(neg) >= RULES["thought_share"]:
                        card["thought"], card["thought_share"] = code, count / len(neg)
                        card["quotes"] = [(x["date"], t["quote"]) for x in neg for t in reads[x["id"]]["thoughts"]
                                          if t["code"] == code][:2]
                        lib = LIBRARY.get(code, LIBRARY["_DEFAULT"])
                        card["suggest"] = {"question": lib["question"], "habit": lib["habit"]}
                    else:
                        card["thought"] = None
                        card["codes_seen"] = dict(codes)
                        card["suggest"] = dict(LIBRARY["_LINK_ONLY"])
                else:
                    card["suggest"] = dict(LIBRARY["_POSITIVE"])
                cards.append(card)
    return cards


def progress(card: dict, entries: list[dict], reads: dict, topic_map_entries: set[str]) -> dict:
    """Bước 4: so tỷ lệ bài 'tiêu cực + đúng kiểu suy nghĩ' của chủ đề trước và sau PLAN_START."""
    end = (dt.date.fromisoformat(PLAN_START) + dt.timedelta(days=RULES["progress_days"])).isoformat()
    topic = [e for e in entries if e["id"] in topic_map_entries]
    bad = lambda e: reads[e["id"]]["valence"] < 0 and any(t["code"] == card["thought"] for t in reads[e["id"]]["thoughts"])
    before = [e for e in topic if e["date"] < PLAN_START]
    after = [e for e in topic if PLAN_START <= e["date"] <= end]
    a, c = sum(map(bad, before)), sum(map(bad, after))
    res = {"before": f"{a}/{len(before)}", "after": f"{c}/{len(after)}", "window": f"{PLAN_START} → {end}"}
    if len(after) < RULES["progress_min_after"]:
        return {**res, "verdict": "CHUA_DU_DU_LIEU"}
    drop = a / len(before) - c / len(after)
    pval = fisher_less(a, len(before) - a, c, len(after) - c)
    res.update(drop=round(drop, 2), p=round(pval, 4))
    res["verdict"] = "TOT_LEN" if drop >= RULES["progress_drop"] and pval < RULES["progress_alpha"] else "CHUA_DOI"
    return res


# ================================================================ chạy và chấm
def main():
    unified = "--reader=unified" in sys.argv
    incremental = "--grouper=incremental" in sys.argv
    if incremental and not unified:
        sys.exit("--grouper=incremental cần --reader=unified (cần valence và câu trích theo từng chủ đề)")
    reader = read_entries_unified if unified else read_entries
    suffix = ("-unified" if unified else "") + ("-incremental" if incremental else "")
    out_dir = LAB / "runs" / f"journey-{dt.datetime.now():%Y%m%d-%H%M%S}{suffix}"
    (out_dir / "traces").mkdir(parents=True)
    lines = ["# Thử nghiệm hành trình 4 bước (synthetic)", "",
             f"Model: `{MODEL}` (sinh bài, đọc bài, gộp chủ đề). Ngưỡng và đáp án chốt trước khi chạy (xem `lab/journey.py`).", "",
             "Bộ đọc bài: " + ("**gộp** (`lab/read.py`, 1 bài/lượt, prompt tp-v1 của backend + chủ đề)" if unified
                               else "cũ (5 bài/lượt, prompt riêng của journey)"), "",
             "Gom chủ đề: " + ("**kho lưu bền** (`lab/topics.py`: bge-m3 lọc ứng viên + gpt chọn, mỗi tuần một lượt)"
                               if incremental else "gpt gom một lần trên cả giai đoạn, bài mới xếp vào nhóm có sẵn"), "",
             "| Nhân vật | Kịch bản | Đáp án | Kết quả | Đạt |", "|---|---|---|---|---|"]
    passed = 0
    for p in PERSONAS:
        path = DATA / f"entries-{p['id']}.json"
        if path.exists():
            entries = json.loads(path.read_text(encoding="utf-8"))
        else:
            entries = generate(p)
            path.write_text(json.dumps(entries, ensure_ascii=False, indent=1), encoding="utf-8")
        reads = reader(entries)
        # Bước 1–3 chỉ trên dữ liệu TRƯỚC ngày bắt đầu kế hoạch (như app thật: thẻ hiện, rồi người dùng mới bắt đầu)
        full_inc = None
        if incremental:
            full_inc, store = incremental_map(entries, reads)
            (out_dir / "traces" / f"{p['id']}-groups.json").write_text(
                json.dumps(store.to_json(), ensure_ascii=False, indent=1), encoding="utf-8")
        cards = analyse(p, entries, reads, until=(dt.date.fromisoformat(PLAN_START) - dt.timedelta(days=1)).isoformat(),
                        topic_map=full_inc)
        exp = EXPECT[p["id"]]
        neg = [c for c in cards if c["type"] == "NEG"]
        pos = [c for c in cards if c["type"] == "POS"]
        checks, got = [], []
        if exp["card"] is None:
            checks.append(("không có thẻ tiêu cực", not neg))
        else:
            want = neg if exp["card"] == "NEG" else pos
            match = [c for c in want if exp["topic"] in c["group"]]
            checks.append((f"có thẻ {exp['card']} về '{exp['topic']}'", bool(match)))
            if match and exp["card"] == "NEG":
                checks.append((f"kiểu suy nghĩ = {exp['thought']}", match[0].get("thought") == exp["thought"]))
                if exp.get("progress"):
                    # Bước 4: giữ nhóm chủ đề đã lưu của thẻ; chủ đề mới (sau ngày bắt đầu) chỉ được xếp vào nhóm có sẵn
                    saved = match[0]["_topic_map"]
                    if incremental:
                        full_map = full_inc  # kho lưu bền: bài sau kế hoạch đã được xếp theo tuần, nhóm cũ giữ nguyên
                    else:
                        new = sorted({t for e in entries if e["id"] in reads for t in reads[e["id"]]["topics"]} - set(saved))
                        full_map = {**saved, **assign_new(new, sorted(set(saved.values())))}
                    ids = {e["id"] for e in entries if e["id"] in reads
                           and any(full_map.get(t) == match[0]["group"] for t in reads[e["id"]]["topics"])}
                    pr = progress(match[0], entries, reads, ids)
                    match[0]["progress"] = pr
                    checks.append((f"tiến bộ = {exp['progress']}", pr["verdict"] == exp["progress"]))
        ok = all(v for _, v in checks)
        passed += ok
        for c in cards:
            desc = f"{c['type']} '{c['group']}' {c['entries']} bài, {c['rate']:.0%} vs nền {c['base']:.0%}"
            if c["type"] == "NEG":
                desc += f", suy nghĩ: {c.get('thought') or 'không gán'}"
            if c.get("progress"):
                desc += f", tiến bộ: {c['progress']['verdict']} ({c['progress']['before']} → {c['progress']['after']})"
            got.append(desc)
        lines.append(f"| {p['id']} | {p['note']} | {exp} | {'<br>'.join(got) or 'không thẻ'} | "
                     f"{'✅' if ok else '❌'} {'; '.join(f'{n}: {'✓' if v else '✗'}' for n, v in checks)} |")
        for c in cards:
            c.pop("_topic_map", None)
        trace = [f"# {p['id']}", "", p["note"], "", f"{len(entries)} bài, đọc được {len(reads)}; "
                 f"câu trích bị loại vì không nguyên văn: {sum(r['dropped_quotes'] for r in reads.values())}", "",
                 "## Thẻ", "```json", json.dumps(cards, ensure_ascii=False, indent=1), "```", "", "## Từng bài"]
        for e in entries:
            r = reads.get(e["id"], {})
            trace.append(f"- **{e['date']}** v={r.get('valence')} chủ đề={r.get('topics')} "
                         f"suy nghĩ={[t['code'] for t in r.get('thoughts', [])]}  \n  _{e['text'][:220]}…_")
        (out_dir / "traces" / f"{p['id']}.md").write_text("\n".join(trace), encoding="utf-8")
        print(p["id"], "✅" if ok else "❌", got, flush=True)
    price_in, price_out = 2.04, 8.16
    tin = sum(v for k, v in TOKENS.items() if k.endswith(":in"))
    tout = sum(v for k, v in TOKENS.items() if k.endswith(":out"))
    if unified:
        from lab import read as unified_reader
        tin += unified_reader.USAGE["in"]
        tout += unified_reader.USAGE["out"]
        lines += ["", f"Bộ đọc gộp: {unified_reader.USAGE}"]
    if incremental:
        from lab import topics as topic_store
        tin += topic_store.USAGE["in"]
        tout += topic_store.USAGE["out"]
        lines += ["", f"Gom nhóm: {topic_store.USAGE}"]
    lines += ["", f"**Đạt {passed}/{len(PERSONAS)} nhân vật.**", "",
              f"Token lần này (không tính cache): vào {tin:,}, ra {tout:,} ≈ ${(tin * price_in + tout * price_out) / 1e6:.2f}.",
              "", "Trace từng bài: `traces/<nhân vật>.md`."]
    (out_dir / "report.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"\nĐạt {passed}/{len(PERSONAS)} → {out_dir / 'report.md'}")


if __name__ == "__main__":
    main()
