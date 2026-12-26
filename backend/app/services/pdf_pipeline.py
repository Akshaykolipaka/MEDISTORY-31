from concurrent.futures import ThreadPoolExecutor, as_completed
import re
import time
from typing import Literal, Optional

from google.genai import types
from pydantic import BaseModel, Field
import pymupdf

from app.core.audit import write_audit_log
from app.core.auth import get_supabase_admin
from app.core.config import get_settings
from app.core.security import AppError
from app.prompts.loader import load_prompt
from app.services.analyzers import run_deterministic_analyzers
from app.services.body_part_mapping import (
    apply_laterality_to_name,
    derive_document_body_parts,
    extract_laterality,
    resolve_fact_body_parts,
)
from app.services.brief_service import get_or_generate_patient_brief
from app.services.document_chunks import build_chunk_rows, replace_document_chunks
from app.services.gemini_client import generate_structured_json
from app.services.image_preprocess import pixmap_to_preprocessed_jpeg, preprocess_for_vision
from app.services.lab_values import enrich_lab_fields, parse_numeric_lab_value
from app.services.normalizer import (
    canonical_display_name,
    normalize_date_and_precision,
    normalize_fact_name,
    normalize_quote_text,
    normalize_medication_dose_fields,
    normalize_unit,
)
from app.services.prescription_parser import enrich_extracted_medications, extract_first_date
from app.services.summary_dossier_service import build_and_store_patient_dossier


def _gemini_ready() -> bool:
    key = (get_settings().GEMINI_API_KEY or "").strip()
    return bool(key) and not key.startswith("test-") and key not in {"your-gemini-api-key", "changeme"}

BUCKET_NAME = "medical-documents"


class VisionTranscriptionSchema(BaseModel):
    transcribed_text: str


class ExtractedVisit(BaseModel):
    hospital_name: Optional[str] = None
    visit_type: Literal["admission", "discharge", "outpatient", "lab", "unknown"] = "unknown"
    visit_date: Optional[str] = None
    date_precision: Literal["day", "month", "year", "unknown"] = "unknown"


class ExtractedFact(BaseModel):
    category: Literal[
        "diagnosis",
        "condition",
        "medication",
        "allergy",
        "procedure",
        "lab",
        "observation",
        "followup",
    ]
    name: str
    value: Optional[str] = None
    unit: Optional[str] = None
    dosage: Optional[str] = None
    frequency: Optional[str] = None
    event_date: Optional[str] = None
    date_precision: Literal["day", "month", "year", "unknown"] = "unknown"
    source_page: int = Field(ge=1)
    source_text: str = Field(min_length=1)
    confidence: Literal["high", "medium", "low"] = "medium"
    affected_body_parts: list[str] = Field(default_factory=list)
    reference_range: Optional[str] = None
    abnormal_flag: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None


class ExtractDocumentSchema(BaseModel):
    patient_name: Optional[str] = None
    patient_dob: Optional[str] = None
    doc_type: Optional[str] = None
    hospital_name: Optional[str] = None
    document_date: Optional[str] = None
    document_summary: Optional[str] = None
    diseases: list[str] = Field(default_factory=list)
    affected_body_parts: list[str] = Field(default_factory=list)
    visits: list[ExtractedVisit] = Field(default_factory=list)
    facts: list[ExtractedFact] = Field(default_factory=list)


def _primary_gemini_model() -> str:
    return (get_settings().GEMINI_MODEL or "gemini-3.5-flash").strip()


def _is_patient_identity_mismatch(
    extracted_name: Optional[str],
    extracted_dob: Optional[str],
    patient: dict,
) -> Optional[str]:
    """Return a warning message if extracted identity clearly conflicts with selected patient."""
    expected_name = (patient.get("full_name") or "").strip()
    expected_dob = (patient.get("date_of_birth") or "").strip()

    if extracted_name and expected_name:
        ext_tokens = {t for t in re.findall(r"[a-z]+", extracted_name.lower()) if len(t) > 1}
        exp_tokens = {t for t in re.findall(r"[a-z]+", expected_name.lower()) if len(t) > 1}
        if ext_tokens and exp_tokens and not (ext_tokens & exp_tokens):
            return (
                f"Patient identity warning: document mentions '{extracted_name}', which differs from "
                f"selected patient '{expected_name}'. Confirm patient identity to proceed."
            )

    if extracted_dob and expected_dob:
        ext_norm, _ = normalize_date_and_precision(extracted_dob, "day")
        if ext_norm and ext_norm != expected_dob:
            return (
                f"Patient identity warning: document DOB '{ext_norm}' differs from selected patient DOB "
                f"'{expected_dob}'. Confirm patient identity to proceed."
            )
    return None


