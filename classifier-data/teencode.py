"""Biến câu chuẩn thành teencode / văn nhắn tin, giữ nguyên nghĩa (nên giữ nhãn của câu gốc).

  python teencode.py "Hôm nay mình không được vui lắm, chắc tại mệt quá."   # thử
Mỗi phép biến đổi áp dụng ngẫu nhiên theo xác suất, để có nhiều mức "teen" khác nhau.
"""
import random
import re
import sys
import unicodedata

VI_WORDS = [
    (r"\bkhông\b", ["k", "ko", "hông", "hok", "khum"]), (r"\bđược\b", ["đc", "dc", "đk"]),
    (r"\bmình\b", ["mk", "mìn"]), (r"\bbiết\b", ["bít", "bik"]), (r"\bgì\b", ["j", "zì"]),
    (r"\bvậy\b", ["v", "zậy", "z"]), (r"\brồi\b", ["r", "ròi"]), (r"\bvới\b", ["vs", "zới"]),
    (r"\bthôi\b", ["thui"]), (r"\bquá\b", ["qá", "wá"]), (r"\bnhiều\b", ["nhìu"]), (r"\byêu\b", ["iu"]),
    (r"\bchồng\b", ["ck"]), (r"\bvợ\b", ["vk"]), (r"\bbạn\b", ["bn", "bạn"]), (r"\bnhư\b", ["nhu", "nv"]),
    (r"\bngười\b", ["ng"]), (r"\btrước\b", ["trc"]), (r"\bcũng\b", ["cx", "cũng"]), (r"\bmuốn\b", ["mún"]),
    (r"\bđi\b", ["đi", "di"]), (r"\bthấy\b", ["thấy", "thấyy"]), (r"\bluôn\b", ["luôn", "lun"]),
    (r"\bchưa\b", ["chx", "chưa"]), (r"\bnữa\b", ["nữa", "nx"]), (r"\bhọc\b", ["hok", "học"]),
]
EN_WORDS = [
    (r"\byou\b", ["u"]), (r"\bare\b", ["r"]), (r"\bbecause\b", ["bc", "cuz", "bcuz"]), (r"\bto be honest\b", ["tbh"]),
    (r"\bi don't know\b", ["idk"]), (r"\bright now\b", ["rn"]), (r"\bpeople\b", ["ppl"]), (r"\bplease\b", ["pls"]),
    (r"\bthough\b", ["tho"]), (r"\bgoing to\b", ["gonna"]), (r"\bwant to\b", ["wanna"]), (r"\breally\b", ["rly", "realy"]),
    (r"\bwith\b", ["w/"]), (r"\btonight\b", ["tn", "2nite"]), (r"\bthanks\b", ["thx"]), (r"\bokay\b", ["ok", "k"]),
]


def strip_accents(text: str) -> str:
    text = text.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")


def _swap(text: str, table, p: float, rng: random.Random) -> str:
    for pattern, choices in table:
        text = re.sub(pattern, lambda m: rng.choice(choices) if rng.random() < p else m.group(0), text, flags=re.I)
    return text


def _stretch(text: str, rng: random.Random) -> str:
    """Kéo dài nguyên âm cuối một vài từ: "mệt quá" → "mệt quáaa"."""
    words = text.split()
    for i in rng.sample(range(len(words)), k=min(2, len(words))):
        if rng.random() < 0.4 and words[i][-1:].isalpha():
            words[i] += words[i][-1] * rng.randint(1, 3)
    return " ".join(words)


def vi(text: str, rng: random.Random) -> str:
    out = _swap(text, VI_WORDS, p=rng.uniform(0.4, 0.9), rng=rng)
    if rng.random() < 0.35:
        out = strip_accents(out)  # gõ không dấu
    if rng.random() < 0.6:
        out = out.lower()
    if rng.random() < 0.5:
        out = re.sub(r"[.,](?=\s|$)", "", out)  # bỏ dấu câu
    if rng.random() < 0.3:
        out = _stretch(out, rng)
    return out.strip()


def en(text: str, rng: random.Random) -> str:
    out = _swap(text, EN_WORDS, p=rng.uniform(0.5, 1.0), rng=rng)
    if rng.random() < 0.7:
        out = out.lower()
    if rng.random() < 0.5:
        out = out.replace("'", "")
    if rng.random() < 0.5:
        out = re.sub(r"[.,](?=\s|$)", "", out)
    if rng.random() < 0.3:
        out = _stretch(out, rng)
    return out.strip()


def convert(text: str, lang: str, rng: random.Random) -> str:
    return vi(text, rng) if lang == "vi" else en(text, rng)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    rng = random.Random(1)
    for sample in sys.argv[1:] or ["Hôm nay mình không được vui lắm, chắc tại mệt quá.",
                                   "I really don't know why I'm so tired right now, to be honest."]:
        lang = "vi" if re.search(r"[ăâđêôơư]", sample, re.I) else "en"
        for _ in range(3):
            print(convert(sample, lang, rng))
