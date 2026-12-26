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

BODY_PART_ALIASES: dict[str, tuple[str, ...]] = {
    "thyroid": ("thyroid", "neck", "endocrine", "hypothyroid", "hyperthyroid", "tsh"),
    "heart": (
        "heart",
        "cardiac",
        "cardio",
        "coronary",
        "circulatory",
        "vascular",
        "hypertension",
        "chest",
    ),
    "pancreas": ("pancreas", "pancreatic", "metabolic", "diabetes", "glucose", "hba1c", "insulin"),
    "kidneys": ("kidney", "kidneys", "renal", "nephro", "creatinine", "egfr"),
    "lungs": ("lung", "lungs", "pulmonary", "respiratory", "asthma", "copd", "bronch"),
    "liver": ("liver", "hepatic", "hepat", "alt", "ast", "bilirubin"),
    "brain": ("brain", "neuro", "nerve", "stroke", "seizure", "migraine", "cns"),
    "bones": ("bone", "bones", "skeletal", "skeleton", "osteo", "fracture", "spine", "joint"),
    "stomach": ("stomach", "gastric", "abdomen", "abdominal", "gi ", "gastro"),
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


def _normalize_token(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (value or "").lower()).strip()


def canonicalize_body_part(raw: str) -> Optional[str]:
    token = _normalize_token(raw)
    if not token:
        return None
    if token in CANONICAL_BODY_PARTS:
        return token
    if token.endswith("s") and token[:-1] in CANONICAL_BODY_PARTS:
        return token[:-1]
    for part_id, aliases in BODY_PART_ALIASES.items():
        if token == part_id or any(alias.strip() == token or alias.strip() in token for alias in aliases):
            return part_id
    return None


def normalize_body_parts(values: Iterable[str] | None) -> list[str]:
    seen: list[str] = []
    for raw in values or []:
        part = canonicalize_body_part(str(raw))
        if part and part not in seen:
            seen.append(part)
    return seen


def infer_body_parts_from_text(*chunks: Optional[str]) -> list[str]:
    blob = " ".join(str(chunk or "") for chunk in chunks).lower()
    hits: list[str] = []
    for part_id, aliases in BODY_PART_ALIASES.items():
        if any(alias.strip() and alias.strip() in blob for alias in aliases):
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
