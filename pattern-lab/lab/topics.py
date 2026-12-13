"""G2 (spec 15 §3, B2): gom chủ đề thành nhóm "cùng một chuyện", LƯU BỀN và CHỈ THÊM DẦN.

Mỗi tuần (như job đêm của app) xử lý các chủ đề mới của tuần đó, theo thứ tự thời gian:
  1. Chủ đề trùng chữ với chủ đề đã gặp → vào đúng nhóm cũ, không gọi model.
  2. bge-m3 (Ollama, chạy trên máy) nhúng chủ đề; độ giống với một nhóm = trung bình độ giống với các thành viên
     (không dùng tâm nhóm: tâm của nhóm lẫn lộn hút mọi thứ). Lấy tối đa 5 ứng viên ≥ FLOOR.
  3. Không có ứng viên → nhóm mới, không gọi model.
  4. Còn lại: MỘT lượt gpt cho cả tuần, mỗi chủ đề chỉ được chọn trong ứng viên của nó, hoặc "new:<tên>".
Nhóm đã có không bao giờ bị đổi tên hay gom lại từ đầu, nên thẻ và bước theo dõi luôn trỏ vào cùng một nhóm.

Model chọn nhóm: MYLOG_PATTERNS_AI_* (như lab.read). Cache: data/topics/ (gitignore).
"""
import collections
import datetime as dt
import hashlib
import json
import threading
import time
import urllib.request

import numpy as np

from lab import read

DATA = read.ROOT / "pattern-lab" / "data" / "topics"
DATA.mkdir(parents=True, exist_ok=True)
OLLAMA_URL = "http://localhost:11434"
EMBED_MODEL = "bge-m3"
SHORTLIST = 5
FLOOR = 0.62           # bge-m3: hai chủ đề ngẫu nhiên giống nhau ~0.6 (đo 2026-12-08 trong lab) → dưới mức này không là ứng viên
EXAMPLES = 4
NIGHT_EVERY = 7
PROMPT_VERSION = "jr-group-v2"  # v2 (2026-12-13, sau G6 dev): cùng người cụ thể + cùng kiểu tình huống = cùng chuyện

SYSTEM = """Bạn gom chủ đề nhật ký của MỘT người theo MẠCH CHUYỆN, để sau này đếm xem chuyện gì lặp lại.
Bạn nhận các nhóm ứng viên (mã, tên, vài chủ đề mẫu kèm ngày) và các chủ đề mới (số thứ tự, chủ đề, ngày, ứng viên).
Với mỗi chủ đề mới: chọn MỘT mã trong ứng viên CỦA NÓ nếu là cùng một chuyện, hoặc "new:<tên ngắn>".
- Cùng chuyện: cùng một việc lặp lại dù chữ khác (vd "tập gym" ↔ "tập tạ ở phòng gym"; "trễ deadline", "chạy deadline
  tới khuya", "hạn nộp kế hoạch" ↔ "deadline công việc"), hoặc các bước của cùng một sự kiện, ngày gần nhau (vd "đặt vé
  đi Đà Lạt", "xếp vali" ↔ "chuyến đi Đà Lạt"), hoặc cùng MỘT người cụ thể trong cùng một kiểu tình huống lặp lại (vd
  "mẹ chồng chê món ăn", "mẹ chồng góp ý chuyện nuôi con", "bị so sánh ở nhà nội" ↔ "chuyện với mẹ chồng").
- Khác chuyện: chỉ giống chung chung: cùng là việc nhà, cùng giải trí, cùng ở chỗ làm nhưng khác việc, cùng một cảm xúc
  (vd "nấu ăn" khác "đi chợ"; "ăn trưa với đồng nghiệp" khác "làm thêm giờ"); cùng một người nhưng việc khác hẳn
  (vd "đi ăn sinh nhật mẹ" khác "cãi nhau với mẹ").
- Tên nhóm mới: 2–5 chữ, chữ thường, là sự việc/hoạt động/người/nơi chốn, KHÔNG phải cảm xúc. Nhiều chủ đề mới có thể
  chung một nhóm mới (dùng đúng cùng tên).
Trả JSON {"assign":[{"index":số thứ tự,"group":"<mã ứng viên>" hoặc "new:<tên>"}]} cho MỌI chủ đề mới."""
SCHEMA = {"type": "object", "additionalProperties": False, "required": ["assign"],
          "properties": {"assign": {"type": "array", "items": {
              "type": "object", "additionalProperties": False, "required": ["index", "group"],
              "properties": {"index": {"type": "integer"}, "group": {"type": "string"}}}}}}

