from datetime import date
import hashlib
from pathlib import Path
import re
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, Request, UploadFile
from fastapi.responses import JSONResponse
import pymupdf

from app.core.access import require_patient_access, validate_uuid, verify_patient_access
from app.core.audit import write_audit_log
from app.core.auth import AuthenticatedUser, get_current_user, get_supabase_admin
from app.core.rate_limit import enforce_ai_user_limit
from app.core.security import AppError
from app.services.body_part_mapping import (
    format_body_part_labels,
    infer_body_parts_from_text,
    normalize_body_parts,
    parse_affected_body_parts,
)
from app.services.image_preprocess import auto_orient_image_bytes
from app.services.normalizer import normalize_fact_name
from app.services.pdf_pipeline import process_document_sync

router = APIRouter(tags=["documents"])

MAX_PDF_BYTES = 15 * 1024 * 1024  # 15 MB
MAX_PDF_PAGES = 40
BUCKET_NAME = "medical-documents"
USER_REPORTED_PREFIX = "Reported on upload:"


def sanitize_filename(name: str) -> str:
    base = Path(name or "document.pdf").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base).strip("._")
    if not cleaned:
        cleaned = "document.pdf"
    if not cleaned.lower().endswith(".pdf"):
        cleaned = f"{cleaned}.pdf"
    return cleaned[:120]


