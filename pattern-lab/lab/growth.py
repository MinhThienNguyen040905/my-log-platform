"""Cách 5: "vùng tăng trưởng" — không gom nhóm cố định cho chuyện/sự kiện.

Mỗi đêm, với mỗi ghi chú trong 14 ngày gần nhất: đếm số BÀI có ghi chú gần nghĩa (cosine ≥ NEIGHBOR) trong 14 ngày đó,
so với số bài gần nghĩa trong các tháng trước (mức nền). Vùng nào tăng đột ngột (cùng kiểm định Poisson như detect.py)
thì thành thẻ TRENDING, dẫn chứng là các ghi chú lân cận. Việc thường ngày dày nhưng đều nên mức nền cao → tự bị loại.

Nét tính cách/giá trị quá thưa để đo tăng trưởng: vẫn gom bằng embedding (như cách 2) và dùng quy tắc STABLE.
"""
import collections
import datetime as dt

import numpy as np

from . import detect as D
from .cases import END, START
from . import grouping as G
from .grouping import _vectors, by_embedding

# Ngưỡng "lân cận" = ngưỡng gom chuyện/sự kiện của model embedding đang dùng (đọc lúc chạy, xem thresholds.json).


def _candidates(events, vectors, night, shown):
    recent_from = night - dt.timedelta(days=D.RECENT_DAYS - 1)
    window_start = max(START, night - dt.timedelta(days=D.STABLE_WINDOW - 1))
    prior_days = (recent_from - window_start).days
    if prior_days < D.MIN_BASELINE_DAYS:
        return []
    recent = [n for n in events if recent_from <= D.d(n["date"]) <= night]
    prior = [n for n in events if window_start <= D.d(n["date"]) < recent_from]
    if not recent:
        return []
    rv = np.array([vectors[n["id"]] for n in recent])
    sim_recent = rv @ rv.T
    sim_prior = rv @ np.array([vectors[n["id"]] for n in prior]).T if prior else np.zeros((len(recent), 0))
    found = []
    for i in range(len(recent)):
        neighbours = [recent[j] for j in np.flatnonzero(sim_recent[i] >= G.EVENT_THRESHOLD)]
        k = len({n["entry_id"] for n in neighbours})
        if k < D.MIN_RECENT_ENTRIES:
            continue
        prior_entries = {prior[j]["entry_id"] for j in np.flatnonzero(sim_prior[i] >= G.EVENT_THRESHOLD)}
        lam = (len(prior_entries) + 0.5) / prior_days * D.RECENT_DAYS
        p = D.poisson_sf(k, lam)
        if p < D.ALPHA / len(recent) and k / lam >= D.MIN_LIFT:  # Bonferroni theo số ghi chú được thử
            found.append({"type": "TRENDING", "entries": k, "prior": len(prior_entries), "expected": round(lam, 2),
                          "p": p, "notes": sorted(neighbours, key=lambda n: n["date"]), "seed": recent[i]["id"]})
    found.sort(key=lambda c: c["p"])
    kept, taken = [], set()
    for cand in found:  # các hạt giống cùng vùng → chỉ giữ một
        ids = {n["id"] for n in cand["notes"]}
        if ids & taken:
            continue
        centroid = D_unit(np.mean([vectors[i] for i in ids], axis=0))
        if any(ids & s_ids or float(centroid @ s_c) >= G.EVENT_THRESHOLD for s_ids, s_c in shown):
            continue  # vùng này đã thành thẻ trước đó
        taken |= ids
        kept.append({**cand, "centroid": centroid})
    return kept


def D_unit(v):
    return v / np.linalg.norm(v)


def simulate_growth(notes: list[dict]) -> tuple[dict, list[dict]]:
    vectors = _vectors(notes)
    events = [n for n in notes if n["family"] == "event"]
    traits = [n for n in notes if n["family"] == "trait"]
    trait_grouping = by_embedding(traits) if traits else {"assign": {}, "names": {}, "available": {}}
    assign, names = dict(trait_grouping["assign"]), dict(trait_grouping["names"])
    cards, shown_groups, shown_regions, last = [], set(), [], None
    night = START + dt.timedelta(days=D.MIN_BASELINE_DAYS - 1)
    while night <= END:
        fresh = [c for c in D.detect(traits, trait_grouping, night) if c["group"] not in shown_groups] if traits else []
        fresh += _candidates(events, vectors, night, shown_regions)
        if fresh and (last is None or (night - last).days >= D.CARD_COOLDOWN):
            best = max(fresh, key=lambda c: (c["entries"] + (1 if c["type"] == "STABLE" else 0), -c.get("p", 1)))
            if "seed" in best:
                gid = f"B{len(cards)}"
                ids = {n["id"] for n in best["notes"]}
                shown_regions.append((ids, best.pop("centroid")))
                names[gid] = collections.Counter(n["subject"] for n in best["notes"]).most_common(1)[0][0]
                for note_id in ids:
                    assign[note_id] = gid
                best = {**best, "group": gid}
            else:
                shown_groups.add(best["group"])
            best.pop("centroid", None)
            cards.append({**best, "night": night.isoformat(), "name": names[best["group"]], "mood": D.mood(best["notes"])})
            last = night
        night += dt.timedelta(days=1)
    grouping = {"assign": assign, "names": names, "available": {n["id"]: n["date"] for n in notes}}
    return grouping, cards
