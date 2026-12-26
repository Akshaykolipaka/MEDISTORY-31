from io import BytesIO
from uuid import uuid4

from PIL import Image
import pymupdf

from app.services.chat_service import (
    dedupe_citations_one_per_document,
    resolve_citations_server_side,
)
from app.services.deterministic_extractor import deterministic_extract_document
from app.services.image_preprocess import (
    auto_orient_image_bytes,
    estimate_blur_score,
    preprocess_for_vision,
    read_exif_orientation,
)
from app.services.lab_values import enrich_lab_fields, extract_reference_range, infer_abnormal_flag
from app.services.normalizer import normalize_date_and_precision, normalize_fact_name
from app.services.pdf_pipeline import _is_patient_identity_mismatch, _verify_quote_and_bbox
from app.services.prescription_parser import (
    enrich_extracted_medications,
    normalize_frequency,
    parse_prescription_line,
)
from app.services.retrieval_service import retrieve_hybrid_chunks, select_relevant_facts
from app.services.summary_dossier_service import build_and_store_patient_dossier
from app.services.brief_service import get_or_generate_patient_brief
from app.services.pdf_pipeline import ExtractedFact


def _jpeg_with_orientation(width=120, height=60, orientation=6, fill=(40, 40, 40)) -> bytes:
    image = Image.new("RGB", (width, height), fill)
    for x in range(10, width - 10):
        image.putpixel((x, height // 2), (240, 240, 240))
    exif = image.getexif()
    exif[274] = orientation
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=70, exif=exif)
    return buffer.getvalue()


def _blurry_low_contrast_jpeg() -> bytes:
    image = Image.new("RGB", (220, 140), (168, 168, 168))
    for y in range(40, 100):
        for x in range(20, 200):
            if (x + y) % 7 == 0:
                image.putpixel((x, y), (150, 150, 150))
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=35)
    return buffer.getvalue()


def test_exif_auto_orientation_swaps_phone_photo_axes():
    raw = _jpeg_with_orientation(orientation=6)
    assert read_exif_orientation(raw) == 6
    oriented = auto_orient_image_bytes(raw)
    image = Image.open(BytesIO(oriented))
    assert image.size[0] < image.size[1]


def test_preprocess_for_vision_normalizes_blurry_whatsapp_photo():
    raw = _blurry_low_contrast_jpeg()
    before = estimate_blur_score(raw) or 0
    processed, mime = preprocess_for_vision(raw, "image/jpeg")
    assert mime == "image/jpeg"
    assert processed[:2] == b"\xff\xd8"
    after = estimate_blur_score(processed) or 0
    image = Image.open(BytesIO(processed))
    assert max(image.size) <= 1600
    assert after >= before


def test_prescription_dosage_frequency_and_indian_slots():
    assert normalize_frequency("OD") == "once daily"
    assert normalize_frequency("BD") == "twice daily"
    assert normalize_frequency("TDS") == "three times daily"
    assert normalize_frequency("QID") == "four times daily"
    assert normalize_frequency("HS") == "at bedtime"
    assert normalize_frequency("SOS") == "as needed"
    assert "1-0-1" in (normalize_frequency("1-0-1") or "")
    assert "morning" in (normalize_frequency("1-0-0") or "")
    assert "night" in (normalize_frequency("0-0-1") or "")

    parsed = parse_prescription_line("Tab Glycomet 500 mg 1-0-1 after food x 5 days")
    assert parsed["dosage"] and "500" in parsed["dosage"]
    assert parsed["frequency"] and "1-0-1" in parsed["frequency"]
    assert parsed["timing"] == "after food"
    assert parsed["duration"] == "5 days"

    fact = ExtractedFact(
        category="medication",
        name="Glycomet",
        source_page=1,
        source_text="Tab Glycomet 500 mg",
    )
    enriched = enrich_extracted_medications(
        [fact],
        {1: "Rx 12/03/2024\nTab Glycomet 500 mg 1-0-1 after food x 5 days"},
    )[0]
    assert enriched.dosage and "500" in enriched.dosage
    assert enriched.frequency and "1-0-1" in enriched.frequency
    assert normalize_fact_name("medication", "Glycomet") == "metformin"


