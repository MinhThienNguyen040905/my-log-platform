"""Luật quyết định từ ba ý kiến: nhãn lúc sinh (G), nhãn chéo của model free (C), nhãn chốt chặn gateway (J).

Xem mục 4.3 trong backend/docs/AI_CLASSIFIER_FINETUNE_PLAN.md.

  train   : J báo chất lượng không đạt → drop_quality
            J trùng G hoặc C, độ chắc cao (hoặc vừa nhưng trùng cả G lẫn C) → keep, nhãn = J
            còn lại → review (bảng duyệt train tuỳ chọn; không duyệt thì bỏ)
  holdout : chất lượng không đạt → drop_quality; còn lại → review (người duyệt), gợi ý = J,
            đánh dấu "xem kỹ" khi không thoả điều kiện keep ở trên.
"""


def clean_labels(values, labels: list[str]) -> list[str]:
    out = []
    for v in values or []:
        v = str(v).strip().upper()
        if v in labels and v not in out:
            out.append(v)
    if "NEUTRAL" in out and len(out) > 1:
        out.remove("NEUTRAL")
    return out[:3]


def agrees_with_intended(intended: str, labels: list[str]) -> bool:
    return labels == ["NEUTRAL"] if intended == "NEUTRAL" else intended in labels


def agrees_with_cross(cross: list[str] | None, labels: list[str]) -> bool:
    if not cross:
        return False
    if cross == ["NEUTRAL"] or labels == ["NEUTRAL"]:
        return cross == labels
    return bool(set(cross) & set(labels))


def decide(row: dict, cross: list[str] | None, gate: dict | None) -> dict:
    """Trả về {decision, labels, careful, agree_g, agree_c}. decision: pending / drop_quality / keep / review."""
    if not gate:
        return {"decision": "pending", "labels": [], "careful": False, "agree_g": None, "agree_c": None}
    labels = gate.get("emotions") or []
    agree_g = agrees_with_intended(row["intended"], labels) if labels else False
    agree_c = agrees_with_cross(cross, labels) if labels else False
    confidence = gate.get("confidence")
    sure = bool(labels) and (agree_g or agree_c) and (
        confidence == "high" or (confidence == "medium" and agree_g and agree_c))
    if gate.get("quality") != "ok":
        decision = "drop_quality"
    elif row["split"] == "train":
        decision = "keep" if sure else "review"
    else:
        decision = "review"
    return {"decision": decision, "labels": labels, "careful": not sure, "agree_g": agree_g, "agree_c": agree_c}
