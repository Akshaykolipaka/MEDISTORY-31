"""Map extracted diseases and findings onto Medistory organ / anatomy IDs."""

from __future__ import annotations

import re
from typing import Iterable, Optional

from app.services.normalizer import organs_for_canonical_disease
from app.services.organ_mapping import organs_for_fact

# Canonical IDs stored on facts/documents and consumed by Timeline + Anatomy Explorer.
CANONICAL_BODY_PARTS = (
    "thyroid",
    "heart",
    "pancreas",
    "kidneys",
    "lungs",
    "liver",
    "brain",
    "bones",
    "stomach",
)

BODY_PART_LABELS: dict[str, str] = {
    "heart": "Heart & Vessels",
    "lungs": "Lungs & Airways",
    "brain": "Brain & Nerves",
    "bones": "Skeleton & Joints",
    "liver": "Liver & Metabolic",
    "pancreas": "Metabolic & Pancreas",
    "stomach": "Stomach & Metabolic",
    "kidneys": "Kidneys & Renal",
    "thyroid": "Thyroid & Endocrine",
}

BODY_PART_ALIASES: dict[str, tuple[str, ...]] = {
    "thyroid": (
        "thyroid",
        "endocrine",
        "hypothyroid",
        "hyperthyroid",
        "tsh",
        "goiter",
        "goitre",
        "hormone",
        "hormonal",
        "pcos",
        "adrenal",
        "pituitary",
        "levothyroxine",
        "thyroxine",
    ),
    "heart": (
        "heart",
        "cardiac",
        "cardio",
        "coronary",
        "circulatory",
        "vessel",
        "vessels",
        "hypertension",
        "blood pressure",
        "chest pain",
        "chest tightness",
        "chest",
        "palpitation",
        "arrhythmia",
        "angina",
        "cholesterol",
        "lipid",
    ),
    "pancreas": (
        "pancreas",
        "pancreatic",
        "metabolic",
        "diabetes",
        "diabetic",
        "prediabetes",
        "glucose",
        "blood sugar",
        "sugar",
        "hba1c",
        "a1c",
        "insulin",
    ),
    "kidneys": (
        "kidney",
        "kidneys",
        "renal",
        "nephro",
        "creatinine",
        "egfr",
        "urine",
        "uti",
        "dialysis",
        "proteinuria",
    ),
    "lungs": (
        "lung",
        "lungs",
        "pulmonary",
        "respiratory",
        "airway",
        "airways",
        "asthma",
        "copd",
        "bronch",
        "breathing",
        "breathless",
        "shortness of breath",
        "cough",
        "wheeze",
        "wheezing",
        "pneumonia",
        "spo2",
    ),
    "liver": (
        "liver",
        "hepatic",
        "hepat",
        "fatty liver",
        "jaundice",
        "cirrhosis",
        "bilirubin",
    ),
    "brain": (
        "brain",
        "neuro",
        "nerve",
        "nerves",
        "stroke",
        "seizure",
        "epilepsy",
        "migraine",
        "headache",
        "headaches",
        "dizziness",
        "vertigo",
        "numbness",
        "tingling",
        "concussion",
        "cns",
        "sciatica",
        "neuropathy",
        "neuralgia",
        "palsy",
        "eeg",
    ),
    "bones": (
        "bone",
        "bones",
        "skeletal",
        "skeleton",
        "osteo",
        "fracture",
        "spine",
        "spinal",
        "joint",
        "joints",
        "knee",
        "back pain",
        "lower back",
        "neck pain",
        "shoulder",
        "hip",
        "ankle",
        "wrist",
        "arthritis",
        "ligament",
        "sprain",
        "orthopedic",
        "ortho",
        "disc",
        "dislocation",
        "metacarpal",
        "humerus",
    ),
    "stomach": (
        "stomach",
        "gastric",
        "abdomen",
        "abdominal",
        "gastro",
        "acidity",
        "ulcer",
        "gerd",
        "reflux",
        "indigestion",
        "digestion",
    ),
}

# Prefix stems that should match related clinical words (bronchitis, osteopenia).
PREFIX_ALIASES = frozenset(
    {
        "cardio",
        "hypothyroid",
        "hyperthyroid",
        "diabetic",
        "pancreatic",
        "nephro",
        "bronch",
        "hepat",
        "neuro",
        "osteo",
        "gastro",
        "skeletal",
        "orthopedic",
    }
)

# Short acronyms that need whole-word matching so they don't false-match substrings.
SHORT_WORD_ALIASES: dict[str, tuple[str, ...]] = {
    "heart": ("bp", "cad", "ecg", "ekg"),
    "liver": ("alt", "ast", "lft"),
    "stomach": ("gi",),
    "kidneys": ("ckd", "kft"),
}

