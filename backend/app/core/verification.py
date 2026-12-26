"""Doctor account verification helpers.

Self-registered doctors start as pending until an admin approves them.
Existing doctors and admin-invited doctors default to verified.
If the verification_status column has not been migrated yet, treat doctors as
verified so current accounts keep working.
"""

from typing import Optional

from app.core.auth import AuthenticatedUser
from app.core.security import AppError

VERIFIED = "verified"
PENDING = "pending"
REJECTED = "rejected"
ALLOWED_STATUSES = {PENDING, VERIFIED, REJECTED}

PROFILE_COLUMNS = "id, role, full_name, email, specialty, is_active, verification_status"
PROFILE_COLUMNS_LEGACY = "id, role, full_name, email, specialty, is_active"
DOCTOR_LIST_COLUMNS = "id, full_name, email, specialty, is_active, created_at, verification_status"
DOCTOR_LIST_COLUMNS_LEGACY = "id, full_name, email, specialty, is_active, created_at"


def is_missing_verification_column(exc: BaseException) -> bool:
    message = str(exc).lower()
    return "verification_status" in message and (
        "column" in message
        or "schema cache" in message
        or "does not exist" in message
        or "could not find" in message
    )


def normalize_verification_status(value: Optional[str], role: Optional[str] = None) -> str:
    if role and role != "doctor":
        return VERIFIED
    if value in ALLOWED_STATUSES:
        return value
    return VERIFIED


def doctor_verification_status(user: AuthenticatedUser) -> str:
    return normalize_verification_status(getattr(user, "verification_status", None), user.role)


def ensure_doctor_verified(user: AuthenticatedUser) -> None:
    """Block unverified or rejected doctors from clinical patient access."""
    if user.role != "doctor":
        return
    status = doctor_verification_status(user)
    if status == PENDING:
        raise AppError(
            403,
            "DOCTOR_PENDING_VERIFICATION",
            "This doctor account is pending admin verification",
        )
    if status == REJECTED:
        raise AppError(
            403,
            "DOCTOR_REJECTED",
            "This doctor account was rejected by an administrator",
        )


def execute_with_verification_fallback(primary, fallback):
    """Run a profiles query, retrying without verification_status if needed."""
    try:
        return primary()
    except Exception as exc:
        if is_missing_verification_column(exc):
            return fallback()
        raise
