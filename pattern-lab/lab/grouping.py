"""Bước 2: gom ghi chú thành nhóm "cùng một chuyện". Ba cách để so sánh:

- llm:       mỗi tuần một lượt, LLM xem các nhóm đã có + ghi chú mới của tuần và xếp từng ghi chú vào nhóm.
- embedding: mỗi ghi chú thành vector (chuyện/sự kiện: chủ đề + câu ngữ cảnh; nét tính cách: chỉ cụm chữ), vào nhóm giống
             nhất nếu vượt ngưỡng. Ngưỡng lấy từ thí nghiệm trước, KHÔNG chỉnh lại theo 10 nhân vật này.
- combined:  embedding lọc tối đa 5 nhóm ứng viên cho mỗi ghi chú, LLM chọn một trong số đó hoặc tạo nhóm mới.

Mọi cách đều chạy dần theo thời gian (không nhìn trước tương lai) và không bao giờ trộn nét tính cách với chuyện/sự kiện.
Kết quả: {"assign": {note_id: group_id}, "names": {group_id: tên}, "available": {note_id: ngày bắt đầu được đếm}}.
"""
import collections
import datetime as dt
import json
import os
import pathlib

import numpy as np

from .cases import END, START
from .llm import EMBEDDER, GROUPER, chat_json, embed

# Ngưỡng "giống nhau" phụ thuộc model embedding (mỗi model có thang điểm riêng). Lấy từ thresholds.json, được đo bằng
# calibrate.py CHỈ trên bộ luyện; có thể ghi đè tạm bằng PATTERN_LAB_THRESHOLDS="sự_kiện,nét" khi thử.
_THRESHOLDS = json.loads((pathlib.Path(__file__).parent / "thresholds.json").read_text(encoding="utf-8"))
_override = os.environ.get("PATTERN_LAB_THRESHOLDS")
if _override:
    EVENT_THRESHOLD, TRAIT_THRESHOLD = (float(x) for x in _override.split(","))
elif EMBEDDER in _THRESHOLDS:
    EVENT_THRESHOLD, TRAIT_THRESHOLD = _THRESHOLDS[EMBEDDER]["event"], _THRESHOLDS[EMBEDDER]["trait"]
else:
    EVENT_THRESHOLD = TRAIT_THRESHOLD = None  # chưa đo: chạy `python -m lab.calibrate` trước
SHORTLIST = 5
EXAMPLES_PER_GROUP = 4

SYSTEM = """Bạn gom ghi chú nhật ký của MỘT người thành các nhóm theo MẠCH CHUYỆN, để sau này đếm xem chuyện gì lặp lại.
Bạn nhận các nhóm đã có (id, tên, vài ghi chú mẫu kèm ngày) và các ghi chú mới (số thứ tự, loại, chủ đề, ngày, ngữ cảnh).
Với mỗi ghi chú mới: xếp vào một nhóm đã có nếu cùng mạch chuyện, hoặc tạo nhóm mới bằng "new:<tên ngắn>";
nhiều ghi chú mới có thể chung một nhóm mới (dùng đúng cùng tên).
- Chuyện/sự kiện: các việc phục vụ cùng một chuyện trong đời sống thì chung nhóm dù chữ khác nhau, nếu ngày gần nhau
  (vd chuẩn bị một chuyến du lịch: đặt phòng, xin nghỉ, mua đồ mang theo, háo hức đếm ngày).
  Không gom chỉ vì trùng chữ hay cùng nơi chốn (vd "công ty mới" khác "đi công tác"). Việc thường ngày khác nhau
  (đi bơi, nấu ăn) là các nhóm khác nhau; cùng một việc thường ngày lặp lại thì chung nhóm.
- Nét tính cách/giá trị: gom các nét gần nghĩa (vd "chăm chỉ", "siêng năng", "cần cù"); không gom nét khác hẳn
  (vd "hài hước" khác "nghiêm túc").
{extra}Trả về JSON {{"assign":[{{"note":số thứ tự,"group":"<id nhóm có sẵn>" hoặc "new:<tên>"}}]}} cho MỌI ghi chú mới."""
SHORTLIST_RULE = ("- Mỗi ghi chú mới có danh sách nhóm ứng viên riêng (đã lọc sẵn): chỉ được chọn trong ứng viên của nó, "
                  "hoặc nhóm mới.\n")


