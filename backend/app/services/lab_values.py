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
_LABELED_RANGE = re.compile(
    r"(?:ref(?:erence)?(?:\s*range)?|biological\s*ref(?:erence)?(?:\s*interval)?|"
    r"normal(?:\s*range)?|range)\s*[:\-]?\s*"
    r"(?P<range>[<>]?\s*-?\d+(?:\.\d+)?(?:\s*(?:-|–|to)\s*-?\d+(?:\.\d+)?)?)",
    re.I,
)
_PAREN_RANGE = re.compile(
    r"\(\s*(?P<range>-?\d+(?:\.\d+)?\s*(?:-|–|to)\s*-?\d+(?:\.\d+)?)\s*\)"
)
_EXPLICIT_FLAG = re.compile(
    r"\b(?P<flag>high|low|abnormal|critical|normal)\b|(?<![A-Za-z])(?P<hl>[HL])(?![A-Za-z])",
    re.I,
)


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


def extract_reference_range(text: Optional[str]) -> Optional[str]:
    """Pull a printed reference range from a lab line or nearby text."""
    blob = (text or "").strip()
    if not blob:
        return None
    labeled = _LABELED_RANGE.search(blob)
    if labeled:
        return re.sub(r"\s+", "", labeled.group("range").replace("–", "-"))
    paren = _PAREN_RANGE.search(blob)
    if paren:
        return re.sub(r"\s+", "", paren.group("range").replace("–", "-"))
    bare = _RANGE.search(blob)
    if bare:
        return f"{bare.group('low')}-{bare.group('high')}"
    lt_match = _LT.search(blob)
    if lt_match:
        return f"<{lt_match.group('high')}"
    gt_match = _GT.search(blob)
    if gt_match:
        return f">{gt_match.group('low')}"
    return None


def extract_explicit_flag(text: Optional[str]) -> Optional[str]:
    blob = (text or "").strip()
    if not blob:
        return None
    match = _EXPLICIT_FLAG.search(blob)
    if not match:
        return None
    if match.group("flag"):
        flag = match.group("flag").lower()
        # "normal range" is a printed interval, not a result flag.
        if flag == "normal" and re.search(r"normal\s+range", blob, re.I):
            return None
        return flag
    token = (match.group("hl") or "").upper()
    if token == "H":
        return "high"
    if token == "L":
        return "low"
    return None


def enrich_lab_fields(
    *,
    value: Optional[str],
    reference_range: Optional[str],
    abnormal_flag: Optional[str],
    source_text: Optional[str] = None,
    nearby_text: Optional[str] = None,
) -> tuple[Optional[str], Optional[str]]:
    """Fill missing reference range and high/low flags from the quote and nearby page text."""
    combined = " ".join(part for part in (source_text, nearby_text, reference_range) if part)
    ref = (reference_range or "").strip() or extract_reference_range(combined)
    flag = (abnormal_flag or "").strip() or extract_explicit_flag(source_text or "")
    inferred = infer_abnormal_flag(value, ref, flag)
    return (ref or None), inferred
