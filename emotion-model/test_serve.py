"""Test service cảm xúc với model thật, chỉ dùng câu synthetic.

Chạy (cần model đã xuất ở runs/xlmr-v2/onnx):
  .venv-train/Scripts/python -m pytest test_serve.py -q
Đặt MYLOG_EMOTION_MODEL_DIR để dùng thư mục model khác.
"""

import os
from pathlib import Path

import pytest

MODEL_DIR = Path(os.environ.get("MYLOG_EMOTION_MODEL_DIR", Path(__file__).parent / "runs" / "xlmr-v2" / "onnx"))
if not (MODEL_DIR / "model_meta.json").exists():
    pytest.skip(f"chưa có model ở {MODEL_DIR}", allow_module_level=True)

os.environ["MYLOG_EMOTION_MODEL_DIR"] = str(MODEL_DIR)
os.environ["MYLOG_EMOTION_CLASSIFIER_TOKEN"] = "test-token"
os.environ["MYLOG_EMOTION_ALLOW_UNAPPROVED"] = "true"

from fastapi.testclient import TestClient  # noqa: E402

import serve  # noqa: E402

client = TestClient(serve.app)
AUTH = {"Authorization": "Bearer test-token"}
CODES = {"JOY", "SADNESS", "ANGER", "FEAR", "CALM", "HOPE", "ANXIETY"}


def post(text, headers=AUTH):
    return client.post("/classify", json={"text": text}, headers=headers)


def test_wrong_or_missing_token_is_rejected():
    assert post("Hôm nay vui ghê.", {"Authorization": "Bearer sai"}).status_code == 401
    assert post("Hôm nay vui ghê.", {}).status_code == 401


def test_invalid_request_is_422_without_echo():
    response = client.post("/classify", json={"text": ""}, headers=AUTH)
    assert response.status_code == 422
    assert response.json() == {"detail": "Invalid classification request"}
    assert client.post("/classify", json={"text": "a" * 20_001}, headers=AUTH).status_code == 422


def test_contract_shape_and_codes():
    body = post("Được sếp khen trước cả phòng, về nhà mà cứ cười mãi, tự hào ghê.").json()
    assert body["version"] == serve.META["version"]
    codes = [e["code"] for e in body["emotions"]]
    assert "JOY" in codes
    assert len(codes) == len(set(codes)) <= 5
    assert set(codes) <= CODES
    assert all(0 <= e["score"] <= 1 for e in body["emotions"])
    scores = [e["score"] for e in body["emotions"]]
    assert scores == sorted(scores, reverse=True)


def test_neutral_is_never_returned():
    body = post("Sáng nay ra ATM rút tiền đóng tiền điện, xong ghé chợ mua mớ rau rồi về.").json()
    assert all(e["code"] != "NEUTRAL" for e in body["emotions"])
    assert set(e["code"] for e in body["emotions"]) <= CODES


def test_long_entry_is_chunked_and_merged():
    joy = "Được sếp khen trước cả phòng, về nhà mà cứ cười mãi, tự hào ghê."
    fear = "Đêm qua đi bộ về khuya, có người cứ bám theo sau, tim đập thình thịch, sợ run cả chân."
    filler = "Chiều ghé siêu thị mua ít đồ, nấu cơm, rửa chén rồi xem tin tức. " * 12
    text = joy + "\n" + filler + "\n" + fear
    chunks = serve.chunk(text)
    assert len(chunks) > 1
    assert all(serve._length(c) <= serve.MAX_LEN for c in chunks)
    codes = {e["code"] for e in post(text).json()["emotions"]}
    assert "JOY" in codes and "FEAR" in codes


def test_overlong_sentence_without_punctuation_is_split():
    text = " ".join(["mình đi làm về rồi nấu cơm"] * 80)
    chunks = serve.chunk(text)
    assert len(chunks) > 1
    assert all(serve._length(c) <= serve.MAX_LEN for c in chunks)
    assert post(text).status_code == 200


def test_chunk_limit():
    text = ". ".join(["Hôm nay mình đi làm rồi về nhà nấu cơm ăn tối với cả nhà xong đi ngủ sớm"] * 400)
    assert len(serve.chunk(text)) <= serve.MAX_CHUNKS