# ------------------------------------------------------------------ embedding (bge-m3, cache riêng)
_EMB_PATH = DATA / f"embed-{EMBED_MODEL}.json"
_emb: dict[str, list[float]] = json.loads(_EMB_PATH.read_text(encoding="utf-8")) if _EMB_PATH.exists() else {}
_lock = threading.Lock()


def embed(texts: list[str]) -> dict[str, np.ndarray]:
    missing = [t for t in dict.fromkeys(texts) if t not in _emb]
    for start in range(0, len(missing), 32):
        chunk = missing[start:start + 32]
        req = urllib.request.Request(f"{OLLAMA_URL}/api/embed", method="POST",
                                     data=json.dumps({"model": EMBED_MODEL, "input": chunk}).encode(),
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=300) as res:
            for text, vec in zip(chunk, json.load(res)["embeddings"]):
                _emb[text] = vec
    if missing:
        _EMB_PATH.write_text(json.dumps(_emb), encoding="utf-8")
    out = {}
    for t in texts:
        v = np.asarray(_emb[t], dtype=np.float32)
        out[t] = v / np.linalg.norm(v)
    return out


# ------------------------------------------------------------------ gpt chọn nhóm (cache)
_CACHE = DATA / "cache.jsonl"
_cache = {}
if _CACHE.exists():
    for _line in _CACHE.read_text(encoding="utf-8").splitlines():
        if _line.strip():
            _row = json.loads(_line)
            _cache[_row["key"]] = _row
USAGE = {"calls": 0, "cached": 0, "in": 0, "out": 0}


def _ask(user: str) -> dict:
    return _ask_with(SYSTEM, SCHEMA, "topic_grouping", PROMPT_VERSION, user, {"assign": []})


def _ask_with(system: str, schema: dict, name: str, version: str, user: str, fallback: dict) -> dict:
    key = hashlib.sha256((f"{read.MODEL}\n{version}\n{system}\n{user}" + (f"\n#salt={read.SALT}" if read.SALT else "")).encode()).hexdigest()
    if key in _cache:
        USAGE["cached"] += 1
        return _cache[key]["value"]
    for attempt in range(4):
        try:
            res = read._client.chat.completions.create(
                model=read.MODEL, store=False,
                messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
                response_format={"type": "json_schema", "json_schema": {"name": name, "strict": True, "schema": schema}})
            value = json.loads(res.choices[0].message.content)
            USAGE["calls"] += 1
            USAGE["in"] += res.usage.prompt_tokens if res.usage else 0
            USAGE["out"] += res.usage.completion_tokens if res.usage else 0
            with _lock:
                _cache[key] = {"key": key, "value": value}
                with _CACHE.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(_cache[key], ensure_ascii=False) + "\n")
            return value
        except Exception as error:  # noqa: BLE001
            if attempt == 3:
                print(f"  ! {name}: bỏ lượt sau 4 lần lỗi ({type(error).__name__})", flush=True)
                return fallback
            time.sleep(4 * (attempt + 1))
    return fallback


