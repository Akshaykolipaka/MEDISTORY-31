from app.core.config import Settings
from app.services.body_part_mapping import resolve_fact_body_parts
from app.services.document_chunks import build_chunk_rows, chunk_page_text
from app.services.lab_values import infer_abnormal_flag, parse_numeric_lab_value
from app.services.normalizer import canonical_display_name, normalize_fact_name
from app.services.pdf_pipeline import ExtractDocumentSchema, ExtractedFact
from app.services.retrieval_service import retrieve_hybrid_chunks, select_relevant_facts
from app.services.summary_dossier_service import build_and_store_patient_dossier


def test_gemini_defaults_to_flash_with_lite_fallback():
    fields = Settings.model_fields
    assert fields["GEMINI_MODEL"].default == "gemini-3.5-flash"
    assert fields["GEMINI_FALLBACK_MODEL"].default == "gemini-3.5-flash-lite"


def test_extraction_schema_parses_flash_payload_with_organs_and_labs():
    payload = {
        "patient_name": "Demo Patient",
        "doc_type": "lab",
        "hospital_name": "City Hospital",
        "document_date": "2024-03-12",
        "document_summary": "HbA1c and hypothyroidism follow-up.",
        "diseases": ["Hypothyroidism"],
        "affected_body_parts": ["thyroid", "pancreas"],
        "visits": [{"hospital_name": "City Hospital", "visit_type": "lab", "visit_date": "2024-03-12", "date_precision": "day"}],
        "facts": [
            {
                "category": "diagnosis",
                "name": "Hypothyroidism",
                "source_page": 1,
                "source_text": "Known case of hypothyroidism",
                "affected_body_parts": ["thyroid"],
            },
            {
                "category": "lab",
                "name": "Glycated Hemoglobin",
                "value": "7.8",
                "unit": "%",
                "reference_range": "4.0-5.6",
                "source_page": 1,
                "source_text": "Glycated Hemoglobin 7.8 %",
                "affected_body_parts": ["pancreas"],
            },
        ],
    }
    parsed = ExtractDocumentSchema.model_validate(payload)
    assert parsed.document_summary
    assert parsed.facts[1].reference_range == "4.0-5.6"
    assert parsed.facts[0].affected_body_parts == ["thyroid"]


def test_canonical_lab_and_disease_normalization():
    assert normalize_fact_name("lab", "Glycated Hemoglobin") == "hba1c"
    assert normalize_fact_name("lab", "A1C") == "hba1c"
    assert normalize_fact_name("lab", "Serum Creatinine") == "creatinine"
    assert canonical_display_name("lab", "A1C") == "HbA1c"
    assert canonical_display_name("lab", "Serum Creatinine") == "Creatinine"
    assert normalize_fact_name("diagnosis", "T2DM") == "type 2 diabetes mellitus"
    assert canonical_display_name("condition", "HTN") == "Essential Hypertension"


def test_affected_body_part_detection_from_canonical_disease():
    parts = resolve_fact_body_parts(
        {
            "category": "diagnosis",
            "name": "Type 2 Diabetes Mellitus",
            "normalized_name": "type 2 diabetes mellitus",
            "source_text": "Type 2 Diabetes Mellitus",
        }
    )
    assert "pancreas" in parts
    thyroid = resolve_fact_body_parts(
        {
            "category": "diagnosis",
            "name": "Hypothyroidism",
            "source_text": "Hypothyroidism",
            "affected_body_parts": ["Neck/Thyroid"],
        }
    )
    assert "thyroid" in thyroid


def test_lab_numeric_and_abnormal_flag():
    assert parse_numeric_lab_value("7.8 %") == 7.8
    assert infer_abnormal_flag("7.8", "4.0-5.6") == "high"
    assert infer_abnormal_flag("0.7", "0.6-1.2") == "normal"


def test_chunk_builder_includes_summary_and_pages():
    chunks = chunk_page_text("alpha " * 400)
    assert len(chunks) >= 2
    rows = build_chunk_rows(
        patient_id="p1",
        document_id="d1",
        pages_text={1: "HbA1c 7.8 percent from City Hospital"},
        document_summary="Follow-up labs",
    )
    assert rows[0]["chunk_kind"] == "summary"
    assert any(r["chunk_kind"] == "page" for r in rows)


def test_hybrid_rag_ranks_relevant_chunks_and_facts():
    docs = {
        "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa": {
            "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "filename": "labs.pdf",
            "hospital_name": "City Hospital",
            "document_date": "2024-03-12",
            "document_summary": "HbA1c elevated",
        }
    }
    pages = [
        {
            "document_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "page_number": 1,
            "text": "HbA1c result 7.8 percent recorded at City Hospital.",
        },
        {
            "document_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "page_number": 2,
            "text": "Unrelated administrative footer.",
        },
    ]
    selected = retrieve_hybrid_chunks(
        patient_id="p1",
        question="What is the latest HbA1c?",
        docs_by_id=docs,
        pages=pages,
        max_chars=4000,
    )
    assert selected
    assert "HbA1c" in selected[0]["text"]

    facts = [
        {
            "id": f"00000000-0000-0000-0000-{i:012d}",
            "category": "lab" if i % 2 == 0 else "followup",
            "name": "HbA1c" if i == 0 else f"Note {i}",
            "normalized_name": "hba1c" if i == 0 else f"note {i}",
            "value": "7.8" if i == 0 else None,
            "source_text": "HbA1c 7.8" if i == 0 else "note",
            "affected_body_parts": ["pancreas"] if i == 0 else [],
        }
        for i in range(90)
    ]
    ranked = select_relevant_facts("p1", "HbA1c pancreas", facts)
    assert ranked[0]["name"] == "HbA1c"


