"""Service nội bộ nhận diện cảm xúc trong bài nhật ký (spec/05-ai-analysis.md, ADR-0012).

Đặt sau TLS, không mở ra internet. Không log văn bản, kết quả hay access log.

Biến môi trường:
  MYLOG_EMOTION_MODEL_DIR          thư mục model (model_meta.json, model.int8.onnx, tokenizer.json); mount chỉ đọc
  MYLOG_EMOTION_CLASSIFIER_TOKEN   token bearer, lấy từ secret manager
  MYLOG_EMOTION_MODEL_THREADS      số luồng CPU cho ONNX Runtime (mặc định 4)
  MYLOG_EMOTION_ALLOW_UNAPPROVED   "true" chỉ ở local với dữ liệu synthetic: cho nạp model chưa duyệt
"""

import hashlib
import hmac
import json
import os
import re
from pathlib import Path

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from tokenizers import Tokenizer

NEUTRAL = "NEUTRAL"
MAX_EMOTIONS = 5
MAX_CHUNKS = 64

MODEL_DIR = Path(os.environ["MYLOG_EMOTION_MODEL_DIR"])
TOKEN = os.environ.get("MYLOG_EMOTION_CLASSIFIER_TOKEN", "")
if not TOKEN:
    raise RuntimeError("Missing classifier token")
META = json.loads((MODEL_DIR / "model_meta.json").read_text(encoding="utf-8"))
ARTIFACT = MODEL_DIR / META["model_file"]
if hashlib.sha256(ARTIFACT.read_bytes()).hexdigest() != META["artifact_sha256"]:
    raise RuntimeError("Model artifact checksum mismatch")
if META.get("approved") is not True and os.environ.get("MYLOG_EMOTION_ALLOW_UNAPPROVED") != "true":
    raise RuntimeError("Model has not been approved for inference")
if not re.fullmatch(r"[A-Za-z0-9._:-]{1,80}", META["version"]):
    raise RuntimeError("Invalid model version")

LABELS: list[str] = META["labels"]
THRESHOLDS = np.array([float(META["thresholds"][label]) for label in LABELS])
MAX_LEN = int(META["max_length"])

TOKENIZER = Tokenizer.from_file(str(MODEL_DIR / "tokenizer.json"))
TOKENIZER.no_padding()
TOKENIZER.no_truncation()
PAD_ID = TOKENIZER.token_to_id("<pad>")

_options = ort.SessionOptions()
_options.intra_op_num_threads = int(os.environ.get("MYLOG_EMOTION_MODEL_THREADS", "4"))
SESSION = ort.InferenceSession(str(ARTIFACT), _options, providers=["CPUExecutionProvider"])

_SENTENCE_END = re.compile(r"(?<=[.!?…])\s+|\n+")


def _length(text: str) -> int:
    """Số token kể cả <s> và </s>."""
    return len(TOKENIZER.encode(text).ids)


def chunk(text: str) -> list[str]:
    """Ghép các câu liền nhau thành đoạn ≤ MAX_LEN token; câu quá dài được cắt theo từ."""
    pieces: list[str] = []
    for sentence in (s.strip() for s in _SENTENCE_END.split(text)):
        if not sentence:
            continue
        if _length(sentence) <= MAX_LEN:
            pieces.append(sentence)
            continue
        words, current = sentence.split(), []
        for word in words:
            if current and _length(" ".join(current + [word])) > MAX_LEN:
                pieces.append(" ".join(current))
                current = []
            current.append(word)
        if current:
            pieces.append(" ".join(current))

    chunks: list[str] = []
    for piece in pieces:
        if chunks and _length(chunks[-1] + " " + piece) <= MAX_LEN:
            chunks[-1] = chunks[-1] + " " + piece
        else:
            chunks.append(piece)
    return chunks[:MAX_CHUNKS]


def probabilities(chunks: list[str]) -> np.ndarray:
    # Chỉ một "từ" dài hơn MAX_LEN token (chuỗi vô nghĩa) mới cần cắt ở đây.
    encoded = [TOKENIZER.encode(c).ids[:MAX_LEN] for c in chunks]
    width = max(len(e) for e in encoded)
    ids = np.full((len(chunks), width), PAD_ID, dtype=np.int64)
    mask = np.zeros((len(chunks), width), dtype=np.int64)
    for i, e in enumerate(encoded):
        ids[i, :len(e)] = e
        mask[i, :len(e)] = 1
    logits = SESSION.run(["logits"], {"input_ids": ids, "attention_mask": mask})[0]
    return 1 / (1 + np.exp(-logits))


def classify_text(text: str) -> list[tuple[str, float]]:
    """Nhãn được chọn nếu vượt ngưỡng ở ít nhất một đoạn; điểm = xác suất cao nhất; bỏ NEUTRAL; tối đa 5."""
    chunks = chunk(text)
    if not chunks:
        return []
    probs = probabilities(chunks)
    best = probs.max(axis=0)
    selected = [(LABELS[j], float(best[j])) for j in range(len(LABELS))
                if LABELS[j] != NEUTRAL and (probs[:, j] >= THRESHOLDS[j]).any()]
    selected.sort(key=lambda item: item[1], reverse=True)
    return [(code, round(min(max(score, 0.0), 1.0), 5)) for code, score in selected[:MAX_EMOTIONS]]


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, _error: RequestValidationError):
    return JSONResponse(status_code=422, content={"detail": "Invalid classification request"})


class ClassificationRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20_000)


class Emotion(BaseModel):
    code: str
    score: float


class ClassificationResponse(BaseModel):
    emotions: list[Emotion]
    version: str


@app.post("/classify", response_model=ClassificationResponse)
def classify(request: ClassificationRequest, authorization: str | None = Header(default=None)):
    if authorization is None or not hmac.compare_digest(authorization, "Bearer " + TOKEN):
        raise HTTPException(status_code=401, detail="Unauthorized")
    emotions = [Emotion(code=code, score=score) for code, score in classify_text(request.text)]
    return ClassificationResponse(emotions=emotions, version=META["version"])