# Anatomy Explorer region IDs used by the 3D body map.
ANATOMY_REGION_FOR_PART = {
    "heart": "heart",
    "brain": "neuro",
    "thyroid": "endocrine",
    "pancreas": "metabolic",
    "liver": "metabolic",
    "kidneys": "renal",
    "bones": "skeletal",
    "lungs": "lungs",
    "stomach": "metabolic",
}

UI_REGION_TO_CANONICAL_PART: dict[str, str] = {
    "heart": "heart",
    "lungs": "lungs",
    "nerves": "brain",
    "neuro": "brain",
    "brain": "brain",
    "skeleton": "bones",
    "skeletal": "bones",
    "bones": "bones",
    "metabolic": "liver",
    "liver": "liver",
    "pancreas": "pancreas",
    "stomach": "stomach",
    "renal": "kidneys",
    "kidneys": "kidneys",
    "kidney": "kidneys",
    "endocrine": "thyroid",
    "thyroid": "thyroid",
}

# Incidental phrasing that must not drive organ mapping.
INCIDENTAL_PHRASES = (
    r"\bon an empty stomach\b",
    r"\bempty stomach\b",
    r"\bvascular loop\b",
    r"\bcheck sodium/?liver tests\b",
    r"\bliver tests\b",
    r"\bsodium/?liver\b",
)

# Disease / finding phrases mapped before generic keyword inference.
DISEASE_BODY_PARTS: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...] = (
    (("vitamin b12 deficiency", "b12 deficiency", "cobalamin deficiency", "cyanocobalamin", "methylcobalamin"), ("brain",)),
    (("peripheral neuropathy", "polyneuropathy", "sural snap"), ("brain",)),
    (("bell's palsy", "bells palsy", "bell palsy", "facial palsy", "facial nerve"), ("brain",)),
    (("trigeminal neuralgia", "trigeminal", "cn v"), ("brain",)),
    (("sciatica", "sciatic"), ("brain",)),
    (("axillary nerve",), ("brain",)),
    (("epilepsy", "seizure", "eeg"), ("brain",)),
    (("migraine",), ("brain",)),
    (("shoulder dislocation", "hand fracture", "wrist fracture", "arm fracture", "knee ligament", "cervical spondylosis"), ("bones",)),
    (("hypothyroidism", "hyperthyroidism", "subclinical hypothyroidism"), ("thyroid",)),
    (("arrhythmia", "essential hypertension", "hypertension", "coronary artery disease", "dyslipidemia"), ("heart",)),
    (("type 2 diabetes mellitus", "type 2 diabetes", "diabetes mellitus"), ("pancreas",)),
    (("asthma",), ("lungs",)),
    (("chronic kidney disease",), ("kidneys",)),
    (("fatty liver", "cirrhosis", "hepatitis"), ("liver",)),
    (("gerd", "gastritis", "peptic ulcer"), ("stomach",)),
)

MEDICATION_BODY_PARTS: dict[str, tuple[str, ...]] = {
    "levothyroxine": ("thyroid",),
    "thyroxine": ("thyroid",),
    "cyanocobalamin": ("brain",),
    "methylcobalamin": ("brain",),
    "gabapentin": ("brain",),
    "pregabalin": ("brain",),
    "carbamazepine": ("brain",),
    "levetiracetam": ("brain",),
    "sumatriptan": ("brain",),
    "metformin": ("pancreas",),
    "amlodipine": ("heart",),
    "metoprolol": ("heart",),
    "metoprolol succinate": ("heart",),
}

LAB_BODY_PARTS: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...] = (
    (("tsh", "free t4", "t4", "t3"), ("thyroid",)),
    (("hba1c", "fasting glucose", "fasting plasma glucose", "glucose"), ("pancreas",)),
    (("creatinine", "egfr"), ("kidneys",)),
    (("eeg",), ("brain",)),
    (("vitamin b12", "serum vitamin b12", "b12"), ("brain",)),
    (("mri brain",), ("brain",)),
)

PRIMARY_CHIP_CATEGORIES = frozenset({"diagnosis", "condition"})
UPLOAD_REPORTED_PREFIX = "Reported on upload:"
LATERALITY_SKIP_CATEGORIES = frozenset({"lab", "medication", "allergy", "followup"})


def _normalize_token(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (value or "").lower()).strip()


def strip_incidental_phrasing(text: str) -> str:
    blob = (text or "").lower()
    for pattern in INCIDENTAL_PHRASES:
        blob = re.sub(pattern, " ", blob)
    return re.sub(r"\s+", " ", blob).strip()


