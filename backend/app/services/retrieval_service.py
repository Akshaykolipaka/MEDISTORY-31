"""Hybrid structured RAG retrieval over stored clinical facts, summaries, and chunks."""

from __future__ import annotations

import re
from typing import Optional

from app.core.auth import get_supabase_admin
from app.services.clinical_scope import (
    filter_clinical_facts,
    filter_clinical_pages,
    filter_processed_documents,
)


def _tokens(question: str, limit: int = 8) -> list[str]:
    return [t for t in re.findall(r"[a-zA-Z0-9]{3,}", (question or "").lower())][:limit]


def load_structured_clinical_context(patient_id: str) -> dict:
    """Load stored structured facts, visits, documents, alerts, and pages. Never reads PDFs."""
    sb = get_supabase_admin()
    try:
        facts = (
            sb.table("medical_facts")
            .select(
                "id, document_id, category, name, normalized_name, value, unit, dosage, frequency, event_date, "
                "source_page, source_text, verification_status, created_at, affected_body_parts, "
                "reference_range, abnormal_flag, numeric_value, start_date, end_date, "
                "document:medical_documents(filename, hospital_name, document_date, processing_status)"
            )
            .eq("patient_id", patient_id)
            .neq("verification_status", "rejected")
            .order("event_date", desc=True)
            .execute()
            .data
            or []
        )
    except Exception:
        facts = (
            sb.table("medical_facts")
            .select(
                "id, document_id, category, name, normalized_name, value, unit, dosage, frequency, event_date, "
                "source_page, source_text, verification_status, created_at, "
                "document:medical_documents(filename, hospital_name, document_date, processing_status)"
            )
            .eq("patient_id", patient_id)
            .neq("verification_status", "rejected")
            .order("event_date", desc=True)
            .execute()
            .data
            or []
        )

    try:
        docs = (
            sb.table("medical_documents")
            .select(
                "id, patient_id, filename, doc_type, hospital_name, document_date, created_at, "
                "processing_status, document_summary, diseases, affected_body_parts"
            )
            .eq("patient_id", patient_id)
            .order("document_date", desc=False)
            .execute()
            .data
            or []
        )
    except Exception:
        docs = (
            sb.table("medical_documents")
            .select("id, patient_id, filename, doc_type, hospital_name, document_date, created_at, processing_status")
            .eq("patient_id", patient_id)
            .order("document_date", desc=False)
            .execute()
            .data
            or []
        )

    visits = (
        sb.table("medical_visits")
        .select("id, document_id, hospital_name, visit_type, visit_date, date_precision")
        .eq("patient_id", patient_id)
        .order("visit_date", desc=False)
        .execute()
        .data
        or []
    )
    docs = filter_processed_documents(docs or [])
    pages = []
    if docs:
        pages = (
            sb.table("document_pages")
            .select("document_id, page_number, text")
            .in_("document_id", [d["id"] for d in docs])
            .order("page_number", desc=False)
            .execute()
            .data
            or []
        )
    alerts = (
        sb.table("discrepancies")
        .select("type, severity, explanation, status")
        .eq("patient_id", patient_id)
        .eq("status", "open")
        .limit(15)
        .execute()
        .data
        or []
    )
    facts = filter_clinical_facts(facts or [], docs)
    pages = filter_clinical_pages(pages, docs)
    visits = [visit for visit in visits if not visit.get("document_id") or str(visit.get("document_id")) in {str(d["id"]) for d in docs}]
    return {
        "facts": facts,
        "documents": docs,
        "visits": visits,
        "pages": pages,
        "alerts": alerts,
    }


def select_relevant_facts(patient_id: str, question: str, all_facts: list[dict]) -> list[dict]:
    """Keep the compact full list when small; otherwise rank by FTS + structured keyword overlap."""
    if len(all_facts) <= 80:
        return all_facts

    sb = get_supabase_admin()
    tokens = _tokens(question, 6)
    matched_ids: set[str] = set()
    if tokens:
        query_str = " | ".join(tokens)
        try:
            fts_rows = (
                sb.table("medical_facts")
                .select("id")
                .eq("patient_id", patient_id)
                .neq("verification_status", "rejected")
                .text_search("name", query_str)
                .limit(50)
                .execute()
                .data
                or []
            )
            matched_ids.update(r["id"] for r in fts_rows)
        except Exception:
            pass

    scored: list[tuple[int, dict]] = []
    for fact in all_facts:
        parts = " ".join(fact.get("affected_body_parts") or [])
        hay = (
            f"{fact.get('category','')} {fact.get('name','')} {fact.get('normalized_name','')} "
            f"{fact.get('value','')} {fact.get('source_text','')} {parts}"
        ).lower()
        category_boost = 2 if fact.get("category") in {"diagnosis", "condition", "medication", "lab"} else 0
        score = (3 if fact["id"] in matched_ids else 0) + sum(1 for t in tokens if t in hay) + category_boost
        scored.append((score, fact))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    selected = [pair[1] for pair in scored[:80]]
    # Always keep core structured facts so large multi-hospital histories do not drop diagnoses/meds/labs.
    selected_ids = {f["id"] for f in selected}
    for fact in all_facts:
        if fact["id"] in selected_ids:
            continue
        if fact.get("category") in {"diagnosis", "condition", "medication", "allergy", "lab"}:
            selected.append(fact)
            selected_ids.add(fact["id"])
        if len(selected) >= 100:
            break
    return selected


