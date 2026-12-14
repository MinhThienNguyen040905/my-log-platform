"""Bước 1: sinh mẫu bằng API free theo kế hoạch ô. Chạy lại được: ô đã đủ thì bỏ qua.

  python generate.py --task emotion --dry-run          # xem số ô, số mẫu, lượt gọi dự kiến và 1 prompt mẫu
  python generate.py --task emotion --max-calls 50     # sinh tối đa 50 lượt rồi dừng
  python generate.py --task emotion                    # chạy tới khi đủ hoặc mọi model hết hạn mức ngày

Mẫu lưu ở out/<task>/gen/<ô>.jsonl, mỗi dòng: id, text, lang, intended (nhãn lúc sinh), ô, model, phiên bản prompt, thời điểm.
"""
import argparse
import datetime as dt
import itertools
import math
import random
import re

import emotion_task
from common import OUT, ModelUnavailable, QuotaExhausted, append_jsonl, call_json, has_quota, load_slots, read_jsonl

TASKS = {"emotion": emotion_task}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--task", choices=TASKS, required=True)
    ap.add_argument("--max-calls", type=int, default=10_000)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--shuffle", action="store_true", help="xáo thứ tự ô (chạy thử ít lượt mà vẫn trải đều nhãn/chủ đề)")
    ap.add_argument("--split", choices=["train", "holdout"], help="chỉ sinh các ô của một phần")
    ap.add_argument("--only", help="chỉ sinh các ô có id khớp biểu thức này, vd 'vi-FEAR-t0-short'")
    ap.add_argument("--models", help="chỉ dùng model có id khớp biểu thức này, vd '^gemini' (khi so sánh prompt)")
    args = ap.parse_args()
    task = TASKS[args.task]
    folder = OUT / args.task / "gen"
    cells = [c for c in task.cells() if (not args.split or c["split"] == args.split)
             and (not args.only or re.search(args.only, c["id"]))]
    if args.shuffle:
        random.Random(7).shuffle(cells)

    todo = []
    for cell in cells:
        have = len(read_jsonl(folder / f"{cell['id']}.jsonl"))
        if have < cell["n"]:
            todo.append((cell, cell["n"] - have))
    total = sum(cell["n"] for cell in cells)
    calls = sum(math.ceil(missing / task.BATCH) for _, missing in todo)
    print(f"{len(cells)} ô, {total} mẫu; còn thiếu {sum(m for _, m in todo)} mẫu ở {len(todo)} ô ≈ {calls} lượt gọi")

    slots = [s for s in load_slots() if not args.models or re.search(args.models, s.id)]
    by_role = {role: [s for s in slots if role in s.roles] for role in ("train", "holdout")}
    print("model dùng được:", {r: [s.id for s in v] for r, v in by_role.items()})
    if args.dry_run:
        if todo:
            print("\n--- prompt mẫu ---\n" + task.gen_prompt(todo[0][0], min(task.BATCH, todo[0][1]), random.Random(0)))
        return
    for role, pool in by_role.items():
        if not pool:
            print(f"! Chưa có model roles chứa \"{role}\" (xem providers.json): bỏ qua các ô {role}.")

    rng = random.Random()
    rotation = {role: itertools.cycle(v) for role, v in by_role.items() if v}
    broken: set[str] = set()  # model lỗi liên tục trong lần chạy này
    made = 0
    for cell, missing in todo:
        if not by_role[cell["split"]]:
            continue
        while missing > 0 and made < args.max_calls:
            pool = by_role[cell["split"]]
            slot = next((s for s in (next(rotation[cell["split"]]) for _ in pool)
                         if s.id not in broken and has_quota(s)), None)
            if slot is None:
                print(f"Mọi model {cell['split']} đã hết hạn mức hôm nay (hoặc đang lỗi); chạy lại ngày mai.")
                return
            n = min(task.BATCH, missing)
            try:
                answer = call_json(slot, task.GEN_SYSTEM[cell["lang"]], task.gen_prompt(cell, n, rng), temperature=0.9)
            except QuotaExhausted:
                print(f"  {slot.id} hết hạn mức ngày")
                continue
            except ModelUnavailable as error:
                print(f"  ! {error}: bỏ qua model này trong lần chạy này")
                broken.add(slot.id)
                continue
            items = [str(x).strip() for x in (answer.get("items") or []) if str(x).strip()][:n]
            if not items:
                print(f"  ! {cell['id']}: {slot.id} không trả mẫu nào (có thể từ chối)")
                made += 1
                continue
            now = dt.datetime.now().isoformat(timespec="seconds")
            start = len(read_jsonl(folder / f"{cell['id']}.jsonl"))
            append_jsonl(folder / f"{cell['id']}.jsonl", [
                {"id": f"{cell['id']}-{start + i}", "text": text, "lang": cell["lang"], "intended": cell["label"],
                 "split": cell["split"], "cell": cell["id"], "provider_model": slot.id,
                 "prompt_version": task.PROMPT_VERSION, "created": now} for i, text in enumerate(items)])
            missing -= len(items)
            made += 1
            print(f"  {cell['id']}: +{len(items)} ({slot.id}), còn {max(0, missing)}", flush=True)
        if made >= args.max_calls:
            print(f"Đã đủ {args.max_calls} lượt gọi cho lần chạy này.")
            return
    print("Xong: mọi ô đã đủ mẫu.")


if __name__ == "__main__":
    main()
