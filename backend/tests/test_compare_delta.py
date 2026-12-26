"""Unit tests for Before-vs-After Lab & Medication Delta comparison."""

from unittest.mock import MagicMock, patch

from app.services.compare_service import (
    DeltaNarrativeSchema,
    build_deterministic_delta_narrative,
    classify_lab_delta_status,
    compute_before_after_delta,
    compute_before_after_delta_from_facts,
)


def _doc(doc_id: str, filename: str, doc_date: str) -> dict:
    return {
        "id": doc_id,
        "filename": filename,
        "hospital_name": "Apollo Diagnostics",
        "document_date": doc_date,
    }


def test_lab_numeric_deltas_and_improved_worsened_classification():
    before_doc = _doc("doc-1", "Jan_Labs.pdf", "2025-01-10")
    after_doc = _doc("doc-2", "Apr_Labs.pdf", "2025-04-15")

    before_facts = [
        {
            "id": "f-1",
            "document_id": "doc-1",
            "category": "lab",
            "name": "Hemoglobin A1c",
            "normalized_name": "hba1c",
            "value": "8.4",
            "numeric_value": 8.4,
            "unit": "%",
            "reference_range": "4.0 - 5.6",
            "event_date": "2025-01-10",
            "source_page": 1,
            "document": before_doc,
        },
        {
            "id": "f-2",
            "document_id": "doc-1",
            "category": "lab",
            "name": "Serum Creatinine",
            "normalized_name": "creatinine",
            "value": "1.1",
            "numeric_value": 1.1,
            "unit": "mg/dl",
            "reference_range": "0.6 - 1.2",
            "event_date": "2025-01-10",
            "source_page": 2,
            "document": before_doc,
        },
        {
            "id": "f-3",
            "document_id": "doc-1",
            "category": "lab",
            "name": "TSH",
            "normalized_name": "tsh",
            "value": "2.4",
            "numeric_value": 2.4,
            "unit": "uIU/mL",
            "reference_range": "0.4 - 4.0",
            "event_date": "2025-01-10",
            "source_page": 2,
            "document": before_doc,
        },
    ]

    after_facts = [
        {
            "id": "f-4",
            "document_id": "doc-2",
            "category": "lab",
            "name": "HbA1c",
            "normalized_name": "hba1c",
            "value": "6.8",
            "numeric_value": 6.8,
            "unit": "%",
            "reference_range": "4.0 - 5.6",
            "event_date": "2025-04-15",
            "source_page": 1,
            "document": after_doc,
        },
        {
            "id": "f-5",
            "document_id": "doc-2",
            "category": "lab",
            "name": "Creatinine",
            "normalized_name": "creatinine",
            "value": "1.6",
            "numeric_value": 1.6,
            "unit": "mg/dL",
            "reference_range": "0.6 - 1.2",
            "event_date": "2025-04-15",
            "source_page": 1,
            "document": after_doc,
        },
        {
            "id": "f-6",
            "document_id": "doc-2",
            "category": "lab",
            "name": "Thyroid Stimulating Hormone",
            "normalized_name": "tsh",
            "value": "2.5",
            "numeric_value": 2.5,
            "unit": "uIU/mL",
            "reference_range": "0.4 - 4.0",
            "event_date": "2025-04-15",
            "source_page": 1,
            "document": after_doc,
        },
        {
            "id": "f-7",
            "document_id": "doc-2",
            "category": "lab",
            "name": "LDL Cholesterol",
            "normalized_name": "ldl",
            "value": "118",
            "numeric_value": 118.0,
            "unit": "mg/dL",
            "reference_range": "< 100",
            "event_date": "2025-04-15",
            "source_page": 2,
            "document": after_doc,
        },
    ]

    result = compute_before_after_delta_from_facts(
        before_facts=before_facts,
        after_facts=after_facts,
        before_meta={"document_id": "doc-1", "label": "2025-01-10 · Jan_Labs.pdf"},
        after_meta={"document_id": "doc-2", "label": "2025-04-15 · Apr_Labs.pdf"},
    )

    by_key = {l["canonical_key"]: l for l in result["lab_changes"]}
    assert by_key["hba1c"]["status"] == "improved"
    assert by_key["hba1c"]["delta"] == -1.6
    assert by_key["hba1c"]["percent_change"] == -19.0
    assert by_key["hba1c"]["name"] == "HbA1c"

    assert by_key["creatinine"]["status"] == "worsened"
    assert by_key["creatinine"]["delta"] == 0.5
    assert by_key["creatinine"]["percent_change"] == 45.5

    assert by_key["tsh"]["status"] == "stable"
    assert by_key["ldl"]["status"] == "new"

    assert result["summary"]["improved_labs"] == 1
    assert result["summary"]["worsened_labs"] == 1
    assert result["summary"]["stable_labs"] == 1
    assert result["summary"]["new_labs"] == 1


