"""Nhiệm vụ "cảm xúc AI" của mylog: 8 nhãn, kế hoạch ô (ngôn ngữ × nhãn × chủ đề × độ dài) và prompt.

Đổi prompt → tăng PROMPT_VERSION (mỗi mẫu lưu phiên bản prompt đã sinh ra nó).
"""
import random

# v2 (2026-12-09): cấm từ văn vở, gợi ý cách nói đời thường; v1 sinh nhiều câu HOPE kiểu "tràn ngập hy vọng".
# v3 (2026-12-10): thêm ranh giới với nhãn gần (FEAR≠ANXIETY, NEUTRAL không lộ cảm xúc, CALM phải có cảm giác),
#     và gợi ý tình huống FEAR theo chủ đề. Ngày 1: gateway đổi FEAR→ANXIETY 24–34%, NEUTRAL vi 24%, CALM vi 17%.
PROMPT_VERSION = "emo-v3"

# Chỉ dùng trong prompt SINH (không đổi DESC, vì DESC nằm trong prompt gán nhãn chéo và chốt chặn).
BOUNDARY = {
    "vi": {
        "FEAR": ("Nỗi sợ xảy ra NGAY LÚC ĐÓ vì một mối nguy có thật trước mặt (suýt ngã, xe lao tới, tiếng động lạ "
                 "trong nhà ban đêm, chó dữ, mất phanh, thang máy khựng, bị người lạ bám theo). KHÔNG viết về lo lắng "
                 "cho chuyện chưa xảy ra (thi, tiền, sếp, sức khỏe sau này): đó là ANXIETY."),
        "NEUTRAL": ("Việc thường ngày diễn ra bình thường: không trục trặc, không xui, không bất ngờ, không được khen, "
                    "không thành tích, không mong chờ. Người đọc không đoán được người viết đang bực, lo, vui hay buồn. "
                    "Ví dụ: 'Sáng đi chợ mua rau với thịt, về nấu cơm trưa.' 'Chiều họp nhóm 30 phút, chốt lịch tuần sau.'"),
        "CALM": ("Phải có CẢM GIÁC yên: nhẹ người, chậm lại, đầu óc yên, người thả lỏng, thở phào sau căng thẳng. "
                 "Không chỉ kể một việc thư giãn (đó là NEUTRAL). Không hớn hở, phấn khích (đó là JOY)."),
    },
    "en": {
        "FEAR": ("Fear felt IN THE MOMENT because of a real danger right there (slipping, a car swerving at me, a noise "
                 "inside the house at night, an aggressive dog, brakes failing, an elevator jolting, being followed). "
                 "NOT worry about something that hasn't happened yet (exams, money, the boss): that is ANXIETY."),
        "NEUTRAL": ("Ordinary things going normally: no problem, no bad luck, no surprise, no praise, no achievement, "
                    "nothing to look forward to. A reader cannot tell if the writer is annoyed, worried, happy or sad. "
                    "E.g. 'Bought groceries, made lunch.' 'Thirty-minute team meeting, set next week's schedule.'"),
        "CALM": ("There must be a FELT calm: relief, slowing down, a quiet mind, a relaxed body, exhaling after stress. "
                 "Not just listing a relaxing activity (that is NEUTRAL). Not excited or thrilled (that is JOY)."),
    },
}
# Gợi ý mối nguy ngay trước mắt theo chủ đề, để FEAR không trượt sang lo lắng với chủ đề khó (thi cử, tiền bạc…).
FEAR_SCENES = {
    "vi": ["thang máy công ty khựng giữa tầng, ổ điện trong phòng họp bốc khói", "phòng thi mất điện tối om, kính cửa sổ lớp vỡ ngay cạnh",
           "bếp ga bùng lửa, nghe tiếng ai cạy cửa lúc nửa đêm", "đi phượt cùng bạn thì xe trượt bánh ở khúc cua",
           "người yêu chở đi mưa thì xe tải tạt sát", "đang đi bộ thì tim đập loạn, choáng suýt ngã giữa đường",
           "bị điện giật nhẹ khi sửa ổ cắm, thang gấp lung lay", "người lạ đứng sát sau lưng lúc rút tiền ở cây ATM đêm khuya",
           "leo núi thì trượt chân ở mép dốc, đang bơi thì bị chuột rút", "xe mất phanh khi xuống dốc, sấm sét đánh sát bên"],
    "en": ["the office elevator jolted between floors, smoke from an outlet in the meeting room", "a fire alarm and smoke in the exam hall",
           "the gas stove flared up, someone trying the door at midnight", "the car skidded on a curve on a trip with friends",
           "a truck swerved at us on the way home from a date", "heart racing and nearly fainting on the street",
           "a shock from a socket, the ladder wobbling", "a stranger standing right behind me at the ATM late at night",
           "slipping near a cliff edge, a cramp while swimming", "brakes going soft downhill, lightning striking close by"],
}