# ------------------------------------------------------------------ gpt xét gộp nhóm (mỗi tuần, spec 15 §4 "Gộp nhóm")
MERGE_VERSION = "jr-merge-v3"  # v2: lọc cặp bằng chủ đề + câu trích, không ngưỡng; gửi kèm câu trích
MERGE_ACTIVE_DAYS = 28
MERGE_SHORTLIST = 3
MERGE_SYSTEM = """Bạn xem các nhóm chủ đề trong nhật ký của MỘT người. Mỗi nhóm có mã, tên, số lần và vài chủ đề mẫu kèm ngày và câu trong bài «…».
Với từng CẶP được hỏi, cho biết hai nhóm có phải CÙNG MỘT MẠCH CHUYỆN không, để gộp lại khi đếm chuyện gì lặp lại.
- Cùng chuyện: cùng một việc lặp lại dù chữ khác (vd "trễ deadline" ↔ "chạy deadline tới khuya"); các bước của cùng một
  sự kiện (vd "đặt vé đi Đà Lạt" ↔ "xếp vali"); cùng MỘT người cụ thể trong cùng một kiểu tình huống lặp lại
  (vd "mẹ chồng chê món ăn" ↔ "mẹ chồng góp ý nuôi con" ↔ "bị so sánh ở nhà nội").
- Khác chuyện: chỉ giống chung chung: cùng việc nhà, cùng giải trí, cùng ở chỗ làm nhưng khác việc, cùng cảm xúc
  (vd "nấu ăn" khác "đi chợ"; "ăn trưa với đồng nghiệp" khác "làm thêm giờ"); cùng người nhưng việc khác hẳn
  (vd "đi ăn sinh nhật mẹ" khác "cãi nhau với mẹ").
Chỉ chọn cặp khi chắc chắn. Với mỗi cặp chọn, đặt tên cho CẢ CHUYỆN sau khi gộp: 2–5 chữ, chữ thường, là sự việc/người/
hoạt động (vd "chuyện với mẹ chồng", "deadline công việc"), KHÔNG phải cảm xúc.
Trả JSON {"merge":[{"pair":số thứ tự cặp,"name":"<tên cả chuyện>"}]} (có thể rỗng)."""
MERGE_SCHEMA = {"type": "object", "additionalProperties": False, "required": ["merge"],
                "properties": {"merge": {"type": "array", "items": {
                    "type": "object", "additionalProperties": False, "required": ["pair", "name"],
                    "properties": {"pair": {"type": "integer"}, "name": {"type": "string"}}}}}}


def _valid_name(name: str) -> bool:
    words = name.split()
    return 1 <= len(words) <= 6 and not any(name == h or name.startswith(h + " ") for h in read.EMOTION_HEADS)