def test_medication_and_diagnosis_diffing_with_brand_normalization():
    before_doc = _doc("doc-1", "Before.pdf", "2025-01-10")
    after_doc = _doc("doc-2", "After.pdf", "2025-04-15")

    before_facts = [
        {
            "id": "m-1",
            "document_id": "doc-1",
            "category": "medication",
            "name": "Glucophage",
            "normalized_name": "metformin",
            "dosage": "500 mg",
            "frequency": "once daily",
            "source_page": 1,
            "document": before_doc,
        },
        {
            "id": "m-2",
            "document_id": "doc-1",
            "category": "medication",
            "name": "Amlodipine",
            "normalized_name": "amlodipine",
            "dosage": "5 mg",
            "frequency": "once daily",
            "source_page": 1,
            "document": before_doc,
        },
        {
            "id": "m-3",
            "document_id": "doc-1",
            "category": "medication",
            "name": "Aspirin",
            "normalized_name": "aspirin",
            "dosage": "75 mg",
            "frequency": "once daily",
            "source_page": 1,
            "document": before_doc,
        },
        {
            "id": "d-1",
            "document_id": "doc-1",
            "category": "diagnosis",
            "name": "T2DM",
            "normalized_name": "type 2 diabetes mellitus",
            "source_page": 1,
            "document": before_doc,
        },
        {
            "id": "d-2",
            "document_id": "doc-1",
            "category": "diagnosis",
            "name": "Acute Bronchitis",
            "normalized_name": "acute bronchitis",
            "source_page": 1,
            "document": before_doc,
        },
    ]

    after_facts = [
        {
            "id": "m-4",
            "document_id": "doc-2",
            "category": "medication",
            "name": "Metformin",
            "normalized_name": "metformin",
            "dosage": "1000 mg",
            "frequency": "twice daily",
            "source_page": 1,
            "document": after_doc,
        },
        {
            "id": "m-5",
            "document_id": "doc-2",
            "category": "medication",
            "name": "Norvasc",
            "normalized_name": "amlodipine",
            "dosage": "5 mg",
            "frequency": "once daily",
            "source_page": 1,
            "document": after_doc,
        },
        {
            "id": "m-6",
            "document_id": "doc-2",
            "category": "medication",
            "name": "Atorvastatin",
            "normalized_name": "atorvastatin",
            "dosage": "20 mg",
            "frequency": "at night",
            "source_page": 2,
            "document": after_doc,
        },
        {
            "id": "d-3",
            "document_id": "doc-2",
            "category": "diagnosis",
            "name": "Type 2 Diabetes Mellitus",
            "normalized_name": "type 2 diabetes mellitus",
            "source_page": 1,
            "document": after_doc,
        },
        {
            "id": "d-4",
            "document_id": "doc-2",
            "category": "diagnosis",
            "name": "Hyperlipidemia",
            "normalized_name": "dyslipidemia",
            "source_page": 1,
            "document": after_doc,
        },
    ]

    result = compute_before_after_delta_from_facts(
        before_facts=before_facts,
        after_facts=after_facts,
        before_meta={"document_id": "doc-1", "label": "Before"},
        after_meta={"document_id": "doc-2", "label": "After"},
    )

    meds = result["medication_changes"]
    assert [m["canonical_key"] for m in meds["added"]] == ["atorvastatin"]
    assert [m["canonical_key"] for m in meds["stopped"]] == ["aspirin"]
    assert [m["canonical_key"] for m in meds["dose_changed"]] == ["metformin"]
    assert [m["canonical_key"] for m in meds["continued"]] == ["amlodipine"]

    diags = result["diagnosis_changes"]
    assert [d["canonical_key"] for d in diags["new"]] == ["dyslipidemia"]
    assert [d["canonical_key"] for d in diags["resolved_or_absent"]] == ["acute bronchitis"]
    assert [d["canonical_key"] for d in diags["ongoing"]] == ["type 2 diabetes mellitus"]

    assert result["summary"]["added_meds"] == 1
    assert result["summary"]["stopped_meds"] == 1
    assert result["summary"]["dose_changed_meds"] == 1
    assert result["summary"]["continued_meds"] == 1