def alias_in_text(alias: str, blob: str) -> bool:
    """Whole-word / boundary-aware alias match. Prefix stems may match longer words."""
    token = (alias or "").strip().lower()
    hay = (blob or "").lower()
    if not token or not hay:
        return False
    escaped = re.escape(token)
    if " " in token:
        return re.search(rf"(?<![a-z0-9]){escaped}(?![a-z0-9])", hay) is not None
    if token in PREFIX_ALIASES:
        return re.search(rf"(?<![a-z0-9]){escaped}[a-z0-9]*", hay) is not None
    return re.search(rf"(?<![a-z0-9]){escaped}s?(?![a-z0-9])", hay) is not None


def strip_laterality_tokens(name: str) -> str:
    cleaned = re.sub(r"\b(left|right|bilateral|both)\b", " ", name or "", flags=re.I)
    cleaned = re.sub(r"\bsided\b", " ", cleaned, flags=re.I)
    return re.sub(r"\s+", " ", cleaned).strip()


def detect_laterality(text: str) -> Optional[str]:
    blob = (text or "").lower()
    if not blob.strip():
        return None
    if re.search(r"\b(bilateral|both\s+(feet|hands|sides|legs|arms|knees))\b", blob):
        return "bilateral"
    has_left = bool(re.search(r"\bleft(?:-sided)?\b|\blt\b", blob))
    has_right = bool(re.search(r"\bright(?:-sided)?\b|\brt\b", blob))
    if has_left and not has_right:
        return "left"
    if has_right and not has_left:
        return "right"
    return None


def extract_laterality(*chunks: Optional[str], page_text: Optional[str] = None) -> Optional[str]:
    """Prefer laterality written on the fact, then the page reason-for-visit / report context."""
    for chunk in chunks:
        side = detect_laterality(str(chunk or ""))
        if side:
            return side
    page = page_text or ""
    if page:
        reason = re.search(r"reason for visit\s*[:\-]\s*([^\n]+)", page, re.I)
        if reason:
            side = detect_laterality(reason.group(1))
            if side:
                return side
        return detect_laterality(page)
    return None


def apply_laterality_to_name(name: str, laterality: Optional[str]) -> str:
    original = (name or "").strip()
    if not original or not laterality:
        return original
    if detect_laterality(original):
        return original
    if laterality == "bilateral":
        return f"Bilateral {original}"
    return f"{laterality.capitalize()} {original}"


def _parts_from_catalog(text: str) -> list[str]:
    blob = strip_incidental_phrasing(strip_laterality_tokens(text).lower())
    if not blob:
        return []
    hits: list[str] = []
    for aliases, parts in DISEASE_BODY_PARTS:
        if any(alias_in_text(alias, blob) for alias in aliases):
            for part in parts:
                if part not in hits:
                    hits.append(part)
    return hits


def organs_for_disease_text(name: str) -> list[str]:
    stripped = strip_laterality_tokens(name)
    canonical = normalize_body_parts(organs_for_canonical_disease(stripped) or organs_for_canonical_disease(name))
    catalog = _parts_from_catalog(stripped or name)
    combined: list[str] = []
    for part in [*canonical, *catalog]:
        if part not in combined:
            combined.append(part)
    return combined


def canonicalize_body_part(raw: str) -> Optional[str]:
    token = _normalize_token(raw)
    if not token:
        return None
    if token in UI_REGION_TO_CANONICAL_PART:
        return UI_REGION_TO_CANONICAL_PART[token]
    if token in CANONICAL_BODY_PARTS:
        return token
    if token.endswith("s") and token[:-1] in CANONICAL_BODY_PARTS:
        return token[:-1]
    for part_id, aliases in BODY_PART_ALIASES.items():
        if token == part_id or any(alias_in_text(alias, token) or alias.strip() == token for alias in aliases):
            return part_id
    for part_id, short_aliases in SHORT_WORD_ALIASES.items():
        if token in short_aliases:
            return part_id
    return None


def parse_affected_body_parts(raw: Optional[str]) -> list[str]:
    """Parse comma/semicolon-separated body area tags or UI region IDs into canonical parts."""
    if not raw:
        return []
    tokens = [chunk.strip() for chunk in re.split(r"[,;/|]+", str(raw)) if chunk.strip()]
    return normalize_body_parts(tokens)


def format_body_part_labels(parts: Iterable[str] | None) -> list[str]:
    labels: list[str] = []
    for part in normalize_body_parts(parts):
        label = BODY_PART_LABELS.get(part)
        if label and label not in labels:
            labels.append(label)
    return labels


def normalize_body_parts(values: Iterable[str] | None) -> list[str]:
    seen: list[str] = []
    for raw in values or []:
        part = canonicalize_body_part(str(raw))
        if part and part not in seen:
            seen.append(part)
    return seen