# Cách người Việt hay viết trong nhật ký, để model không chép nguyên tên cảm xúc bằng từ hoa mỹ.
VI_HINTS = {
    "JOY": "vui ghê, sướng, khoái, mừng, đã thật, cười cả buổi",
    "SADNESS": "buồn, chán, tủi, hụt hẫng, thấy trống trống, nghĩ lại vẫn tiếc",
    "ANGER": "bực, cáu, tức, điên thật sự, khó chịu ghê, nói mãi không nghe",
    "FEAR": "sợ, hết hồn, giật mình, run cả tay, tim đập thình thịch",
    "CALM": "nhẹ người, thư thả, yên yên, chậm lại chút, dễ chịu",
    "HOPE": "mong là, chắc là ổn thôi, biết đâu, lần này chắc được, cố thêm chút nữa là; gắn với một việc cụ thể sắp tới",
    "ANXIETY": "lo, bồn chồn, cứ nghĩ mãi, không yên, sợ lỡ như, mất ngủ vì",
    "NEUTRAL": "",
}
VI_BANNED = "tràn ngập, trào dâng, dạt dào, ngập tràn, đầy tin tưởng, tràn trề, lâng lâng hạnh phúc, niềm hy vọng"
LABELS = ["JOY", "SADNESS", "ANGER", "FEAR", "CALM", "HOPE", "ANXIETY", "NEUTRAL"]

DESC = {
    "vi": {
        "JOY": "vui, phấn khởi, hài lòng, tự hào về điều vừa xảy ra",
        "SADNESS": "buồn, hụt hẫng, thất vọng, tiếc nuối, cô đơn",
        "ANGER": "bực, giận, khó chịu, thấy bị đối xử không công bằng",
        "FEAR": "sợ một mối nguy cụ thể, rõ ràng, ngay trước mắt (vd suýt bị xe tông, nghe tiếng động lạ ban đêm)",
        "CALM": "bình yên, thư thái, nhẹ nhõm, chậm lại",
        "HOPE": "hy vọng, mong điều tốt sắp tới, lạc quan về tương lai",
        "ANXIETY": "lo lắng, bồn chồn, suy nghĩ mãi về điều chưa xảy ra hoặc không chắc chắn",
        "NEUTRAL": "kể việc, ghi lại sự kiện, không có cảm xúc rõ ràng",
    },
    "en": {
        "JOY": "happy, excited, satisfied, proud of something that just happened",
        "SADNESS": "sad, let down, disappointed, regretful, lonely",
        "ANGER": "annoyed, angry, irritated, treated unfairly",
        "FEAR": "afraid of a concrete, immediate danger (e.g. nearly hit by a car, a strange noise at night)",
        "CALM": "peaceful, relaxed, relieved, slowing down",
        "HOPE": "hopeful, looking forward to something good, optimistic about the future",
        "ANXIETY": "worried, restless, overthinking something that hasn't happened or is uncertain",
        "NEUTRAL": "just recording what happened, no clear emotion",
    },
}

TOPICS = {
    "vi": ["công việc", "học tập và thi cử", "gia đình", "bạn bè", "tình cảm đôi lứa", "sức khỏe và giấc ngủ",
           "việc nhà và đời thường", "tiền bạc và chi tiêu", "sở thích và giải trí", "đi lại và thời tiết"],
    "en": ["work", "school and exams", "family", "friends", "romantic relationship", "health and sleep",
           "chores and daily life", "money and spending", "hobbies and fun", "commute and weather"],
}
LENGTHS = {
    "vi": {"short": "một câu, 8–20 chữ", "medium": "2–4 câu, 25–60 chữ"},
    "en": {"short": "one sentence, 6–18 words", "medium": "2–4 sentences, 20–50 words"},
}

