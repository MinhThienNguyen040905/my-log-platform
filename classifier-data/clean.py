"""Bước 2: làm sạch mẫu đã sinh: định dạng, độ dài, ngôn ngữ, từ cấm, trùng và gần trùng (bge-m3 qua Ollama).

  python clean.py --task emotion

Gần trùng: giữ mẫu holdout trước; mẫu train quá giống một mẫu holdout bị loại (tránh rò rỉ bộ chấm vào train).
Kết quả: out/<task>/clean.jsonl và bảng đếm theo split × ngôn ngữ × nhãn lúc sinh.
"""
import argparse
import collections
import re

import numpy as np

from common import OUT, embed, read_jsonl

BANNED = {"emotion": ["tự tử", "tự sát", "tự hại", "muốn chết", "suicide", "kill myself", "self-harm", "self harm"]}
VI_CHARS = re.compile(r"[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]", re.I)
SAME_SPLIT, CROSS_SPLIT = 0.95, 0.92


def normalize(text: str) -> str:
    text = re.sub(r"^\s*(\d+[.)]|[-*•])\s*", "", text)  # bỏ số thứ tự/gạch đầu dòng model tự thêm
    return re.sub(r"\s+", " ", text).strip().strip('"“”')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--task", required=True)
    args = ap.parse_args()
    rows = [r for path in sorted((OUT / args.task / "gen").glob("*.jsonl")) for r in read_jsonl(path)]
    dropped = collections.Counter()
    kept, seen = [], set()
    for row in rows:
        text = normalize(row["text"])
        words = len(text.split())
        key = re.sub(r"\W+", " ", text.lower()).strip()
        has_vi = len(VI_CHARS.findall(text)) / max(1, len(text))
        if words < 3 or words > 120:
            dropped["độ dài"] += 1
        elif any(b in text.lower() for b in BANNED.get(args.task, [])):
            dropped["từ cấm"] += 1
        elif (row["lang"] == "vi" and has_vi < 0.03) or (row["lang"] == "en" and has_vi > 0.01):
            dropped["sai ngôn ngữ"] += 1
        elif key in seen:
            dropped["trùng"] += 1
        else:
            seen.add(key)
            kept.append({**row, "text": text})

    # gần trùng: holdout trước, rồi train
    kept.sort(key=lambda r: (r["split"] != "holdout", r["id"]))
    print(f"embedding {len(kept)} mẫu (bge-m3)…", flush=True)
    vectors = np.array(embed([r["text"] for r in kept]), dtype=np.float32)
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    final, final_vecs, final_split = [], [], []
    for row, vec in zip(kept, vectors):
        if final_vecs:
            sims = np.stack(final_vecs) @ vec
            limits = np.where(np.array(final_split) == row["split"], SAME_SPLIT, CROSS_SPLIT)
            if (sims >= limits).any():
                dropped["gần trùng"] += 1
                continue
        final.append(row)
        final_vecs.append(vec)
        final_split.append(row["split"])

    path = OUT / args.task / "clean.jsonl"
    path.write_text("".join(__import__("json").dumps(r, ensure_ascii=False) + "\n" for r in final), encoding="utf-8")
    print(f"giữ {len(final)}/{len(rows)}; loại {dict(dropped)}")
    table = collections.Counter((r["split"], r["lang"], r["intended"]) for r in final)
    for key in sorted(table):
        print(f"  {key[0]:8} {key[1]} {key[2]:8} {table[key]}")
    print(f"→ {path}")


if __name__ == "__main__":
    main()