def test_classify_lab_delta_status_without_reference_range_and_qualitative():
    assert (
        classify_lab_delta_status(
            canonical_key="hdl",
            before_value="38",
            after_value="52",
            before_num=38.0,
            after_num=52.0,
            reference_range=None,
            percent_change=36.8,
        )
        == "improved"
    )
    assert (
        classify_lab_delta_status(
            canonical_key="ldl",
            before_value="110",
            after_value="145",
            before_num=110.0,
            after_num=145.0,
            reference_range=None,
            percent_change=31.8,
        )
        == "worsened"
    )
    assert (
        classify_lab_delta_status(
            canonical_key="hbsag",
            before_value="Positive",
            after_value="Negative",
            before_num=None,
            after_num=None,
            reference_range=None,
        )
        == "improved"
    )


def test_gemini_fallback_and_success_in_before_after_delta():
    docs = [
        {"id": "doc-1", "filename": "Jan.pdf", "hospital_name": "Clinic A", "document_date": "2025-01-01", "created_at": "2025-01-01T00:00:00Z", "processing_status": "done"},
        {"id": "doc-2", "filename": "Jun.pdf", "hospital_name": "Clinic A", "document_date": "2025-06-01", "created_at": "2025-06-01T00:00:00Z", "processing_status": "done"},
    ]
    facts = [
        {
            "id": "f-1",
            "document_id": "doc-1",
            "verification_status": "verified",
            "category": "lab",
            "name": "HbA1c",
            "normalized_name": "hba1c",
            "value": "8.0",
            "numeric_value": 8.0,
            "unit": "%",
            "reference_range": "4.0 - 5.6",
            "event_date": "2025-01-01",
            "source_page": 1,
            "document": docs[0],
        },
        {
            "id": "f-2",
            "document_id": "doc-2",
            "verification_status": "verified",
            "category": "lab",
            "name": "HbA1c",
            "normalized_name": "hba1c",
            "value": "6.5",
            "numeric_value": 6.5,
            "unit": "%",
            "reference_range": "4.0 - 5.6",
            "event_date": "2025-06-01",
            "source_page": 1,
            "document": docs[1],
        },
    ]

    class _Query:
        def __init__(self, data):
            self._data = data
        def select(self, *_a, **_kw): return self
        def eq(self, *_a, **_kw): return self
        def neq(self, *_a, **_kw): return self
        def in_(self, *_a, **_kw): return self
        def order(self, *_a, **_kw): return self
        def limit(self, *_a, **_kw): return self
        def upsert(self, *_a, **_kw): return self
        def execute(self):
            m = MagicMock()
            m.data = self._data
            return m

    class _FakeSB:
        def table(self, name: str):
            if name == "medical_documents":
                return _Query(docs)
            if name == "medical_facts":
                return _Query(facts)
            return _Query([])

    # 1. Gemini failure -> graceful deterministic fallback
    with patch("app.services.compare_service.get_supabase_admin", return_value=_FakeSB()), patch(
        "app.services.compare_service.generate_structured_json",
        side_effect=RuntimeError("429 quota"),
    ):
        res = compute_before_after_delta(patient_id="pat-1", include_narrative=True)
        assert res["mode"] == "delta"
        assert res["model_used"] == "deterministic"
        assert "1 lab(s) improved" in res["clinical_takeaway"]
        assert len(res["highlights"]) >= 1

    # 2. Gemini 3.5 Flash success -> uses AI takeaway & model_used
    ai_res = DeltaNarrativeSchema(
        clinical_takeaway="HbA1c improved from 8.0% to 6.5% (-18.8%) between Jan.pdf [p.1] and Jun.pdf [p.1].",
        highlights=["HbA1c dropped 8.0% -> 6.5% (-18.8%) [Jun.pdf, p.1]"],
    )
    with patch("app.services.compare_service.get_supabase_admin", return_value=_FakeSB()), patch(
        "app.services.compare_service.generate_structured_json",
        return_value=(ai_res, "gemini-3.5-flash"),
    ) as mock_gen:
        res = compute_before_after_delta(patient_id="pat-1", include_narrative=True)
        assert res["model_used"] == "gemini-3.5-flash"
        assert "8.0% to 6.5%" in res["clinical_takeaway"]
        assert mock_gen.call_args.kwargs["model"] == "gemini-3.5-flash"
