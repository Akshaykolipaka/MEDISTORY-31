"""Keep clinical reads scoped to successfully processed documents."""

from __future__ import annotations

from typing import Iterable, Optional

PROCESSED_STATUS = "done"


def document_is_processed(doc: Optional[dict]) -> bool:
    if not doc:
        return False
    status = str(doc.get("processing_status") or "").strip().lower()
    # Missing status is treated as eligible so older rows without the column still load.
    if not status:
        return True
    return status == PROCESSED_STATUS


def processed_document_ids(documents: Optional[Iterable[dict]]) -> set[str]:
    ids: set[str] = set()
    for doc in documents or []:
        if document_is_processed(doc) and doc.get("id"):
            ids.add(str(doc["id"]))
    return ids


def filter_processed_documents(documents: Optional[Iterable[dict]]) -> list[dict]:
    return [doc for doc in (documents or []) if document_is_processed(doc)]


def filter_clinical_facts(
    facts: Optional[Iterable[dict]],
    documents: Optional[Iterable[dict]],
) -> list[dict]:
    """Drop facts whose parent document is not processing_status=done."""
    docs = list(documents or [])
    allowed = processed_document_ids(docs)
    scoped: list[dict] = []
    for fact in facts or []:
        doc_id = fact.get("document_id")
        if not doc_id:
            scoped.append(fact)
            continue
        if str(doc_id) in allowed:
            scoped.append(fact)
    return scoped


def filter_clinical_pages(
    pages: Optional[Iterable[dict]],
    documents: Optional[Iterable[dict]],
) -> list[dict]:
    allowed = processed_document_ids(documents)
    return [page for page in (pages or []) if str(page.get("document_id") or "") in allowed]


def report_counts(documents: Optional[Iterable[dict]]) -> dict[str, int]:
    docs = [doc for doc in (documents or []) if doc]
    processed = sum(1 for doc in docs if str(doc.get("processing_status") or "").lower() == PROCESSED_STATUS)
    failed = sum(1 for doc in docs if str(doc.get("processing_status") or "").lower() == "failed")
    return {
        "processed": processed,
        "failed": failed,
        "total": len(docs),
    }
