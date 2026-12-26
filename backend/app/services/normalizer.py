import re
from typing import Optional

BRAND_TO_GENERIC: dict[str, str] = {
    "glucophage": "metformin",
    "glycomet": "metformin",
    "metformin hydrochloride": "metformin",
    "metformin hcl": "metformin",
    "lipitor": "atorvastatin",
    "atorva": "atorvastatin",
    "crestor": "rosuvastatin",
    "plavix": "clopidogrel",
    "clopilet": "clopidogrel",
    "ecosprin": "aspirin",
    "disprin": "aspirin",
    "acetylsalicylic acid": "aspirin",
    "norvasc": "amlodipine",
    "amlong": "amlodipine",
    "lasix": "furosemide",
    "zestril": "lisinopril",
    "prinivil": "lisinopril",
    "concor": "bisoprolol",
    "januvia": "sitagliptin",
    "lantus": "insulin glargine",
    "augmentin": "amoxicillin-clavulanate",
    "amoxil": "amoxicillin",
    "pan": "pantoprazole",
    "pantocid": "pantoprazole",
    "telma": "telmisartan",
    "micardis": "telmisartan",
}

LAB_ALIASES: dict[str, str] = {
    "hb a1c": "hba1c",
    "hba1c": "hba1c",
    "a1c": "hba1c",
    "a1 c": "hba1c",
    "hemoglobin a1c": "hba1c",
    "haemoglobin a1c": "hba1c",
    "glycated hemoglobin": "hba1c",
    "glycated haemoglobin": "hba1c",
    "glycosylated hemoglobin": "hba1c",
    "glycosylated haemoglobin": "hba1c",
    "fasting blood glucose": "fasting glucose",
    "fasting blood sugar": "fasting glucose",
    "fasting glucose": "fasting glucose",
    "fbs": "fasting glucose",
    "ldl cholesterol": "ldl",
    "ldl-c": "ldl",
    "ldl": "ldl",
    "hdl cholesterol": "hdl",
    "hdl-c": "hdl",
    "hdl": "hdl",
    "serum creatinine": "creatinine",
    "creatinine": "creatinine",
    "s. creatinine": "creatinine",
    "estimated gfr": "egfr",
    "egfr": "egfr",
    "gfr": "egfr",
    "tsh": "tsh",
    "thyroid stimulating hormone": "tsh",
    "serum tsh": "tsh",
}

LAB_DISPLAY_NAMES: dict[str, str] = {
    "hba1c": "HbA1c",
    "fasting glucose": "Fasting Glucose",
    "ldl": "LDL",
    "hdl": "HDL",
    "creatinine": "Creatinine",
    "egfr": "eGFR",
    "tsh": "TSH",
}

DISEASE_ALIASES: dict[str, str] = {
    "type 2 diabetes mellitus": "type 2 diabetes mellitus",
    "type 2 diabetes": "type 2 diabetes mellitus",
    "t2dm": "type 2 diabetes mellitus",
    "t2 dm": "type 2 diabetes mellitus",
    "niddm": "type 2 diabetes mellitus",
    "diabetes mellitus type 2": "type 2 diabetes mellitus",
    "diabetes mellitus": "type 2 diabetes mellitus",
    "dm type 2": "type 2 diabetes mellitus",
    "essential hypertension": "essential hypertension",
    "hypertension": "essential hypertension",
    "htn": "essential hypertension",
    "high blood pressure": "essential hypertension",
    "hypothyroidism": "hypothyroidism",
    "hypothyroid": "hypothyroidism",
    "underactive thyroid": "hypothyroidism",
    "hyperthyroidism": "hyperthyroidism",
    "coronary artery disease": "coronary artery disease",
    "cad": "coronary artery disease",
    "ischemic heart disease": "coronary artery disease",
    "ihd": "coronary artery disease",
    "dyslipidemia": "dyslipidemia",
    "dyslipidaemia": "dyslipidemia",
    "hyperlipidemia": "dyslipidemia",
    "asthma": "asthma",
    "bronchial asthma": "asthma",
    "chronic kidney disease": "chronic kidney disease",
    "ckd": "chronic kidney disease",
    "chronic renal failure": "chronic kidney disease",
    "epilepsy": "epilepsy",
    "migraine": "migraine",
    "sciatica": "sciatica",
    "peripheral neuropathy": "peripheral neuropathy",
    "bell's palsy": "bell's palsy",
    "bells palsy": "bell's palsy",
    "bell palsy": "bell's palsy",
    "trigeminal neuralgia": "trigeminal neuralgia",
    "vitamin b12 deficiency": "vitamin b12 deficiency",
    "b12 deficiency": "vitamin b12 deficiency",
    "shoulder dislocation": "shoulder dislocation",
    "hand fracture": "hand fracture",
    "wrist fracture": "wrist fracture",
    "arm fracture": "arm fracture",
    "knee ligament injury": "knee ligament injury",
    "cervical spondylosis": "cervical spondylosis",
    "arrhythmia": "arrhythmia",
    "fatty liver": "fatty liver",
}