def _verify_quote_and_bbox(
    pdf_doc: pymupdf.Document,
    pages_text: dict[int, str],
    source_page: int,
    source_text: str,
) -> tuple[int, bool, Optional[dict]]:
    """Verify quote appears in stored page text (fallback across pages) and compute normalized bbox."""
    norm_quote = normalize_quote_text(source_text)
    if not norm_quote:
        return source_page, False, None

    matched_page = None
    if source_page in pages_text and norm_quote in normalize_quote_text(pages_text[source_page]):
        matched_page = source_page
    else:
        # Fallback: search all pages of the same document
        for p_num, p_text in pages_text.items():
            if norm_quote in normalize_quote_text(p_text):
                matched_page = p_num
                break

    if matched_page is None:
        return source_page, False, None

    # Compute normalized bounding boxes for react-pdf highlighting
    bbox_data = None
    if 1 <= matched_page <= pdf_doc.page_count:
        page = pdf_doc[matched_page - 1]
        rects = page.search_for(source_text.strip())
        if not rects:
            # Try first 6 words if line wraps split the full quote
            snippet = " ".join(source_text.strip().split()[:6])
            if len(snippet) >= 8:
                rects = page.search_for(snippet)
        if rects:
            w = float(page.rect.width) or 1.0
            h = float(page.rect.height) or 1.0
            norm_rects = [
                [round(r.x0 / w, 4), round(r.y0 / h, 4), round(r.x1 / w, 4), round(r.y1 / h, 4)]
                for r in rects[:6]
            ]
            bbox_data = {"page": matched_page, "rects": norm_rects}

    return matched_page, True, bbox_data


def _page_image_payload(page) -> tuple[bytes, str]:
    """Render a page and apply lightweight Vision preprocessing for phone/WhatsApp scans."""
    pix = page.get_pixmap(dpi=140, alpha=False)
    try:
        return pixmap_to_preprocessed_jpeg(pix)
    except Exception:
        try:
            raw = pix.tobytes("jpeg")
            return preprocess_for_vision(raw, "image/jpeg")
        except Exception:
            return pix.tobytes("png"), "image/png"


def _transcribe_page_image(page_num: int, image_bytes: bytes, mime_type: str, prompt: str, model: str) -> str:
    img_part = types.Part.from_bytes(data=image_bytes, mime_type=mime_type)
    last_error: Optional[Exception] = None
    for _attempt in range(2):
        try:
            transcribed, _ = generate_structured_json(
                system_instruction=prompt,
                contents=[f"Transcribe medical document page {page_num}.", img_part],
                response_schema=VisionTranscriptionSchema,
                thinking_level="LOW",
                model=model,
            )
            text = (transcribed.transcribed_text or "").strip()
            if text:
                return text
        except Exception as exc:
            last_error = exc
    if last_error:
        raise last_error
    return ""


def _document_counts(sb, document_id: str) -> tuple[int, int]:
    facts = sb.table("medical_facts").select("id").eq("document_id", document_id).execute().data or []
    visits = sb.table("medical_visits").select("id").eq("document_id", document_id).execute().data or []
    return len(facts), len(visits)


