"""CSV helpers for admin audit export, including formula-injection protection."""

from __future__ import annotations

import csv
import io
import json
from typing import Any, Iterable

FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def csv_safe_cell(value: Any) -> str:
    if value is None:
        text = ""
    elif isinstance(value, (dict, list)):
        text = json.dumps(value, ensure_ascii=True, separators=(",", ":"))
    else:
        text = str(value)
    if text.startswith(FORMULA_PREFIXES):
        return f"'{text}"
    return text


def audit_logs_to_csv(rows: Iterable[dict]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer, quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
    writer.writerow(
        [
            "id",
            "created_at",
            "action",
            "actor_name",
            "actor_email",
            "actor_role",
            "resource_type",
            "resource_id",
            "patient_id",
            "ip",
            "details",
        ]
    )
    for row in rows:
        actor = row.get("actor") or {}
        writer.writerow(
            [
                csv_safe_cell(row.get("id")),
                csv_safe_cell(row.get("created_at")),
                csv_safe_cell(row.get("action")),
                csv_safe_cell(actor.get("full_name") or "System"),
                csv_safe_cell(actor.get("email") or ""),
                csv_safe_cell(actor.get("role") or "public"),
                csv_safe_cell(row.get("resource_type")),
                csv_safe_cell(row.get("resource_id")),
                csv_safe_cell(row.get("patient_id")),
                csv_safe_cell(row.get("ip")),
                csv_safe_cell(row.get("metadata") or {}),
            ]
        )
    return buffer.getvalue()