def test_indian_prescription_dates_are_parsed():
    iso, precision = normalize_date_and_precision("12/03/2024", "unknown")
    assert iso == "2024-03-12"
    assert precision == "day"
    iso, precision = normalize_date_and_precision("12 Mar 2024", "day")
    assert iso == "2024-03-12"


def test_lab_reference_ranges_and_high_low_flags():
    assert extract_reference_range("HbA1c 7.8 % (4.0-5.6)") == "4.0-5.6"
    assert extract_reference_range("Creatinine 1.8 mg/dL Ref: 0.6-1.2 H") == "0.6-1.2"
    ref, flag = enrich_lab_fields(
        value="7.8",
        reference_range=None,
        abnormal_flag=None,
        source_text="HbA1c 7.8 % (4.0-5.6) H",
    )
    assert ref == "4.0-5.6"
    assert flag == "high"
    ref, flag = enrich_lab_fields(
        value="0.4",
        reference_range="0.6-1.2",
        abnormal_flag=None,
        source_text="Creatinine 0.4 mg/dL",
    )
    assert flag == "low"
    assert infer_abnormal_flag("1.0", "0.6-1.2") == "normal"


def test_deterministic_extractor_keeps_rx_frequency_and_lab_range():
    pages = {
        1: (
            "City Hospital prescription date 12/03/2024\n"
            "Tab Glycomet 500 mg BD after food x 5 days\n"
            "HbA1c 7.8 % (4.0-5.6) H\n"
        )
    }
    extracted = deterministic_extract_document(pages, "rx.jpg")
    meds = [f for f in extracted.facts if f.category == "medication"]
    labs = [f for f in extracted.facts if f.category == "lab"]
    assert meds
    assert meds[0].dosage and "500" in meds[0].dosage
    assert meds[0].frequency and ("twice daily" in meds[0].frequency or "BD" in meds[0].frequency)
    assert labs
    assert labs[0].reference_range == "4.0-5.6"
    assert labs[0].abnormal_flag == "high"
    assert extracted.document_date == "2024-03-12"


def test_unmatched_quote_stays_uncertain():
    pdf = pymupdf.open()
    page = pdf.new_page()
    page.insert_text((72, 72), "Metformin 500 mg once daily")
    pages_text = {1: "Metformin 500 mg once daily"}
    matched_page, is_matched, bbox = _verify_quote_and_bbox(pdf, pages_text, 1, "Insulin glargine 10 units")
    pdf.close()
    assert is_matched is False
    assert bbox is None
    assert matched_page == 1


def test_identity_mismatch_warning_is_preserved():
    warning = _is_patient_identity_mismatch("Rohan Sharma", None, {"full_name": "Meera Iyer"})
    assert warning and "identity" in warning.lower()


class _FakeResult:
    def __init__(self, data):
        self.data = data


class _FakeQuery:
    def __init__(self, store, table):
        self.store = store
        self.table = table
        self.filters = []
        self.neq_filters = []
        self.in_filters = []
        self._insert = None
        self._delete = False
        self._limit = None

    def select(self, *_a, **_k):
        return self

    def eq(self, key, value):
        self.filters.append((key, value))
        return self

    def neq(self, key, value):
        self.neq_filters.append((key, value))
        return self

    def in_(self, key, values):
        self.in_filters.append((key, set(values)))
        return self

    def order(self, *_a, **_k):
        return self

    def limit(self, n):
        self._limit = n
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
        for key, value in self.filters:
            rows = [r for r in rows if r.get(key) == value]
        for key, value in self.neq_filters:
            rows = [r for r in rows if r.get(key) != value]
        for key, values in self.in_filters:
            rows = [r for r in rows if r.get(key) in values]
        if self._delete:
            keep = [r for r in self.store.get(self.table, []) if r not in rows]
            self.store[self.table] = keep
            return _FakeResult([])
        if self._insert is not None:
            payload = dict(self._insert)
            payload.setdefault("id", str(uuid4()))
            payload.setdefault("generated_at", "2026-12-26T00:00:00+00:00")
            self.store.setdefault(self.table, []).append(payload)
            return _FakeResult([payload])
        if self._limit is not None:
            rows = rows[: self._limit]
        return _FakeResult(rows)