def clean_document_date(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    text = str(raw).strip()
    m = re.match(r"^(\d{4}-\d{2}-\d{2})", text)
    if not m:
        return None
    iso = m.group(1)
    try:
        date.fromisoformat(iso)
        return iso
    except ValueError:
        return None


def clean_problem_description(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    cleaned = re.sub(r"\s+", " ", str(raw)).strip()
    if not cleaned:
        return None
    return cleaned[:500]


def build_user_reported_fact(
    *,
    patient_id: str,
    document_id: str,
    problem_description: Optional[str],
    affected_body_part: Optional[str],
    document_date: Optional[str],
    actor_id: Optional[str] = None,
) -> Optional[dict]:
    """Construct a structured medical_facts row from an uploader's problem description & body areas."""
    desc = clean_problem_description(problem_description)
    explicit_parts = parse_affected_body_parts(affected_body_part)
    inferred_parts = infer_body_parts_from_text(desc)
    resolved_parts = normalize_body_parts([*explicit_parts, *inferred_parts])

    if not desc and not resolved_parts:
        return None

    labels = format_body_part_labels(resolved_parts)
    if desc:
        fact_name = desc
    else:
        fact_name = f"{', '.join(labels)} concern"

    tag_suffix = f" [{', '.join(labels)}]" if labels else ""
    source_text = f"{USER_REPORTED_PREFIX} {fact_name}{tag_suffix}"
    event_date = clean_document_date(document_date) or date.today().isoformat()

    return {
        "patient_id": patient_id,
        "document_id": document_id,
        "visit_id": None,
        "category": "condition",
        "name": fact_name,
        "normalized_name": normalize_fact_name("condition", fact_name),
        "value": None,
        "unit": None,
        "dosage": None,
        "frequency": None,
        "event_date": event_date,
        "date_precision": "day",
        "source_page": 1,
        "source_text": source_text,
        "source_text_matched": True,
        "bbox": None,
        "confidence": "high",
        "verification_status": "verified",
        "verified_by": actor_id,
        "affected_body_parts": resolved_parts,
    }


def _insert_user_reported_fact(sb, fact_row: dict) -> None:
    """Insert a user-reported fact safely even if optional enrichment columns are absent."""
    try:
        sb.table("medical_facts").insert(fact_row).execute()
    except Exception:
        slim = {k: v for k, v in fact_row.items() if k != "affected_body_parts"}
        sb.table("medical_facts").insert(slim).execute()


def _apply_upload_metadata_to_document(
    sb,
    *,
    doc_id: str,
    patient_id: str,
    actor_id: str,
    problem_description: Optional[str],
    affected_body_part: Optional[str],
    document_date: Optional[str],
) -> tuple[Optional[dict], dict]:
    """Persist user-supplied description, body parts, and date onto the document & medical_facts."""
    desc = clean_problem_description(problem_description)
    iso_date = clean_document_date(document_date)
    fact_row = build_user_reported_fact(
        patient_id=patient_id,
        document_id=doc_id,
        problem_description=desc,
        affected_body_part=affected_body_part,
        document_date=iso_date,
        actor_id=actor_id,
    )
    doc_patch: dict = {}
    if iso_date:
        doc_patch["document_date"] = iso_date
    if fact_row:
        doc_patch["document_summary"] = desc or fact_row["name"]
        doc_patch["affected_body_parts"] = fact_row.get("affected_body_parts") or []
        doc_patch["diseases"] = [fact_row["name"]]

    if doc_patch:
        try:
            sb.table("medical_documents").update(doc_patch).eq("id", doc_id).execute()
        except Exception:
            if iso_date:
                try:
                    sb.table("medical_documents").update({"document_date": iso_date}).eq("id", doc_id).execute()
                except Exception:
                    pass

    if fact_row:
        # Remove any previous upload-reported fact for this document (e.g. duplicate re-upload)
        try:
            existing = (
                sb.table("medical_facts")
                .select("id, source_text")
                .eq("document_id", doc_id)
                .execute()
                .data
                or []
            )
            for row in existing:
                if str(row.get("source_text") or "").startswith(USER_REPORTED_PREFIX):
                    sb.table("medical_facts").delete().eq("id", row["id"]).execute()
        except Exception:
            pass
        _insert_user_reported_fact(sb, fact_row)

    return fact_row, doc_patch


def _image_filetype(raw_bytes: bytes) -> str | None:
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if raw_bytes.startswith(b"\x89PNG"):
        return "png"
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        return "webp"
    if raw_bytes[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if raw_bytes[:2] == b"BM":
        return "bmp"
    if raw_bytes[:4] in (b"II*\x00", b"MM\x00*"):
        return "tiff"
    if len(raw_bytes) > 12 and raw_bytes[4:8] == b"ftyp":
        brand = raw_bytes[8:16].lower()
        if b"hei" in brand or b"mif1" in brand or b"msf1" in brand:
            return "heic"
    return None


def coerce_upload_to_pdf(raw_bytes: bytes) -> bytes:
    """Accept PDF bytes as-is, or wrap an uploaded photo image into a one-page PDF."""
    if raw_bytes[:4] == b"%PDF":
        return raw_bytes
    kind = _image_filetype(raw_bytes)
    if kind:
        # Cheap EXIF auto-orientation only; contrast/denoise happens later on the Vision path.
        raw_bytes = auto_orient_image_bytes(raw_bytes)
    try:
        image_doc = pymupdf.open(stream=raw_bytes, filetype=kind) if kind else pymupdf.open(stream=raw_bytes)
        if image_doc.page_count < 1:
            image_doc.close()
            raise AppError(422, "INVALID_PDF", "Upload a PDF, JPG, PNG, WEBP, or camera photo of a medical report")
        pdf_bytes = image_doc.convert_to_pdf()
        image_doc.close()
        if pdf_bytes[:4] != b"%PDF":
            raise AppError(422, "CORRUPT_IMAGE", "Unable to convert the uploaded report photo into a PDF")
        return pdf_bytes
    except AppError:
        raise
    except Exception as exc:
        if kind:
            raise AppError(
                422,
                "CORRUPT_IMAGE",
                "Unable to read the uploaded report photo. Try a JPG or PNG export of the image.",
            ) from exc
        raise AppError(422, "INVALID_PDF", "Upload a PDF, JPG, PNG, WEBP, or camera photo of a medical report") from exc


def store_patient_pdf(
    *,
    patient_id: str,
    actor_id: str,
    raw_bytes: bytes,
    filename: str,
    request: Request,
    problem_description: Optional[str] = None,
    affected_body_part: Optional[str] = None,
    document_date: Optional[str] = None,
) -> dict:
    """Validate, deduplicate, upload to Supabase Storage, and record a patient PDF."""
    if not raw_bytes:
        raise AppError(422, "EMPTY_FILE", "Uploaded file is empty")
    if len(raw_bytes) > MAX_PDF_BYTES:
        raise AppError(422, "FILE_TOO_LARGE", "PDF exceeds the 15 MB maximum file size")
    raw_bytes = coerce_upload_to_pdf(raw_bytes)
    if raw_bytes[:4] != b"%PDF":
        raise AppError(422, "INVALID_PDF", "Only valid PDF or report photo files are accepted")

    try:
        pdf_doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
        page_count = pdf_doc.page_count
        pdf_doc.close()
    except Exception as exc:
        raise AppError(422, "CORRUPT_PDF", "Unable to read PDF document structure") from exc

    if page_count < 1 or page_count > MAX_PDF_PAGES:
        raise AppError(422, "PAGE_LIMIT_EXCEEDED", f"PDF must contain between 1 and {MAX_PDF_PAGES} pages")

    file_hash = hashlib.sha256(raw_bytes).hexdigest()
    sb = get_supabase_admin()
    dup = (
        sb.table("medical_documents")
        .select("id, filename")
        .eq("patient_id", patient_id)
        .eq("file_hash", file_hash)
        .limit(1)
        .execute()
    )
    if dup.data:
        existing_id = dup.data[0]["id"]
        if problem_description or affected_body_part or document_date:
            _apply_upload_metadata_to_document(
                sb,
                doc_id=existing_id,
                patient_id=patient_id,
                actor_id=actor_id,
                problem_description=problem_description,
                affected_body_part=affected_body_part,
                document_date=document_date,
            )
        existing = (
            sb.table("medical_documents")
            .select("*")
            .eq("id", existing_id)
            .limit(1)
            .execute()
            .data
            or dup.data
        )[0]
        existing["duplicate"] = True
        return existing

    doc_id = str(uuid4())
    safe_name = sanitize_filename(filename or "document.pdf")
    storage_path = f"{patient_id}/{doc_id}.pdf"

    sb.storage.from_(BUCKET_NAME).upload(
        path=storage_path,
        file=raw_bytes,
        file_options={"content-type": "application/pdf", "upsert": "false"},
    )

    iso_date = clean_document_date(document_date)
    insert_payload: dict = {
        "id": doc_id,
        "patient_id": patient_id,
        "uploaded_by": actor_id,
        "filename": safe_name,
        "storage_path": storage_path,
        "file_hash": file_hash,
        "page_count": page_count,
        "processing_status": "uploaded",
    }
    if iso_date:
        insert_payload["document_date"] = iso_date

    inserted = sb.table("medical_documents").insert(insert_payload).execute()
    doc_row = (inserted.data or [{}])[0]

    if problem_description or affected_body_part or iso_date:
        _fact, doc_patch = _apply_upload_metadata_to_document(
            sb,
            doc_id=doc_id,
            patient_id=patient_id,
            actor_id=actor_id,
            problem_description=problem_description,
            affected_body_part=affected_body_part,
            document_date=iso_date,
        )
        doc_row = {**doc_row, **doc_patch}

    write_audit_log(
        actor_id=actor_id,
        action="document.upload",
        resource_type="medical_document",
        resource_id=doc_id,
        patient_id=patient_id,
        request=request,
        metadata={
            "filename": safe_name,
            "page_count": page_count,
            "has_problem_description": bool(clean_problem_description(problem_description)),
        },
    )
    return doc_row


@router.post("/patients/{patient_id}/documents", status_code=201)
async def upload_patient_document(
    patient_id: str,
    request: Request,
    file: UploadFile = File(...),
    problem_description: Optional[str] = Form(None),
    affected_body_part: Optional[str] = Form(None),
    document_date: Optional[str] = Form(None),
    ctx: tuple[AuthenticatedUser, dict] = Depends(require_patient_access),
):
    user, patient = ctx
    if user.role != "doctor":
        raise AppError(403, "FORBIDDEN", "Only doctors with active access can upload documents")

    raw_bytes = await file.read()
    doc_row = store_patient_pdf(
        patient_id=patient["id"],
        actor_id=user.id,
        raw_bytes=raw_bytes,
        filename=file.filename or "document.pdf",
        request=request,
        problem_description=problem_description,
        affected_body_part=affected_body_part,
        document_date=document_date,
    )
    status = 200 if doc_row.get("duplicate") else 201
    return JSONResponse({"document": doc_row, "duplicate": bool(doc_row.get("duplicate"))}, status_code=status)


@router.get("/patients/{patient_id}/documents")
def list_patient_documents(
    ctx: tuple[AuthenticatedUser, dict] = Depends(require_patient_access),
):
    _user, patient = ctx
    sb = get_supabase_admin()
    base_fields = (
        "id, patient_id, uploaded_by, filename, file_hash, doc_type, hospital_name, "
        "document_date, page_count, processing_status, error_message, created_at"
    )
    try:
        resp = (
            sb.table("medical_documents")
            .select(f"{base_fields}, document_summary, diseases, affected_body_parts")
            .eq("patient_id", patient["id"])
            .order("created_at", desc=True)
            .execute()
        )
    except Exception:
        resp = (
            sb.table("medical_documents")
            .select(base_fields)
            .eq("patient_id", patient["id"])
            .order("created_at", desc=True)
            .execute()
        )
    return {"items": resp.data or []}


def document_status_payload(sb, document_id: str) -> dict:
    try:
        doc_resp = (
            sb.table("medical_documents")
            .select(
                "id, patient_id, filename, doc_type, hospital_name, document_date, page_count, "
                "processing_status, error_message, document_summary, diseases, affected_body_parts, created_at"
            )
            .eq("id", document_id)
            .limit(1)
            .execute()
        )
    except Exception:
        doc_resp = (
            sb.table("medical_documents")
            .select(
                "id, patient_id, filename, doc_type, hospital_name, document_date, page_count, "
                "processing_status, error_message, created_at"
            )
            .eq("id", document_id)
            .limit(1)
            .execute()
        )
    if not doc_resp.data:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "Document not found")
    doc = doc_resp.data[0]
    facts = sb.table("medical_facts").select("id").eq("document_id", document_id).execute().data or []
    visits = sb.table("medical_visits").select("id").eq("document_id", document_id).execute().data or []
    return {
        "document": doc,
        "facts_count": len(facts),
        "visits_count": len(visits),
        "processing_status": doc.get("processing_status"),
    }


@router.get("/documents/{document_id}")
def get_document_status(
    document_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
):
    did = validate_uuid(document_id, "document_id")
    sb = get_supabase_admin()
    payload = document_status_payload(sb, did)
    verify_patient_access(payload["document"]["patient_id"], user)
    return payload


@router.get("/documents/{document_id}/signed-url")
def get_document_signed_url(
    document_id: str,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    did = validate_uuid(document_id, "document_id")
    sb = get_supabase_admin()

    doc_resp = (
        sb.table("medical_documents")
        .select("id, patient_id, filename, storage_path")
        .eq("id", did)
        .limit(1)
        .execute()
    )
    if not doc_resp.data:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "Document not found")

    doc = doc_resp.data[0]
    verify_patient_access(doc["patient_id"], user)

    signed = sb.storage.from_(BUCKET_NAME).create_signed_url(doc["storage_path"], 300)
    signed_url = signed.get("signedURL") or signed.get("signedUrl")
    if not signed_url:
        raise AppError(500, "SIGNED_URL_FAILED", "Could not generate signed document URL")

    write_audit_log(
        actor_id=user.id,
        action="document.signed_url",
        resource_type="medical_document",
        resource_id=did,
        patient_id=doc["patient_id"],
        request=request,
        metadata={"expires_in": 300},
    )
    return {"signed_url": signed_url, "expires_in": 300, "filename": doc["filename"]}


@router.post("/documents/{document_id}/process")
def process_patient_document(
    document_id: str,
    background_tasks: BackgroundTasks,
    confirm_identity: bool = Query(default=False),
    async_mode: bool = Query(default=False),
    force: bool = Query(default=False),
    user: AuthenticatedUser = Depends(get_current_user),
):
    """Extract facts synchronously by default; async_mode returns 202 and processes in the background."""
    if user.role != "doctor":
        raise AppError(403, "FORBIDDEN", "Only clinicians with active access can process documents")

    did = validate_uuid(document_id, "document_id")
    sb = get_supabase_admin()
    doc_resp = (
        sb.table("medical_documents")
        .select("id, patient_id, processing_status")
        .eq("id", did)
        .limit(1)
        .execute()
    )
    if not doc_resp.data:
        raise AppError(404, "DOCUMENT_NOT_FOUND", "Document not found")

    verify_patient_access(doc_resp.data[0]["patient_id"], user)
    already_done = doc_resp.data[0].get("processing_status") == "done" and not force
    if not already_done:
        enforce_ai_user_limit(user.id)
    if async_mode and not already_done:
        sb.table("medical_documents").update({"processing_status": "extracting", "error_message": None}).eq(
            "id", did
        ).execute()
        background_tasks.add_task(
            process_document_sync,
            document_id=did,
            actor_id=user.id,
            confirm_identity=confirm_identity,
            force=force,
        )
        return JSONResponse(
            {"status": "accepted", "document_id": did, "processing_status": "extracting"},
            status_code=202,
        )
    return process_document_sync(
        document_id=did,
        actor_id=user.id,
        confirm_identity=confirm_identity,
        force=force,
    )