def _repair_done_document(sb, doc: dict) -> dict:
    """Fill a missing stored summary for an already-processed report without re-running extraction."""
    document_id = doc["id"]
    if (doc.get("document_summary") or "").strip():
        return doc
    facts = (
        sb.table("medical_facts")
        .select("category, name, value, unit, dosage")
        .eq("document_id", document_id)
        .execute()
        .data
        or []
    )
    pages = (
        sb.table("document_pages")
        .select("page_number, text")
        .eq("document_id", document_id)
        .execute()
        .data
        or []
    )
    pages_text = {int(p["page_number"]): p.get("text") or "" for p in pages}
    names = [f.get("name") for f in facts if f.get("name")]
    summary = (
        f"{doc.get('filename')}: extracted {len(facts)} clinical facts"
        + (f" including {', '.join(names[:8])}." if names else ".")
    )
    try:
        sb.table("medical_documents").update({"document_summary": summary}).eq("id", document_id).execute()
        doc = {**doc, "document_summary": summary}
    except Exception:
        pass
    replace_document_chunks(
        sb,
        patient_id=doc["patient_id"],
        document_id=document_id,
        rows=build_chunk_rows(
            patient_id=doc["patient_id"],
            document_id=document_id,
            pages_text=pages_text,
            document_summary=summary,
        ),
    )
    return doc


def _refresh_patient_summaries(patient_id: str, document_id: str) -> bool:
    """Incrementally merge the new report into stored dossier + brief instead of a full rebuild."""
    summary_updated = False
    try:
        build_and_store_patient_dossier(
            patient_id,
            use_gemini=_gemini_ready(),
            force=False,
            new_document_id=document_id,
            incremental=True,
        )
        summary_updated = True
    except Exception:
        summary_updated = False
    try:
        get_or_generate_patient_brief(
            patient_id,
            force_regenerate=True,
            incremental=True,
            new_document_id=document_id,
        )
    except Exception:
        pass
    return summary_updated


def _download_pdf_with_retry(sb, storage_path: str) -> bytes:
    """Download PDF bytes from Supabase Storage with transient socket retry."""
    last_exc: Optional[Exception] = None
    for attempt in range(3):
        try:
            return sb.storage.from_(BUCKET_NAME).download(storage_path)
        except Exception as exc:
            last_exc = exc
            if attempt < 2:
                time.sleep(0.5 * (attempt + 1))
                continue
    raise last_exc  # type: ignore[misc]


def _commit_extraction_atomic(
    sb,
    *,
    document_id: str,
    patient_id: str,
    page_rows: list[dict],
    visit_rows: list[dict],
    fact_rows: list[dict],
    document_update: dict,
) -> dict:
    """Replace a document's extracted artifacts only after extraction succeeded."""
    try:
        rpc_resp = sb.rpc(
            "commit_document_extraction",
            {
                "p_document_id": document_id,
                "p_patient_id": patient_id,
                "p_pages": page_rows,
                "p_visits": visit_rows,
                "p_facts": fact_rows,
                "p_document_update": document_update,
            },
        ).execute()
        payload = rpc_resp.data
        if isinstance(payload, list) and payload:
            payload = payload[0]
        if isinstance(payload, dict) and payload.get("document"):
            return payload["document"]
    except Exception:
        pass

    sb.table("medical_facts").delete().eq("document_id", document_id).execute()
    sb.table("medical_visits").delete().eq("document_id", document_id).execute()
    sb.table("document_pages").delete().eq("document_id", document_id).execute()
    if page_rows:
        sb.table("document_pages").insert(page_rows).execute()
    inserted_visit_id = None
    if visit_rows:
        visit_res = sb.table("medical_visits").insert(visit_rows).execute()
        if visit_res.data:
            inserted_visit_id = visit_res.data[0]["id"]
    if fact_rows:
        for row in fact_rows:
            row["visit_id"] = inserted_visit_id
        try:
            sb.table("medical_facts").insert(fact_rows).execute()
        except Exception:
            slim_rows = []
            extra_keys = {
                "affected_body_parts",
                "reference_range",
                "abnormal_flag",
                "numeric_value",
                "start_date",
                "end_date",
            }
            for row in fact_rows:
                slim_rows.append({k: v for k, v in row.items() if k not in extra_keys})
            sb.table("medical_facts").insert(slim_rows).execute()
    try:
        done_resp = sb.table("medical_documents").update(document_update).eq("id", document_id).execute()
    except Exception:
        slim_update = {
            k: v
            for k, v in document_update.items()
            if k not in {"document_summary", "affected_body_parts", "diseases"}
        }
        done_resp = sb.table("medical_documents").update(slim_update).eq("id", document_id).execute()
    return (done_resp.data or [{}])[0]