def batch_nights() -> list[dt.date]:
    nights = [START + dt.timedelta(days=i) for i in range((END - START).days + 1) if i % 7 == 6]
    return nights + ([END] if nights[-1] != END else [])


def note_line(index: int, note: dict) -> str:
    person = f", người: {note['person']}" if note.get("person") else ""
    return f"{index}. [{note['kind']}] {note['subject']}{person} — ngày {note['date']} — ngữ cảnh: {note['context']}"


def vector_text(note: dict) -> str:
    """Thí nghiệm trước: câu ngữ cảnh giúp gom chuyện/sự kiện, nhưng làm hỏng nét tính cách (mọi câu đều na ná)."""
    if note["family"] == "trait":
        return note["subject"]
    return f"{note['subject']}. {note['context']} Cảm xúc: {note['stance']}."


# Thống kê quyết định của LLM gom nhóm (để soi model nhỏ): chọn nhóm cũ / tạo nhóm mới / trả sai hoặc bỏ sót.
STATS = collections.Counter()


class Groups:
    def __init__(self):
        self.assign: dict[str, str] = {}
        self.names: dict[str, str] = {}
        self.family: dict[str, str] = {}
        self.members: dict[str, list[dict]] = collections.defaultdict(list)
        self.available: dict[str, str] = {}

    def new(self, name: str, family: str) -> str:
        gid = f"{family[0].upper()}{len(self.names)}"
        self.names[gid], self.family[gid] = name, family
        return gid

    def put(self, note: dict, gid: str, available: dt.date):
        self.assign[note["id"]] = gid
        self.members[gid].append(note)
        self.available[note["id"]] = available.isoformat()

    def describe(self, gid: str) -> str:
        examples = self.members[gid][-EXAMPLES_PER_GROUP:]
        shown = "; ".join(f"{n['subject']}{' (' + n['person'] + ')' if n.get('person') else ''} {n['date'][5:]}"
                          for n in examples)
        return f"{gid} \"{self.names[gid]}\" ({len(self.members[gid])} ghi chú; mẫu: {shown})"

    def result(self) -> dict:
        return {"assign": self.assign, "names": self.names, "available": self.available}


def _ask(groups: Groups, batch: list[dict], night: dt.date, family: str, label: str,
         candidates: list[list[str]] | None):
    """Một lượt LLM cho các ghi chú mới cùng họ (chuyện/sự kiện hoặc nét tính cách) trong một tuần."""
    if candidates is None:
        known = [g for g in groups.names if groups.family[g] == family]
        listing = "\n".join(groups.describe(g) for g in known) or "(chưa có nhóm nào)"
        notes = "\n".join(note_line(i, n) for i, n in enumerate(batch))
        system = SYSTEM.format(extra="")
    else:
        known = sorted({g for c in candidates for g in c}, key=lambda g: int(g[1:]))
        listing = "\n".join(groups.describe(g) for g in known) or "(không có ứng viên)"
        notes = "\n".join(f"{note_line(i, n)} — ứng viên: {', '.join(c) or 'không có'}"
                          for i, (n, c) in enumerate(zip(batch, candidates)))
        system = SYSTEM.format(extra=SHORTLIST_RULE)
    kind_label = "nét tính cách và giá trị" if family == "trait" else "chuyện/sự kiện"
    user = f"Loại ghi chú: {kind_label}\n\nNhóm đã có:\n{listing}\n\nGhi chú mới:\n{notes}"
    schema = None
    if GROUPER.startswith("ollama:"):  # model nhỏ: ép đúng một dòng cho mỗi ghi chú mới
        schema = {"type": "object", "required": ["assign"], "properties": {"assign": {
            "type": "array", "minItems": len(batch), "maxItems": len(batch), "items": {
                "type": "object", "required": ["note", "group"],
                "properties": {"note": {"type": "integer"}, "group": {"type": "string"}}}}}}
    answer = {}
    for item in chat_json(system, user, label, model=GROUPER, schema=schema).get("assign") or []:
        if isinstance(item, dict) and isinstance(item.get("note"), int):
            answer[item["note"]] = str(item.get("group") or "")
    created: dict[str, str] = {}
    for i, note in enumerate(batch):
        choice = answer.get(i, "")
        allowed = known if candidates is None else candidates[i]
        if choice in allowed:
            gid = choice
            STATS["chọn nhóm có sẵn"] += 1
        else:
            STATS["tạo nhóm mới" if choice.startswith("new:") else "trả sai/bỏ sót → nhóm mới"] += 1  # "new:<tên>", hoặc LLM bỏ sót / chọn sai → nhóm mới
            name = choice[4:].strip() if choice.startswith("new:") and choice[4:].strip() else note["subject"]
            gid = created.get(name) or created.setdefault(name, groups.new(name, family))
        groups.put(note, gid, night)


