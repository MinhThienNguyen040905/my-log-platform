"""Bước 0: sinh nhật ký synthetic theo kế hoạch trong file case (pattern cài sẵn + chuyện vặt ngẫu nhiên)."""
import datetime as dt
import json
import random
from concurrent.futures import ThreadPoolExecutor

from .cases import DAYS, START
from .llm import DATA, chat_json

SYSTEM = ("Bạn viết nhật ký tiếng Việt GIẢ LẬP (synthetic) để kiểm thử phần mềm. Viết ngôi thứ nhất theo đúng giọng văn được "
          "mô tả, mỗi bài khoảng 100-170 chữ (trừ khi giọng văn nói khác). Mỗi bài phải chứa đủ các sự kiện được giao, diễn đạt "
          "bằng lời của người viết, không chép nguyên văn yêu cầu, không nhắc chữ 'synthetic'. Không thêm chủ đề nhạy cảm ngoài "
          'những gì được giao. Trả về JSON {"entries":[{"date":"YYYY-MM-DD","title":"...","text":"..."}]}.')


def plan(case: dict) -> list[dict]:
    rng = random.Random(case["seed"])
    routine = case.get("routine")
    plans = []
    for offset in range(DAYS):
        date = (START + dt.timedelta(days=offset)).isoformat()
        facts = []
        if case["planted"].get(date):
            facts.append(case["planted"][date])
        if routine and offset % routine["every_days"] == 0:
            facts.append(routine["fact"])
        for rule in case.get("recurring") or []:  # chuyện lặp lại theo chu kỳ hoặc theo thứ trong tuần
            day = START + dt.timedelta(days=offset)
            if rule.get("start") and date < rule["start"] or rule.get("end") and date > rule["end"]:
                continue
            first = dt.date.fromisoformat(rule["start"]) if rule.get("start") else START
            if ("weekday" in rule and day.weekday() == rule["weekday"]) or \
                    ("every_days" in rule and (day - first).days % rule["every_days"] == 0):
                facts.append(rule["fact"])
        if not facts and rng.random() > case["write_rate"]:
            continue
        facts += rng.sample(case["fillers"], k=1 if facts else 2)
        if case["people"] and rng.random() < 0.25:
            name, trait = rng.choice(case["people"])
            facts.append(f"gặp {name}, người {trait}")
        plans.append({"date": date, "facts": facts})
    return plans


def generate(case: dict) -> list[dict]:
    path = DATA / "entries" / f"{case['id']}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    path.parent.mkdir(exist_ok=True)
    plans = plan(case)
    batches = [plans[i:i + 5] for i in range(0, len(plans), 5)]

    def write(batch):
        user = (f"Người viết: {case['who']}.\nGiọng văn: {case['style']}.\nViết các bài sau:\n"
                + "\n".join(f"- {p['date']}: " + "; ".join(p["facts"]) for p in batch))
        by_date = {e["date"]: e for e in chat_json(SYSTEM, user, "generate")["entries"]}
        return [{**by_date[p["date"]], "facts": p["facts"]} for p in batch if p["date"] in by_date]

    with ThreadPoolExecutor(4) as pool:
        entries = [e for batch in pool.map(write, batches) for e in batch]
    for index, entry in enumerate(entries):
        entry["id"] = f"{case['id']}-{index:03d}"
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=1), encoding="utf-8")
    return entries
