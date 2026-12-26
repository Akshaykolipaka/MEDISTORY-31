"""Parse Indian prescription dosage, frequency, timing, duration, and dates."""

from __future__ import annotations

import re
from typing import Optional

FREQUENCY_ALIASES: dict[str, str] = {
    "od": "once daily",
    "qd": "once daily",
    "once daily": "once daily",
    "once a day": "once daily",
    "daily": "once daily",
    "hs": "at bedtime",
    "nocte": "at bedtime",
    "at night": "at bedtime",
    "at bedtime": "at bedtime",
    "bd": "twice daily",
    "bid": "twice daily",
    "twice daily": "twice daily",
    "twice a day": "twice daily",
    "tds": "three times daily",
    "tid": "three times daily",
    "thrice daily": "three times daily",
    "three times daily": "three times daily",
    "qid": "four times daily",
    "qds": "four times daily",
    "four times daily": "four times daily",
    "sos": "as needed",
    "prn": "as needed",
    "as needed": "as needed",
    "stat": "immediately",
    "1-0-1": "1-0-1 (morning and night)",
    "1-0-0": "1-0-0 (morning)",
    "0-0-1": "0-0-1 (night)",
    "0-1-0": "0-1-0 (afternoon)",
    "1-1-1": "1-1-1 (morning, afternoon and night)",
    "1-1-0": "1-1-0 (morning and afternoon)",
    "0-1-1": "0-1-1 (afternoon and night)",
}

_FREQ_TOKEN = re.compile(
    r"\b("
    r"1\s*[-–]\s*0\s*[-–]\s*1|"
    r"1\s*[-–]\s*0\s*[-–]\s*0|"
    r"0\s*[-–]\s*0\s*[-–]\s*1|"
    r"0\s*[-–]\s*1\s*[-–]\s*0|"
    r"1\s*[-–]\s*1\s*[-–]\s*1|"
    r"1\s*[-–]\s*1\s*[-–]\s*0|"
    r"0\s*[-–]\s*1\s*[-–]\s*1|"
    r"OD|BD|BID|TDS|TID|QID|QDS|HS|SOS|PRN|STAT|QD|"
    r"once daily|twice daily|thrice daily|three times daily|four times daily|"
    r"once a day|twice a day|at night|at bedtime|as needed"
    r")\b",
    re.I,
)
_DOSE = re.compile(
    r"\b(\d+(?:\.\d+)?\s*(?:mg|mcg|µg|g|ml|iu|units?|tablet?s?|tab|caps?(?:ule)?s?))\b",
    re.I,
)
_FOOD = re.compile(
    r"\b(before food|after food|before meals?|after meals?|empty stomach|with food|pc|ac)\b",
    re.I,
)
_DURATION = re.compile(
    r"\b(?:for|x|×)\s*(\d+)\s*(day|days|week|weeks|month|months|wk|wks)\b"
    r"|\b(\d+)\s*(day|days|week|weeks|month|months)\b"
    r"|\b(\d+)\s*/\s*12\b",
    re.I,
)
_DATE = re.compile(
    r"\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|"
    r"\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
    r"Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
    r"\s+\d{2,4})\b",
    re.I,
)

_FOOD_CANON = {
    "before food": "before food",
    "before meal": "before food",
    "before meals": "before food",
    "ac": "before food",
    "after food": "after food",
    "after meal": "after food",
    "after meals": "after food",
    "pc": "after food",
    "empty stomach": "empty stomach",
    "with food": "with food",
}


def _canon_slot_pattern(raw: str) -> str:
    compact = re.sub(r"\s+", "", (raw or "").replace("–", "-"))
    return compact


def normalize_frequency(raw: Optional[str]) -> Optional[str]:
    """Map OD/BD/TDS/QID/HS/SOS and 1-0-1 style frequencies to a stable label."""
    if not raw:
        return None
    text = re.sub(r"\s+", " ", str(raw).strip())
    if not text:
        return None
    slot = _canon_slot_pattern(text)
    if slot in FREQUENCY_ALIASES:
        return FREQUENCY_ALIASES[slot]
    lowered = text.lower()
    if lowered in FREQUENCY_ALIASES:
        return FREQUENCY_ALIASES[lowered]
    match = _FREQ_TOKEN.search(text)
    if match:
        token = match.group(1)
        slot = _canon_slot_pattern(token)
        mapped = FREQUENCY_ALIASES.get(slot) or FREQUENCY_ALIASES.get(token.lower())
        if mapped:
            timing = extract_food_timing(text)
            duration = extract_duration(text)
            return _join_frequency(mapped, timing, duration)
    timing = extract_food_timing(text)
    duration = extract_duration(text)
    if timing or duration:
        return _join_frequency(text, timing, duration)
    return text