LOCAL_SYSTEM = """Bạn giúp gom ghi chú nhật ký của MỘT người theo CHUYỆN CỤ THỂ.
Bạn nhận MỘT ghi chú mới và vài nhóm ứng viên (mã, tên, các ghi chú mẫu kèm ngày).
Chọn mã nhóm nếu ghi chú là một phần của cùng chuyện đó:
- cùng một việc lặp lại (chạy bộ buổi sáng ↔ chạy bộ), hoặc
- một bước của cùng một kế hoạch/sự kiện, ngày gần nhau (xin nghỉ phép, đặt vé, xếp vali ↔ chuyến du lịch Đà Lạt).
Trả lời "NEW" nếu chỉ giống chung chung: cùng là việc nhà, cùng là giải trí, cùng ở nhà, cùng một cảm xúc
(vd "xem phim" khác "đọc sách"; "kẹt xe" khác "về quê"; "nấu ăn" khác "dọn phòng").
Trả JSON {"group": "<mã nhóm>" hoặc "NEW"}."""
# Ca rất giống (≥ ngưỡng cách 2) để embedding tự quyết, model chỉ xét vùng lưng chừng. Thử 2026-12-08 trên Minh (qwen3:4b):
# luôn hỏi model → model xếp lung tung (chạy bộ vào "xem phim"), +1 thẻ thừa; tự quyết → nhóm gọn, 0 thẻ thừa.
# Tắt bằng PATTERN_LAB_GROUP_AUTO=0 để so.
AUTO_ACCEPT = os.environ.get("PATTERN_LAB_GROUP_AUTO", "1") == "1"
LOCAL_FLOOR = 0.62  # bge-m3: hai ghi chú ngẫu nhiên giống nhau ~0.61 (trung vị) → ứng viên dưới mức này bị bỏ