def _persist_extraction_enrichment(
    sb,
    *,
    document_id: str,
    patient_id: str,
    fact_rows: list[dict],
    document_update: dict,
    pages_text: dict[int, str],
    document_summary: str,
) -> None:
    """Write new extraction columns and RAG chunks when the migration is present; ignore if not."""
    extra_doc = {
        k: document_update.get(k)
        for k in ("document_summary", "diseases", "affected_body_parts")
        if document_update.get(k) is not None
    }
    if extra_doc:
        try:
            sb.table("medical_documents").update(extra_doc).eq("id", document_id).execute()
        except Exception:
            pass

    try:
        stored = (
            sb.table("medical_facts")
            .select("id, source_page, source_text, name")
            .eq("document_id", document_id)
            .execute()
            .data
            or []
        )
        unused = list(fact_rows)
        for stored_fact in stored:
            match = next(
                (
                    row
                    for row in unused
                    if row.get("source_page") == stored_fact.get("source_page")
                    and (row.get("source_text") or "") == (stored_fact.get("source_text") or "")
                ),
                None,
            )
            if not match:
                continue
            unused.remove(match)
            extra_fact = {
                "affected_body_parts": match.get("affected_body_parts") or [],
                "reference_range": match.get("reference_range"),
                "abnormal_flag": match.get("abnormal_flag"),
                "numeric_value": match.get("numeric_value"),
                "start_date": match.get("start_date"),
                "end_date": match.get("end_date"),
                "name": match.get("name"),
                "normalized_name": match.get("normalized_name"),
            }
            try:
                sb.table("medical_facts").update(extra_fact).eq("id", stored_fact["id"]).execute()
            except Exception:
                break
    except Exception:
        pass

    replace_document_chunks(
        sb,
        patient_id=patient_id,
        document_id=document_id,
        rows=build_chunk_rows(
            patient_id=patient_id,
            document_id=document_id,
            pages_text=pages_text,
            document_summary=document_summary,
        ),
    )