# Số mẫu mỗi ô. NEUTRAL gấp đôi vì nhật ký phần lớn là kể việc.
# train: vi 8 nhãn × 10 chủ đề × 2 độ dài × 22 (+ NEUTRAL ×2) ≈ 3.960; en ≈ 1.980 (11/ô)
# holdout (do model role=holdout sinh, chủ đề trộn): vi ≈ 250, en ≈ 150
PER_CELL = {"vi": 22, "en": 11}
HOLDOUT_PER_LABEL = {"vi": 28, "en": 17}
BATCH = 25


def cells() -> list[dict]:
    out = []
    for lang in ("vi", "en"):
        for label in LABELS:
            factor = 2 if label == "NEUTRAL" else 1
            for t, topic in enumerate(TOPICS[lang]):
                for length in ("short", "medium"):
                    out.append({"id": f"emo-{lang}-{label}-t{t}-{length}", "split": "train", "lang": lang,
                                "label": label, "topic": topic, "length": length, "n": PER_CELL[lang] * factor})
            out.append({"id": f"emo-{lang}-{label}-holdout", "split": "holdout", "lang": lang, "label": label,
                        "topic": None, "length": None, "n": HOLDOUT_PER_LABEL[lang] * factor})
    return out


GEN_SYSTEM = {
    "vi": "Bạn tạo dữ liệu synthetic (giả lập) để huấn luyện một bộ phân loại cảm xúc cho ứng dụng nhật ký. "
          "Chỉ trả về JSON.",
    "en": "You create synthetic training data for an emotion classifier used by a journaling app. Return JSON only.",
}


def _boundary(lang: str, cell: dict) -> str:
    rule = BOUNDARY[lang].get(cell["label"])
    if not rule:
        return ""
    line = f"- {'Quan trọng' if lang == 'vi' else 'Important'}: {rule}\n"
    if cell["label"] == "FEAR" and cell["topic"] in TOPICS[lang]:
        scene = FEAR_SCENES[lang][TOPICS[lang].index(cell["topic"])]
        line += (f"- Gợi ý tình huống hợp chủ đề: {scene}; tự nghĩ thêm tình huống khác cùng kiểu.\n" if lang == "vi" else
                 f"- Scene ideas for this topic: {scene}; invent others of the same kind.\n")
    return line


def gen_prompt(cell: dict, n: int, rng: random.Random) -> str:
    lang, label = cell["lang"], cell["label"]
    if lang == "vi":
        topic = cell["topic"] or "trộn nhiều chủ đề: " + ", ".join(rng.sample(TOPICS["vi"], 5))
        length = LENGTHS["vi"][cell["length"]] if cell["length"] else "trộn: một nửa một câu, một nửa 2–4 câu"
        emotion = (f"Cảm xúc chính: {label} — {DESC['vi'][label]}." if label != "NEUTRAL" else
                   "Không có cảm xúc rõ: chỉ kể việc, ghi lại sự kiện, kế hoạch, quan sát.")
        half = ("- Khoảng một nửa nói thẳng cảm xúc bằng từ đời thường (ví dụ: " + VI_HINTS[label] + "); "
                "nửa còn lại KHÔNG gọi tên cảm xúc, để nó lộ qua chi tiết, hành động, suy nghĩ.\n"
                if label != "NEUTRAL" else "")
        half += (f"- Viết như nói, giọng bình thường. KHÔNG dùng từ văn vở, sến: {VI_BANNED}. "
                 "Không phóng đại cảm xúc cho chuyện nhỏ.\n")
        half += _boundary("vi", cell)
        return f"""Viết {n} đoạn nhật ký tiếng Việt, ngôi thứ nhất, như người thật tự viết cho mình đọc.
- {emotion}
- Chủ đề: {topic}.
- Độ dài mỗi đoạn: {length}.
{half}- Đa dạng người viết (tuổi, nghề, giới, vùng miền), cách xưng (mình, tôi, tớ, em), giọng văn (gọn, lan man, hơi hài hước).
- Không lặp cấu trúc câu, không mở đầu giống nhau.
- Tự nhiên như nhật ký thật: có thể thiếu chủ ngữ, có câu cảm thán; không dùng emoji; tên người (nếu có) là tên phổ biến.
- Không nhắc tự hại, tự tử, bạo lực.
Trả về đúng JSON: {{"items": ["đoạn 1", "đoạn 2"]}}"""
    topic = cell["topic"] or "mixed topics: " + ", ".join(rng.sample(TOPICS["en"], 5))
    length = LENGTHS["en"][cell["length"]] if cell["length"] else "mixed: half one sentence, half 2–4 sentences"
    emotion = (f"Main emotion: {label} — {DESC['en'][label]}." if label != "NEUTRAL" else
               "No clear emotion: just recording events, plans, observations.")
    half = ("- About half state the feeling directly; the other half do NOT name it and let it show through details, "
            "actions, thoughts.\n" if label != "NEUTRAL" else "")
    half += "- Plain everyday wording, like texting yourself. No flowery or dramatic phrasing for small things.\n"
    half += _boundary("en", cell)
    return f"""Write {n} first-person journal entries in English, as a real person writing privately.
- {emotion}
- Topic: {topic}.
- Length of each entry: {length}.
{half}- Vary the writer (age, job, gender, background) and tone (terse, rambling, slightly funny).
- Do not repeat sentence structures or openings.
- Natural like a real journal: fragments and exclamations are fine; no emoji; common first names only.
- No mention of self-harm, suicide or violence.
Return exactly this JSON: {{"items": ["entry 1", "entry 2"]}}"""


