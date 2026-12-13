"""Đọc file đáp án trong pattern-lab/cases/*.yaml."""
import datetime as dt
import pathlib

import yaml

CASES_DIR = pathlib.Path(__file__).resolve().parents[1] / "cases"
START = dt.date(2026, 10, 3)
DAYS = 90
END = START + dt.timedelta(days=DAYS - 1)


def _str_keys(value):
    """YAML đọc ngày thành date; đưa hết về chuỗi ISO cho đồng nhất."""
    if isinstance(value, dict):
        return {str(k): _str_keys(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_str_keys(v) for v in value]
    if isinstance(value, dt.date):
        return value.isoformat()
    return value


def load_cases(only: list[str] | None = None) -> list[dict]:
    cases = []
    for path in sorted(CASES_DIR.glob("*.yaml")):
        case = _str_keys(yaml.safe_load(path.read_text(encoding="utf-8")))
        case.setdefault("planted", {})
        case.setdefault("people", [])
        case["planted"] = case["planted"] or {}
        expect = case.setdefault("expect", {})
        for key in ("cards", "must_not_group", "extract_traps", "forbidden"):
            expect[key] = expect.get(key) or []
        if not only or case["id"] in only:
            cases.append(case)
    return cases
