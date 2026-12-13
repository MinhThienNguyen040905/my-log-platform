"""G3 (spec 15 §4, B3): từ bài đã đọc + kho nhóm → thẻ, mô phỏng job chạy MỖI ĐÊM với luật hiện thẻ của spec 06.

Loại thẻ (MVP):
  - EL  (EMOTION_LINK, NEG/POS): cửa sổ 30 ngày; cảm xúc tính THEO CHỦ ĐỀ (valence của chủ đề trong bài đó).
  - TP  (kiểu suy nghĩ độc lập, luật ThinkingPatternRules: ≥ 3 bài, đầu–cuối ≥ 7 ngày, tin cậy TB ≥ 0,70).
  - FADED: nhìn lại 90 ngày; code lọc trước, gpt chỉ trả lời "thói quen lặp lại hay sự kiện có ngày kết thúc".
Luật hiện thẻ: ≤ 3 thẻ sống; ≤ 1 thẻ mới mỗi 7 ngày; mỗi nhóm/mã một thẻ sống; thẻ mới trùng ≥ 50% bài với thẻ sống
thì bỏ, trừ khi là EL-NEG cùng mã suy nghĩ với một thẻ TP sống (nâng cấp: thay thẻ TP); thẻ hết đủ điều kiện bị thay,
trừ khi đang có kế hoạch; cửa sổ 30 ngày có bài HIGH/CRITICAL → không hiện thẻ nào.
Mọi ngưỡng ở RULES, chốt trước khi chạy (2026-12-13), không chỉnh theo kết quả.
"""
import collections
import datetime as dt
import hashlib
import json
import math

from lab import read, topics

RULES = {
    "window": 30, "faded_history": 90,
    "el_min_entries": 4, "el_min_span": 21, "el_min_rate": 0.60, "el_min_lift": 0.30, "alpha": 0.01,
    "thought_share": 0.50, "thought_min": 3,
    "tp_min_entries": 3, "tp_min_span": 7, "tp_min_conf": 0.70,
    "faded_min_entries": 4, "faded_min_span": 28, "faded_max_gap": 21, "faded_silence": 21, "faded_min_written": 6,
    "faded_positive_share": 0.60,
    "max_live": 3, "new_every": 7, "overlap": 0.50,
    # Giữ thẻ (lỏng hơn điều kiện hiện thẻ, chống nhấp nháy; thêm 2026-12-13 sau lượt đầu): EL còn ≥ 2 lần nhắc cùng
    # chiều và ≥ 50% cùng chiều trong cửa sổ; TP còn ≥ 2 bài; FADED còn im. Thẻ đã bị thay thì 30 ngày không hiện lại.
    "keep_min_hits": 2, "keep_min_rate": 0.50, "cooldown": 30,
}
PRIORITY = {"EL-NEG-THOUGHT": 0, "EL-NEG": 1, "TP": 2, "FADED": 3, "EL-POS": 4}
D = dt.date.fromisoformat


def binom_tail(k: int, n: int, p: float) -> float:
    return sum(math.comb(n, i) * p ** i * (1 - p) ** (n - i) for i in range(k, n + 1))


# ------------------------------------------------------------------ gpt: thói quen hay sự kiện (chỉ cho ứng viên FADED)
ROUTINE_SYSTEM = """Bạn nhận tên một nhóm chuyện trong nhật ký của một người, các lần người đó từng nhắc tới (chủ đề, ngày,
câu trong bài), và nội dung các bài người đó viết SAU lần nhắc cuối. Trả lời hai câu:
1. kind: đây là VIỆC LẶP LẠI (thói quen, sở thích, hoạt động đều đặn có thể tiếp tục mãi) hay SỰ KIỆN (một dịp, một kế
   hoạch hay một giai đoạn có ngày kết thúc tự nhiên, xong là hết: chuẩn bị cưới, ôn thi, chuyến đi, dự án).
2. still_mentioned: trong các bài viết sau, người đó CÓ còn nhắc tới việc này như việc vẫn đang làm không, kể cả chỉ một
   câu thoáng qua (vd "pha ấm trà ngồi nghỉ")? Nhắc rằng đã thôi, lâu rồi không làm, hay nhớ việc đó thì trả false.
Trả JSON {"kind":"ROUTINE"|"EVENT","still_mentioned":true|false}."""
ROUTINE_VERSION = "jr-faded-v2"  # v2 (2026-12-13, sau G6 holdout): thêm câu "còn nhắc trong các bài sau không"
ROUTINE_SCHEMA = {"type": "object", "additionalProperties": False, "required": ["kind", "still_mentioned"],
                  "properties": {"kind": {"type": "string", "enum": ["ROUTINE", "EVENT"]},
                                 "still_mentioned": {"type": "boolean"}}}
