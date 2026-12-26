import pymupdf

from app.routers.documents import coerce_upload_to_pdf
from app.services.pdf_pipeline import _is_patient_identity_mismatch
from app.services.summary_dossier_service import cached_summary_if_fresh


def _png_bytes() -> bytes:
    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 48, 32), 1)
    return pix.tobytes("png")


def _jpeg_bytes() -> bytes:
    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 48, 32), 0)
    return pix.tobytes("jpeg")


def test_jpeg_and_png_uploads_convert_to_pdf():
    for raw in (_png_bytes(), _jpeg_bytes()):
        pdf = coerce_upload_to_pdf(raw)
        assert pdf[:4] == b"%PDF"
        doc = pymupdf.open(stream=pdf, filetype="pdf")
        assert doc.page_count == 1
        doc.close()


def test_identity_mismatch_is_detected_without_blocking_token_overlap():
    warning = _is_patient_identity_mismatch("Rohan Sharma", None, {"full_name": "AKSHAY KOLIPAKA"})
    assert warning and "identity" in warning.lower()
    assert _is_patient_identity_mismatch("Akhil Kumar", None, {"full_name": "Akhil"}) is None


def test_cached_summary_returns_only_when_data_version_matches(monkeypatch):
    store = {
        "patients": [{"id": "p1", "data_version": 4}],
        "patient_summaries": [
            {
                "patient_id": "p1",
                "kind": "brief",
                "compare_key": "brief",
                "generated_at": "2026-12-26T10:00:00+00:00",
                "content": {"overview": "Stored brief", "data_version": 4},
            }
        ],
    }

    class Result:
        def __init__(self, data):
            self.data = data

    class Query:
        def __init__(self, table):
            self.table = table
            self.filters = []

        def select(self, *_a, **_k):
            return self

        def eq(self, key, value):
            self.filters.append((key, value))
            return self

        def limit(self, _n):
            return self

        def execute(self):
            rows = store[self.table]
            matched = [row for row in rows if all(row.get(k) == v for k, v in self.filters)]
            return Result(matched)

    class Fake:
        def table(self, name):
            return Query(name)

    fake = Fake()
    hit = cached_summary_if_fresh(fake, "p1", "brief", "brief")
    assert hit["overview"] == "Stored brief"
    assert hit["cached"] is True

    store["patients"][0]["data_version"] = 5
    assert cached_summary_if_fresh(fake, "p1", "brief", "brief") is None