# ------------------------------------------------------------------ kho nhóm lưu bền
class TopicStore:
    """Trạng thái lưu được (JSON) của một người dùng: nhóm, thành viên, bảng chủ đề → nhóm."""

    def __init__(self, state: dict | None = None):
        state = state or {}
        self.names: dict[str, str] = state.get("names", {})
        self.members: dict[str, list[dict]] = collections.defaultdict(list, state.get("members", {}))
        self.subject_group: dict[str, str] = state.get("subject_group", {})
        self.stats = collections.Counter(state.get("stats", {}))
        self.merges: list[dict] = state.get("merges", [])  # [{date, src, dst}] theo thứ tự

    def to_json(self) -> dict:
        return {"names": self.names, "members": dict(self.members), "subject_group": self.subject_group,
                "stats": dict(self.stats), "merges": self.merges}

    def _new(self, name: str) -> str:
        gid = f"G{len(self.names)}"
        base, n = name, 2
        while name in self.names.values():  # tên nhóm duy nhất (thẻ hiện tên)
            name, n = f"{base} ({n})", n + 1
        self.names[gid] = name
        return gid

    def resolve(self, gid: str) -> str:
        """Nhóm hiện tại của một mã nhóm (sau các lần gộp)."""
        moved = {m["src"]: m["dst"] for m in self.merges if "src" in m}
        while gid in moved:
            gid = moved[gid]
        return gid

    def _put(self, gid: str, item: dict):
        gid = self.resolve(gid)
        item.setdefault("origin", gid)  # nhóm lúc bài vào kho; nhóm hiện tại = origin sau các lần gộp (cards.Data)
        self.members[gid].append(item)
        self.subject_group.setdefault(item["subject"], gid)

    def _describe(self, gid: str, quotes: bool = False) -> str:
        seen, shown = set(), []
        for m in reversed(self.members[gid]):
            if m["subject"] not in seen:
                seen.add(m["subject"])
                q = f' «{m["quote"][:100]}»' if quotes and m.get("quote") else ""
                shown.append(f"{m['subject']} {m['date'][5:]}{q}")
            if len(shown) == EXAMPLES:
                break
        return f'{gid} "{self.names[gid]}" ({len(self.members[gid])} lần; mẫu: {"; ".join(shown)})'

    def add_week(self, items: list[dict]):
        """items: [{entry_id, date, subject, valence, quote}] của một tuần. Cập nhật kho tại chỗ."""
        pending = []
        for item in items:
            gid = self.subject_group.get(item["subject"])
            if gid:
                self._put(gid, item)
                self.stats["trùng chữ → nhóm cũ"] += 1
            else:
                pending.append(item)
        if not pending:
            self._merge_week(items)
            return
        subjects = sorted({m["subject"] for ms in self.members.values() for m in ms} | {i["subject"] for i in pending})
        vec = embed(subjects)
        sums = {g: sum(vec[m["subject"]] for m in ms) for g, ms in self.members.items() if ms}
        asks, candidates = [], []
        for item in pending:
            v = vec[item["subject"]]
            scored = sorted(((float(sums[g] @ v) / len(self.members[g]), g) for g in sums), reverse=True)
            cands = [g for s, g in scored[:SHORTLIST] if s >= FLOOR]
            # Chủ đề mới cùng tuần giống nhau (vd tuần đầu chưa có nhóm nào) cũng hỏi gpt, để chúng chung một nhóm mới.
            sibling = any(o["subject"] != item["subject"] and float(vec[o["subject"]] @ v) >= FLOOR for o in pending)
            if cands or sibling:
                asks.append(item)
                candidates.append(cands)
            elif item["subject"] in self.subject_group:  # cùng chủ đề đã tạo nhóm trước đó trong tuần này (tránh "(2)")
                self._put(self.subject_group[item["subject"]], item)
                self.stats["trùng chữ → nhóm cũ"] += 1
            else:
                self._put(self._new(item["subject"]), item)
                self.stats["không ứng viên → nhóm mới"] += 1
        if not asks:
            self._merge_week(items)
            return
        known = sorted({g for c in candidates for g in c}, key=lambda g: int(g[1:]))
        listing = "\n".join(self._describe(g) for g in known)
        lines = "\n".join(f"{i}. {it['subject']} — ngày {it['date']} — ứng viên: {', '.join(c) or 'không có (chỉ được tạo nhóm mới)'}"
                          for i, (it, c) in enumerate(zip(asks, candidates)))
        answer = {a.get("index"): str(a.get("group") or "") for a in _ask(
            f"Nhóm ứng viên:\n{listing or '(chưa có)'}\n\nChủ đề mới:\n{lines}").get("assign", []) if isinstance(a, dict)}
        # "new:<tên>" trùng tên một nhóm đã có thì là nhóm đó (không tạo bản sao "(2)").
        created: dict[str, str] = {name: gid for gid, name in self.names.items()}
        for i, (item, cands) in enumerate(zip(asks, candidates)):
            choice = answer.get(i, "")
            if choice in cands:
                gid = choice
                self.stats["gpt chọn nhóm cũ"] += 1
            else:
                name = choice[4:].strip().lower() if choice.startswith("new:") else ""
                if not _valid_name(name):
                    self.stats["tên nhóm không hợp lệ → dùng chủ đề"] += 1 if name else 0
                    name = item["subject"]
                if name in created and created[name] in self.names and created[name] not in cands \
                        and created[name] in self.members:
                    self.stats["gpt đặt trùng tên nhóm cũ → nhóm cũ"] += 1
                else:
                    self.stats["gpt tạo nhóm mới" if choice.startswith("new:") else "gpt trả sai/bỏ sót → nhóm mới"] += 1
                gid = created.get(name) or created.setdefault(name, self._new(name))
            self._put(gid, item)
        self._merge_week(items)

    def _merge_week(self, items: list[dict]):
        """Cuối tuần: xét gộp các nhóm vừa có bài với nhóm giống nó. Chỉ gộp, nhóm cũ nhất giữ lại."""
        if not items:
            return
        week_end = max(i["date"] for i in items)
        since = (dt.date.fromisoformat(week_end) - dt.timedelta(days=MERGE_ACTIVE_DAYS - 1)).isoformat()
        live = [g for g, ms in self.members.items() if ms]
        if len(live) < 2:
            return
        ctx = lambda m: f'{m["subject"]}: {m["quote"][:100]}' if m.get("quote") else m["subject"]  # chủ đề + ngữ cảnh ngắn
        vec = embed(sorted({ctx(m) for g in live for m in self.members[g]}))
        sums = {g: sum(vec[ctx(m)] for m in self.members[g]) for g in live}
        active = [g for g in live if any(m["date"] >= since for m in self.members[g])]
        pairs = set()
        for a in active:  # không dùng ngưỡng: 3 nhóm gần nhất, gpt quyết định
            scored = sorted(((float(sums[a] @ sums[b]) / (len(self.members[a]) * len(self.members[b])), b)
                             for b in live if b != a), reverse=True)
            for _, b in scored[:MERGE_SHORTLIST]:
                pairs.add(tuple(sorted((a, b), key=lambda g: int(g[1:]))))
        if not pairs:
            return
        pairs = sorted(pairs, key=lambda pr: (int(pr[0][1:]), int(pr[1][1:])))
        shown = sorted({g for pr in pairs for g in pr}, key=lambda g: int(g[1:]))
        user = ("Nhóm:\n" + "\n".join(self._describe(g, quotes=True) for g in shown) + "\n\nCặp cần xét:\n"
                + "\n".join(f"{i}. {a} ↔ {b}" for i, (a, b) in enumerate(pairs)))
        answer = _ask_with(MERGE_SYSTEM, MERGE_SCHEMA, "topic_merge", MERGE_VERSION, user, {"merge": []}).get("merge", [])
        chosen = {a["pair"]: str(a.get("name") or "").strip().lower() for a in answer
                  if isinstance(a, dict) and isinstance(a.get("pair"), int) and 0 <= a["pair"] < len(pairs)}
        parent = {g: g for g in shown}

        def root(g):
            while parent[g] != g:
                g = parent[g]
            return g
        for i in sorted(chosen):
            a, b = (root(x) for x in pairs[i])
            if a != b:
                dst, src = sorted((a, b), key=lambda g: int(g[1:]))
                parent[src] = dst
        new_name = {}
        for i in sorted(chosen):  # tên cả chuyện: tên hợp lệ đầu tiên gpt đặt cho một cặp trong cụm
            r = root(pairs[i][0])
            if r not in new_name and _valid_name(chosen[i]):
                new_name[r] = chosen[i]
        for g in shown:
            dst = root(g)
            if dst != g and self.members.get(g):
                self.members[dst].extend(self.members.pop(g))
                for subj, sg in list(self.subject_group.items()):
                    if sg == g:
                        self.subject_group[subj] = dst
                self.merges.append({"date": week_end, "src": g, "dst": dst})
                self.stats["gộp nhóm"] += 1
        for dst, name in new_name.items():
            others = {n for g, n in self.names.items() if g != dst}
            if name != self.names[dst] and name not in others:
                self.merges.append({"date": week_end, "rename": dst, "before": self.names[dst], "after": name})
                self.names[dst] = name
                self.stats["đặt tên sau gộp"] += 1

def build(entries: list[dict], reads: dict[str, dict], until: str | None = None,
          store: TopicStore | None = None) -> TopicStore:
    """Chạy kho theo tuần trên các bài (theo ngày). `reads[id]["topics"]` là danh sách {subject, valence, quote}."""
    store = store or TopicStore()
    rows = sorted((e for e in entries if e["id"] in reads and (until is None or e["date"] <= until)),
                  key=lambda e: (e["date"], e["id"]))
    if not rows:
        return store
    start = dt.date.fromisoformat(rows[0]["date"])
    weeks = collections.defaultdict(list)
    for e in rows:
        week = (dt.date.fromisoformat(e["date"]) - start).days // NIGHT_EVERY
        for t in reads[e["id"]]["topics"]:
            weeks[week].append({"entry_id": e["id"], "date": e["date"], "subject": t["subject"],
                                "valence": t["valence"], "quote": t.get("quote")})
    for week in sorted(weeks):
        store.add_week(weeks[week])
    return store


def entry_groups(store: TopicStore) -> dict[str, set[str]]:
    out = collections.defaultdict(set)
    for gid, ms in store.members.items():
        for m in ms:
            out[m["entry_id"]].add(store.names[gid])
    return out
