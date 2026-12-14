"""Bước 3: gán nhãn chéo bằng một model free KHÁC model đã sinh mẫu. Sau chốt chặn (gate.py): xuất bảng duyệt.

  python label.py --task emotion                 # gán nhãn phần chưa có, rồi xuất bảng duyệt
  python label.py --task emotion --export-only   # chỉ xuất lại bảng duyệt (chạy sau gate.py)

Bảng duyệt (mở bằng Excel, UTF-8), theo luật trong decision.py:
  out/<task>/review_holdout.csv         bộ chấm đạt chất lượng (bắt buộc duyệt); dòng "xem kỹ" xếp đầu
  out/<task>/review_train_disagree.csv  mẫu train chốt chặn không chắc (không bắt buộc; không duyệt thì bị bỏ)
Cột ai_labels là gợi ý của chốt chặn gateway. Cột final_labels: "ok" để nhận gợi ý, nhãn mới cách nhau bằng "|",
hoặc "bo" để bỏ mẫu. Bảng đã có sẽ KHÔNG bị ghi đè: bản mới được ghi thành *.new.csv.
"""
import argparse
import collections
import csv

import emotion_task
from common import OUT, ModelUnavailable, QuotaExhausted, append_jsonl, call_json, has_quota, load_slots, read_gates, read_jsonl
from decision import clean_labels, decide

TASKS = {"emotion": emotion_task}


def label_missing(task, name: str):
    rows = read_jsonl(OUT / name / "clean.jsonl")
    done = {r["id"] for r in read_jsonl(OUT / name / "labels.jsonl")}
    todo = [r for r in rows if r["id"] not in done]
    labelers = [s for s in load_slots() if s.can_label]
    print(f"cần gán nhãn {len(todo)} mẫu; model gán nhãn: {[s.id for s in labelers]}")
    by_gen = collections.defaultdict(list)
    for row in todo:
        by_gen[row["provider_model"]].append(row)
    for generator, group in by_gen.items():
        candidates = [s for s in labelers if s.id != generator]
        if not candidates:
            print(f"  ! không có model gán nhãn khác {generator}: bỏ qua {len(group)} mẫu")
            continue
        broken: set[str] = set()
        i = 0
        while i < len(group):
            batch = group[i:i + task.BATCH]
            # thứ tự ưu tiên theo providers.json: model free trên mạng trước, Qwen trên máy sau cùng
            slot = next((s for s in candidates if s.id not in broken and has_quota(s)), None)
            if slot is None:
                print("Model gán nhãn đã hết hạn mức hôm nay (hoặc đang lỗi); chạy lại ngày mai.")
                return
            try:
                answer = call_json(slot, task.LABEL_SYSTEM, task.label_prompt([r["text"] for r in batch]))
            except QuotaExhausted:
                print(f"  {slot.id} hết hạn mức ngày")
                continue
            except ModelUnavailable as error:
                print(f"  ! {error}: bỏ qua model này trong lần chạy này")
                broken.add(slot.id)
                continue
            i += task.BATCH
            got = {}
            for item in answer.get("labels") or []:
                if isinstance(item, dict) and isinstance(item.get("i"), int):
                    got[item["i"]] = clean_labels(item.get("emotions"), task.LABELS)
            append_jsonl(OUT / name / "labels.jsonl", [
                {"id": r["id"], "ai_labels": got[j], "labeler": slot.id, "prompt_version": task.PROMPT_VERSION}
                for j, r in enumerate(batch) if got.get(j)])
            print(f"  +{sum(1 for j in range(len(batch)) if got.get(j))}/{len(batch)} ({slot.id})", flush=True)


def _reviewing(path) -> bool:
    """Bảng đã có ít nhất một dòng điền final_labels thì coi là đang duyệt (không ghi đè)."""
    if not path.exists():
        return False
    with path.open(encoding="utf-8-sig") as f:
        return any((row.get("final_labels") or "").strip() for row in csv.DictReader(f))


FIELDS = ["id", "lang", "text", "xem_ky", "gate_quality", "ai_labels", "gate_confidence", "intended", "cross_labels",
          "final_labels", "note", "provider_model"]


