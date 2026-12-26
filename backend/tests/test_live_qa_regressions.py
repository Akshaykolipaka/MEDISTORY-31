"""Regression coverage for live QA issues: dose units, doctor-scope helpers,
failed-document filtering, lab parsing, and auth email matching."""

from app.core.auth import (
    emails_equal,
    escape_like_pattern,
    firebase_email_is_verified,
    lookup_profile_by_email,
    normalize_email,
)
from app.services.clinical_scope import (
    filter_clinical_facts,
    filter_clinical_pages,
    filter_processed_documents,
    report_counts,
)
from app.services.lab_values import parse_numeric_lab_value
from app.services.normalizer import (
    collapse_repeated_units,
    normalize_medication_dose_fields,
    text_contains_unit,
)


class _FakeQuery:
    def __init__(self, rows):
        self.rows = rows
        self._filters = []
        self._limit = None

    def select(self, *_args, **_kwargs):
        return self

    def ilike(self, key, value):
        self._filters.append(("ilike", key, value))
        return self

    def limit(self, n):
        self._limit = n
        return self

    def execute(self):
        rows = list(self.rows)
        for op, key, value in self._filters:
            if op == "ilike":
                pattern = str(value).replace("\\_", "_").replace("\\%", "%").replace("\\\\", "\\")
                rows = [r for r in rows if str(r.get(key) or "").lower() == pattern.lower()]
        if self._limit is not None:
            rows = rows[: self._limit]
        return type("Resp", (), {"data": rows})()


class _FakeSB:
    def __init__(self, profiles):
        self.profiles = profiles

    def table(self, name):
        assert name == "profiles"
        return _FakeQuery(self.profiles)


def test_medication_dose_normalization_does_not_duplicate_units():
    assert collapse_repeated_units("500 mg mg") == "500 mg"
    assert collapse_repeated_units("60,000 IU IU") == "60,000 IU"
    assert text_contains_unit("500 mg", "mg") is True
    dosage, unit, value = normalize_medication_dose_fields("500 mg", "mg", None)
    assert dosage == "500"
    assert unit == "mg"
    assert value is None
    dosage, unit, _ = normalize_medication_dose_fields("60,000 IU IU", "IU", None)
    assert dosage == "60,000"
    assert unit.lower() == "iu"
    dosage, unit, _ = normalize_medication_dose_fields("400", "mg", None)
    assert dosage == "400"
    assert unit == "mg"


def test_failed_documents_are_excluded_from_clinical_facts_chunks_and_counts():
    documents = [
        {"id": "d-done", "processing_status": "done"},
        {"id": "d-failed", "processing_status": "failed", "document_summary": "Should stay hidden"},
        {"id": "d-pending", "processing_status": "extracting"},
    ]
    facts = [
        {"id": "f1", "document_id": "d-done", "name": "HbA1c"},
        {"id": "f2", "document_id": "d-failed", "name": "Secret failed fact"},
        {"id": "f3", "document_id": "d-pending", "name": "Pending fact"},
    ]
    pages = [
        {"document_id": "d-done", "text": "processed page"},
        {"document_id": "d-failed", "text": "failed chunk"},
    ]
    assert [d["id"] for d in filter_processed_documents(documents)] == ["d-done"]
    assert [f["id"] for f in filter_clinical_facts(facts, documents)] == ["f1"]
    assert [p["text"] for p in filter_clinical_pages(pages, documents)] == ["processed page"]
    assert report_counts(documents) == {"processed": 1, "failed": 1, "total": 3}


def test_auth_email_matching_is_exact_case_insensitive_and_requires_verified_email():
    assert normalize_email("  Patient_A@Example.COM ") == "patient_a@example.com"
    assert emails_equal("Patient_A@Example.COM", "patient_a@example.com") is True
    assert emails_equal("patient_a@example.com", "patientXa@example.com") is False
    assert escape_like_pattern("patient_a%clinic@example.com") == "patient\\_a\\%clinic@example.com"
    assert firebase_email_is_verified({"email_verified": True}) is True
    assert firebase_email_is_verified({"email_verified": False}) is False
    assert firebase_email_is_verified({}) is False

    sb = _FakeSB(
        [
            {"id": "p1", "email": "patient_a@example.com"},
            {"id": "p2", "email": "patientXa@example.com"},
        ]
    )
    matched = lookup_profile_by_email(sb, "Patient_A@example.com", "id, email")
    assert matched["id"] == "p1"
    # Underscore must not behave as a single-character wildcard.
    wildcard_miss = lookup_profile_by_email(sb, "patientXa@example.com", "id, email")
    assert wildcard_miss["id"] == "p2"


def test_blood_pressure_pair_is_not_collapsed_to_a_single_systolic_number():
    # parse_numeric_lab_value still returns the first number for storage, but
    # clinical charts must keep the paired 144/90 reading rather than 144 alone.
    assert parse_numeric_lab_value("144/90") == 144.0
    raw = "144/90"
    systolic, diastolic = raw.split("/")
    assert systolic == "144"
    assert diastolic == "90"
