"""Chạy toàn bộ: sinh nhật ký → trích ghi chú → gom nhóm (3 cách) → đếm thẻ → chấm điểm → báo cáo + trace.

    python -m lab.run                         # mọi nhân vật, mọi cách
    python -m lab.run --cases minh an         # chỉ vài nhân vật
    python -m lab.run --methods llm combined  # chỉ vài cách
    python -m lab.run --no-phrase             # bỏ bước viết câu hỏi (rẻ hơn)
"""
import argparse
import collections
import datetime as dt
import json
import pathlib
from concurrent.futures import ThreadPoolExecutor

from .cases import load_cases
from .detect import simulate
from .evaluate import evaluate, phrase
from .extract import entry_info, extract, valid_notes
from .generate import generate
from .grouping import METHODS, _vectors, group
from .growth import simulate_growth
from . import grouping as G
from .llm import EMBEDDER, EXTRACTOR, GROUPER, LAB, USAGE
from .patterns import extra_candidates
from . import emotion

METHOD_LABEL = {"llm": "1. LLM gom", "embedding": "2. Embedding", "combined": "3. Kết hợp",
                "density": "4. Vùng dày", "growth": "5. Vùng tăng trưởng", "hybrid": "6. Kết hợp + nét bằng embedding"}


DROPPED = collections.Counter()  # thống kê bước trích ghi chú (để so model tóm tắt)
SECONDS: list[float] = []
NEEDS_VECTORS = {"embedding", "combined", "density", "growth", "hybrid"}


def run_one(case, method, prepared, with_phrase):
    entries, raw, notes, info, has_vectors = prepared[case["id"]]
    if method in NEEDS_VECTORS and not has_vectors:
        return None  # hết quota embedding: bỏ qua, báo trong bảng
    if method == "growth":
        grouping, cards = simulate_growth(notes)
    else:
        grouping = group(method, notes)
        cards = simulate(notes, grouping, extra_candidates(notes, grouping, info, f"pattern:contradiction:{method}"))
    if with_phrase:
        for card in cards:
            card["question"], card["question_ok"] = phrase(card, f"phrase:{method}")
    return {"grouping": grouping, "cards": cards, "eval": evaluate(case, entries, raw, notes, grouping, cards)}


def short(date: str) -> str:
    return date[8:10] + "/" + date[5:7]


def cell(case, outcome) -> str:
    if outcome is None:
        return "— (chưa có embedding)"
    parts = []
    for row in outcome["eval"]["expected"]:
        if not row["found"]:
            parts.append(f"✗ {row['id']}")
            continue
        flags = [] if row["on_time"] else ["muộn"]
        flags += [f"lẫn {len(row['intruders'])}"] if row["intruders"] else []
        flags += ["sai sắc thái/chiều"] if row.get("tone_ok") is False else []
        parts.append(f"✓ {row['id']} {short(row['night'])} phủ {row['coverage']:.0%}" + (f" ({', '.join(flags)})" if flags else ""))
    false = len(outcome["eval"]["false_cards"])
    if false:
        parts.append(f"+{false} thẻ thừa")
    if outcome["eval"]["forbidden"]:
        parts.append("⚠ từ cấm")
    return "; ".join(parts) or "không thẻ ✓"


def summarize(cases, results, method) -> dict:
    s = collections.Counter()
    coverage = []
    for case in cases:
        if results[(case["id"], method)] is None:
            s["skipped"] += 1
            continue
        ev = results[(case["id"], method)]["eval"]
        control = not case["expect"]["cards"]
        s["expected"] += len(ev["expected"])
        for row in ev["expected"]:
            s["found"] += row["found"]
            s["on_time"] += row["found"] and row["on_time"]
            s["intruders"] += len(row["intruders"])
            if "tone_ok" in row:
                s["tone_total"] += 1
                s["tone_ok"] += row["tone_ok"]
            if row["found"]:
                coverage.append(row["coverage"])
        s["false_control"] += len(ev["false_cards"]) if control else 0
        s["false_other"] += 0 if control else len(ev["false_cards"])
        s["forbidden"] += len(ev["forbidden"])
        s["controls"] += control
        s["controls_clean"] += control and not ev["false_cards"]
    s["coverage"] = round(sum(coverage) / len(coverage), 2) if coverage else 0
    return s