class _FakeSB:
    def __init__(self, store):
        self.store = store
        self.storage = self

    def table(self, name):
        return _FakeQuery(self.store, name)

    def from_(self, *_a, **_k):
        return self

    def upload(self, **_k):
        return {}

    def update(self, **_k):
        return {}

    def list(self, *_a, **_k):
        return [{"name": "detailed_summary.txt"}]


def test_incremental_brief_and_dossier_reuse_prior_summaries(monkeypatch):
    store = {
        "patients": [{"id": "p1", "full_name": "Demo", "patient_code": "SYN-1", "data_version": 8}],
        "medical_documents": [
            {
                "id": "d-old",
                "patient_id": "p1",
                "filename": "old.pdf",
                "hospital_name": "Hospital A",
                "document_date": "2024-01-01",
                "doc_type": "lab",
                "page_count": 1,
                "processing_status": "done",
                "document_summary": "Prior HbA1c 8.1",
            },
            {
                "id": "d-new",
                "patient_id": "p1",
                "filename": "new.pdf",
                "hospital_name": "Hospital B",
                "document_date": "2025-01-01",
                "doc_type": "lab",
                "page_count": 1,
                "processing_status": "done",
                "document_summary": "New HbA1c 7.2",
            },
        ],
        "medical_facts": [
            {
                "id": "f-old",
                "patient_id": "p1",
                "document_id": "d-old",
                "category": "lab",
                "name": "HbA1c",
                "normalized_name": "hba1c",
                "value": "8.1",
                "unit": "%",
                "event_date": "2024-01-01",
                "source_page": 1,
                "source_text": "HbA1c 8.1",
                "verification_status": "unverified",
            },
            {
                "id": "f-new",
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
            },
        ],
        "medical_visits": [],
        "discrepancies": [],
        "missing_items": [],
        "document_pages": [
            {"document_id": "d-old", "page_number": 1, "text": "HbA1c 8.1"},
            {"document_id": "d-new", "page_number": 1, "text": "HbA1c 7.2"},
        ],
        "patient_summaries": [
            {
                "patient_id": "p1",
                "kind": "detailed_dossier",
                "compare_key": "dossier",
                "facts_hash": "old",
                "content": {"narrative": "PRIOR DOSSIER TEXT", "detailed_text": "PRIOR DOSSIER TEXT", "data_version": 7},
            },
            {
                "patient_id": "p1",
                "kind": "brief",
                "compare_key": "brief",
                "facts_hash": "old",
                "content": {"overview": "PRIOR BRIEF TEXT", "data_version": 7},
            },
        ],
    }
    fake = _FakeSB(store)
    captured = {}

    def fake_gemini(**kwargs):
        captured.setdefault("prompts", []).append(kwargs["system_instruction"])
        captured.setdefault("contents", []).append(kwargs["contents"])

        class Res:
            detailed_narrative = "PRIOR DOSSIER TEXT\nMerged new HbA1c 7.2"
            overview = "PRIOR BRIEF TEXT Merged new HbA1c 7.2"

        return Res(), "gemini-3.5-flash"

    monkeypatch.setattr("app.services.summary_dossier_service.get_supabase_admin", lambda: fake)
    monkeypatch.setattr("app.services.brief_service.get_supabase_admin", lambda: fake)
    monkeypatch.setattr("app.services.summary_dossier_service.generate_structured_json", fake_gemini)
    monkeypatch.setattr("app.services.brief_service.generate_structured_json", fake_gemini)
    monkeypatch.setattr("app.services.summary_dossier_service._upload_text_to_storage", lambda *_a, **_k: None)
    monkeypatch.setattr("app.services.summary_dossier_service._storage_file_exists", lambda *_a, **_k: True)

    dossier = build_and_store_patient_dossier(
        "p1",
        use_gemini=True,
        force=False,
        new_document_id="d-new",
        incremental=True,
    )
    brief = get_or_generate_patient_brief(
        "p1",
        force_regenerate=True,
        incremental=True,
        new_document_id="d-new",
    )
    joined_prompts = " ".join(captured["prompts"]).lower()
    joined_contents = " ".join(captured["contents"])
    assert "structured delta" in joined_prompts or "prior raw reports" in joined_prompts
    assert "PRIOR DOSSIER TEXT" in joined_contents
    assert "PRIOR BRIEF TEXT" in joined_contents
    assert "new.pdf" in joined_contents
    assert dossier["update_mode"] == "incremental_delta"
    assert brief["update_mode"] == "incremental_delta"
    assert brief["data_version"] == 8
    assert dossier["data_version"] == 8