def _weekly_local(notes: list[dict], label: str, families=("event",)) -> dict:
    """Cho model nhỏ: hỏi TỪNG ghi chú (một quyết định / lượt), ứng viên đã lọc bằng embedding, đáp án ép trong
    {mã ứng viên, NEW}; nhóm cập nhật ngay sau mỗi ghi chú để ghi chú sau nhập được vào nhóm vừa tạo."""
    groups = Groups()
    vectors = _vectors(notes)
    sums: dict[str, np.ndarray] = {}
    previous = START - dt.timedelta(days=1)
    for night in batch_nights():
        week = [n for n in notes if previous < dt.date.fromisoformat(n["date"]) <= night]
        previous = night
        for note in (n for n in week if n["family"] in families):
            v = vectors[note["id"]]
            # độ giống TRUNG BÌNH với từng thành viên (như cách 2), không phải với tâm nhóm: tâm của nhóm lẫn lộn
            # trở nên "chung chung" và hút mọi ghi chú (đã thử: một nhóm phình tới 168 ghi chú)
            scored = sorted(((float(sums[g] @ v) / len(groups.members[g]), g) for g in sums
                             if groups.family[g] == note["family"]), reverse=True)
            candidates = [g for s, g in scored[:SHORTLIST] if s >= LOCAL_FLOOR]
            choice = "NEW"
            if AUTO_ACCEPT and scored and scored[0][0] >= EVENT_THRESHOLD:  # rất giống: embedding tự quyết
                choice = scored[0][1]
                STATS["embedding tự quyết (≥ ngưỡng)"] += 1
            elif candidates:  # vùng lưng chừng: hỏi model xem có cùng mạch chuyện không
                listing = "\n".join(groups.describe(g) for g in candidates)
                user = f"Nhóm ứng viên:\n{listing}\n\nGhi chú mới: {note_line(0, note)[3:]}"
                schema = {"type": "object", "required": ["group"],
                          "properties": {"group": {"type": "string", "enum": ["NEW", *candidates]}}}
                choice = str(chat_json(LOCAL_SYSTEM, user, label, model=GROUPER, schema=schema).get("group") or "NEW")
            if choice in candidates:
                gid = choice
                if not (AUTO_ACCEPT and scored and scored[0][0] >= EVENT_THRESHOLD):
                    STATS["model chọn nhóm có sẵn"] += 1
            else:
                gid = groups.new(note["subject"], note["family"])
                STATS["model chọn NEW" if candidates else "không có ứng viên đủ gần → nhóm mới"] += 1
            groups.put(note, gid, night)
            sums[gid] = sums.get(gid, 0) + v
    return groups.result()


def _weekly(notes: list[dict], label: str, shortlist: bool, families=("event", "trait")) -> dict:
    if shortlist and GROUPER.startswith("ollama:"):
        return _weekly_local(notes, label, families)
    groups = Groups()
    vectors = _vectors(notes) if shortlist else {}
    previous = START - dt.timedelta(days=1)
    for night in batch_nights():
        week = [n for n in notes if previous < dt.date.fromisoformat(n["date"]) <= night]
        previous = night
        for family in families:
            batch = [n for n in week if n["family"] == family]
            if not batch:
                continue
            candidates = None
            if shortlist:
                centroids = {g: _unit(np.mean([vectors[m["id"]] for m in groups.members[g]], axis=0))
                             for g in groups.names if groups.family[g] == family}
                candidates = []
                for note in batch:
                    ranked = sorted(centroids, key=lambda g: -float(centroids[g] @ vectors[note["id"]]))
                    candidates.append(ranked[:SHORTLIST])
            _ask(groups, batch, night, family, label, candidates)
    return groups.result()


def _unit(vector):
    return vector / np.linalg.norm(vector)


def _vectors(notes: list[dict]) -> dict[str, np.ndarray]:
    raw = embed([vector_text(n) for n in notes], "embed")
    return {n["id"]: _unit(np.array(v)) for n, v in zip(notes, raw)}


def by_embedding(notes: list[dict]) -> dict:
    """Gom tham lam theo thứ tự ngày: vào nhóm có độ giống trung bình cao nhất nếu vượt ngưỡng. Đếm được ngay trong đêm."""
    if EVENT_THRESHOLD is None:
        raise RuntimeError(f"Chưa có ngưỡng cho embedding '{EMBEDDER}': chạy `python -m lab.calibrate` trước.")
    groups = Groups()
    vectors = _vectors(notes)
    for note in notes:
        threshold = TRAIT_THRESHOLD if note["family"] == "trait" else EVENT_THRESHOLD
        best, best_sim = None, threshold
        for gid, members in groups.members.items():
            if groups.family[gid] != note["family"]:
                continue
            sim = float(np.mean([vectors[m["id"]] @ vectors[note["id"]] for m in members]))
            if sim >= best_sim:
                best, best_sim = gid, sim
        groups.put(note, best or groups.new(note["subject"], note["family"]), dt.date.fromisoformat(note["date"]))
    for gid, members in groups.members.items():  # tên nhóm = chủ đề hay gặp nhất
        groups.names[gid] = collections.Counter(m["subject"] for m in members).most_common(1)[0][0]
    return groups.result()