def write_csv(path, rows, frozen: bool = False):
    """Ghi bảng duyệt. Bảng cũ đã có thì giữ nguyên final_labels / note người duyệt đã điền và thêm dòng mới
    (bản cũ sao lưu thành *.bak.csv). frozen=True (holdout đã đóng băng): đang duyệt thì không ghi lại."""
    if path.exists():
        with path.open(encoding="utf-8-sig") as f:
            old = {r["id"]: r for r in csv.DictReader(f)}
        if frozen and _reviewing(path):
            if {r["id"] for r in rows} - set(old):
                print(f"  ! {path.name}: có dòng mới nhưng bảng đã đóng băng, không ghi")
            else:
                print(f"  {path.name}: không có dòng mới so với bảng đang duyệt, giữ nguyên")
            return
        ids = {r["id"] for r in rows}
        for row in rows:
            if row["id"] in old:
                row["final_labels"] = old[row["id"]].get("final_labels", "")
                row["note"] = old[row["id"]].get("note", "")
        # dòng đã duyệt nhưng không còn trong bảng (quyết định đổi sau khi chấm lại) vẫn giữ, xếp cuối
        rows = rows + [{k: r.get(k, "") for k in FIELDS} for i, r in old.items()
                       if i not in ids and (r.get("final_labels") or "").strip()]
        if _reviewing(path):
            path.with_suffix(".bak.csv").write_bytes(path.read_bytes())
    filled = sum(1 for r in rows if (r.get("final_labels") or "").strip())
    try:
        with path.open("w", encoding="utf-8-sig", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows(rows)
    except PermissionError:
        print(f"  ! {path.name}: đang mở trong chương trình khác (Excel?), bỏ qua; đóng file rồi xuất lại")
        return
    print(f"  {path.name}: {len(rows)} dòng (đã duyệt {filled})")


def export(name: str):
    rows = read_jsonl(OUT / name / "clean.jsonl")
    cross = {r["id"]: r["ai_labels"] for r in read_jsonl(OUT / name / "labels.jsonl")}
    gates = read_gates(OUT / name)
    # holdout: mẫu "review"; train: 3 bảng theo quyết định (review / keep / drop_quality)
    sheet = {("holdout", "review"): [], ("train", "review"): [], ("train", "keep"): [], ("train", "drop_quality"): []}
    counts = collections.Counter()
    for row in rows:
        result = decide(row, cross.get(row["id"]), gates.get(row["id"]))
        counts[(row["split"], result["decision"])] += 1
        key = (row["split"], result["decision"])
        if key not in sheet:
            continue
        gate = gates[row["id"]]
        sheet[key].append({
            "id": row["id"], "lang": row["lang"], "text": row["text"], "xem_ky": "XEM KỸ" if result["careful"] else "",
            "gate_quality": gate["quality"],
            # câu bị loại vì chất lượng: gợi ý là nhãn gateway (decide trả về rỗng)
            "ai_labels": "|".join(result["labels"] or gate.get("emotions") or []),
            "gate_confidence": gate["confidence"], "intended": row["intended"],
            "cross_labels": "|".join(cross.get(row["id"]) or []), "final_labels": "", "note": "",
            "provider_model": row["provider_model"]})
    for key, items in sheet.items():
        items.sort(key=lambda r: (r["xem_ky"] == "", r["lang"], r["intended"], r["id"]))
    write_csv(OUT / name / "review_holdout.csv", sheet[("holdout", "review")], frozen=True)
    write_csv(OUT / name / "review_train_disagree.csv", sheet[("train", "review")])
    write_csv(OUT / name / "review_train_keep.csv", sheet[("train", "keep")])
    write_csv(OUT / name / "review_train_dropped.csv", sheet[("train", "drop_quality")])
    print("quyết định:", {f"{s}/{d}": n for (s, d), n in sorted(counts.items())})
    if counts[("train", "pending")] or counts[("holdout", "pending")]:
        print("  (pending = chưa qua chốt chặn: chạy gate.py)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--task", choices=TASKS, required=True)
    ap.add_argument("--export-only", action="store_true")
    args = ap.parse_args()
    if not args.export_only:
        label_missing(TASKS[args.task], args.task)
    export(args.task)


if __name__ == "__main__":
    main()