def _score_text(question_tokens: list[str], hay: str) -> int:
    lowered = (hay or "").lower()
    return sum(1 for token in question_tokens if token in lowered)


def retrieve_hybrid_chunks(
    *,
    patient_id: str,
    question: str,
    docs_by_id: dict[str, dict],
    pages: list[dict],
    max_chars: int = 8000,
) -> list[dict]:
    """
    Hybrid chunk retrieval:
    1. Postgres FTS over stored document_chunks when the migration is applied
    2. Ranked lexical scoring over stored page text / per-document summaries
    Never re-opens original PDF bytes.
    """
    tokens = _tokens(question, 8)
    selected: list[dict] = []
    seen: set[tuple[str, int, str]] = set()

    sb = get_supabase_admin()
    fts_query = " ".join(tokens)
    if fts_query:
        try:
            rpc_rows = (
                sb.rpc(
                    "search_patient_document_chunks",
                    {"p_patient_id": patient_id, "p_query": fts_query, "p_limit": 12},
                )
                .execute()
                .data
                or []
            )
            for row in rpc_rows:
                doc = docs_by_id.get((row.get("document_id") or "").lower()) or docs_by_id.get(row.get("document_id") or "") or {}
                if not doc:
                    continue
                excerpt = (row.get("text") or "").strip()[:2600]
                key = (row.get("document_id"), int(row.get("page_number") or 1), excerpt[:80])
                if not excerpt or key in seen:
                    continue
                seen.add(key)
                selected.append(
                    {
                        "document_id": row.get("document_id"),
                        "filename": doc.get("filename"),
                        "hospital_name": doc.get("hospital_name"),
                        "document_date": doc.get("document_date"),
                        "page_number": row.get("page_number") or 1,
                        "text": excerpt,
                        "retrieval": "fts_chunk",
                    }
                )
        except Exception:
            pass

    scored: list[tuple[int, dict]] = []
    for page in pages:
        text = (page.get("text") or "").strip()
        if not text:
            continue
        doc = docs_by_id.get((page.get("document_id") or "").lower()) or docs_by_id.get(page.get("document_id") or "") or {}
        hay = f"{doc.get('filename', '')} {doc.get('hospital_name', '')} {doc.get('document_summary', '')} {text}"
        scored.append((_score_text(tokens, hay), page))
    # Include stored per-document summaries as extra retrieval candidates for 20+ report histories.
    for doc_id, doc in docs_by_id.items():
        summary = (doc.get("document_summary") or "").strip()
        if not summary:
            continue
        scored.append(
            (
                _score_text(tokens, f"{doc.get('filename', '')} {doc.get('hospital_name', '')} {summary}") + 1,
                {
                    "document_id": doc.get("id") or doc_id,
                    "page_number": 1,
                    "text": summary,
                    "_from_summary": True,
                },
            )
        )
    scored.sort(key=lambda pair: (-pair[0], pair[1].get("page_number", 1)))

    total_chars = sum(len(item.get("text") or "") for item in selected)
    for score, page in scored:
        if score <= 0 and selected:
            continue
        doc = docs_by_id.get((page.get("document_id") or "").lower()) or docs_by_id.get(page.get("document_id") or "") or {}
        excerpt = (page.get("text") or "").strip()[:2600]
        key = (page.get("document_id"), int(page.get("page_number") or 1), excerpt[:80])
        if not excerpt or key in seen:
            continue
        if total_chars + len(excerpt) > max_chars and selected:
            break
        seen.add(key)
        total_chars += len(excerpt)
        selected.append(
            {
                "document_id": page.get("document_id"),
                "filename": doc.get("filename"),
                "hospital_name": doc.get("hospital_name"),
                "document_date": doc.get("document_date"),
                "page_number": page.get("page_number") or 1,
                "text": excerpt,
                "retrieval": "lexical_page",
            }
        )

    if not selected:
        for page in pages[:6]:
            doc = docs_by_id.get((page.get("document_id") or "").lower()) or {}
            excerpt = (page.get("text") or "").strip()[:1800]
            if not excerpt:
                continue
            selected.append(
                {
                    "document_id": page.get("document_id"),
                    "filename": doc.get("filename"),
                    "hospital_name": doc.get("hospital_name"),
                    "document_date": doc.get("document_date"),
                    "page_number": page.get("page_number") or 1,
                    "text": excerpt,
                    "retrieval": "coverage",
                }
            )
    return selected


def compact_structured_facts(facts: list[dict]) -> list[dict]:
    compact = []
    for fact in facts:
        compact.append(
            {
                "id": fact["id"],
                "document_id": fact.get("document_id"),
                "category": fact["category"],
                "name": fact["name"],
                "value": fact.get("value"),
                "unit": fact.get("unit"),
                "dosage": fact.get("dosage"),
                "frequency": fact.get("frequency"),
                "date": fact.get("event_date") or (fact.get("document") or {}).get("document_date") or "unknown",
                "hospital": (fact.get("document") or {}).get("hospital_name"),
                "source_text": fact.get("source_text"),
                "status": fact.get("verification_status"),
                "document": (fact.get("document") or {}).get("filename"),
                "page": fact.get("source_page"),
                "affected_body_parts": fact.get("affected_body_parts") or [],
                "reference_range": fact.get("reference_range"),
                "abnormal_flag": fact.get("abnormal_flag"),
                "start_date": fact.get("start_date"),
                "end_date": fact.get("end_date"),
            }
        )
    return compact
