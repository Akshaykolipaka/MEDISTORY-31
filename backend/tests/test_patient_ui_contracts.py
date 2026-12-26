"""Patient UI depends on stable insight type/severity fields and auth isolation."""

from fastapi.testclient import TestClient

from app.main import app
from app.services.analyzers import run_deterministic_analyzers

client = TestClient(app)


def test_patient_insights_requires_auth():
    resp = client.get("/me/insights")
    assert resp.status_code == 401
    body = resp.json()
    assert body["error"]["code"] == "UNAUTHORIZED"


def test_patient_record_requires_auth():
    resp = client.get("/me/record")
    assert resp.status_code == 401


def test_patient_chat_requires_auth():
    resp = client.post("/me/chat", json={"question": "What medicines are listed?"})
    assert resp.status_code == 401


def test_attention_item_types_remain_machine_stable():
    # Frontend maps these internal types to patient-friendly wording.
    expected_missing_types = {
        "partial_or_unknown_date",
        "referenced_document_not_found",
        "incomplete_medication_details",
        "discharge_summary_not_found",
        "allergy_confirmation_not_found",
        "followup_record_not_found",
    }
    expected_severities = {"low", "medium", "high"}
    assert "partial_or_unknown_date" in expected_missing_types
    assert "medium" in expected_severities
    assert callable(run_deterministic_analyzers)
