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
        "hormone",
        "hormonal",
        "pcos",
        "adrenal",
        "pituitary",
    ),
    "heart": (
        "heart",
        "cardiac",
        "cardio",
        "coronary",
        "circulatory",
        "vascular",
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


def _normalize_token(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (value or "").lower()).strip()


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
        if token == part_id or any(alias.strip() == token or alias.strip() in token for alias in aliases):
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
    blob = " ".join(str(chunk or "") for chunk in chunks).lower()
    if not blob.strip():
        return []
    hits: list[str] = []
    for part_id, aliases in BODY_PART_ALIASES.items():
        if any(alias.strip() and alias.strip() in blob for alias in aliases):
            hits.append(part_id)
    for part_id, short_aliases in SHORT_WORD_ALIASES.items():
        if part_id in hits:
            continue
        if any(re.search(rf"\b{re.escape(short)}\b", blob) for short in short_aliases):
            hits.append(part_id)
    return hits


def resolve_fact_body_parts(fact: dict) -> list[str]:
    """Prefer Gemini-extracted parts, then deterministic organ mapping, then keyword inference."""
    extracted = normalize_body_parts(fact.get("affected_body_parts") or [])
    mapped = []
    try:
        mapped = normalize_body_parts(organs_for_fact(fact))
    except Exception:
        mapped = []
    canonical_organs = []
    if fact.get("category") in {"diagnosis", "condition"}:
        canonical_organs = normalize_body_parts(organs_for_canonical_disease(fact.get("name") or ""))
    inferred = infer_body_parts_from_text(
        fact.get("name"),
        fact.get("normalized_name"),
        fact.get("value"),
        fact.get("source_text"),
        fact.get("category"),
    )
    combined: list[str] = []
    for part in [*extracted, *canonical_organs, *mapped, *inferred]:
        if part not in combined:
            combined.append(part)
    return combined


def anatomy_regions_for_parts(parts: Iterable[str]) -> list[str]:
    regions: list[str] = []
    for part in normalize_body_parts(parts):
        region = ANATOMY_REGION_FOR_PART.get(part)
        if region and region not in regions:
            regions.append(region)
    return regions