def infer_body_parts_from_text(*chunks: Optional[str]) -> list[str]:
    blob = strip_incidental_phrasing(" ".join(str(chunk or "") for chunk in chunks))
    if not blob.strip():
        return []
    catalog_hits = _parts_from_catalog(blob)
    if catalog_hits:
        return catalog_hits
    hits: list[str] = []
    for part_id, aliases in BODY_PART_ALIASES.items():
        if any(alias_in_text(alias, blob) for alias in aliases):
            hits.append(part_id)
    for part_id, short_aliases in SHORT_WORD_ALIASES.items():
        if part_id in hits:
            continue
        if any(re.search(rf"\b{re.escape(short)}\b", blob) for short in short_aliases):
            hits.append(part_id)
    return hits


def _medication_body_parts(fact: dict) -> list[str]:
    names = [
        str(fact.get("normalized_name") or "").strip().lower(),
        str(fact.get("name") or "").strip().lower(),
    ]
    for name in names:
        if name in MEDICATION_BODY_PARTS:
            return list(MEDICATION_BODY_PARTS[name])
        for salt, parts in MEDICATION_BODY_PARTS.items():
            if alias_in_text(salt, name):
                return list(parts)
    return []


def _lab_body_parts(fact: dict) -> list[str]:
    blob = strip_incidental_phrasing(
        " ".join(str(fact.get(key) or "") for key in ("name", "normalized_name", "value", "source_text"))
    )
    hits: list[str] = []
    for aliases, parts in LAB_BODY_PARTS:
        if any(alias_in_text(alias, blob) for alias in aliases):
            for part in parts:
                if part not in hits:
                    hits.append(part)
    return hits


def resolve_fact_body_parts(fact: dict, page_text: Optional[str] = None) -> list[str]:
    """Map a fact using disease rules first, then boundary-aware inference.

    Gemini-extracted parts are used only when deterministic mapping finds nothing,
    so substring false positives cannot pollute stored organs.
    """
    category = str(fact.get("category") or "").strip().lower()
    name = str(fact.get("name") or "")
    source_text = str(fact.get("source_text") or "")
    value = str(fact.get("value") or "")
    # Page context is used for laterality only; unrelated labs on the same page
    # must not inherit the primary diagnosis organs.
    context_blob = " ".join(part for part in (name, fact.get("normalized_name"), value, source_text) if part)

    if category == "followup":
        disease_parts = organs_for_disease_text(name) or organs_for_disease_text(source_text)
        return disease_parts

    if category in {"diagnosis", "condition"}:
        disease_parts = organs_for_disease_text(name) or organs_for_disease_text(source_text)
        if not disease_parts:
            disease_parts = infer_body_parts_from_text(name, source_text, value)
        if disease_parts:
            return disease_parts

    if category == "medication":
        med_parts = _medication_body_parts(fact)
        if med_parts:
            return med_parts

    if category in {"lab", "observation", "procedure"}:
        lab_parts = _lab_body_parts(fact)
        disease_parts = organs_for_disease_text(name) or _parts_from_catalog(context_blob)
        combined: list[str] = []
        for part in [*disease_parts, *lab_parts]:
            if part not in combined:
                combined.append(part)
        if combined:
            # MRI vascular-loop findings stay neurological even if Gemini tagged heart.
            if alias_in_text("mri brain", context_blob) or "vascular loop" in context_blob.lower():
                return ["brain"]
            if alias_in_text("eeg", context_blob):
                return ["brain"]
            return combined

    inferred = infer_body_parts_from_text(name, fact.get("normalized_name"), value, source_text)
    if inferred:
        return inferred

    mapped: list[str] = []
    try:
        mapped = normalize_body_parts(organs_for_fact(fact))
    except Exception:
        mapped = []
    if mapped:
        return mapped

    return normalize_body_parts(fact.get("affected_body_parts") or [])


def derive_document_body_parts(
    facts: Iterable[dict] | None,
    *,
    diseases: Iterable[str] | None = None,
    upload_parts: Iterable[str] | None = None,
) -> list[str]:
    """Document chips come from primary diagnoses/conditions and upload-reported areas."""
    parts: list[str] = []

    def _add(values: Iterable[str] | None) -> None:
        for part in normalize_body_parts(values):
            if part not in parts:
                parts.append(part)

    for fact in facts or []:
        source_text = str(fact.get("source_text") or "")
        category = str(fact.get("category") or "").strip().lower()
        if category in PRIMARY_CHIP_CATEGORIES or source_text.startswith(UPLOAD_REPORTED_PREFIX):
            mapped = fact.get("affected_body_parts") or resolve_fact_body_parts(fact)
            _add(mapped)

    if not parts:
        for disease in diseases or []:
            _add(organs_for_disease_text(str(disease)))
        _add(upload_parts)

    if upload_parts:
        _add(upload_parts)
    return parts


def anatomy_regions_for_parts(parts: Iterable[str]) -> list[str]:
    regions: list[str] = []
    for part in normalize_body_parts(parts):
        region = ANATOMY_REGION_FOR_PART.get(part)
        if region and region not in regions:
            regions.append(region)
    return regions