DISEASE_DISPLAY_NAMES: dict[str, str] = {
    "type 2 diabetes mellitus": "Type 2 Diabetes Mellitus",
    "essential hypertension": "Essential Hypertension",
    "hypothyroidism": "Hypothyroidism",
    "hyperthyroidism": "Hyperthyroidism",
    "coronary artery disease": "Coronary Artery Disease",
    "dyslipidemia": "Dyslipidemia",
    "asthma": "Asthma",
    "chronic kidney disease": "Chronic Kidney Disease",
    "epilepsy": "Epilepsy",
    "migraine": "Migraine",
    "sciatica": "Sciatica",
    "peripheral neuropathy": "Peripheral neuropathy",
    "bell's palsy": "Bell's palsy",
    "trigeminal neuralgia": "Trigeminal neuralgia",
    "vitamin b12 deficiency": "Vitamin B12 deficiency",
    "shoulder dislocation": "Shoulder dislocation",
    "hand fracture": "Hand fracture",
    "wrist fracture": "Wrist fracture",
    "arm fracture": "Arm fracture",
    "knee ligament injury": "Knee ligament injury",
    "cervical spondylosis": "Cervical spondylosis",
    "arrhythmia": "Arrhythmia",
    "fatty liver": "Fatty liver",
}

DISEASE_ORGANS: dict[str, tuple[str, ...]] = {
    "type 2 diabetes mellitus": ("pancreas",),
    "essential hypertension": ("heart",),
    "hypothyroidism": ("thyroid",),
    "hyperthyroidism": ("thyroid",),
    "coronary artery disease": ("heart",),
    "dyslipidemia": ("heart",),
    "asthma": ("lungs",),
    "chronic kidney disease": ("kidneys",),
    "epilepsy": ("brain",),
    "migraine": ("brain",),
    "sciatica": ("brain",),
    "peripheral neuropathy": ("brain",),
    "bell's palsy": ("brain",),
    "trigeminal neuralgia": ("brain",),
    "vitamin b12 deficiency": ("brain",),
    "shoulder dislocation": ("bones",),
    "hand fracture": ("bones",),
    "wrist fracture": ("bones",),
    "arm fracture": ("bones",),
    "knee ligament injury": ("bones",),
    "cervical spondylosis": ("bones",),
    "arrhythmia": ("heart",),
    "fatty liver": ("liver",),
    "gerd": ("stomach",),
    "gastritis": ("stomach",),
    "pneumonia": ("lungs",),
    "copd": ("lungs",),
    "cirrhosis": ("liver",),
    "hepatitis": ("liver",),
}

UNIT_ALIASES: dict[str, str] = {
    "percent": "%",
    "pct": "%",
    "%": "%",
    "mmol/mol": "mmol/mol",
    "mg/dl": "mg/dL",
    "mg / dl": "mg/dL",
    "mmol/l": "mmol/L",
    "g/dl": "g/dL",
    "u/l": "U/L",
    "iu/l": "IU/L",
    "mg": "mg",
    "mcg": "mcg",
    "ml": "mL",
    "mmhg": "mmHg",
    "bpm": "bpm",
}


def normalize_fact_name(category: str, name: str) -> str:
    cleaned = re.sub(r"\s+", " ", (name or "").strip().lower())
    if category == "medication":
        # Strip trailing strength/route tokens for grouping
        base = re.sub(r"\b\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|units?)\b", "", cleaned).strip(" ,;-")
        if base in BRAND_TO_GENERIC:
            return BRAND_TO_GENERIC[base]
        for brand, generic in BRAND_TO_GENERIC.items():
            if brand in base.split():
                return generic
        return base or cleaned

    if category == "lab":
        if cleaned in LAB_ALIASES:
            return LAB_ALIASES[cleaned]
        for alias, canon in sorted(LAB_ALIASES.items(), key=lambda item: len(item[0]), reverse=True):
            if alias in cleaned:
                return canon
        return cleaned

    if category in {"diagnosis", "condition"}:
        if cleaned in DISEASE_ALIASES:
            return DISEASE_ALIASES[cleaned]
        for alias, canon in sorted(DISEASE_ALIASES.items(), key=lambda item: len(item[0]), reverse=True):
            if alias in cleaned:
                return canon
        return cleaned

    if category == "allergy":
        if any(p in cleaned for p in ("no known drug allerg", "no known allerg", "nkda", "nka")):
            return "no known allergies"
        cleaned = re.sub(r"\ballergy\b", "", cleaned).strip(" :-")
        return cleaned or "allergy"

    return cleaned


def canonical_display_name(category: str, name: str) -> str:
    """Return a stable display label so graphs and anatomy views unify across differently worded reports."""
    original = (name or "").strip()
    key = normalize_fact_name(category, original)
    if category == "lab":
        return LAB_DISPLAY_NAMES.get(key, original or key)
    if category in {"diagnosis", "condition"}:
        return DISEASE_DISPLAY_NAMES.get(key, original or key)
    return original or key


