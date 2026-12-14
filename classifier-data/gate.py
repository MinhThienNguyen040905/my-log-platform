"""Bước 4: chốt chặn cuối bằng gpt-6.1-terra (GATE_* trong classifier-data/.env), rồi báo độ nhiễu và chi phí.

  python gate.py --task emotion --max-calls 4      # chạy thử 4 lô (~100 mẫu), xem token/chi phí thật
  python gate.py --task emotion                    # chốt chặn mọi mẫu sạch chưa qua chốt chặn
  python gate.py --task emotion --report-only      # chỉ in báo cáo

Gateway chấm độc lập (không thấy nhãn lúc sinh / nhãn chéo). Kết quả: out/<task>/gate.jsonl.
Luật quyết định: decision.py. Sau bước này chạy `python label.py --task emotion --export-only` để xuất bảng duyệt.
"""
import argparse
import collections
import datetime as dt
import math

import emotion_task
from common import (OUT, QuotaExhausted, append_jsonl, call_json, gateway_price, has_quota, load_slots, read_gates, read_jsonl,
                    token_totals)
from decision import clean_labels, decide

TASKS = {"emotion": emotion_task}
NOISE_LIMIT, NOISE_MIN = 0.25, 8  # ô có > 25% J khác G (khi đã có ≥ 8 mẫu qua chốt chặn) cần sửa prompt / sinh lại


def gate_slot():
    slots = [s for s in load_slots() if "gate" in s.roles]
    if not slots:
        raise SystemExit("Không có model chốt chặn: điền GATE_ENDPOINT / GATE_MODEL / GATE_API_KEY trong classifier-data/.env.")
    return slots[0]


def run(task, name: str, max_calls: int):
    rows = read_jsonl(OUT / name / "clean.jsonl")
    slot = gate_slot()
    # mẫu đã chấm bằng prompt cũ hoặc bằng model chốt chặn khác được chấm lại;
    # kết quả mới ghi sau nên được dùng (dòng sau đè dòng trước)
    done = {r["id"] for r in read_jsonl(OUT / name / "gate.jsonl")
            if r.get("gate_version") == task.GATE_VERSION and r.get("gate_model") == slot.id}
    # holdout trước (ít mẫu, quan trọng nhất), rồi train xen kẽ các ô để chạy thử vẫn trải đều
    todo = sorted((r for r in rows if r["id"] not in done), key=lambda r: (r["split"] != "holdout", r["id"].rsplit("-", 1)[-1].zfill(5), r["id"]))
    calls = math.ceil(len(todo) / task.BATCH)
    print(f"chốt chặn: còn {len(todo)} mẫu ≈ {calls} lượt gọi ({slot.id}); lần này tối đa {max_calls} lượt")
    made = 0
    for i in range(0, len(todo), task.BATCH):
        if made >= max_calls:
            break
        if not has_quota(slot):
            print("Đã chạm hạn mức gọi gateway trong ngày (rpd trong providers.json).")
            break
        batch = todo[i:i + task.BATCH]
        before = token_totals().get(slot.id, {"prompt": 0, "completion": 0})
        try:
            answer = call_json(slot, task.GATE_SYSTEM, task.gate_prompt(batch))
        except QuotaExhausted:
            print("Gateway báo hết hạn mức.")
            break
        except RuntimeError as error:
            print(f"  ! {error}")
            break
        made += 1
        now = dt.datetime.now().isoformat(timespec="seconds")
        saved = []
        for item in answer.get("items") or []:
            j = item.get("i") if isinstance(item, dict) else None
            if not isinstance(j, int) or not 0 <= j < len(batch):
                continue
            quality = str(item.get("quality", "")).strip().lower()
            confidence = str(item.get("confidence", "")).strip().lower()
            saved.append({"id": batch[j]["id"],
                          "quality": quality if quality in task.QUALITY else "unnatural",
                          "emotions": clean_labels(item.get("emotions"), task.LABELS),
                          "confidence": confidence if confidence in task.CONFIDENCE else "low",
                          "gate_model": slot.id, "gate_version": task.GATE_VERSION, "created": now})
        append_jsonl(OUT / name / "gate.jsonl", saved)
        after = token_totals().get(slot.id, before)
        append_jsonl(OUT / name / "gate_calls.jsonl", [{
            "gate_version": task.GATE_VERSION, "items": len(batch), "saved": len(saved), "created": now,
            "prompt": after["prompt"] - before["prompt"], "completion": after["completion"] - before["completion"]}])
        print(f"  lô {made}: {len(saved)}/{len(batch)} mẫu", flush=True)


