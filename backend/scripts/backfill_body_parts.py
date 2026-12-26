"""Recompute fact/document body parts and laterality for already stored records."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.auth import get_supabase_admin
from app.services.body_part_mapping import (
    apply_laterality_to_name,
    derive_document_body_parts,
    extract_laterality,
    resolve_fact_body_parts,
)
from app.services.normalizer import canonical_display_name


LATERALITY_CATEGORIES = {"diagnosis", "condition", "observation", "procedure"}


def main() -> None:
    sb = get_supabase_admin()
    documents = sb.table("medical_documents").select("id, filename, diseases").execute().data or []
    print(f"Backfilling {len(documents)} document(s)")
    for doc in documents:
        doc_id = doc["id"]
        pages = (
            sb.table("document_pages")
            .select("page_number, text")
            .eq("document_id", doc_id)
            .execute()
            .data
            or []
        )
        pages_text = {int(row["page_number"]): row.get("text") or "" for row in pages}
        facts = sb.table("medical_facts").select("*").eq("document_id", doc_id).execute().data or []
        updated_facts = []
        for fact in facts:
            page_text = pages_text.get(int(fact.get("source_page") or 1), "")
            category = fact.get("category") or ""
            display_name = fact.get("name") or ""
            laterality = extract_laterality(
                display_name,
                fact.get("source_text"),
                fact.get("value"),
                page_text=page_text,
            )
            sided_finding = category in {"diagnosis", "condition"} or bool(
                __import__("re").search(
                    r"nerve|fracture|dislocation|x-?ray|mri|shoulder|knee|wrist|hand|arm|leg|cheek|facial",
                    f"{display_name} {fact.get('source_text') or ''}",
                    __import__("re").I,
                )
            )
            if laterality and sided_finding and category in LATERALITY_CATEGORIES:
                display_name = apply_laterality_to_name(display_name, laterality)
            payload = {
                **fact,
                "name": display_name,
            }
            parts = resolve_fact_body_parts(payload, page_text=page_text)
            sb.table("medical_facts").update(
                {"name": display_name, "affected_body_parts": parts}
            ).eq("id", fact["id"]).execute()
            updated_facts.append({**payload, "affected_body_parts": parts})

        diseases = []
        for fact in updated_facts:
            if fact.get("category") in {"diagnosis", "condition"}:
                name = fact.get("name")
                if name and name not in diseases:
                    diseases.append(name)
        for disease in doc.get("diseases") or []:
            canon = canonical_display_name("diagnosis", disease)
            page_blob = " ".join(pages_text[p] for p in sorted(pages_text))
            laterality = extract_laterality(disease, page_text=page_blob)
            if laterality:
                canon = apply_laterality_to_name(canon, laterality)
            if canon and canon not in diseases:
                diseases.append(canon)

        chips = derive_document_body_parts(updated_facts, diseases=diseases)
        sb.table("medical_documents").update(
            {"affected_body_parts": chips, "diseases": diseases or doc.get("diseases") or []}
        ).eq("id", doc_id).execute()
        print(f"  {doc.get('filename')}: chips={chips} diseases={diseases}")


if __name__ == "__main__":
    main()
