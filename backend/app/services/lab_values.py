"""Parse numeric lab/vital values so trend graphs can render accurately."""

from __future__ import annotations

import re
from typing import Optional

_NUMBER = re.compile(r"-?\d+(?:\.\d+)?")
_RANGE = re.compile(
    r"(?P<low>-?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(?P<high>-?\d+(?:\.\d+)?)",
    re.I,
)
_LT = re.compile(r"(?:<|less than|under)\s*(?P<high>-?\d+(?:\.\d+)?)", re.I)
_GT = re.compile(r"(?:>|greater than|over)\s*(?P<low>-?\d+(?:\.\d+)?)", re.I)


def parse_numeric_lab_value(value: Optional[str]) -> Optional[float]:
    if value is None:
        return None
    text = str(value).replace(",", "").strip()
    if not text:
        return None
    match = _NUMBER.search(text)
    if not match:
        return None
    try:
        return float(match.group(0))
    except ValueError:
        return None


def infer_abnormal_flag(
    value: Optional[str],
    reference_range: Optional[str],
    explicit_flag: Optional[str] = None,
) -> Optional[str]:
    flag = (explicit_flag or "").strip().lower()
    if flag in {"high", "low", "normal", "abnormal", "critical"}:
        return flag

    numeric = parse_numeric_lab_value(value)
    ref = (reference_range or "").strip()
    if numeric is None or not ref:
        return flag or None

    range_match = _RANGE.search(ref)
    if range_match:
        low = float(range_match.group("low"))
        high = float(range_match.group("high"))
        if numeric < low:
            return "low"
        if numeric > high:
            return "high"
        return "normal"

    lt_match = _LT.search(ref)
    if lt_match:
        return "high" if numeric >= float(lt_match.group("high")) else "normal"

    gt_match = _GT.search(ref)
    if gt_match:
        return "low" if numeric <= float(gt_match.group("low")) else "normal"

    return flag or None
