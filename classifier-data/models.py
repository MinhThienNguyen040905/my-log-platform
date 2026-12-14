"""Liệt kê model mà từng key đang gọi được (để điền tên đúng vào providers.json).

  python models.py              # mọi nhà cung cấp có key
  python models.py free         # chỉ in model có chữ "free" trong tên (OpenRouter đánh dấu model free bằng ":free")
"""
import json
import os
import sys

from common import ROOT

sys.stdout.reconfigure(encoding="utf-8")
keyword = sys.argv[1].lower() if len(sys.argv) > 1 else ""
for provider in json.loads((ROOT / "providers.json").read_text(encoding="utf-8"))["providers"]:
    if provider.get("source") == "gate_env":  # chốt chặn: model cố định bằng GATE_MODEL trong .env
        continue
    key = os.environ.get(provider["key_env"], "")
    if not key:
        print(f"== {provider['name']}: chưa có {provider['key_env']} trong .env")
        continue
    from openai import OpenAI
    try:
        names = sorted(m.id for m in OpenAI(base_url=provider["base_url"], api_key=key).models.list())
    except Exception as error:  # noqa: BLE001
        print(f"== {provider['name']}: lỗi {type(error).__name__}")
        continue
    shown = [n for n in names if keyword in n.lower()]
    print(f"== {provider['name']}: {len(shown)}/{len(names)} model")
    for name in shown:
        print("  ", name)