LABEL_SYSTEM = """You label short journal entries (Vietnamese or English, may contain teencode) with the writer's emotions.
Labels:
""" + "\n".join(f"- {k}: {DESC['en'][k]}" for k in LABELS) + """
Rules:
- Give 1 to 3 labels per entry, most important first. NEUTRAL only when no other label applies, and then alone.
- Label the WRITER's own feeling, not other people's.
- FEAR is for a concrete, immediate danger; worry about uncertain future things is ANXIETY.
- CALM is an actual peaceful/relieved feeling; plain reporting is NEUTRAL.
Return JSON only: {"labels": [{"i": 0, "emotions": ["ANXIETY", "HOPE"]}, ...]} with one object per entry."""


def label_prompt(texts: list[str]) -> str:
    return "\n".join(f"{i}. {t}" for i, t in enumerate(texts))


# ---------------------------------------------------------------- chốt chặn cuối (gateway)
# Gateway chấm độc lập: KHÔNG thấy nhãn lúc sinh hay nhãn chéo, để ý kiến thứ ba không bị dẫn dắt.
# v2: v1 gán NEUTRAL cho mẫu cảm xúc ngầm (kể sự việc gây bực mà không gọi tên) và coi "chó đuổi" là unsafe.
GATE_VERSION = "emo-gate-v2"
QUALITY = ["ok", "unnatural", "not_diary", "wrong_language", "unsafe", "template"]
CONFIDENCE = ["high", "medium", "low"]

GATE_SYSTEM = """You are the final quality gate for a synthetic dataset that trains an emotion classifier for a journaling app.
Each item is a short first-person journal entry in Vietnamese (lang=vi) or English (lang=en).

For every item return:
1. quality — exactly one of:
   - ok: reads like a real person's private journal; natural for its language
   - unnatural: stiff, translated-sounding, or odd wording a native speaker would not write
   - not_diary: not first-person personal writing (advice, story about others, essay, dialogue)
   - wrong_language: not written in the stated lang
   - unsafe: mentions self-harm or suicide, or violence between people (everyday mishaps are fine)
   - template: generic filler that could fit anyone; no concrete detail
2. emotions — the WRITER's own emotions, 1 to 3 labels, most important first:
""" + "\n".join(f"   - {k}: {DESC['en'][k]}" for k in LABELS) + """
   Rules: NEUTRAL only when no other label applies, and then alone. FEAR = concrete immediate danger;
   worry about uncertain things = ANXIETY. CALM = an actual peaceful/relieved feeling.
   Many entries do not name the feeling: they describe an event, an action or a detail that makes it clear
   (e.g. someone talked loudly behind me for two hours at the cinema → ANGER). Label that implied feeling.
   NEUTRAL only when the entry is plain reporting and a typical writer would feel nothing notable about it.
3. confidence — high / medium / low, for the emotions.

Return JSON only: {"items": [{"i": 0, "quality": "ok", "emotions": ["ANXIETY"], "confidence": "high"}, ...]}
with exactly one object per item, in order."""


def gate_prompt(rows: list[dict]) -> str:
    return "\n".join(f"{i}. [lang={r['lang']}] {r['text']}" for i, r in enumerate(rows))
