"""G5 (spec 15 §4, B6): theo dõi trước/sau khi người dùng bắt đầu kế hoạch từ một thẻ. Chỉ code, không gọi model.

Đo gì (chốt trước khi chạy, 2026-12-13):
  - Thẻ EL-NEG / EL-NEG-THOUGHT: trong NHÓM đã lưu của thẻ, tỉ lệ lần nhắc có valence < 0 (cảm xúc theo chủ đề, như B3).
    Nhóm giữ nguyên sau khi bắt đầu kế hoạch: bài mới chỉ được xếp vào nhóm có sẵn (kho nhóm G2 chỉ thêm dần).
  - Thẻ TP (chốt 2026-12-13): tỉ lệ bài có mã suy nghĩ đó trên mọi bài đã viết.
  Kết luận hiện càng sớm càng tốt (chốt 2026-12-13): tính lại mỗi đêm, có thể đổi; sau 28 ngày thì chốt.
  - Thẻ EL-POS / FADED: không theo dõi "tốt lên" (kế hoạch là giữ thói quen, không có gì để giảm).
Cửa sổ: 28 ngày trước ngày bắt đầu vs từ ngày bắt đầu tới min(hôm nay, ngày bắt đầu + 27).
Kết luận:
  - sau < 4 lần nhắc/bài                      → CHUA_DU
  - giảm ≥ 30 điểm % và Fisher một phía p < 0,05 → TOT_LEN
  - còn lại                                    → CHUA_DOI
Câu chữ: không trách móc, không hứa hẹn, không nói "nhờ kế hoạch" (không chứng minh được nhân quả).
"""
import datetime as dt
import math

from lab import cards

RULES = {"days": 28, "min_after": 4, "drop": 0.30, "alpha": 0.05}
D = dt.date.fromisoformat


def fisher_less(a: int, b: int, c: int, d: int) -> float:
    """P một phía: tỉ lệ 'sau' c/(c+d) thấp hơn 'trước' a/(a+b). Bảng [[a,b],[c,d]]: hàng trước/sau, cột có/không."""
    n1, n2, k = a + b, c + d, a + c
    total = math.comb(n1 + n2, k)
    return sum(math.comb(n1, x) * math.comb(n2, k - x)
               for x in range(max(0, k - n2), min(k, n1) + 1) if k - x <= c) / total


def _counts(data: "cards.Data", card: dict, start: dt.date, end: dt.date) -> tuple[int, int]:
    """(số lần 'xấu', tổng) trong [start, end]."""
    kind, ref = card["key"]
    if kind == "EL":
        ms = [m for e, m in data.mention[ref].items() if e in data.dates and data.in_range(e, start, end)]
        return sum(m["valence"] < 0 for m in ms), len(ms)
    if kind == "TP":
        es = [e for e in data.dates if data.in_range(e, start, end)]
        return sum(any(s["code"] == ref for s in data.reads[e]["thoughts"]) for e in es), len(es)
    raise ValueError(kind)


def tracked(card: dict) -> bool:
    return card["type"] in ("EL-NEG", "EL-NEG-THOUGHT", "TP")


def check(data: "cards.Data", card: dict, plan_start: dt.date, today: dt.date) -> dict:
    if not tracked(card):
        return {"verdict": None}
    data.set_night(today)  # nhóm sau các lần gộp tới hôm nay (spec 15 §4: theo dõi trên nhóm sau gộp)
    b0, b1 = plan_start - dt.timedelta(days=RULES["days"]), plan_start - dt.timedelta(days=1)
    a1 = min(today, plan_start + dt.timedelta(days=RULES["days"] - 1))
    a, n1 = _counts(data, card, b0, b1)
    c, n2 = _counts(data, card, plan_start, a1)
    res = {"before": (a, n1), "after": (c, n2), "window": f"{b0} → {b1} | {plan_start} → {a1}",
           "done": a1 == plan_start + dt.timedelta(days=RULES["days"] - 1)}
    if n2 < RULES["min_after"] or n1 == 0:
        return {**res, "verdict": "CHUA_DU"}
    drop = a / n1 - c / n2
    p = fisher_less(a, n1 - a, c, n2 - c)
    res.update(drop=drop, p=p)
    res["verdict"] = "TOT_LEN" if drop >= RULES["drop"] and p < RULES["alpha"] else "CHUA_DOI"
    return res


# ------------------------------------------------------------------ câu chữ (template, không AI)
def subject(card: dict) -> str:
    if card["type"] == "TP":
        from lab import suggest
        return suggest.TP_TEXTS[card["thought"]]["name"]
    return f'"{card["group"]}"'


def text(card: dict, res: dict) -> str:
    v = res["verdict"]
    s = subject(card)
    if v == "TOT_LEN":
        (a, n1), (c, n2) = res["before"], res["after"]
        unit = "lần nhắc" if card["key"][0] == "EL" else "bài"
        what = "thấy nặng lòng" if card["key"][0] == "EL" else "có kiểu nghĩ này"
        return (f"Bốn tuần trước khi bắt đầu, {a}/{n1} {unit} về {s} bạn {what}; từ khi bắt đầu là {c}/{n2}. "
                f"Có vẻ chuyện này đang nhẹ hơn với bạn. Điều gì đã giúp bạn, theo bạn?")
    if v == "CHUA_DOI":
        return (f"Những gì bạn viết về {s} chưa cho thấy thay đổi rõ, và điều đó cũng bình thường: có những chuyện cần "
                f"nhiều thời gian hơn. Bạn muốn tiếp tục, thử một bước khác, hay tạm dừng?")
    if v == "CHUA_DU":
        if res.get("done"):
            return (f"Bốn tuần qua chưa có nhiều bài nhắc tới {s} nên mình chưa thể so sánh. "
                    f"Không sao cả, bạn có thể tiếp tục kế hoạch nếu thấy hợp.")
        return f"Mình sẽ so sánh khi bạn viết thêm vài bài nhắc tới {s}. Bạn cứ viết như bình thường."
    return ""