def by_density(notes: list[dict], selection: str = "eom") -> dict:
    """Mỗi tuần gom LẠI TỪ ĐẦU mọi ghi chú tới lúc đó bằng HDBSCAN (tìm vùng dày trong không gian embedding).

    Ghi chú nằm lẻ (nhiễu) không thuộc nhóm nào. Để thẻ không bị báo lại khi cụm đổi số thứ tự, cụm mới được nối với nhóm
    tuần trước có nhiều ghi chú trùng nhất. Phần đếm mỗi đêm chỉ dùng kết quả gom của tuần gần nhất (không nhìn trước).
    """
    from sklearn.cluster import HDBSCAN

    vectors = _vectors(notes)
    names: dict[str, str] = {}
    family_of: dict[str, str] = {}
    previous: dict[str, set[str]] = {}
    snapshots = []
    counter = iter(range(10 ** 6))
    for night in batch_nights():
        available = [n for n in notes if dt.date.fromisoformat(n["date"]) <= night]
        assign, current = {}, {}
        for family in ("event", "trait"):
            members = [n for n in available if n["family"] == family]
            if len(members) < 3:
                continue
            labels = HDBSCAN(min_cluster_size=3, cluster_selection_method=selection).fit_predict(
                np.array([vectors[n["id"]] for n in members]))
            clusters = collections.defaultdict(list)
            for note, label in zip(members, labels):
                if label >= 0:
                    clusters[label].append(note)
            used = set()
            for cluster in sorted(clusters.values(), key=len, reverse=True):
                ids = {n["id"] for n in cluster}
                best = max((g for g in previous if family_of[g] == family and g not in used),
                           key=lambda g: len(previous[g] & ids), default=None)
                if best is None or len(previous[best] & ids) * 2 < min(len(previous[best]), len(ids)):
                    best = f"{family[0].upper()}{next(counter)}"
                    family_of[best] = family
                used.add(best)
                names[best] = collections.Counter(n["subject"] for n in cluster).most_common(1)[0][0]
                current[best] = ids
                for note_id in ids:
                    assign[note_id] = best
        previous = current
        snapshots.append((night.isoformat(), assign))
    return {"assign": snapshots[-1][1], "names": names, "snapshots": snapshots,
            "available": {n["id"]: n["date"] for n in notes}}


def by_hybrid(notes: list[dict]) -> dict:
    """Chuyện/sự kiện theo cách kết hợp (LLM chọn trong ứng viên), nét tính cách theo embedding (cách 2)."""
    # chỉ hỏi LLM phần chuyện/sự kiện (nét tính cách đi đường embedding); cùng đầu vào với "combined" → dùng lại cache
    events = _weekly(notes, "group:hybrid", shortlist=True, families=("event",))
    traits = by_embedding([n for n in notes if n["family"] == "trait"])
    keep = {g for g in events["names"] if g.startswith("E")}
    assign = {k: g for k, g in events["assign"].items() if g in keep}
    names = {g: events["names"][g] for g in keep}
    available = {k: v for k, v in events["available"].items() if k in assign}
    for note_id, gid in traits["assign"].items():
        assign[note_id], available[note_id] = "T" + str(10_000 + int(gid[1:])), traits["available"][note_id]
        names[assign[note_id]] = traits["names"][gid]
    return {"assign": assign, "names": names, "available": available}


METHODS = {
    "llm": lambda notes: _weekly(notes, "group:llm", shortlist=False),
    "embedding": by_embedding,
    "combined": lambda notes: _weekly(notes, "group:combined", shortlist=True),
    "density": by_density,
    "growth": None,  # không gom nhóm cố định: xem growth.py
    "hybrid": by_hybrid,
}


def group(method: str, notes: list[dict]) -> dict:
    return METHODS[method](notes)


if __name__ == "__main__":
    print(json.dumps([n.isoformat() for n in batch_nights()]))