def organs_for_canonical_disease(name: str) -> list[str]:
    cleaned = re.sub(r"\b(left|right|bilateral|both|sided)\b", " ", name or "", flags=re.I)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    key = normalize_fact_name("diagnosis", cleaned or name)
    if key in DISEASE_ORGANS:
        return list(DISEASE_ORGANS[key])
    lowered = (cleaned or name or "").strip().lower()
    if lowered in DISEASE_ORGANS:
        return list(DISEASE_ORGANS[lowered])
    for alias, organs in sorted(DISEASE_ORGANS.items(), key=lambda item: len(item[0]), reverse=True):
        if re.search(rf"(?<![a-z0-9]){re.escape(alias)}(?![a-z0-9])", lowered):
            return list(organs)
    return []


def normalize_unit(unit: Optional[str]) -> Optional[str]:
    if not unit:
        return None
    u = re.sub(r"\s+", " ", unit.strip())
    return UNIT_ALIASES.get(u.lower(), u)


_DOSE_UNIT = r"(?:mg|mcg|µg|ug|g|ml|iu|units?|mmhg|meq|tablet?s?|tabs?|caps?(?:ule)?s?)"
_REPEATED_UNIT = re.compile(rf"\b({_DOSE_UNIT})(?:\s+\1)+\b", re.I)
_DOSE_WITH_UNIT = re.compile(rf"^(\d{{1,3}}(?:,\d{{3}})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*({_DOSE_UNIT})$", re.I)


def collapse_repeated_units(text: Optional[str]) -> Optional[str]:
    if text is None:
        return None
    cleaned = re.sub(r"\s+", " ", str(text).strip())
    if not cleaned:
        return None
    previous = None
    while previous != cleaned:
        previous = cleaned
        cleaned = _REPEATED_UNIT.sub(r"\1", cleaned)
    return cleaned


def text_contains_unit(text: Optional[str], unit: Optional[str]) -> bool:
    hay = (text or "").strip()
    needle = (unit or "").strip()
    if not hay or not needle:
        return False
    return bool(re.search(rf"(^|\s|/){re.escape(needle)}(\s|$|[.,;])", hay, re.I))


def normalize_medication_dose_fields(
    dosage: Optional[str],
    unit: Optional[str],
    value: Optional[str] = None,
) -> tuple[Optional[str], Optional[str], Optional[str]]:
    """Keep a single unit on stored medication rows.

    Extractors often put '500 mg' in dosage while also setting unit='mg'. Persist the
    numeric strength in dosage and the canonical unit separately so displays that join
    the two fields cannot produce '500 mg mg'.
    """
    dosage = collapse_repeated_units(dosage)
    value = collapse_repeated_units(value)
    unit = normalize_unit(unit)

    source = dosage or ""
    match = _DOSE_WITH_UNIT.match(source) if source else None
    if match:
        strength = match.group(1)
        dose_unit = normalize_unit(match.group(2))
        return strength, dose_unit or unit, value

    if dosage and unit and text_contains_unit(dosage, unit):
        stripped = re.sub(rf"\s*{re.escape(unit)}\s*$", "", dosage, flags=re.I).strip()
        if stripped:
            return stripped, unit, value

    if not dosage and value and unit and text_contains_unit(value, unit) and _DOSE_WITH_UNIT.match(value):
        match = _DOSE_WITH_UNIT.match(value)
        if match:
            return match.group(1), normalize_unit(match.group(2)) or unit, value

    return dosage, unit, value


def normalize_date_and_precision(
    raw_date: Optional[str],
    precision: Optional[str],
) -> tuple[Optional[str], str]:
    valid_precisions = {"day", "month", "year", "unknown"}
    prec = precision if precision in valid_precisions else "unknown"
    if not raw_date:
        return None, "unknown"

    text = raw_date.strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return text, prec if prec != "unknown" else "day"
    if re.fullmatch(r"\d{4}-\d{2}", text):
        return f"{text}-01", "month"
    if re.fullmatch(r"\d{4}", text):
        return f"{text}-01-01", "year"

    dmy = re.fullmatch(r"(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})", text)
    if dmy:
        day, month, year = int(dmy.group(1)), int(dmy.group(2)), int(dmy.group(3))
        if year < 100:
            year += 2000
        # Indian prescriptions almost always use DD/MM/YYYY.
        if month > 12 and day <= 12:
            day, month = month, day
        if 1 <= month <= 12 and 1 <= day <= 31:
            return f"{year:04d}-{month:02d}-{day:02d}", "day"

    months = {
        "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
        "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
        "aug": 8, "august": 8, "sep": 9, "september": 9, "oct": 10, "october": 10,
        "nov": 11, "november": 11, "dec": 12, "december": 12,
    }
    dmony = re.fullmatch(
        r"(\d{1,2})\s+([A-Za-z]+)\s+(\d{2,4})",
        text,
    )
    if dmony:
        month = months.get(dmony.group(2).lower())
        year = int(dmony.group(3))
        if year < 100:
            year += 2000
        if month:
            return f"{year:04d}-{month:02d}-{int(dmony.group(1)):02d}", "day"
    return None, "unknown"


def normalize_quote_text(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())
