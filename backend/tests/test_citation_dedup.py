"""Unit tests for verified citation resolution and document-link deduplication."""

from copy import deepcopy

from app.services.chat_service import resolve_citations_server_side, unique_document_citations


PATIENT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
OTHER_PATIENT_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
DOC_RX = "11111111-1111-1111-1111-111111111111"
DOC_LAB = "22222222-2222-2222-2222-222222222222"
FACT_PANTOP = "30000000-0000-0000-0000-000000000001"
FACT_DOLO = "30000000-0000-0000-0000-000000000002"
FACT_ZERODOL = "30000000-0000-0000-0000-000000000003"
FACT_MONTELUK = "30000000-0000-0000-0000-000000000004"
FACT_KATEROL = "30000000-0000-0000-0000-000000000005"
FACT_HBA1C = "30000000-0000-0000-0000-000000000006"
FACT_FOREIGN = "30000000-0000-0000-0000-000000000099"
FACT_REJECTED = "30000000-0000-0000-0000-000000000088"


class FakeResult:
    def __init__(self, data):
        self.data = data


class FakeQuery:
    def __init__(self, store, table):
        self.store = store
        self.table_name = table
        self.filters = []
        self._in = None

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, key, value):
        self.filters.append(("eq", key, value))
        return self

    def neq(self, key, value):
        self.filters.append(("neq", key, value))
        return self

    def in_(self, key, values):
        self._in = (key, {str(v).lower() for v in values})
        return self

    def execute(self):
        rows = []
        for row in self.store.get(self.table_name, []):
            if not self._match(row):
                continue
            rows.append(deepcopy(row))
        return FakeResult(rows)

    def _match(self, row):
        for op, key, value in self.filters:
            current = row.get(key)
            if op == "eq" and current != value:
                return False
            if op == "neq" and current == value:
                return False
        if self._in:
            key, allowed = self._in
            if str(row.get(key) or "").lower() not in allowed:
                return False
        return True


class FakeSupabase:
    def __init__(self, store):
        self.store = store

    def table(self, name):
        return FakeQuery(self.store, name)


def _rx_doc():
    return {
        "id": DOC_RX,
        "filename": "WhatsApp_Image_2026-12-24_at_11.46.38_PM.jpeg.pdf",
        "hospital_name": None,
        "document_date": None,
    }


def _lab_doc():
    return {
        "id": DOC_LAB,
        "filename": "lab_report.pdf",
        "hospital_name": "City Lab",
        "document_date": "2026-01-02",
    }


def _fact(fact_id, document_id, name, source_text, *, patient_id=PATIENT_ID, status="verified", page=1, document=None):
    return {
        "id": fact_id,
        "patient_id": patient_id,
        "document_id": document_id,
        "category": "medication" if name != "HbA1c" else "lab",
        "name": name,
        "value": None,
        "unit": None,
        "dosage": None,
        "event_date": None,
        "source_page": page,
        "source_text": source_text,
        "bbox": {"x": 0.1, "y": 0.2, "w": 0.3, "h": 0.04},
        "verification_status": status,
        "document": document or (_rx_doc() if document_id == DOC_RX else _lab_doc()),
    }


def _store():
    return {
        "medical_facts": [
            _fact(FACT_PANTOP, DOC_RX, "Pantop", "Pantop"),
            _fact(FACT_DOLO, DOC_RX, "Dolo", "Dolo"),
            _fact(FACT_ZERODOL, DOC_RX, "Zerodol", "Zerodol"),
            _fact(FACT_MONTELUK, DOC_RX, "Monteluk", "Monteluk"),
            _fact(FACT_KATEROL, DOC_RX, "Katerol dt", "Katerol dt"),
            _fact(FACT_HBA1C, DOC_LAB, "HbA1c", "HbA1c 7.4", page=2),
            _fact(FACT_FOREIGN, DOC_RX, "Secret", "Secret", patient_id=OTHER_PATIENT_ID),
            _fact(FACT_REJECTED, DOC_RX, "Rejected Med", "Rejected Med", status="rejected"),
        ]
    }


def test_unique_document_citations_collapses_medications_from_same_file():
    citations = [
        {
            "fact_id": FACT_PANTOP,
            "document_id": DOC_RX,
            "document_filename": "WhatsApp_Image_2026-12-24_at_11.46.38_PM.jpeg.pdf",
            "source_page": 1,
            "source_text": "Pantop",
            "citation_label": "WhatsApp_Image_2026-12-24_at_11.46.38_PM.jpeg.pdf · date unknown · p.1",
        },
        {
            "fact_id": FACT_DOLO,
            "document_id": DOC_RX,
            "document_filename": "WhatsApp_Image_2026-12-24_at_11.46.38_PM.jpeg.pdf",
            "source_page": 1,
            "source_text": "Dolo",
            "citation_label": "WhatsApp_Image_2026-12-24_at_11.46.38_PM.jpeg.pdf · date unknown · p.1",
        },
        {
            "fact_id": FACT_HBA1C,
            "document_id": DOC_LAB,
            "document_filename": "lab_report.pdf",
            "source_page": 2,
            "source_text": "HbA1c 7.4",
            "citation_label": "lab_report.pdf · 2026-01-02 · p.2",
        },
    ]
    unique = unique_document_citations(citations)
    assert len(unique) == 2
    assert unique[0]["document_id"] == DOC_RX
    assert unique[0]["fact_id"] == FACT_PANTOP
    assert unique[0]["source_page"] == 1
    assert unique[0]["source_text"] == "Pantop"
    assert unique[1]["document_id"] == DOC_LAB


def test_resolve_citations_keeps_every_verified_fact_then_dedupes_document_links(monkeypatch):
    monkeypatch.setattr("app.services.chat_service.get_supabase_admin", lambda: FakeSupabase(_store()))

    verified = resolve_citations_server_side(
        PATIENT_ID,
        [FACT_PANTOP, FACT_DOLO, FACT_ZERODOL, FACT_MONTELUK, FACT_KATEROL, FACT_HBA1C],
    )
    assert [row["fact_id"] for row in verified] == [
        FACT_PANTOP,
        FACT_DOLO,
        FACT_ZERODOL,
        FACT_MONTELUK,
        FACT_KATEROL,
        FACT_HBA1C,
    ]
    assert len({row["document_id"] for row in verified}) == 2

    unique = unique_document_citations(verified)
    assert len(unique) == 2
    assert unique[0]["document_id"] == DOC_RX
    assert unique[0]["document_filename"] == "WhatsApp_Image_2026-12-24_at_11.46.38_PM.jpeg.pdf"
    assert unique[0]["source_page"] == 1
    assert unique[0]["bbox"]
    assert unique[1]["document_id"] == DOC_LAB
    assert unique[1]["source_page"] == 2


def test_citation_verification_still_drops_foreign_rejected_and_invalid_ids(monkeypatch):
    monkeypatch.setattr("app.services.chat_service.get_supabase_admin", lambda: FakeSupabase(_store()))

    verified = resolve_citations_server_side(
        PATIENT_ID,
        [
            FACT_FOREIGN,
            FACT_REJECTED,
            "not-a-uuid",
            "00000000-0000-0000-0000-000000000000",
            FACT_PANTOP,
            FACT_PANTOP,
        ],
    )
    assert [row["fact_id"] for row in verified] == [FACT_PANTOP]
    unique = unique_document_citations(verified)
    assert len(unique) == 1
    assert unique[0]["document_id"] == DOC_RX
