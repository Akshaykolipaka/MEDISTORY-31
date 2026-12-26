from datetime import date, datetime
import hashlib
import json
import re
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from app.core.auth import get_supabase_admin
from app.core.security import AppError
from app.prompts.loader import load_prompt
from app.services.gemini_client import generate_structured_json
from app.services.lab_values import infer_abnormal_flag, parse_numeric_lab_value
from app.services.normalizer import (
    canonical_display_name,
    normalize_fact_name,
    normalize_unit,
)

_RANGE_RE = re.compile(
    r"(?P<low>-?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(?P<high>-?\d+(?:\.\d+)?)",
    re.I,
)
_LT_RE = re.compile(r"(?:<|less than|under)\s*(?P<high>-?\d+(?:\.\d+)?)", re.I)
_GT_RE = re.compile(r"(?:>|greater than|over)\s*(?P<low>-?\d+(?:\.\d+)?)", re.I)

# Used only when a lab has no reference_range and no abnormal_flag.
_LOWER_IS_BETTER_LABS = {
    "hba1c",
    "fasting glucose",
    "ldl",
    "triglycerides",
    "total cholesterol",
    "vldl",
    "creatinine",
    "uric acid",
    "crp",
    "esr",
    "alt",
    "ast",
    "sgpt",
    "sgot",
    "bilirubin",
    "total bilirubin",
}
_HIGHER_IS_BETTER_LABS = {
    "hdl",
    "egfr",
}


class CompareNarrativeSchema(BaseModel):
    neutral_narrative: str


class DeltaNarrativeSchema(BaseModel):
    clinical_takeaway: str
    highlights: list[str] = Field(default_factory=list)