_routine_cache: dict[str, dict] = {}
USAGE = {"calls": 0, "in": 0, "out": 0}
FADED_RECHECK_DAYS = 7
FADED_MAX_LATER = 20
FADED_TEXT_CHARS = 600


def faded_check(name: str, mentions: list[dict], later_texts: list[str]) -> dict:
    """gpt một lượt: {"kind", "still_mentioned"}. later_texts: các bài trong thời gian im (không ID, không ngày)."""
    shown = "\n".join(f"- {m['subject']} ({m['date']})" + (f": \"{m['quote']}\"" if m.get("quote") else "")
                      for m in mentions[:12])
    later = "\n".join(f"[bài {i + 1}] {t[:FADED_TEXT_CHARS]}" for i, t in enumerate(later_texts[-FADED_MAX_LATER:]))
    user = f"Nhóm: {name}\nCác lần nhắc (kèm câu trong bài):\n{shown}\n\nCác bài viết sau lần nhắc cuối:\n{later or '(không có)'}"
    key = hashlib.sha256((f"{read.MODEL}\n{ROUTINE_VERSION}\n{ROUTINE_SYSTEM}\n{user}"
                          + (f"\n#salt={read.SALT}" if read.SALT else "")).encode()).hexdigest()
    path = topics.DATA / "faded.json"
    if not _routine_cache and path.exists():
        _routine_cache.update(json.loads(path.read_text(encoding="utf-8")))
    if key not in _routine_cache:
        res = read._client.chat.completions.create(
            model=read.MODEL, store=False,
            messages=[{"role": "system", "content": ROUTINE_SYSTEM}, {"role": "user", "content": user}],
            response_format={"type": "json_schema",
                             "json_schema": {"name": "faded_check", "strict": True, "schema": ROUTINE_SCHEMA}})
        USAGE["calls"] += 1
        USAGE["in"] += res.usage.prompt_tokens if res.usage else 0
        USAGE["out"] += res.usage.completion_tokens if res.usage else 0
        _routine_cache[key] = json.loads(res.choices[0].message.content)
        path.write_text(json.dumps(_routine_cache, ensure_ascii=False), encoding="utf-8")
    return _routine_cache[key]


