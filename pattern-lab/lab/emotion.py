"""Chấm cảm xúc bằng model phân loại PhoBERT (7 nhãn) thay cho điểm cảm xúc do LLM tự cho.

Bật bằng PATTERN_LAB_EMOTION=phobert. Model đặt ở data/emotion/emotion-model/emotion_model (gitignore, không commit).
- Ghi chú: chấm trên câu trích nguyên văn (quote).
- Cả bài: trung bình điểm các câu trong bài.
Điểm = P(Vui) − P(Buồn + Sợ + Giận + Ghê); "Khác" và "Ngạc nhiên" coi là trung tính → nằm trong [-1, 1].
Kết quả cache theo câu trong data/emotion_cache.json. Chỉ dùng với dữ liệu synthetic của lab.
"""
import json
import os
import re
import threading

from .llm import DATA

MODE = os.environ.get("PATTERN_LAB_EMOTION", "llm")  # "llm" (mặc định: điểm do model đọc bài cho) | "phobert"
MODEL_DIR = DATA / "emotion" / "emotion-model" / "emotion_model"
NEGATIVE = ("Sadness", "Fear", "Anger", "Disgust")
_CACHE_PATH = DATA / "emotion_cache.json"
_cache: dict[str, dict] = json.loads(_CACHE_PATH.read_text(encoding="utf-8")) if _CACHE_PATH.exists() else {}
_lock = threading.Lock()
_model = None


def _load():
    global _model
    if _model is None:
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        from underthesea import word_tokenize
        tokenizer = AutoTokenizer.from_pretrained(MODEL_DIR)
        model = AutoModelForSequenceClassification.from_pretrained(MODEL_DIR).eval()
        labels = json.loads((MODEL_DIR / "labels.json").read_text(encoding="utf-8"))
        _model = (torch, tokenizer, model, labels, word_tokenize)
    return _model


def probs(text: str) -> dict:
    """Xác suất 7 nhãn cho một câu (có tách từ như lúc train)."""
    with _lock:
        if text in _cache:
            return _cache[text]
        torch, tokenizer, model, labels, word_tokenize = _load()
        encoded = tokenizer(word_tokenize(text, format="text"), return_tensors="pt", truncation=True, max_length=256)
        with torch.no_grad():
            values = torch.softmax(model(**encoded).logits[0], dim=-1).tolist()
        _cache[text] = {label: round(v, 4) for label, v in zip(labels, values)}
        return _cache[text]


def valence(text: str) -> float:
    p = probs(text)
    return round(p.get("Enjoyment", 0) - sum(p.get(k, 0) for k in NEGATIVE), 3)


def sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?…])\s+|\n+", text) if len(s.strip()) >= 4]


def entry_valence(text: str) -> float:
    values = [valence(s) for s in sentences(text)] or [0.0]
    return round(sum(values) / len(values), 3)


def save():
    with _lock:
        _CACHE_PATH.write_text(json.dumps(_cache, ensure_ascii=False), encoding="utf-8")


def apply(entries: list[dict], notes: list[dict], info: dict[str, dict]) -> None:
    """Ghi đè điểm cảm xúc của ghi chú và của bài bằng điểm PhoBERT (chỉ khi MODE == "phobert")."""
    if MODE != "phobert":
        return
    for note in notes:
        note["valence"] = valence(str(note.get("quote") or ""))
    text = {e["id"]: e["text"] for e in entries}
    for entry_id, row in info.items():
        if entry_id in text:
            row["valence"] = entry_valence(text[entry_id])
    save()