def test_hybrid_rag_uses_structured_facts_and_page_chunks():
    docs = {
        f"{i:08d}-aaaa-aaaa-aaaa-aaaaaaaaaaaa": {
            "id": f"{i:08d}-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "filename": f"report-{i}.pdf",
            "hospital_name": f"Hospital {i % 3}",
            "document_date": "2024-03-12",
            "document_summary": "HbA1c elevated" if i == 0 else "Follow-up note",
        }
        for i in range(22)
    }
    pages = [
        {
            "document_id": "00000000-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "page_number": 1,
            "text": "HbA1c result 7.8 percent recorded at Hospital 0.",
        },
        {
            "document_id": "00000001-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "page_number": 1,
            "text": "Unrelated administrative footer.",
        },
    ]
    selected = retrieve_hybrid_chunks(
        patient_id="p1",
        question="What is the latest HbA1c?",
        docs_by_id=docs,
        pages=pages,
        max_chars=8000,
    )
    assert selected
    assert any("HbA1c" in (row.get("text") or "") for row in selected)

    facts = [
        {
            "id": f"00000000-0000-0000-0000-{i:012d}",
            "category": "lab" if i == 0 else ("medication" if i == 1 else "followup"),
            "name": "HbA1c" if i == 0 else ("Metformin" if i == 1 else f"Note {i}"),
            "normalized_name": "hba1c" if i == 0 else ("metformin" if i == 1 else f"note {i}"),
            "value": "7.8" if i == 0 else None,
            "source_text": "HbA1c 7.8" if i == 0 else "note",
            "affected_body_parts": ["pancreas"] if i == 0 else [],
        }
        for i in range(90)
    ]
    ranked = select_relevant_facts("p1", "HbA1c pancreas", facts)
    assert any(f["name"] == "HbA1c" for f in ranked)
    assert any(f["name"] == "Metformin" for f in ranked)


def test_server_side_citation_verification_and_document_dedup(monkeypatch):
    patient_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    other_patient = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
    fact_a = "10000000-0000-0000-0000-000000000001"
    fact_b = "10000000-0000-0000-0000-000000000002"
    foreign = "10000000-0000-0000-0000-000000000099"
    store = {
        "medical_facts": [
            {
                "id": fact_a,
                "patient_id": patient_id,
                "document_id": "d1",
                "category": "lab",
                "name": "HbA1c",
                "value": "7.8",
                "unit": "%",
                "dosage": None,
                "event_date": "2024-03-12",
                "source_page": 1,
                "source_text": "HbA1c 7.8",
                "bbox": None,
                "verification_status": "unverified",
                "document": {"id": "d1", "filename": "labs.pdf", "hospital_name": "City", "document_date": "2024-03-12"},
            },
            {
                "id": fact_b,
                "patient_id": patient_id,
                "document_id": "d1",
                "category": "lab",
                "name": "Creatinine",
                "value": "1.1",
                "unit": "mg/dL",
                "dosage": None,
                "event_date": "2024-03-12",
                "source_page": 1,
                "source_text": "Creatinine 1.1",
                "bbox": None,
                "verification_status": "unverified",
                "document": {"id": "d1", "filename": "labs.pdf", "hospital_name": "City", "document_date": "2024-03-12"},
            },
            {
                "id": foreign,
                "patient_id": other_patient,
                "document_id": "d9",
                "category": "lab",
                "name": "TSH",
                "value": "8.1",
                "verification_status": "unverified",
                "document": {"filename": "other.pdf"},
            },
        ]
    }
    fake = _FakeSB(store)
    monkeypatch.setattr("app.services.chat_service.get_supabase_admin", lambda: fake)

    resolved = resolve_citations_server_side(patient_id, [fact_a, foreign, fact_b, "not-a-uuid"])
    assert [c["fact_id"] for c in resolved] == [fact_a, fact_b]
    deduped = dedupe_citations_one_per_document(resolved)
    assert len(deduped) == 1
    assert deduped[0]["document_id"] == "d1"