# ------------------------------------------------------------------ ứng viên thẻ trong một đêm
class Data:
    def __init__(self, entries: list[dict], reads: dict[str, dict], store: "topics.TopicStore",
                 risk: dict[str, str] | None = None):
        self.dates = {e["id"]: e["date"] for e in entries if e["id"] in reads}
        self.reads = reads
        self.risk = risk or {}
        self._final_names = dict(store.names)
        # Bài vào kho với nhóm "origin"; nhóm ở một đêm = origin sau các lần gộp đã xảy ra tới đêm đó (spec 15 §4).
        self.texts = {e["id"]: e["text"] for e in entries if e["id"] in reads}
        self.faded_memo: dict[tuple, tuple] = {}  # (nhóm, lần nhắc cuối) → (đêm hỏi, kết quả); hỏi lại sau 7 ngày
        self.first_date = min(D(d) for d in self.dates.values()) if self.dates else dt.date.min
        self._items = [(m.get("origin", gid), m) for gid, ms in store.members.items() for m in ms
                       if m["entry_id"] in self.dates]  # bài đã xóa/không đọc được: kho nhóm vẫn giữ, nhưng không tính
        self._merges = list(getattr(store, "merges", []))
        self._applied = None
        self.set_night(None)

    def set_night(self, night: dt.date | None):
        """Áp các lần gộp có ngày ≤ night (None = mọi lần gộp)."""
        applied = [m for m in self._merges if night is None or m["date"] <= night.isoformat()]
        if len(applied) == self._applied:
            return
        self._applied = len(applied)
        self._moved = {m["src"]: m["dst"] for m in applied if "src" in m}
        # Tên nhóm ở đêm đó: tên cuối cùng, hoàn lại các lần đổi tên xảy ra sau đêm đó (đi ngược).
        self.names = dict(self._final_names)
        for m in reversed(self._merges):
            if "rename" in m and (night is not None and m["date"] > night.isoformat()):
                self.names[m["rename"]] = m["before"]
        # (nhóm, bài) → chủ đề có |valence| lớn nhất của nhóm đó trong bài
        self.mention: dict[str, dict[str, dict]] = collections.defaultdict(dict)
        for origin, m in self._items:
            gid = self.root(origin)
            cur = self.mention[gid].get(m["entry_id"])
            if cur is None or abs(m["valence"]) > abs(cur["valence"]):
                self.mention[gid][m["entry_id"]] = m

    def root(self, gid: str) -> str:
        while gid in self._moved:
            gid = self._moved[gid]
        return gid

    def in_range(self, eid: str, start: dt.date, end: dt.date) -> bool:
        return start <= D(self.dates[eid]) <= end