def extract_food_timing(text: Optional[str]) -> Optional[str]:
    if not text:
        return None
    match = _FOOD.search(text)
    if not match:
        return None
    return _FOOD_CANON.get(match.group(1).lower(), match.group(1).lower())


def extract_duration(text: Optional[str]) -> Optional[str]:
    if not text:
        return None
    match = _DURATION.search(text)
    if not match:
        return None
    if match.group(5):
        months = int(match.group(5))
        return f"{months} month" if months == 1 else f"{months} months"
    count = match.group(1) or match.group(3)
    unit = (match.group(2) or match.group(4) or "").lower()
    if not count or not unit:
        return None
    unit = {"wk": "week", "wks": "weeks"}.get(unit, unit)
    if unit.endswith("s") and count == "1":
        unit = unit[:-1]
    elif not unit.endswith("s") and count != "1":
        unit = unit + "s"
    return f"{count} {unit}"


def extract_dosage(text: Optional[str]) -> Optional[str]:
    if not text:
        return None
    match = _DOSE.search(text)
    return match.group(1).strip() if match else None


def _join_frequency(base: str, timing: Optional[str], duration: Optional[str]) -> str:
    parts = [base]
    if timing and timing.lower() not in base.lower():
        parts.append(timing)
    if duration and duration.lower() not in base.lower():
        parts.append(f"for {duration}")
    return " ".join(parts)


def parse_prescription_line(line: str) -> dict:
    """Extract dosage, frequency, timing, and duration from one prescription line."""
    text = (line or "").strip()
    freq_match = _FREQ_TOKEN.search(text)
    frequency = normalize_frequency(freq_match.group(1) if freq_match else None)
    timing = extract_food_timing(text)
    duration = extract_duration(text)
    if frequency:
        frequency = _join_frequency(frequency, timing, duration)
    elif timing or duration:
        frequency = _join_frequency(timing or (f"for {duration}" if duration else ""), None, duration if timing else None)
    return {
        "dosage": extract_dosage(text),
        "frequency": frequency,
        "timing": timing,
        "duration": duration,
        "date": extract_first_date(text),
    }


def extract_first_date(text: Optional[str]) -> Optional[str]:
    if not text:
        return None
    match = _DATE.search(text)
    return match.group(1) if match else None


def _best_source_line(pages_text: dict[int, str], source_page: int, source_text: str, name: str) -> str:
    page = pages_text.get(source_page) or ""
    haystacks = [page] + [pages_text[n] for n in sorted(pages_text) if n != source_page]
    needles = [source_text, name]
    for hay in haystacks:
        for line in (hay or "").splitlines():
            lowered = line.lower()
            if any(n and n.lower()[:24] in lowered for n in needles if n):
                return line.strip()
        blob = hay or ""
        for needle in needles:
            if needle and needle.lower() in blob.lower():
                idx = blob.lower().find(needle.lower())
                return blob[max(0, idx - 40) : idx + 120]
    return source_text or name or ""


def enrich_medication_fact(fact, pages_text: dict[int, str]):
    """Fill missing dosage/frequency/duration/date on a medication fact from page text."""
    if getattr(fact, "category", None) != "medication":
        return fact
    line = _best_source_line(
        pages_text,
        getattr(fact, "source_page", 1) or 1,
        getattr(fact, "source_text", "") or "",
        getattr(fact, "name", "") or "",
    )
    parsed = parse_prescription_line(f"{fact.name or ''} {fact.dosage or ''} {fact.frequency or ''} {line}")
    updates = {}
    if not (fact.dosage or "").strip() and parsed.get("dosage"):
        updates["dosage"] = parsed["dosage"]
    current_freq = (fact.frequency or "").strip()
    parsed_freq = parsed.get("frequency")
    if parsed_freq and (not current_freq or current_freq.lower() in {"unknown", "n/a", "na", "-"}):
        updates["frequency"] = parsed_freq
    elif current_freq:
        normalized = normalize_frequency(current_freq)
        if normalized:
            timing = parsed.get("timing")
            duration = parsed.get("duration")
            updates["frequency"] = _join_frequency(normalized, timing, duration)
    if not (fact.event_date or "").strip() and parsed.get("date"):
        updates["event_date"] = parsed["date"]
        updates["date_precision"] = "day"
    if parsed.get("duration") and not (fact.value or "").strip():
        updates["value"] = parsed["duration"]
    if not updates:
        return fact
    return fact.model_copy(update=updates)


def enrich_extracted_medications(facts: list, pages_text: dict[int, str]) -> list:
    return [enrich_medication_fact(fact, pages_text) for fact in facts]