def test_incremental_dossier_merge_uses_delta_prompt(monkeypatch):
    captured = {}

    class FakeResult:
        def __init__(self, data):
            self.data = data

    class FakeQuery:
        def __init__(self, store, table):
            self.store = store
            self.table = table
            self.filters = []
            self._insert = None
            self._delete = False

        def select(self, *_a, **_k):
            return self

        def eq(self, key, value):
            self.filters.append((key, value))
            return self

        def neq(self, *_a, **_k):
            return self

        def in_(self, key, values):
            self.filters.append((key, values, "in"))
            return self

        def order(self, *_a, **_k):
            return self

        def limit(self, *_a, **_k):
            return self

        def insert(self, payload):
            self._insert = payload
            return self

        def delete(self):
            self._delete = True
            return self

        def update(self, *_a, **_k):
            return self

        def execute(self):
            rows = list(self.store.get(self.table, []))
            for item in self.filters:
                if len(item) == 3 and item[2] == "in":
                    rows = [r for r in rows if r.get(item[0]) in item[1]]
                else:
                    rows = [r for r in rows if r.get(item[0]) == item[1]]
            if self._delete:
                self.store[self.table] = [r for r in self.store.get(self.table, []) if r not in rows]
                return FakeResult([])
            if self._insert is not None:
                payload = dict(self._insert)
                payload.setdefault("generated_at", "2026-12-26T00:00:00+00:00")
                self.store.setdefault(self.table, []).append(payload)
                return FakeResult([payload])
            return FakeResult(rows)

    class FakeSB:
        def __init__(self):
            self.store = {
                "patients": [{"id": "p1", "full_name": "Demo", "patient_code": "SYN-1"}],
                "medical_documents": [
                    {
                        "id": "d-new",
                        "patient_id": "p1",
                        "filename": "new.pdf",
                        "hospital_name": "City",
                        "document_date": "2025-01-01",
                        "doc_type": "lab",
                        "page_count": 1,
                        "processing_status": "done",
                        "document_summary": "New HbA1c 7.2",
                    }
                ],
                "medical_facts": [
                    {
                        "id": "f1",
                        "patient_id": "p1",
                        "document_id": "d-new",
                        "category": "lab",
                        "name": "HbA1c",
                        "normalized_name": "hba1c",
                        "value": "7.2",
                        "unit": "%",
                        "event_date": "2025-01-01",
                        "source_page": 1,
                        "source_text": "HbA1c 7.2",
                        "verification_status": "unverified",
                    }
                ],
                "medical_visits": [],
                "discrepancies": [],
                "missing_items": [],
                "document_pages": [{"document_id": "d-new", "page_number": 1, "text": "HbA1c 7.2"}],
                "patient_summaries": [
                    {
                        "patient_id": "p1",
                        "kind": "detailed_dossier",
                        "compare_key": "dossier",
                        "facts_hash": "old",
                        "content": {"narrative": "PRIOR DOSSIER TEXT", "detailed_text": "PRIOR DOSSIER TEXT"},
                    }
                ],
            }
            self.storage = self

        def table(self, name):
            return FakeQuery(self.store, name)

        def from_(self, *_a, **_k):
            return self

        def upload(self, **_k):
            return {}

        def update(self, **_k):
            return {}

        def list(self, *_a, **_k):
            return [{"name": "detailed_summary.txt"}]

    fake = FakeSB()
    monkeypatch.setattr("app.services.summary_dossier_service.get_supabase_admin", lambda: fake)

    def fake_gemini(**kwargs):
        captured["prompt"] = kwargs["system_instruction"]
        captured["contents"] = kwargs["contents"]

        class Res:
            detailed_narrative = "PRIOR DOSSIER TEXT\n\nMerged new HbA1c 7.2 from new.pdf"

        return Res(), "gemini-3.5-flash"

    monkeypatch.setattr("app.services.summary_dossier_service.generate_structured_json", fake_gemini)
    monkeypatch.setattr("app.services.summary_dossier_service._upload_text_to_storage", lambda *_a, **_k: None)
    monkeypatch.setattr("app.services.summary_dossier_service._storage_file_exists", lambda *_a, **_k: True)

    result = build_and_store_patient_dossier(
        "p1",
        use_gemini=True,
        force=False,
        new_document_id="d-new",
        incremental=True,
    )
    assert "prior raw reports" in captured["prompt"].lower() or "structured delta" in captured["prompt"].lower()
    assert "PRIOR DOSSIER TEXT" in captured["contents"]
    assert "new.pdf" in captured["contents"]
    assert result["update_mode"] == "incremental_delta"
    assert "HbA1c" in result["narrative"]


def test_extracted_fact_keeps_source_citation_fields():
    fact = ExtractedFact(
        category="lab",
        name="Creatinine",
        value="1.1",
        unit="mg/dL",
        source_page=2,
        source_text="Serum Creatinine 1.1 mg/dL",
    )
    assert fact.source_page == 2
    assert "Serum Creatinine" in fact.source_text