def candidates(data: Data, night: dt.date) -> dict[tuple, dict]:
    w0 = night - dt.timedelta(days=RULES["window"] - 1)
    out = {}
    # --- EL
    window = {g: {e: m for e, m in ms.items() if data.in_range(e, w0, night)} for g, ms in data.mention.items()}
    eligible = {g: ms for g, ms in window.items() if len(ms) >= RULES["el_min_entries"]
                and (max(D(data.dates[e]) for e in ms) - min(D(data.dates[e]) for e in ms)).days >= RULES["el_min_span"]}
    all_mentions = [(g, e, m["valence"]) for g, ms in window.items() for e, m in ms.items()]
    for g, ms in eligible.items():
        for sign in ("NEG", "POS"):
            hit = (lambda v: v < 0) if sign == "NEG" else (lambda v: v > 0)
            hits = [e for e, m in ms.items() if hit(m["valence"])]
            rest = [v for gg, _, v in all_mentions if gg != g]
            base = (sum(map(hit, rest)) + 1) / (len(rest) + 2)
            k, n = len(hits), len(ms)
            p = binom_tail(k, n, base)
            if k / n >= RULES["el_min_rate"] and k / n - base >= RULES["el_min_lift"] and p < RULES["alpha"] / len(eligible):
                card = {"key": ("EL", g), "type": f"EL-{sign}", "group": data.names[g], "evidence": set(hits), "k": k, "n": n,
                        "stats": f"{k}/{n} lần nhắc {'tiêu' if sign == 'NEG' else 'tích'} cực (nền {base:.0%}), p={p:.1g}"}
                if sign == "NEG":
                    codes = collections.Counter(c for e in hits for c in {s["code"] for s in data.reads[e]["thoughts"]})
                    code, cnt = codes.most_common(1)[0] if codes else (None, 0)
                    if code and cnt >= RULES["thought_min"] and cnt / k >= RULES["thought_share"]:
                        card.update(type="EL-NEG-THOUGHT", thought=code)
                out[card["key"]] = card
    # --- TP (spec 06)
    per_code = collections.defaultdict(dict)
    for e in data.dates:
        if data.in_range(e, w0, night):
            for s in data.reads[e]["thoughts"]:
                per_code[s["code"]][e] = max(s.get("confidence", 1.0), per_code[s["code"]].get(e, 0))
    for code, ev in per_code.items():
        ds = sorted(D(data.dates[e]) for e in ev)
        if len(ev) >= RULES["tp_min_entries"] and (ds[-1] - ds[0]).days >= RULES["tp_min_span"] \
                and sum(ev.values()) / len(ev) >= RULES["tp_min_conf"]:
            out[("TP", code)] = {"key": ("TP", code), "type": "TP", "thought": code, "group": code,
                                 "evidence": set(ev), "n": len(ev), "stats": f"{len(ev)} bài, {(ds[-1] - ds[0]).days} ngày"}
    # --- FADED (90 ngày)
    h0 = night - dt.timedelta(days=RULES["faded_history"] - 1)
    written_after = lambda last: sum(1 for e, d in data.dates.items() if last < D(d) <= night)
    faded_ok = []
    for g, ms in data.mention.items():
        hist = {e: m for e, m in ms.items() if data.in_range(e, h0, night)}
        ds = sorted({D(data.dates[e]) for e in hist})
        if len(ds) < RULES["faded_min_entries"] or (ds[-1] - ds[0]).days < RULES["faded_min_span"]:
            continue
        if max(b - a for a, b in zip(ds, ds[1:])).days > RULES["faded_max_gap"]:
            continue
        if sum(m["valence"] > 0 for m in hist.values()) / len(hist) < RULES["faded_positive_share"]:
            continue
        silence = (night - ds[-1]).days
        if silence < RULES["faded_silence"] or written_after(ds[-1]) < RULES["faded_min_written"]:
            continue
        faded_ok.append((g, hist, ds, silence))
    for g, hist, ds, silence in faded_ok:
        # Tần suất tính từ đầu dữ liệu (đầu cửa sổ 90 ngày hoặc bài đầu tiên của người dùng), không từ lần nhắc đầu.
        origin = max(h0, data.first_date)
        rate = len(ds) / ((ds[-1] - origin).days + 1)
        p = math.exp(-rate * silence)
        if p < RULES["alpha"] / len(faded_ok):
            mentions = sorted(hist.values(), key=lambda m: m["date"])
            memo_key = (g, ds[-1])
            asked = data.faded_memo.get(memo_key)
            if asked is None or (night - asked[0]).days >= FADED_RECHECK_DAYS:
                later = [data.texts[e] for e, d in sorted(data.dates.items(), key=lambda x: x[1]) if ds[-1] < D(d) <= night]
                asked = (night, faded_check(data.names[g], mentions, later))
                data.faded_memo[memo_key] = asked
            verdict = asked[1]
            if verdict["kind"] == "ROUTINE" and not verdict["still_mentioned"]:
                out[("FADED", g)] = {"key": ("FADED", g), "type": "FADED", "group": data.names[g], "evidence": set(hist),
                                     "n": len(ds), "silence": silence,
                                     "stats": f"{len(ds)} lần ({ds[0]} → {ds[-1]}), rồi im {silence} ngày, p={p:.1g}"}
    return out


def still_supported(data: Data, card: dict, night: dt.date) -> bool:
    """Điều kiện GIỮ thẻ đang sống (lỏng hơn điều kiện hiện thẻ)."""
    w0 = night - dt.timedelta(days=RULES["window"] - 1)
    kind, ref = card["key"]
    if kind == "EL":
        ms = [m for e, m in data.mention[ref].items() if data.in_range(e, w0, night)]
        hit = (lambda v: v < 0) if card["type"].startswith("EL-NEG") else (lambda v: v > 0)
        k = sum(hit(m["valence"]) for m in ms)
        return k >= RULES["keep_min_hits"] and k / len(ms) >= RULES["keep_min_rate"]
    if kind == "TP":
        return sum(1 for e in data.dates if data.in_range(e, w0, night)
                   and any(s["code"] == ref for s in data.reads[e]["thoughts"])) >= RULES["keep_min_hits"]
    if kind == "FADED":
        return not any(D(card["first"]) <= D(data.dates[e]) <= night for e in data.mention[ref])
    return False