def report(task, name: str):
    rows = read_jsonl(OUT / name / "clean.jsonl")
    cross = {r["id"]: r["ai_labels"] for r in read_jsonl(OUT / name / "labels.jsonl")}
    gates = read_gates(OUT / name)
    gated = [r for r in rows if r["id"] in gates]
    print(f"\n=== Báo cáo chốt chặn: {len(gated)}/{len(rows)} mẫu đã qua; {len(cross)} mẫu có nhãn chéo ===")
    if not gated:
        return

    quality = collections.Counter(gates[r["id"]]["quality"] for r in gated)
    print("chất lượng:", dict(quality.most_common()))
    decisions = collections.Counter((r["split"], decide(r, cross.get(r["id"]), gates[r["id"]])["decision"]) for r in gated)
    for split in ("train", "holdout"):
        part = {d: n for (s, d), n in decisions.items() if s == split}
        if part:
            print(f"quyết định {split}:", part)
    careful = sum(1 for r in gated if r["split"] == "holdout" and decide(r, cross.get(r["id"]), gates[r["id"]])["careful"])
    if careful:
        print(f"holdout cần xem kỹ: {careful}")

    # độ nhiễu nhãn: J khác G, theo ô và theo model sinh (chỉ mẫu đạt chất lượng)
    def noise(key):
        total, bad = collections.Counter(), collections.Counter()
        for r in gated:
            g = gates[r["id"]]
            if g["quality"] != "ok" or not g["emotions"]:
                continue
            total[key(r)] += 1
            bad[key(r)] += not decide(r, cross.get(r["id"]), g)["agree_g"]
        return total, bad

    total, bad = noise(lambda r: r["provider_model"])
    print("nhiễu theo model sinh (J khác nhãn lúc sinh):",
          {k: f"{bad[k]}/{total[k]} = {bad[k] / total[k]:.0%}" for k in total})
    total, bad = noise(lambda r: (r["lang"], r["intended"]))
    print("nhiễu theo ngôn ngữ × nhãn:")
    for k in sorted(total):
        print(f"   {k[0]} {k[1]:8} {bad[k]:3}/{total[k]:<3} {bad[k] / total[k]:4.0%}" + ("  ← cao" if bad[k] / total[k] > NOISE_LIMIT else ""))
    total, bad = noise(lambda r: r["cell"])
    high = sorted((k for k in total if total[k] >= NOISE_MIN and bad[k] / total[k] > NOISE_LIMIT),
                  key=lambda k: -bad[k] / total[k])
    print(f"ô nhiễu > {NOISE_LIMIT:.0%} (≥ {NOISE_MIN} mẫu): {len(high)}")
    for k in high[:15]:
        print(f"   {k}: {bad[k]}/{total[k]}")
    pairs = collections.Counter()
    for r in gated:
        g = gates[r["id"]]
        if g["quality"] == "ok" and g["emotions"] and not decide(r, cross.get(r["id"]), g)["agree_g"]:
            pairs[(r["intended"], g["emotions"][0])] += 1
    if pairs:
        print("lệch nhiều nhất (nhãn lúc sinh → nhãn gateway):", {f"{a}→{b}": n for (a, b), n in pairs.most_common(8)})

    # token và chi phí gateway: tổng đã tiêu (mọi lượt, mọi task) và ước tính phần còn lại theo prompt hiện tại
    slot = gate_slot()
    used = token_totals().get(slot.id)
    if used and used["calls"]:
        price_in, price_out = gateway_price()
        usd = lambda p, c: (p * price_in + c * price_out) / 1e6  # noqa: E731
        print(f"\ngateway {slot.id}: đã tiêu {used['calls']} lượt, {used['prompt']:,} token vào, "
              f"{used['completion']:,} token ra ≈ ${usd(used['prompt'], used['completion']):.3f} "
              f"(giá ước tính ${price_in}/${price_out} mỗi 1M token)")
        calls = [c for c in read_jsonl(OUT / name / "gate_calls.jsonl") if c["gate_version"] == task.GATE_VERSION]
        items = sum(c["items"] for c in calls)
        if items:
            p_in = sum(c["prompt"] for c in calls) / items
            p_out = sum(c["completion"] for c in calls) / items
            current = {r["id"] for r in gates.values() if r.get("gate_version") == task.GATE_VERSION}
            planned = sum(cell["n"] for cell in task.cells())
            left = max(0, planned - len(current))
            print(f"   {task.GATE_VERSION}: trung bình mỗi mẫu {p_in:.0f} vào, {p_out:.0f} ra; còn {left} mẫu theo kế hoạch "
                  f"({planned}) ≈ {p_in * left / 1e6:.2f}M vào, {p_out * left / 1e6:.2f}M ra ≈ ${usd(p_in * left, p_out * left):.2f}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--task", choices=TASKS, required=True)
    ap.add_argument("--max-calls", type=int, default=10_000)
    ap.add_argument("--report-only", action="store_true")
    args = ap.parse_args()
    task = TASKS[args.task]
    if not args.report_only:
        run(task, args.task, args.max_calls)
    report(task, args.task)


if __name__ == "__main__":
    main()