def usage_of(prefix: str) -> dict:
    total = collections.Counter()
    for label, row in USAGE.by_label.items():
        if label == prefix or label.startswith(prefix + ":"):
            total.update(row)
    return total


def write_trace(path: pathlib.Path, case, method, prepared, outcome):
    entries, raw, notes = prepared[case["id"]][:3]
    if outcome is None:
        path.write_text(f"# Trace — {case['id']} — {METHOD_LABEL[method]}\n\nChưa chạy: thiếu embedding (hết quota).\n",
                        encoding="utf-8")
        return
    grouping, cards, ev = outcome["grouping"], outcome["cards"], outcome["eval"]
    lines = [f"# Trace — {case['id']} — {METHOD_LABEL[method]}", "", f"Người viết: {case['who']}. "
             f"{len(entries)} bài, {len(notes)} ghi chú hợp lệ.", "", "## Chấm điểm", ""]
    for row in ev["expected"]:
        lines.append(f"- {row['id']} ({row['type']}): " + (
            f"tìm thấy đêm {row['night']} (hạn {row['deadline']}{'' if row['on_time'] else ', MUỘN'}), phủ {row['coverage']:.0%}"
            + (f", thiếu {row['missing']}" if row.get("missing") else "")
            + (f", LẪN bài ngày {row['intruders']}" if row["intruders"] else "")
            + (f", sắc thái {'đúng' if row['tone_ok'] else 'SAI'}" if "tone_ok" in row else "")
            if row["found"] else "KHÔNG tìm thấy"))
    lines.append(f"- thẻ ngoài đáp án: {[cards[i]['name'] for i in ev['false_cards']] or 'không'}")
    lines.append(f"- từ cấm: {ev['forbidden'] or 'không'}")
    for trap in ev["traps"]:
        lines.append(f"- bẫy trích ghi chú ({trap['why']}): {'đạt' if trap['ok'] else 'TRƯỢT ' + '; '.join(trap['hits'])}")
    lines += ["", "## Thẻ theo thời gian", ""]
    for i, card in enumerate(cards):
        stats = card.get("stats") or (
            f"{card['entries']} bài/14 ngày, trước đó {card['prior']} (kỳ vọng {card['expected']}), p={card['p']:.2g}"
            if card["type"] == "TRENDING" else
            f"{card['entries']} bài, người: {', '.join(card['people']) or '—'}, trải {card['span_days']} ngày")
        lines += [f"### #{i} đêm {card['night']} — [{card['type']}] {card['name']} (nhóm {card.get('group', '—')})",
                  f"- số liệu: {stats}",
                  f"- sắc thái: {card['mood']['tone']} (TB {card['mood']['avg_valence']}), {card['mood']['stances']}"]
        if "question" in card:
            lines.append(f"- câu hỏi: {card['question']}{'' if card['question_ok'] else ' (câu mẫu dự phòng)'}")
        for note in card["notes"][:8]:
            lines.append(f"  - {note['date']} [{note['kind']}] {note['subject']}: \"{note['quote'][:90]}\"")
        lines.append("")
    lines += ["## Các nhóm cuối kỳ (từ 2 ghi chú)", ""]
    members = collections.defaultdict(list)
    for note in notes:
        if note["id"] in grouping["assign"]:
            members[grouping["assign"][note["id"]]].append(note)
    noise = sum(note["id"] not in grouping["assign"] for note in notes)
    if noise:
        lines.append(f"_{noise}/{len(notes)} ghi chú bị coi là nhiễu (không thuộc vùng dày nào)._\n")
    for gid, items in sorted(members.items(), key=lambda kv: -len(kv[1])):
        if len(items) >= 2:
            shown = "; ".join(f"{short(n['date'])} {n['subject']}" for n in items[:14])
            lines.append(f"- {gid} **{grouping['names'][gid]}** ({len(items)}): {shown}{' …' if len(items) > 14 else ''}")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", nargs="*")
    parser.add_argument("--methods", nargs="*", default=list(METHODS))
    parser.add_argument("--no-phrase", action="store_true")
    parser.add_argument("--output", type=pathlib.Path, help="Optional report folder; default prints to console only")
    args = parser.parse_args()
    cases = load_cases(args.cases)

    prepared = {}
    for case in cases:
        entries = generate(case)
        raw = extract(case, entries)
        notes, dropped = valid_notes(entries, raw)
        DROPPED.update(dropped)
        DROPPED["giữ"] += len(notes)
        SECONDS.extend(r.get("seconds", 0) for r in raw)
        info = entry_info(case, entries)
        emotion.apply(entries, notes, info)  # PATTERN_LAB_EMOTION=phobert: điểm cảm xúc từ model phân loại
        has_vectors = True
        if NEEDS_VECTORS & set(args.methods):
            try:
                _vectors(notes)  # nạp embedding trước, tránh hai luồng gọi trùng
            except RuntimeError as error:
                has_vectors = False
                print(f"  ! {case['id']}: {error}")
        prepared[case["id"]] = (entries, raw, notes, info, has_vectors)
        print(f"{case['id']}: {len(entries)} bài, {len(notes)} ghi chú hợp lệ, loại {dropped}")

    jobs = [(c, m) for c in cases for m in args.methods]
    with ThreadPoolExecutor(4) as pool:
        outcomes = list(pool.map(lambda job: run_one(*job, prepared, not args.no_phrase), jobs))
    results = {(c["id"], m): o for (c, m), o in zip(jobs, outcomes)}

    out = args.output
    if out is not None:
        for method in args.methods:
            (out / "traces" / method).mkdir(parents=True, exist_ok=True)
            for case in cases:
                write_trace(out / "traces" / method / f"{case['id']}.md", case, method, prepared, results[(case["id"], method)])

    sums = {m: summarize(cases, results, m) for m in args.methods}
    head = "| Chỉ số | " + " | ".join(METHOD_LABEL[m] for m in args.methods) + " |"
    rule = "|---|" + "---|" * len(args.methods)
    s0 = sums[args.methods[0]]

    def row(title, fn):
        return f"| {title} | " + " | ".join(fn(sums[m], m) for m in args.methods) + " |"

    total_notes = sum(DROPPED.values())
    lines = ["# Báo cáo pattern-lab", "", f"Embedding: `{EMBEDDER}` (ngưỡng sự kiện {G.EVENT_THRESHOLD}, nét {G.TRAIT_THRESHOLD}).",
             f"Model tóm tắt (đọc bài → ghi chú): `{EXTRACTOR}`; giữ {DROPPED['giữ']}/{total_notes} ghi chú, "
             f"loại {dict((k, v) for k, v in DROPPED.items() if k != 'giữ')}; "
             f"TB {sum(SECONDS) / max(1, len(SECONDS)):.1f} giây/bài (lần đầu chạy, không tính cache).",
             f"Model gom nhóm: `{GROUPER}`; quyết định: {dict(G.STATS)}.",
             f"Điểm cảm xúc: `{emotion.MODE}` ({'PhoBERT 7 nhãn trên câu trích / câu trong bài' if emotion.MODE == 'phobert' else 'do model đọc bài cho'}).",
             "", f"Chạy lúc {dt.datetime.now():%Y-%m-%d %H:%M}. "
             f"{len(cases)} nhân vật, {s0['expected']} thẻ đáp án, {s0['controls']} nhân vật không được có thẻ.", "",
             "## Tổng hợp", "", head, rule,
             row("Thẻ đúng tìm được", lambda s, m: f"{s['found']}/{s['expected']}"),
             row("…kịp hạn", lambda s, m: f"{s['on_time']}/{s['expected']}"),
             row("Độ phủ dẫn chứng (TB thẻ tìm được)", lambda s, m: f"{s['coverage']:.0%}"),
             row("Bài lẫn vào nhóm sai (bẫy)", lambda s, m: str(s["intruders"])),
             row("Sắc thái / chiều cảm xúc đúng", lambda s, m: f"{s['tone_ok']}/{s['tone_total']}"),
             row("Nhân vật bỏ qua (thiếu embedding)", lambda s, m: str(s["skipped"])),
             row("Nhân vật đối chứng sạch", lambda s, m: f"{s['controls_clean']}/{s['controls']}"),
             row("Thẻ thừa (đối chứng / nhân vật khác)", lambda s, m: f"{s['false_control']} / {s['false_other']}"),
             row("Thẻ chứa từ cấm", lambda s, m: str(s["forbidden"])),
             row("Lượt LLM gom nhóm (đã gồm cache)", lambda s, m: str(sum(usage_of(f"group:{m}")[k] for k in ("calls", "cached")))),
             row("Token gom nhóm (vào/ra)", lambda s, m: "{prompt:,} / {completion:,}".format(
                 prompt=usage_of(f"group:{m}")["prompt"], completion=usage_of(f"group:{m}")["completion"])),
             row("Ghi chú cần embedding", lambda s, m: "0" if m == "llm" else str(sum(len(p[2]) for p in prepared.values()))),
             "", "## Từng nhân vật", "", "| Nhân vật | " + " | ".join(METHOD_LABEL[m] for m in args.methods) + " |", rule]
    for case in cases:
        lines.append(f"| {case['id']} | " + " | ".join(cell(case, results[(case["id"], m)]) for m in args.methods) + " |")

    by_type = collections.defaultdict(lambda: collections.Counter())  # (dạng, cách) → tìm được / tổng
    for case in cases:
        for m in args.methods:
            if results[(case["id"], m)] is None:
                continue
            for r in results[(case["id"], m)]["eval"]["expected"]:
                by_type[r["type"]][(m, "total")] += 1
                by_type[r["type"]][(m, "found")] += r["found"] and r["on_time"]
    lines += ["", "## Theo dạng pattern (tìm đúng và kịp hạn)", "",
              "| Dạng | " + " | ".join(METHOD_LABEL[m] for m in args.methods) + " |", rule]
    for kind, counts in sorted(by_type.items()):
        lines.append(f"| {kind} | " + " | ".join(
            f"{counts[(m, 'found')]}/{counts[(m, 'total')]}" if counts[(m, "total")] else "—" for m in args.methods) + " |")

    lines += ["", "## Bước trích ghi chú (chung cho mọi cách)", ""]
    for case in cases:
        first = next((results[(case["id"], m)] for m in args.methods if results[(case["id"], m)]), None)
        traps = first["eval"]["traps"] if first else []
        for trap in traps:
            lines.append(f"- {case['id']} — {trap['why']}: {'đạt' if trap['ok'] else 'TRƯỢT: ' + '; '.join(trap['hits'][:4])}")
    extract_usage = usage_of("extract")
    lines += [f"- tổng {sum(len(p[2]) for p in prepared.values())} ghi chú hợp lệ từ "
              f"{sum(len(p[0]) for p in prepared.values())} bài; token trích (vào/ra): "
              f"{extract_usage['prompt']:,} / {extract_usage['completion']:,}", "",
              "Trace chi tiết: `traces/<cách>/<nhân vật>.md`." if out is not None else "Chưa xuất file trace; dùng --output khi cần lưu."]
    if out is not None:
        (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
        (out / "results.json").write_text(json.dumps(
            {f"{k[0]}/{k[1]}": {"cards": [{x: c[x] for x in c if x != "notes"} for c in v["cards"]], "eval": v["eval"]}
             for k, v in results.items() if v}, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
        print(f"\nBáo cáo: {out / 'report.md'}")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