# ------------------------------------------------------------------ mô phỏng mỗi đêm
def simulate(data: Data, first: dt.date, last: dt.date, plan_start: dt.date | None = None,
             plan_pick=None) -> dict:
    """plan_pick(card) → True nếu người dùng bắt đầu kế hoạch với thẻ này vào plan_start (nếu thẻ đang sống)."""
    live: dict[tuple, dict] = {}
    shown: list[dict] = []
    last_new: dt.date | None = None
    ended: dict[tuple, dt.date] = {}
    blocked_nights = 0
    night = first
    while night <= last:
        w0 = night - dt.timedelta(days=RULES["window"] - 1)
        if any(data.risk.get(e) in ("HIGH", "CRITICAL") for e in data.dates if data.in_range(e, w0, night)):
            for c in live.values():
                c["ended"], c["end_reason"] = night.isoformat(), "SAFETY"
            live.clear()
            blocked_nights += 1
            night += dt.timedelta(days=1)
            continue
        data.set_night(night)
        # Gộp nhóm: thẻ đang sống và thời gian chờ đi theo nhóm giữ lại (giữ tên hiển thị cũ).
        for key in list(live):
            kind, ref = key
            if kind in ("EL", "FADED") and data.root(ref) != ref:
                card, new = live.pop(key), (kind, data.root(ref))
                card["merged_into"] = new
                if new in live:
                    keep, drop = (card, live[new]) if card.get("plan") and not live[new].get("plan") else (live[new], card)
                    drop["ended"], drop["end_reason"] = night.isoformat(), "MERGED"
                    if drop.get("plan") and not keep.get("plan"):
                        keep["plan"] = drop["plan"]
                    live[new] = keep
                else:
                    card["key"] = new
                    live[new] = card
        for key in list(ended):
            kind, ref = key
            if kind in ("EL", "FADED") and data.root(ref) != ref:
                new = (kind, data.root(ref))
                ended[new] = max(ended.pop(key), ended.get(new, dt.date.min))
        cands = candidates(data, night)
        if plan_start and night == plan_start and plan_pick:
            for c in live.values():
                if plan_pick(c):
                    c["plan"] = night.isoformat()
        sign = lambda t: t.split("-")[1] if t.startswith("EL-") else t
        for key in list(live):
            if key in cands and sign(cands[key]["type"]) == sign(live[key]["type"]):
                live[key].update({k: v for k, v in cands[key].items() if k in ("evidence", "stats", "type", "thought", "k", "n", "silence")})
            elif live[key].get("plan") or still_supported(data, live[key], night):
                pass  # có kế hoạch, hoặc còn đủ điều kiện giữ: thẻ ở lại
            else:
                live[key]["ended"], live[key]["end_reason"] = night.isoformat(), "SUPERSEDED"
                ended[key] = night
                del live[key]
        if (last_new is None or (night - last_new).days >= RULES["new_every"]):
            ranked = sorted((c for k, c in cands.items() if k not in live
                             and not (k in ended and (night - ended[k]).days < RULES["cooldown"])),
                            key=lambda c: (PRIORITY[c["type"]], -len(c["evidence"]), str(c["key"])))
            for c in ranked:
                upgrade = None
                blocked = False
                for lk, lc in live.items():
                    if len(c["evidence"] & lc["evidence"]) / len(c["evidence"]) >= RULES["overlap"]:
                        if c["type"] == "EL-NEG-THOUGHT" and lc["type"] == "TP" and lc["thought"] == c.get("thought"):
                            upgrade = lk
                        else:
                            blocked = True
                if blocked or (len(live) >= RULES["max_live"] and not upgrade):
                    continue
                if upgrade:
                    live[upgrade]["ended"], live[upgrade]["end_reason"] = night.isoformat(), "UPGRADED"
                    c = {**c, "upgraded_from": live[upgrade]["key"]}
                    del live[upgrade]
                card = {**c, "first": night.isoformat()}
                live[c["key"]] = card
                shown.append(card)
                last_new = night
                break
        night += dt.timedelta(days=1)
    return {"shown": shown, "live_at_end": list(live), "blocked_nights": blocked_nights}