def compute_facts_hash(facts: list[dict], discrepancies: list[dict], missing: list[dict]) -> str:
    payload = {
        "facts": sorted(
            [
                (
                    f["id"],
                    f["verification_status"],
                    f["normalized_name"],
                    f.get("value"),
                    f.get("dosage"),
                    f.get("event_date"),
                )
                for f in facts
            ]
        ),
        "disc": sorted([(d["id"], d["status"]) for d in discrepancies]),
        "miss": sorted([(m["id"], m["status"]) for m in missing]),
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def _parse_date(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    try:
        return datetime.strptime(val[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _numeric_value(fact: dict) -> Optional[float]:
    raw_num = fact.get("numeric_value")
    if isinstance(raw_num, (int, float)) and not isinstance(raw_num, bool):
        return float(raw_num)
    return parse_numeric_lab_value(fact.get("value"))


def _distance_from_reference_range(value: float, reference_range: Optional[str]) -> Optional[float]:
    ref = (reference_range or "").strip()
    if not ref:
        return None
    range_match = _RANGE_RE.search(ref)
    if range_match:
        low = float(range_match.group("low"))
        high = float(range_match.group("high"))
        if low > high:
            low, high = high, low
        if low <= value <= high:
            return 0.0
        return (low - value) if value < low else (value - high)
    lt_match = _LT_RE.search(ref)
    if lt_match:
        high = float(lt_match.group("high"))
        return 0.0 if value < high else (value - high)
    gt_match = _GT_RE.search(ref)
    if gt_match:
        low = float(gt_match.group("low"))
        return 0.0 if value > low else (low - value)
    return None


def classify_lab_delta_status(
    *,
    canonical_key: str,
    before_value: Optional[str],
    after_value: Optional[str],
    before_num: Optional[float],
    after_num: Optional[float],
    reference_range: Optional[str],
    before_flag: Optional[str] = None,
    after_flag: Optional[str] = None,
    percent_change: Optional[float] = None,
) -> Literal["improved", "worsened", "stable", "changed"]:
    """Deterministic clinical direction classifier for before-vs-after lab changes."""
    if before_num is not None and after_num is not None:
        inferred_b = infer_abnormal_flag(before_value, reference_range, before_flag)
        inferred_a = infer_abnormal_flag(after_value, reference_range, after_flag)

        if abs(after_num - before_num) <= 1e-6:
            return "stable"

        dist_b = _distance_from_reference_range(before_num, reference_range)
        dist_a = _distance_from_reference_range(after_num, reference_range)
        if dist_b is not None and dist_a is not None:
            if dist_b == 0.0 and dist_a == 0.0:
                return "stable"
            if dist_a + 1e-6 < dist_b:
                return "improved"
            if dist_a > dist_b + 1e-6:
                return "worsened"
            return "stable"

        abn_states = {"high", "low", "abnormal", "critical"}
        b_is_abn = (inferred_b or "") in abn_states
        a_is_abn = (inferred_a or "") in abn_states
        if b_is_abn and inferred_a == "normal":
            return "improved"
        if inferred_b == "normal" and a_is_abn:
            return "worsened"

        if percent_change is not None and abs(percent_change) < 2.0:
            return "stable"

        if canonical_key in _LOWER_IS_BETTER_LABS:
            return "improved" if after_num < before_num else "worsened"
        if canonical_key in _HIGHER_IS_BETTER_LABS:
            return "improved" if after_num > before_num else "worsened"

        return "changed"

    b_text = (before_value or "").strip().lower()
    a_text = (after_value or "").strip().lower()
    if b_text == a_text:
        return "stable"
    if b_text in {"positive", "reactive", "detected", "present"} and a_text in {
        "negative",
        "non-reactive",
        "not detected",
        "absent",
    }:
        return "improved"
    if b_text in {"negative", "non-reactive", "not detected", "absent"} and a_text in {
        "positive",
        "reactive",
        "detected",
        "present",
    }:
        return "worsened"
    return "changed"


def _fact_citation(fact: dict) -> dict:
    doc = fact.get("document") or {}
    return {
        "fact_id": fact.get("id"),
        "document_id": fact.get("document_id") or doc.get("id"),
        "filename": doc.get("filename"),
        "hospital_name": doc.get("hospital_name"),
        "event_date": fact.get("event_date") or doc.get("document_date"),
        "source_page": fact.get("source_page") or 1,
        "source_quote": fact.get("source_quote"),
    }


def _norm_regimen_text(val: Optional[str]) -> str:
    return re.sub(r"\s+", " ", (val or "").strip().lower())


def _med_signature(fact: dict) -> tuple[str, str]:
    return (
        _norm_regimen_text(fact.get("dosage")),
        _norm_regimen_text(fact.get("frequency")),
    )


def _format_num(val: Optional[float]) -> Optional[float]:
    if val is None:
        return None
    rounded = round(val, 2)
    return 0.0 if rounded == 0 else rounded


def build_deterministic_delta_narrative(delta_payload: dict) -> tuple[str, list[str]]:
    """Fallback narrative when Gemini is unavailable or rate-limited."""
    before_label = delta_payload.get("before", {}).get("label") or "Before"
    after_label = delta_payload.get("after", {}).get("label") or "After"
    summary = delta_payload.get("summary") or {}

    parts = [
        f"Comparing {before_label} to {after_label}: "
        f"{summary.get('improved_labs', 0)} lab(s) improved, "
        f"{summary.get('worsened_labs', 0)} worsened, and "
        f"{summary.get('stable_labs', 0)} remained stable."
    ]
    med_bits = []
    if summary.get("added_meds"):
        med_bits.append(f"{summary['added_meds']} added")
    if summary.get("stopped_meds"):
        med_bits.append(f"{summary['stopped_meds']} stopped")
    if summary.get("dose_changed_meds"):
        med_bits.append(f"{summary['dose_changed_meds']} dose-adjusted")
    if med_bits:
        parts.append("Medications: " + ", ".join(med_bits) + ".")
    else:
        parts.append("No medication additions, stops, or dose adjustments were recorded between these reports.")

    highlights: list[str] = []
    for lab in (delta_payload.get("lab_changes") or []):
        if lab.get("status") in {"worsened", "improved"}:
            unit = f" {lab['unit']}" if lab.get("unit") else ""
            pct = f" ({lab['percent_change']:+.1f}%)" if lab.get("percent_change") is not None else ""
            cite = lab.get("after_citation") or {}
            cite_tag = f" [{cite.get('filename')}, p.{cite.get('source_page', 1)}]" if cite.get("filename") else ""
            highlights.append(
                f"{lab['name']} {lab['status']}: {lab.get('before_value')}{unit} -> {lab.get('after_value')}{unit}{pct}{cite_tag}"
            )
        if len(highlights) >= 3:
            break

    meds = delta_payload.get("medication_changes") or {}
    for item in (meds.get("added") or [])[:1]:
        dose = f" ({item['after_dosage']})" if item.get("after_dosage") else ""
        highlights.append(f"New medication: {item['name']}{dose}")
    for item in (meds.get("stopped") or [])[:1]:
        highlights.append(f"Stopped medication: {item['name']}")
    for item in (meds.get("dose_changed") or [])[:1]:
        highlights.append(
            f"Dose changed: {item['name']} ({item.get('before_dosage') or '—'} -> {item.get('after_dosage') or '—'})"
        )

    return " ".join(parts), highlights[:4]


def compute_before_after_delta_from_facts(
    *,
    before_facts: list[dict],
    after_facts: list[dict],
    before_meta: dict,
    after_meta: dict,
) -> dict:
    """Pure deterministic before-vs-after lab, medication, and diagnosis delta calculator."""
    # 1. Labs (include category == 'lab' and numeric 'observation' vitals)
    def _index_labs(rows: list[dict]) -> dict[str, dict]:
        indexed: dict[str, dict] = {}
        for f in rows:
            if f.get("category") not in ("lab", "observation"):
                continue
            key = normalize_fact_name("lab", f.get("name") or f.get("normalized_name") or "")
            if not key:
                continue
            # Keep the latest entry within the same report if duplicated
            indexed[key] = f
        return indexed

    labs_before = _index_labs(before_facts)
    labs_after = _index_labs(after_facts)

    lab_changes: list[dict] = []
    for key in sorted(set(labs_before.keys()) | set(labs_after.keys())):
        fb = labs_before.get(key)
        fa = labs_after.get(key)

        if fb and fa:
            b_num = _numeric_value(fb)
            a_num = _numeric_value(fa)
            delta = _format_num(a_num - b_num) if (b_num is not None and a_num is not None) else None
            pct: Optional[float] = None
            if b_num is not None and a_num is not None and b_num != 0:
                pct = round(((a_num - b_num) / abs(b_num)) * 100.0, 1)

            ref_range = fa.get("reference_range") or fb.get("reference_range")
            status = classify_lab_delta_status(
                canonical_key=key,
                before_value=fb.get("value"),
                after_value=fa.get("value"),
                before_num=b_num,
                after_num=a_num,
                reference_range=ref_range,
                before_flag=fb.get("abnormal_flag"),
                after_flag=fa.get("abnormal_flag"),
                percent_change=pct,
            )
            lab_changes.append(
                {
                    "canonical_key": key,
                    "name": canonical_display_name("lab", fa.get("name") or fb.get("name") or key),
                    "before_value": fb.get("value"),
                    "after_value": fa.get("value"),
                    "before_numeric": b_num,
                    "after_numeric": a_num,
                    "unit": normalize_unit(fa.get("unit") or fb.get("unit")) or fa.get("unit") or fb.get("unit"),
                    "delta": delta,
                    "percent_change": pct,
                    "reference_range": ref_range,
                    "before_flag": infer_abnormal_flag(fb.get("value"), ref_range, fb.get("abnormal_flag")),
                    "after_flag": infer_abnormal_flag(fa.get("value"), ref_range, fa.get("abnormal_flag")),
                    "status": status,
                    "before_citation": _fact_citation(fb),
                    "after_citation": _fact_citation(fa),
                }
            )
        elif fa and not fb:
            a_num = _numeric_value(fa)
            ref_range = fa.get("reference_range")
            lab_changes.append(
                {
                    "canonical_key": key,
                    "name": canonical_display_name("lab", fa.get("name") or key),
                    "before_value": None,
                    "after_value": fa.get("value"),
                    "before_numeric": None,
                    "after_numeric": a_num,
                    "unit": normalize_unit(fa.get("unit")) or fa.get("unit"),
                    "delta": None,
                    "percent_change": None,
                    "reference_range": ref_range,
                    "before_flag": None,
                    "after_flag": infer_abnormal_flag(fa.get("value"), ref_range, fa.get("abnormal_flag")),
                    "status": "new",
                    "before_citation": None,
                    "after_citation": _fact_citation(fa),
                }
            )

    status_rank = {"worsened": 0, "improved": 1, "changed": 2, "stable": 3, "new": 4}
    lab_changes.sort(key=lambda item: (status_rank.get(item["status"], 9), item["name"].lower()))

    # 2. Medications
    def _index_meds(rows: list[dict]) -> dict[str, dict]:
        indexed: dict[str, dict] = {}
        for f in rows:
            if f.get("category") != "medication":
                continue
            key = normalize_fact_name("medication", f.get("name") or f.get("normalized_name") or "")
            if not key:
                continue
            indexed[key] = f
        return indexed

    meds_before = _index_meds(before_facts)
    meds_after = _index_meds(after_facts)

    med_groups: dict[str, list[dict]] = {
        "added": [],
        "stopped": [],
        "dose_changed": [],
        "continued": [],
    }
    for key in sorted(set(meds_before.keys()) | set(meds_after.keys())):
        fb = meds_before.get(key)
        fa = meds_after.get(key)
        if fa and not fb:
            med_groups["added"].append(
                {
                    "canonical_key": key,
                    "name": fa.get("name") or key,
                    "before_dosage": None,
                    "after_dosage": fa.get("dosage"),
                    "before_frequency": None,
                    "after_frequency": fa.get("frequency"),
                    "before_citation": None,
                    "after_citation": _fact_citation(fa),
                }
            )
        elif fb and not fa:
            med_groups["stopped"].append(
                {
                    "canonical_key": key,
                    "name": fb.get("name") or key,
                    "before_dosage": fb.get("dosage"),
                    "after_dosage": None,
                    "before_frequency": fb.get("frequency"),
                    "after_frequency": None,
                    "before_citation": _fact_citation(fb),
                    "after_citation": None,
                }
            )
        elif fb and fa:
            sig_b = _med_signature(fb)
            sig_a = _med_signature(fa)
            bucket = "dose_changed" if sig_b != sig_a else "continued"
            med_groups[bucket].append(
                {
                    "canonical_key": key,
                    "name": fa.get("name") or fb.get("name") or key,
                    "before_dosage": fb.get("dosage"),
                    "after_dosage": fa.get("dosage"),
                    "before_frequency": fb.get("frequency"),
                    "after_frequency": fa.get("frequency"),
                    "before_citation": _fact_citation(fb),
                    "after_citation": _fact_citation(fa),
                }
            )

    # 3. Diagnoses / Conditions
    def _index_diagnoses(rows: list[dict]) -> dict[str, dict]:
        indexed: dict[str, dict] = {}
        for f in rows:
            if f.get("category") not in ("diagnosis", "condition"):
                continue
            key = normalize_fact_name("diagnosis", f.get("name") or f.get("normalized_name") or "")
            if not key:
                continue
            indexed[key] = f
        return indexed

    diag_before = _index_diagnoses(before_facts)
    diag_after = _index_diagnoses(after_facts)

    diag_groups: dict[str, list[dict]] = {
        "new": [],
        "resolved_or_absent": [],
        "ongoing": [],
    }
    for key in sorted(set(diag_before.keys()) | set(diag_after.keys())):
        fb = diag_before.get(key)
        fa = diag_after.get(key)
        if fa and not fb:
            diag_groups["new"].append(
                {
                    "canonical_key": key,
                    "name": canonical_display_name("diagnosis", fa.get("name") or key),
                    "before_citation": None,
                    "after_citation": _fact_citation(fa),
                }
            )
        elif fb and not fa:
            diag_groups["resolved_or_absent"].append(
                {
                    "canonical_key": key,
                    "name": canonical_display_name("diagnosis", fb.get("name") or key),
                    "before_citation": _fact_citation(fb),
                    "after_citation": None,
                }
            )
        elif fb and fa:
            diag_groups["ongoing"].append(
                {
                    "canonical_key": key,
                    "name": canonical_display_name("diagnosis", fa.get("name") or fb.get("name") or key),
                    "before_citation": _fact_citation(fb),
                    "after_citation": _fact_citation(fa),
                }
            )

    summary = {
        "improved_labs": sum(1 for l in lab_changes if l["status"] == "improved"),
        "worsened_labs": sum(1 for l in lab_changes if l["status"] == "worsened"),
        "stable_labs": sum(1 for l in lab_changes if l["status"] == "stable"),
        "changed_labs": sum(1 for l in lab_changes if l["status"] == "changed"),
        "new_labs": sum(1 for l in lab_changes if l["status"] == "new"),
        "added_meds": len(med_groups["added"]),
        "stopped_meds": len(med_groups["stopped"]),
        "dose_changed_meds": len(med_groups["dose_changed"]),
        "continued_meds": len(med_groups["continued"]),
        "new_diagnoses": len(diag_groups["new"]),
        "resolved_diagnoses": len(diag_groups["resolved_or_absent"]),
        "ongoing_diagnoses": len(diag_groups["ongoing"]),
    }

    return {
        "mode": "delta",
        "insufficient_data": False,
        "snapshot_a_label": before_meta.get("label") or "Before",
        "snapshot_b_label": after_meta.get("label") or "After",
        "before": before_meta,
        "after": after_meta,
        "summary": summary,
        "lab_changes": lab_changes,
        "medication_changes": med_groups,
        "diagnosis_changes": diag_groups,
    }


def list_compare_options(patient_id: str) -> dict:
    """Return chronologically ordered reports available for Before-vs-After comparison."""
    sb = get_supabase_admin()
    docs = (
        sb.table("medical_documents")
        .select("id, filename, hospital_name, document_date, created_at, processing_status")
        .eq("patient_id", patient_id)
        .execute()
        .data
        or []
    )
    facts = (
        sb.table("medical_facts")
        .select("id, document_id, category, event_date")
        .eq("patient_id", patient_id)
        .neq("verification_status", "rejected")
        .execute()
        .data
        or []
    )

    counts_by_doc: dict[str, dict[str, Any]] = {}
    for f in facts:
        doc_id = f.get("document_id")
        if not doc_id:
            continue
        bucket = counts_by_doc.setdefault(
            doc_id,
            {"fact_count": 0, "lab_count": 0, "medication_count": 0, "diagnosis_count": 0, "dates": []},
        )
        bucket["fact_count"] += 1
        cat = f.get("category")
        if cat in ("lab", "observation"):
            bucket["lab_count"] += 1
        elif cat == "medication":
            bucket["medication_count"] += 1
        elif cat in ("diagnosis", "condition"):
            bucket["diagnosis_count"] += 1
        if f.get("event_date"):
            bucket["dates"].append(f["event_date"][:10])

    options: list[dict] = []
    for doc in docs:
        if doc.get("processing_status") == "failed":
            continue
        doc_id = doc["id"]
        stats = counts_by_doc.get(doc_id, {})
        fact_dates = sorted(stats.get("dates") or [])
        effective_date = (
            (doc.get("document_date") or "")[:10]
            or (fact_dates[0] if fact_dates else "")
            or (doc.get("created_at") or "")[:10]
            or None
        )
        filename = doc.get("filename") or "Uploaded Report"
        hospital = doc.get("hospital_name")
        date_prefix = effective_date or "Undated"
        label = f"{date_prefix} · {filename}"
        if hospital:
            label = f"{date_prefix} · {filename} ({hospital})"

        options.append(
            {
                "document_id": doc_id,
                "label": label,
                "filename": filename,
                "hospital_name": hospital,
                "date": effective_date,
                "created_at": doc.get("created_at"),
                "fact_count": stats.get("fact_count", 0),
                "lab_count": stats.get("lab_count", 0),
                "medication_count": stats.get("medication_count", 0),
                "diagnosis_count": stats.get("diagnosis_count", 0),
            }
        )

    options.sort(key=lambda o: (o.get("date") or "9999-99-99", o.get("created_at") or "", o["filename"].lower()))

    default_before = options[0]["document_id"] if len(options) >= 2 else None
    default_after = options[-1]["document_id"] if len(options) >= 2 else None
    return {
        "options": options,
        "total": len(options),
        "default_before_doc_id": default_before,
        "default_after_doc_id": default_after,
    }


def compute_before_after_delta(
    *,
    patient_id: str,
    before_doc_id: Optional[str] = None,
    after_doc_id: Optional[str] = None,
    include_narrative: bool = True,
) -> dict:
    """Compute Before-vs-After Lab, Medication, and Diagnosis delta between two reports."""
    sb = get_supabase_admin()
    opt_res = list_compare_options(patient_id)
    options = opt_res["options"]

    if len(options) < 2:
        return {
            "mode": "delta",
            "insufficient_data": True,
            "message": "At least 2 uploaded reports are needed for Before-vs-After comparison.",
            "snapshot_a_label": "Before",
            "snapshot_b_label": "After",
            "before": options[0] if options else None,
            "after": None,
            "options": options,
            "summary": {
                "improved_labs": 0,
                "worsened_labs": 0,
                "stable_labs": 0,
                "changed_labs": 0,
                "new_labs": 0,
                "added_meds": 0,
                "stopped_meds": 0,
                "dose_changed_meds": 0,
                "continued_meds": 0,
                "new_diagnoses": 0,
                "resolved_diagnoses": 0,
                "ongoing_diagnoses": 0,
            },
            "lab_changes": [],
            "medication_changes": {"added": [], "stopped": [], "dose_changed": [], "continued": []},
            "diagnosis_changes": {"new": [], "resolved_or_absent": [], "ongoing": []},
            "clinical_takeaway": "Upload at least two medical reports to see lab trends, medication changes, and diagnosis deltas.",
            "neutral_narrative": "Upload at least two medical reports to see lab trends, medication changes, and diagnosis deltas.",
            "highlights": [],
            "model_used": "deterministic",
            "cached": False,
        }

    by_id = {o["document_id"]: o for o in options}
    resolved_before_id = before_doc_id or opt_res["default_before_doc_id"]
    resolved_after_id = after_doc_id or opt_res["default_after_doc_id"]

    if resolved_before_id not in by_id:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "Selected 'Before' report was not found for this patient")
    if resolved_after_id not in by_id:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "Selected 'After' report was not found for this patient")
    if resolved_before_id == resolved_after_id:
        raise AppError(422, "SAME_DOCUMENT", "Please choose two different reports for Before and After")

    facts = (
        sb.table("medical_facts")
        .select("*, document:medical_documents(id, filename, hospital_name, document_date)")
        .eq("patient_id", patient_id)
        .in_("document_id", [resolved_before_id, resolved_after_id])
        .neq("verification_status", "rejected")
        .order("event_date", desc=False)
        .execute()
        .data
        or []
    )
    discrepancies = (
        sb.table("discrepancies").select("id, status").eq("patient_id", patient_id).execute().data or []
    )
    missing = (
        sb.table("missing_items")
        .select("id, status")
        .eq("patient_id", patient_id)
        .eq("status", "open")
        .execute()
        .data
        or []
    )

    before_facts = [f for f in facts if f.get("document_id") == resolved_before_id]
    after_facts = [f for f in facts if f.get("document_id") == resolved_after_id]

    delta_payload = compute_before_after_delta_from_facts(
        before_facts=before_facts,
        after_facts=after_facts,
        before_meta=by_id[resolved_before_id],
        after_meta=by_id[resolved_after_id],
    )
    delta_payload["options"] = options

    compare_key = f"delta:v1:{resolved_before_id}:{resolved_after_id}"
    facts_hash = compute_facts_hash(facts, discrepancies, missing)
    cached = (
        sb.table("patient_summaries")
        .select("*")
        .eq("patient_id", patient_id)
        .eq("kind", "compare")
        .eq("compare_key", compare_key)
        .eq("facts_hash", facts_hash)
        .limit(1)
        .execute()
        .data
    )
    if cached:
        cached_content = dict(cached[0]["content"])
        cached_content["options"] = options
        return cached_content

    clinical_takeaway, highlights = build_deterministic_delta_narrative(delta_payload)
    model_used = "deterministic"

    if include_narrative:
        try:
            prompt_payload = {
                "before": delta_payload["before"],
                "after": delta_payload["after"],
                "summary": delta_payload["summary"],
                "lab_changes": delta_payload["lab_changes"][:25],
                "medication_changes": delta_payload["medication_changes"],
                "diagnosis_changes": delta_payload["diagnosis_changes"],
            }
            res, used = generate_structured_json(
                system_instruction=load_prompt("compare_delta_v1.txt"),
                contents=f"Before-vs-After deterministic delta JSON:\n{json.dumps(prompt_payload)}",
                response_schema=DeltaNarrativeSchema,
                thinking_level="LOW",
                model="gemini-3.5-flash",
            )
            if (res.clinical_takeaway or "").strip():
                clinical_takeaway = res.clinical_takeaway.strip()
                highlights = [h.strip() for h in (res.highlights or []) if (h or "").strip()][:4] or highlights
                model_used = used
        except Exception:
            pass

    delta_payload["clinical_takeaway"] = clinical_takeaway
    delta_payload["neutral_narrative"] = clinical_takeaway
    delta_payload["highlights"] = highlights
    delta_payload["model_used"] = model_used
    delta_payload["cached"] = False

    to_cache = {k: v for k, v in delta_payload.items() if k != "options"}
    to_cache["cached"] = True
    try:
        sb.table("patient_summaries").upsert(
            {
                "patient_id": patient_id,
                "kind": "compare",
                "compare_key": compare_key,
                "facts_hash": facts_hash,
                "content": to_cache,
            },
            on_conflict="patient_id,kind,compare_key,facts_hash",
        ).execute()
    except Exception:
        pass

    return delta_payload


def compute_compare_diff(
    *,
    patient_id: str,
    mode: Literal["year", "visit", "last-visit", "delta", "before_after"],
    target_year: Optional[int] = None,
    visit_id: Optional[str] = None,
    before_doc_id: Optional[str] = None,
    after_doc_id: Optional[str] = None,
    include_narrative: bool = True,
) -> dict:
    """Deterministic snapshot diff engine supporting delta, year, visit, and last-visit modes."""
    if mode in ("delta", "before_after"):
        return compute_before_after_delta(
            patient_id=patient_id,
            before_doc_id=before_doc_id,
            after_doc_id=after_doc_id,
            include_narrative=include_narrative,
        )

    sb = get_supabase_admin()
    facts = (
        sb.table("medical_facts")
        .select("*, document:medical_documents(id, filename, hospital_name, document_date)")
        .eq("patient_id", patient_id)
        .neq("verification_status", "rejected")
        .order("event_date", desc=False)
        .execute()
        .data
        or []
    )
    visits = (
        sb.table("medical_visits")
        .select("*, document:medical_documents(id, filename, hospital_name, document_date)")
        .eq("patient_id", patient_id)
        .order("visit_date", desc=False)
        .execute()
        .data
        or []
    )
    missing = (
        sb.table("missing_items")
        .select("*")
        .eq("patient_id", patient_id)
        .eq("status", "open")
        .execute()
        .data
        or []
    )
    discrepancies = (
        sb.table("discrepancies").select("id, status").eq("patient_id", patient_id).execute().data or []
    )

    dated_facts = [f for f in facts if f.get("event_date")]
    dated_visits = [v for v in visits if v.get("visit_date")]

    if mode == "year":
        if not target_year:
            years = sorted({int(f["event_date"][:4]) for f in dated_facts})
            target_year = years[0] if years else datetime.now().year
        cutoff = date(target_year, 12, 31)
        label_a = f"Through {target_year}"
        label_b = "Latest Records"
        snap_a_facts = [f for f in dated_facts if (_parse_date(f["event_date"]) or date.max) <= cutoff]
        snap_b_facts = dated_facts
        snap_a_visits = [v for v in dated_visits if (_parse_date(v["visit_date"]) or date.max) <= cutoff]
        snap_b_visits = dated_visits
        compare_key = f"year:{target_year}"
    elif mode == "visit":
        if not visit_id:
            if not dated_visits:
                raise AppError(422, "NO_VISITS", "No dated visits available to compare")
            chosen = dated_visits[0]
        else:
            matches = [v for v in visits if v["id"] == visit_id]
            if not matches:
                raise AppError(404, "VISIT_NOT_FOUND", "Selected visit not found")
            chosen = matches[0]
        cutoff = _parse_date(chosen.get("visit_date")) or date.min
        label_a = f"Visit {chosen.get('visit_date') or 'Unknown'} ({chosen.get('hospital_name') or 'Clinic'})"
        label_b = "Latest Records"
        snap_a_facts = [f for f in dated_facts if (_parse_date(f["event_date"]) or date.max) <= cutoff]
        snap_b_facts = dated_facts
        snap_a_visits = [v for v in dated_visits if (_parse_date(v["visit_date"]) or date.max) <= cutoff]
        snap_b_visits = dated_visits
        compare_key = f"visit:{chosen['id']}"
    else:  # last-visit
        unique_dates = sorted({v["visit_date"] for v in dated_visits if v.get("visit_date")})
        if len(unique_dates) < 2:
            # Fall back to unique fact dates if fewer than 2 visit dates
            unique_dates = sorted({f["event_date"] for f in dated_facts if f.get("event_date")})
        if len(unique_dates) >= 2:
            prev_cutoff = _parse_date(unique_dates[-2]) or date.min
            latest_cutoff = _parse_date(unique_dates[-1]) or date.max
            label_a = f"Previous Snapshot ({unique_dates[-2]})"
            label_b = f"Latest Snapshot ({unique_dates[-1]})"
        else:
            prev_cutoff = date.min
            latest_cutoff = date.max
            label_a = "Prior Snapshot"
            label_b = "Latest Snapshot"
        snap_a_facts = [f for f in dated_facts if (_parse_date(f["event_date"]) or date.max) <= prev_cutoff]
        snap_b_facts = [f for f in dated_facts if (_parse_date(f["event_date"]) or date.max) <= latest_cutoff]
        snap_a_visits = [v for v in dated_visits if (_parse_date(v["visit_date"]) or date.max) <= prev_cutoff]
        snap_b_visits = [v for v in dated_visits if (_parse_date(v["visit_date"]) or date.max) <= latest_cutoff]
        compare_key = "last-visit"

    # Build deterministic diff sections
    a_fact_ids = {f["id"] for f in snap_a_facts}
    delta_facts = [f for f in snap_b_facts if f["id"] not in a_fact_ids]

    new_conditions = [
        {
            "fact_id": f["id"],
            "name": f["name"],
            "event_date": f.get("event_date"),
            "document_id": f["document_id"],
            "source_page": f["source_page"],
        }
        for f in delta_facts
        if f["category"] in ("diagnosis", "condition")
    ]

    # Medication changes: started, stopped, dose_changed
    meds_a = {f["normalized_name"]: f for f in snap_a_facts if f["category"] == "medication"}
    meds_b_all = [f for f in snap_b_facts if f["category"] == "medication"]
    meds_b_latest: dict[str, dict] = {}
    for f in meds_b_all:
        meds_b_latest[f["normalized_name"]] = f

    med_changes = []
    for norm_name, f_b in meds_b_latest.items():
        if norm_name not in meds_a:
            med_changes.append(
                {
                    "change_type": "started",
                    "medication": f_b["name"],
                    "from_dosage": None,
                    "to_dosage": f_b.get("dosage"),
                    "event_date": f_b.get("event_date"),
                    "fact_id": f_b["id"],
                    "document_id": f_b["document_id"],
                    "source_page": f_b["source_page"],
                }
            )
        else:
            f_a = meds_a[norm_name]
            if (f_a.get("dosage") or "").lower() != (f_b.get("dosage") or "").lower():
                med_changes.append(
                    {
                        "change_type": "dose_changed",
                        "medication": f_b["name"],
                        "from_dosage": f_a.get("dosage"),
                        "to_dosage": f_b.get("dosage"),
                        "event_date": f_b.get("event_date"),
                        "fact_id": f_b["id"],
                        "document_id": f_b["document_id"],
                        "source_page": f_b["source_page"],
                    }
                )
    for norm_name, f_a in meds_a.items():
        if norm_name not in meds_b_latest:
            med_changes.append(
                {
                    "change_type": "stopped",
                    "medication": f_a["name"],
                    "from_dosage": f_a.get("dosage"),
                    "to_dosage": None,
                    "event_date": f_a.get("event_date"),
                    "fact_id": f_a["id"],
                    "document_id": f_a["document_id"],
                    "source_page": f_a["source_page"],
                }
            )

    new_procedures = [
        {
            "fact_id": f["id"],
            "name": f["name"],
            "event_date": f.get("event_date"),
            "document_id": f["document_id"],
            "source_page": f["source_page"],
        }
        for f in delta_facts
        if f["category"] == "procedure"
    ]

    allergy_updates = [
        {
            "fact_id": f["id"],
            "name": f["name"],
            "event_date": f.get("event_date"),
            "document_id": f["document_id"],
            "source_page": f["source_page"],
        }
        for f in delta_facts
        if f["category"] == "allergy"
    ]

    lab_changes = [
        {
            "fact_id": f["id"],
            "name": f["name"],
            "value": f.get("value"),
            "unit": f.get("unit"),
            "event_date": f.get("event_date"),
            "document_id": f["document_id"],
            "source_page": f["source_page"],
        }
        for f in delta_facts
        if f["category"] == "lab"
    ]

    a_visit_ids = {v["id"] for v in snap_a_visits}
    new_visits = [
        {
            "visit_id": v["id"],
            "visit_type": v["visit_type"],
            "hospital_name": v.get("hospital_name"),
            "visit_date": v.get("visit_date"),
            "document_id": v["document_id"],
        }
        for v in snap_b_visits
        if v["id"] not in a_visit_ids
    ]

    missing_followups = [
        {
            "missing_id": m["id"],
            "description": m["description"],
            "priority": m["priority"],
        }
        for m in missing
        if m["type"] in ("followup_record_not_found", "discharge_summary_not_found", "referenced_document_not_found")
    ]

    diff_payload = {
        "mode": mode,
        "snapshot_a_label": label_a,
        "snapshot_b_label": label_b,
        "new_conditions": new_conditions,
        "medication_changes": med_changes,
        "new_procedures": new_procedures,
        "allergy_updates": allergy_updates,
        "lab_changes": lab_changes,
        "new_visits": new_visits,
        "missing_followups": missing_followups,
    }

    facts_hash = compute_facts_hash(facts, discrepancies, missing)
    cached = (
        sb.table("patient_summaries")
        .select("*")
        .eq("patient_id", patient_id)
        .eq("kind", "compare")
        .eq("compare_key", compare_key)
        .eq("facts_hash", facts_hash)
        .limit(1)
        .execute()
        .data
    )
    if cached:
        return cached[0]["content"]

    neutral_narrative = ""
    if include_narrative:
        try:
            res, _ = generate_structured_json(
                system_instruction=load_prompt("compare_narrative_v1.txt"),
                contents=f"Deterministic comparison diff:\n{json.dumps(diff_payload)}",
                response_schema=CompareNarrativeSchema,
                thinking_level="LOW",
                model="gemini-3.5-flash",
            )
            neutral_narrative = res.neutral_narrative
        except Exception:
            neutral_narrative = (
                f"Comparison from {label_a} to {label_b}: {len(new_conditions)} new conditions, "
                f"{len(med_changes)} medication changes, {len(lab_changes)} lab entries, and {len(new_visits)} visits."
            )

    diff_payload["neutral_narrative"] = neutral_narrative
    diff_payload["cached"] = False

    sb.table("patient_summaries").upsert(
        {
            "patient_id": patient_id,
            "kind": "compare",
            "compare_key": compare_key,
            "facts_hash": facts_hash,
            "content": {**diff_payload, "cached": True},
        },
        on_conflict="patient_id,kind,compare_key,facts_hash",
    ).execute()

    return diff_payload
