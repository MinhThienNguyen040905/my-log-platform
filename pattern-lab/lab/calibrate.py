"""Đo ngưỡng "giống nhau" cho một model embedding, CHỈ trên bộ luyện (10 nhân vật đầu, file 01-10).

    PATTERN_LAB_EMBEDDER=ollama:bge-m3 python -m lab.calibrate          # in bảng, không ghi
    PATTERN_LAB_EMBEDDER=ollama:bge-m3 python -m lab.calibrate --save   # ghi ngưỡng tốt nhất vào thresholds.json

Dò lần lượt: ngưỡng chuyện/sự kiện (giữ ngưỡng nét ở giữa), rồi ngưỡng nét (giữ ngưỡng sự kiện tốt nhất).
Chấm bằng cách gom `embedding` (không gọi LLM; bỏ dạng mâu thuẫn). Tiêu chí: nhiều thẻ đúng-kịp-hạn nhất, hòa thì ít thẻ thừa.
Bộ kiểm tra (file 11+) KHÔNG được dùng ở đây.
"""
import argparse
import json
import pathlib

from . import grouping as G
from .cases import load_cases
from .detect import simulate
from .evaluate import evaluate
from .extract import entry_info, extract, valid_notes
from .generate import generate
from .llm import EMBEDDER
from .patterns import extra_candidates

TRAIN_SIZE = 10
EVENT_GRID = [round(0.50 + 0.05 * i, 2) for i in range(7)]   # 0.50 … 0.80
TRAIT_GRID = [round(0.55 + 0.05 * i, 2) for i in range(7)]   # 0.55 … 0.85


def score(prepared, cases, event, trait):
    G.EVENT_THRESHOLD, G.TRAIT_THRESHOLD = event, trait
    found = false = 0
    for case in cases:
        entries, raw, notes, info = prepared[case["id"]]
        grouping = G.by_embedding(notes)
        cards = simulate(notes, grouping, extra_candidates(notes, grouping, info, None))
        ev = evaluate(case, entries, raw, notes, grouping, cards)
        found += sum(r["found"] and r["on_time"] for r in ev["expected"])
        false += len(ev["false_cards"])
    return found, false


def pick(rows):
    """Mức tốt nhất (nhiều thẻ đúng, rồi ít thẻ thừa); nếu nhiều mức hòa nhau thì lấy mức GIỮA, tránh ngưỡng sát mép."""
    best = max((r[1], -r[2]) for r in rows)
    ties = [r for r in rows if (r[1], -r[2]) == best]
    return ties[len(ties) // 2]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--save", action="store_true")
    args = parser.parse_args()
    cases = load_cases()[:TRAIN_SIZE]
    total = sum(len(c["expect"]["cards"]) for c in cases)
    prepared = {}
    for case in cases:
        entries = generate(case)
        raw = extract(case, entries)
        notes, _ = valid_notes(entries, raw)
        G._vectors(notes)
        prepared[case["id"]] = (entries, raw, notes, entry_info(case, entries))
    print(f"Embedding: {EMBEDDER}; bộ luyện {len(cases)} nhân vật, {total} thẻ đáp án\n")

    mid_trait = TRAIT_GRID[len(TRAIT_GRID) // 2]
    print(f"Bước 1 — dò ngưỡng chuyện/sự kiện (nét giữ {mid_trait}):")
    rows = [(e, *score(prepared, cases, e, mid_trait)) for e in EVENT_GRID]
    for e, f, x in rows:
        print(f"  {e:.2f}: đúng {f}/{total}, thẻ thừa {x}")
    best_event = pick(rows)[0]

    print(f"\nBước 2 — dò ngưỡng nét tính cách (sự kiện giữ {best_event}):")
    rows = [(t, *score(prepared, cases, best_event, t)) for t in TRAIT_GRID]
    for t, f, x in rows:
        print(f"  {t:.2f}: đúng {f}/{total}, thẻ thừa {x}")
    best_trait, best_found, best_false = pick(rows)
    print(f"\nChọn: sự kiện {best_event}, nét {best_trait} → đúng {best_found}/{total}, thẻ thừa {best_false}")

    if args.save:
        path = pathlib.Path(G.__file__).parent / "thresholds.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        data[EMBEDDER] = {"event": best_event, "trait": best_trait,
                          "source": f"calibrate.py trên bộ luyện {len(cases)} nhân vật: đúng {best_found}/{total}, "
                                    f"thẻ thừa {best_false}"}
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Đã ghi vào {path.name}")


if __name__ == "__main__":
    main()