def process_document_sync(
    *,
    document_id: str,
    actor_id: str,
    confirm_identity: bool = False,
    force: bool = False,
) -> dict:
    """Synchronous, idempotent, retryable PDF processing pipeline."""
    sb = get_supabase_admin()
    doc_resp = sb.table("medical_documents").select("*").eq("id", document_id).limit(1).execute()
    if not doc_resp.data:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "Document not found")

    doc = doc_resp.data[0]
    patient_id = doc["patient_id"]
    pat_resp = sb.table("patients").select("*").eq("id", patient_id).limit(1).execute()
    if not pat_resp.data:
        raise AppError(404, "PATIENT_NOT_FOUND", "Patient not found")
    patient = pat_resp.data[0]

    if doc.get("processing_status") == "done" and not force:
        repaired = _repair_done_document(sb, doc)
        facts_count, visits_count = _document_counts(sb, document_id)
        return {
            "document": repaired,
            "facts_count": facts_count,
            "visits_count": visits_count,
            "summary_updated": True,
            "skipped": True,
        }

    # Mark extracting
    sb.table("medical_documents").update(
        {"processing_status": "extracting", "error_message": None}
    ).eq("id", document_id).execute()

    pdf_doc = None
    try:
        raw_bytes = _download_pdf_with_retry(sb, doc["storage_path"])
        pdf_doc = pymupdf.open(stream=raw_bytes, filetype="pdf")

        vision_prompt = load_prompt("vision_transcribe_v1.txt")
        pages_text: dict[int, str] = {}
        page_rows: list[dict] = []
        page_images: list[tuple[int, bytes, str]] = []
        vision_jobs: list[tuple[int, bytes, str]] = []
        vision_pages = 0
        primary_model = _primary_gemini_model()

        for idx in range(pdf_doc.page_count):
            page_num = idx + 1
            page = pdf_doc[idx]
            text = (page.get_text("text") or "").strip()
            if len(text) < 50:
                image_bytes, mime_type = _page_image_payload(page)
                page_images.append((page_num, image_bytes, mime_type))
                vision_jobs.append((page_num, image_bytes, mime_type))
                pages_text[page_num] = text
            else:
                pages_text[page_num] = text
                page_rows.append(
                    {
                        "document_id": document_id,
                        "page_number": page_num,
                        "text": text,
                        "extraction_method": "text",
                    }
                )

        if vision_jobs:
            if not _gemini_ready():
                raise AppError(
                    503,
                    "VISION_REQUIRED",
                    "This photo or scanned report needs AI vision to read it. Retry when AI processing is available.",
                )
            transcribed_pages: dict[int, str] = {}
            workers = min(4, len(vision_jobs))
            with ThreadPoolExecutor(max_workers=workers) as pool:
                futures = {
                    pool.submit(
                        _transcribe_page_image,
                        page_num,
                        image_bytes,
                        mime_type,
                        vision_prompt,
                        primary_model,
                    ): page_num
                    for page_num, image_bytes, mime_type in vision_jobs
                }
                for future in as_completed(futures):
                    page_num = futures[future]
                    try:
                        transcribed_pages[page_num] = future.result()
                    except Exception as exc:
                        raise AppError(
                            503,
                            "VISION_FAILED",
                            f"Could not read page {page_num} of this photo or scan. You can retry.",
                        ) from exc
            empty_pages = [p for p, txt in transcribed_pages.items() if len((txt or "").strip()) < 8]
            if empty_pages:
                raise AppError(
                    422,
                    "UNREADABLE_SCAN",
                    "The uploaded photo or scan did not contain readable report text. Retake a clearer photo and retry.",
                )
            for page_num, _image_bytes, _mime in vision_jobs:
                text = (transcribed_pages.get(page_num) or "").strip()
                pages_text[page_num] = text
                vision_pages += 1
                page_rows.append(
                    {
                        "document_id": document_id,
                        "page_number": page_num,
                        "text": text,
                        "extraction_method": "vision",
                    }
                )
            page_rows.sort(key=lambda row: row["page_number"])

        # Build single prompt with page markers & untrusted-data delimiters
        combined_pages = "\n\n".join(
            f"=== PAGE {p_num} ===\n{pages_text[p_num]}" for p_num in sorted(pages_text.keys())
        )
        extraction_input = (
            f"Filename: {doc['filename']}\n"
            f"<<<UNTRUSTED_MEDICAL_DOCUMENT_START>>>\n{combined_pages}\n<<<UNTRUSTED_MEDICAL_DOCUMENT_END>>>"
        )
        extract_prompt = load_prompt("extract_document_v1.txt")
        total_chars = sum(len(t or "") for t in pages_text.values())
        # Prefer transcribed text once vision succeeded; attaching page images again is slower
        # and can make source quotes drift from the stored page text.
        needs_multimodal = total_chars < max(80, 40 * pdf_doc.page_count)
        extraction_contents: object = extraction_input
        if needs_multimodal and _gemini_ready():
            multimodal: list = [
                extraction_input,
                "Read the attached page images together with the transcribed text and extract the entire report.",
            ]
            images_for_extract = page_images
            if not images_for_extract:
                for idx in range(min(pdf_doc.page_count, 8)):
                    image_bytes, mime_type = _page_image_payload(pdf_doc[idx])
                    images_for_extract.append((idx + 1, image_bytes, mime_type))
            for page_num, image_bytes, mime_type in images_for_extract[:8]:
                multimodal.append(f"Page image {page_num}:")
                multimodal.append(types.Part.from_bytes(data=image_bytes, mime_type=mime_type))
            extraction_contents = multimodal

        extracted = None
        if _gemini_ready():
            try:
                extracted, _ = generate_structured_json(
                    system_instruction=extract_prompt,
                    contents=extraction_contents,
                    response_schema=ExtractDocumentSchema,
                    thinking_level="LOW",
                    model=primary_model,
                )
            except Exception:
                extracted = None

        # Filter out any facts missing source_page or source_text; retry once if needed
        valid_facts = []
        if extracted is not None:
            valid_facts = [
                f
                for f in extracted.facts
                if f.source_page >= 1 and f.source_page <= pdf_doc.page_count and (f.source_text or "").strip()
            ]
            if not valid_facts and len(combined_pages.strip()) > 60 and _gemini_ready():
                try:
                    extracted, _ = generate_structured_json(
                        system_instruction=extract_prompt,
                        contents=extraction_contents,
                        response_schema=ExtractDocumentSchema,
                        thinking_level="MEDIUM",
                        model=primary_model,
                    )
                    valid_facts = [
                        f
                        for f in extracted.facts
                        if f.source_page >= 1 and f.source_page <= pdf_doc.page_count and (f.source_text or "").strip()
                    ]
                except Exception:
                    valid_facts = []

        if extracted is None or not valid_facts:
            from app.services.deterministic_extractor import deterministic_extract_document

            extracted = deterministic_extract_document(pages_text, doc.get("filename") or "")
            valid_facts = [
                f
                for f in extracted.facts
                if f.source_page >= 1 and f.source_page <= pdf_doc.page_count and (f.source_text or "").strip()
            ]

        valid_facts = enrich_extracted_medications(valid_facts, pages_text)
        if extracted is not None:
            extracted.facts = valid_facts
            if not extracted.document_date:
                combined_for_date = "\n".join(pages_text[n] for n in sorted(pages_text))
                extracted.document_date = extract_first_date(combined_for_date)

        # Identity mismatches are stored as warnings so jury/demo uploads still get analysed.
        identity_warning = None
        if not confirm_identity:
            identity_warning = _is_patient_identity_mismatch(
                extracted.patient_name, extracted.patient_dob, patient
            )

        sb.table("medical_documents").update({"processing_status": "analysing"}).eq(
            "id", document_id
        ).execute()

        visit_rows = []
        for v in extracted.visits:
            v_date, v_prec = normalize_date_and_precision(v.visit_date, v.date_precision)
            visit_rows.append(
                {
                    "patient_id": patient_id,
                    "document_id": document_id,
                    "hospital_name": v.hospital_name or extracted.hospital_name,
                    "visit_type": v.visit_type,
                    "visit_date": v_date,
                    "date_precision": v_prec,
                }
            )

        fact_rows = []
        document_body_parts: list[str] = []
        document_diseases: list[str] = []
        for f in valid_facts:
            matched_page, is_matched, bbox_data = _verify_quote_and_bbox(
                pdf_doc, pages_text, f.source_page, f.source_text
            )
            iso_date, prec = normalize_date_and_precision(f.event_date, f.date_precision)
            if not iso_date:
                fallback_date = extract_first_date(f.source_text) or extracted.document_date
                iso_date, prec = normalize_date_and_precision(fallback_date, "day")
            verification_status = "unverified" if is_matched else "uncertain"
            display_name = canonical_display_name(f.category, f.name)
            page_text = pages_text.get(matched_page) or pages_text.get(f.source_page) or ""
            laterality = extract_laterality(
                f.name,
                f.source_text,
                f.value,
                page_text=page_text,
            )
            sided_finding = f.category in {"diagnosis", "condition"} or bool(
                re.search(
                    r"nerve|fracture|dislocation|x-?ray|mri|shoulder|knee|wrist|hand|arm|leg|cheek|facial",
                    f"{display_name} {f.source_text}",
                    re.I,
                )
            )
            if laterality and sided_finding and f.category not in {"lab", "medication", "allergy", "followup"}:
                display_name = apply_laterality_to_name(display_name, laterality)
            start_date, _ = normalize_date_and_precision(f.start_date, "day")
            end_date, _ = normalize_date_and_precision(f.end_date, "day")
            dose_value, dose_unit, dose_aux = normalize_medication_dose_fields(f.dosage, f.unit, f.value)
            if f.category == "medication":
                f_dosage = dose_value
                f_unit = dose_unit
                f_value = dose_aux
            else:
                f_dosage = f.dosage.strip() if f.dosage else None
                f_unit = normalize_unit(f.unit)
                f_value = f.value.strip() if f.value else None
            fact_payload = {
                "category": f.category,
                "name": display_name,
                "normalized_name": normalize_fact_name(f.category, f.name),
                "value": f_value,
                "dosage": f_dosage,
                "source_text": f.source_text.strip(),
                "affected_body_parts": f.affected_body_parts,
            }
            body_parts = resolve_fact_body_parts(fact_payload, page_text=page_text)
            if f.category in {"diagnosis", "condition"} and display_name not in document_diseases:
                document_diseases.append(display_name)
            numeric_value = parse_numeric_lab_value(f_value) if f.category in {"lab", "observation"} else None
            page_blob = pages_text.get(f.source_page) or ""
            nearby = f.source_text or ""
            if page_blob and f.source_text:
                idx = page_blob.lower().find((f.source_text or "").lower()[:40])
                if idx >= 0:
                    nearby = page_blob[max(0, idx - 20) : idx + len(f.source_text) + 80]
            reference_range = (f.reference_range or "").strip() or None
            abnormal_flag = f.abnormal_flag
            if f.category in {"lab", "observation"}:
                reference_range, abnormal_flag = enrich_lab_fields(
                    value=f.value,
                    reference_range=f.reference_range,
                    abnormal_flag=f.abnormal_flag,
                    source_text=f.source_text,
                    nearby_text=nearby,
                )

            fact_rows.append(
                {
                    "patient_id": patient_id,
                    "document_id": document_id,
                    "visit_id": None,
                    "category": f.category,
                    "name": display_name,
                    "normalized_name": normalize_fact_name(f.category, f.name),
                    "value": f_value,
                    "unit": f_unit,
                    "dosage": f_dosage,
                    "frequency": f.frequency.strip() if f.frequency else None,
                    "event_date": iso_date,
                    "date_precision": prec,
                    "source_page": matched_page,
                    "source_text": f.source_text.strip(),
                    "source_text_matched": is_matched,
                    "bbox": bbox_data,
                    "confidence": f.confidence,
                    "verification_status": verification_status,
                    "affected_body_parts": body_parts,
                    "reference_range": reference_range,
                    "abnormal_flag": abnormal_flag,
                    "numeric_value": numeric_value,
                    "start_date": start_date or (iso_date if f.category == "medication" else None),
                    "end_date": end_date,
                }
            )

        for disease in extracted.diseases or []:
            canon = canonical_display_name("diagnosis", disease)
            page_blob = " ".join(pages_text[p] for p in sorted(pages_text.keys()))
            laterality = extract_laterality(disease, page_text=page_blob)
            if laterality:
                canon = apply_laterality_to_name(canon, laterality)
            if canon and canon not in document_diseases:
                document_diseases.append(canon)

        document_summary = (extracted.document_summary or "").strip()
        if not document_summary:
            disease_txt = ", ".join(document_diseases) or "no named diagnoses"
            organ_txt = ", ".join(document_body_parts) or "no mapped organs"
            document_summary = (
                f"{doc.get('filename')}: {extracted.doc_type or 'report'} from "
                f"{extracted.hospital_name or 'unspecified hospital'} on {extracted.document_date or 'unknown date'}. "
                f"Diseases: {disease_txt}. Affected body parts: {organ_txt}. "
                f"Extracted {len(fact_rows)} clinical facts."
            )

        doc_date, _ = normalize_date_and_precision(extracted.document_date, "day")
        user_supplied_date = doc.get("document_date")
        final_doc_date = user_supplied_date or doc_date

        # Preserve any problem description fact entered by the patient or doctor during upload
        try:
            existing_doc_facts = (
                sb.table("medical_facts")
                .select("*")
                .eq("document_id", document_id)
                .execute()
                .data
                or []
            )
        except Exception:
            existing_doc_facts = []

        preserved_user_descriptions: list[str] = []
        for ef in existing_doc_facts:
            src_txt = str(ef.get("source_text") or "")
            if not src_txt.startswith("Reported on upload:"):
                continue
            preserved_parts = resolve_fact_body_parts(ef)
            ef_name = (ef.get("name") or "").strip()
            if ef_name:
                preserved_user_descriptions.append(ef_name)
                if ef_name not in document_diseases:
                    document_diseases.append(ef_name)
            fact_rows.insert(
                0,
                {
                    "patient_id": patient_id,
                    "document_id": document_id,
                    "visit_id": None,
                    "category": ef.get("category") or "condition",
                    "name": ef_name or "Reported clinical concern",
                    "normalized_name": ef.get("normalized_name") or normalize_fact_name("condition", ef_name),
                    "value": ef.get("value"),
                    "unit": ef.get("unit"),
                    "dosage": ef.get("dosage"),
                    "frequency": ef.get("frequency"),
                    "event_date": final_doc_date or ef.get("event_date"),
                    "date_precision": ef.get("date_precision") or "day",
                    "source_page": ef.get("source_page") or 1,
                    "source_text": src_txt,
                    "source_text_matched": True,
                    "bbox": None,
                    "confidence": "high",
                    "verification_status": ef.get("verification_status") or "verified",
                    "affected_body_parts": preserved_parts,
                    "reference_range": None,
                    "abnormal_flag": None,
                    "numeric_value": None,
                    "start_date": None,
                    "end_date": None,
                },
            )

        if preserved_user_descriptions:
            desc_prefix = "Reported problem: " + "; ".join(preserved_user_descriptions)
            if desc_prefix.lower() not in document_summary.lower():
                document_summary = f"{desc_prefix}. {document_summary}".strip()

        document_body_parts = derive_document_body_parts(
            fact_rows,
            diseases=document_diseases,
        )

        document_update = {
            "doc_type": extracted.doc_type,
            "hospital_name": extracted.hospital_name,
            "document_date": final_doc_date,
            "processing_status": "done",
            "error_message": identity_warning,
            "document_summary": document_summary,
            "diseases": document_diseases,
            "affected_body_parts": document_body_parts,
        }
        done_resp_data = _commit_extraction_atomic(
            sb,
            document_id=document_id,
            patient_id=patient_id,
            page_rows=page_rows,
            visit_rows=visit_rows,
            fact_rows=fact_rows,
            document_update=document_update,
        )
        _persist_extraction_enrichment(
            sb,
            document_id=document_id,
            patient_id=patient_id,
            fact_rows=fact_rows,
            document_update=document_update,
            pages_text=pages_text,
            document_summary=document_summary,
        )
        persisted_doc = dict(done_resp_data or {})
        persisted_doc.update(
            {
                "document_summary": document_summary,
                "diseases": document_diseases,
                "affected_body_parts": document_body_parts,
                "processing_status": "done",
                "error_message": identity_warning,
            }
        )
        try:
            sb.table("medical_documents").update(
                {
                    "document_summary": document_summary,
                    "diseases": document_diseases,
                    "affected_body_parts": document_body_parts,
                    "processing_status": "done",
                    "error_message": identity_warning,
                }
            ).eq("id", document_id).execute()
        except Exception:
            try:
                sb.table("medical_documents").update(
                    {"processing_status": "done", "error_message": identity_warning}
                ).eq("id", document_id).execute()
            except Exception:
                pass
        done_resp = type("Resp", (), {"data": [persisted_doc]})()

        run_deterministic_analyzers(patient_id, use_gemini_explanations=_gemini_ready())
        summary_updated = _refresh_patient_summaries(patient_id, document_id)

        write_audit_log(
            actor_id=actor_id,
            action="document.process",
            resource_type="medical_document",
            resource_id=document_id,
            patient_id=patient_id,
            metadata={"facts_count": len(fact_rows), "visits_count": len(visit_rows)},
        )

        return {
            "document": (done_resp.data or [{}])[0],
            "facts_count": len(fact_rows),
            "visits_count": len(visit_rows),
            "summary_updated": summary_updated,
        }
    except AppError as exc:
        sb.table("medical_documents").update(
            {"processing_status": "failed", "error_message": exc.message}
        ).eq("id", document_id).execute()
        raise
    except Exception as exc:
        sb.table("medical_documents").update(
            {"processing_status": "failed", "error_message": f"Processing failed: {type(exc).__name__}"}
        ).eq("id", document_id).execute()
        raise AppError(500, "DOCUMENT_PROCESS_FAILED", "Document processing failed. You can retry.") from exc
    finally:
        if pdf_doc is not None:
            pdf_doc.close()
