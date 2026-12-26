"""Persist overlapping document chunks used by hybrid structured RAG."""

from __future__ import annotations

from typing import Optional


CHUNK_SIZE = 900
CHUNK_OVERLAP = 120


def chunk_page_text(text: str, *, chunk_size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> list[str]:
    cleaned = " ".join((text or "").split())
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]
    chunks: list[str] = []
    start = 0
    while start < len(cleaned):
        end = min(len(cleaned), start + chunk_size)
        chunks.append(cleaned[start:end])
        if end >= len(cleaned):
            break
        start = max(0, end - overlap)
    return chunks


def build_chunk_rows(
    *,
    patient_id: str,
    document_id: str,
    pages_text: dict[int, str],
    document_summary: Optional[str] = None,
) -> list[dict]:
    rows: list[dict] = []
    chunk_index = 0
    if (document_summary or "").strip():
        rows.append(
            {
                "patient_id": patient_id,
                "document_id": document_id,
                "page_number": 1,
                "chunk_index": chunk_index,
                "chunk_kind": "summary",
                "text": document_summary.strip()[:4000],
            }
        )
        chunk_index += 1
    for page_number in sorted(pages_text):
        for piece in chunk_page_text(pages_text[page_number]):
            rows.append(
                {
                    "patient_id": patient_id,
                    "document_id": document_id,
                    "page_number": page_number,
                    "chunk_index": chunk_index,
                    "chunk_kind": "page",
                    "text": piece,
                }
            )
            chunk_index += 1
    return rows


def replace_document_chunks(sb, *, patient_id: str, document_id: str, rows: list[dict]) -> bool:
    """Idempotently replace chunks for one document. Returns False if the table is not migrated yet."""
    try:
        sb.table("document_chunks").delete().eq("document_id", document_id).execute()
        if rows:
            sb.table("document_chunks").insert(rows).execute()
        return True
    except Exception:
        return False
