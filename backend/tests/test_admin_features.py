from copy import deepcopy
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.csv_export import audit_logs_to_csv, csv_safe_cell
from app.core.verification import ensure_doctor_verified, normalize_verification_status
from app.main import app
from app.core.security import AppError

client = TestClient(app)

ADMIN_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1"
PENDING_DOC = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1"
VERIFIED_DOC = "cccccccc-cccc-cccc-cccc-ccccccccccc1"
REJECTED_DOC = "dddddddd-dddd-dddd-dddd-ddddddddddd1"


class FakeResult:
    def __init__(self, data, count=None):
        self.data = data
        self.count = count if count is not None else len(data or [])


class FakeQuery:
    def __init__(self, store, table):
        self.store = store
        self.table_name = table
        self.filters = []
        self._limit = None
        self._range = None
        self._insert = None
        self._update = None
        self._order = None
        self._count = None

    def select(self, *_args, **kwargs):
        self._count = kwargs.get("count")
        return self

    def eq(self, key, value):
        self.filters.append(("eq", key, value))
        return self

    def ilike(self, key, value):
        self.filters.append(("ilike", key, value))
        return self

    def gte(self, key, value):
        self.filters.append(("gte", key, value))
        return self

    def lte(self, key, value):
        self.filters.append(("lte", key, value))
        return self

    def is_(self, key, value):
        self.filters.append(("is", key, value))
        return self

    def order(self, key, desc=False):
        self._order = (key, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def range(self, start, end):
        self._range = (start, end)
        return self

    def insert(self, payload):
        self._insert = payload
        return self

    def update(self, payload):
        self._update = payload
        return self

    def upsert(self, payload, **_kwargs):
        self._insert = payload
        return self

    def _match(self, row):
        for op, key, value in self.filters:
            current = row.get(key)
            if op == "eq" and current != value:
                return False
            if op == "ilike":
                needle = str(value).replace("%", "").lower()
                if needle not in str(current or "").lower():
                    return False
            if op == "gte" and str(current or "") < str(value):
                return False
            if op == "lte" and str(current or "") > str(value):
                return False
            if op == "is" and value == "null" and current is not None:
                return False
        return True

    def execute(self):
        rows = self.store.setdefault(self.table_name, [])
        if self._insert is not None:
            payload = self._insert if isinstance(self._insert, list) else [self._insert]
            inserted = []
            for item in payload:
                row = dict(item)
                existing = next((r for r in rows if r.get("id") == row.get("id")), None)
                if existing:
                    existing.update(row)
                    inserted.append(existing)
                else:
                    row.setdefault("id", str(uuid4()))
                    rows.append(row)
                    inserted.append(row)
            return FakeResult(deepcopy(inserted))
        matched = [row for row in rows if self._match(row)]
        if self._update is not None:
            updated = []
            for row in rows:
                if self._match(row):
                    row.update(self._update)
                    updated.append(row)
            return FakeResult(deepcopy(updated))
        if self._order:
            key, desc = self._order
            matched = sorted(matched, key=lambda r: str(r.get(key) or ""), reverse=desc)
        total = len(matched)
        if self._range:
            start, end = self._range
            matched = matched[start : end + 1]
        elif self._limit is not None:
            matched = matched[: self._limit]
        return FakeResult(deepcopy(matched), count=total)


class FakeSupabase:
    def __init__(self, store):
        self.store = store

    def table(self, name):
        return FakeQuery(self.store, name)


def _store():
    return {
        "profiles": [
            {
                "id": ADMIN_ID,
                "role": "admin",
                "full_name": "Admin",
                "email": "admin@medistory-demo.org",
                "is_active": True,
                "verification_status": "verified",
            },
            {
                "id": PENDING_DOC,
                "role": "doctor",
                "full_name": "Dr. Pending",
                "email": "pending@medistory-demo.org",
                "specialty": "General",
                "is_active": True,
                "created_at": "2026-12-20T00:00:00+00:00",
                "verification_status": "pending",
            },
            {
                "id": VERIFIED_DOC,
                "role": "doctor",
                "full_name": "Dr. Meera Nair",
                "email": "dr.meera@medistory-demo.org",
                "specialty": "Internal Medicine",
                "is_active": True,
                "created_at": "2026-12-01T00:00:00+00:00",
                "verification_status": "verified",
            },
            {
                "id": REJECTED_DOC,
                "role": "doctor",
                "full_name": "Dr. Rejected",
                "email": "rejected@medistory-demo.org",
                "specialty": "General",
                "is_active": True,
                "created_at": "2026-12-21T00:00:00+00:00",
                "verification_status": "rejected",
            },
        ],
        "doctor_patient_access": [],
        "patients": [],
        "audit_logs": [
            {
                "id": "11111111-1111-1111-1111-111111111111",
                "actor_id": ADMIN_ID,
                "action": "admin.create_doctor",
                "patient_id": None,
                "resource_type": "profile",
                "resource_id": VERIFIED_DOC,
                "ip": "127.0.0.1",
                "created_at": "2026-12-10T12:00:00+00:00",
                "metadata": {"role": "doctor"},
                "actor": {"full_name": "Admin", "email": "admin@medistory-demo.org", "role": "admin"},
            },
            {
                "id": "22222222-2222-2222-2222-222222222222",
                "actor_id": ADMIN_ID,
                "action": "admin.assign_access",
                "patient_id": None,
                "resource_type": "doctor_patient_access",
                "resource_id": "33333333-3333-3333-3333-333333333333",
                "ip": "127.0.0.1",
                "created_at": "2026-12-18T12:00:00+00:00",
                "metadata": {"status": "pending"},
                "actor": {"full_name": "Admin", "email": "admin@medistory-demo.org", "role": "admin"},
            },
        ],
    }


def _user(uid, role, status="verified"):
    return AuthenticatedUser(
        id=uid,
        email=f"{role}@medistory-demo.org",
        role=role,
        full_name=role.title(),
        specialty=None,
        is_active=True,
        verification_status=status,
    )


def _install(monkeypatch, store, user):
    fake = FakeSupabase(store)
    monkeypatch.setattr("app.core.auth.get_supabase_admin", lambda: fake)
    monkeypatch.setattr("app.core.access.get_supabase_admin", lambda: fake)
    monkeypatch.setattr("app.core.audit.get_supabase_admin", lambda: fake)
    monkeypatch.setattr("app.routers.admin.get_supabase_admin", lambda: fake)
    monkeypatch.setattr("app.routers.patients.get_supabase_admin", lambda: fake)
    app.dependency_overrides[get_current_user] = lambda: user
    return fake


def teardown_function():
    app.dependency_overrides.clear()


def test_pending_doctor_cannot_list_patients(monkeypatch):
    store = _store()
    _install(monkeypatch, store, _user(PENDING_DOC, "doctor", "pending"))
    resp = client.get("/patients")
    assert resp.status_code == 403
    body = resp.json()
    assert body["error"]["code"] == "DOCTOR_PENDING_VERIFICATION"
    assert "pending admin verification" in body["error"]["message"]


def test_rejected_doctor_cannot_list_patients(monkeypatch):
    store = _store()
    _install(monkeypatch, store, _user(REJECTED_DOC, "doctor", "rejected"))
    resp = client.get("/patients")
    assert resp.status_code == 403
    assert resp.json()["error"]["code"] == "DOCTOR_REJECTED"


def test_verified_doctor_can_list_patients(monkeypatch):
    store = _store()
    _install(monkeypatch, store, _user(VERIFIED_DOC, "doctor", "verified"))
    resp = client.get("/patients")
    assert resp.status_code == 200
    assert resp.json()["items"] == []


def test_admin_can_filter_and_approve_pending_doctor(monkeypatch):
    store = _store()
    _install(monkeypatch, store, _user(ADMIN_ID, "admin"))
    listed = client.get("/admin/doctors?verification_status=pending")
    assert listed.status_code == 200
    items = listed.json()["items"]
    assert len(items) == 1
    assert items[0]["id"] == PENDING_DOC

    approved = client.patch(
        f"/admin/doctors/{PENDING_DOC}/verification",
        json={"action": "approve"},
    )
    assert approved.status_code == 200
    assert approved.json()["doctor"]["verification_status"] == "verified"
    actions = [row["action"] for row in store["audit_logs"]]
    assert "admin.approve_doctor" in actions


def test_admin_reject_doctor_writes_audit_log(monkeypatch):
    store = _store()
    _install(monkeypatch, store, _user(ADMIN_ID, "admin"))
    rejected = client.patch(
        f"/admin/doctors/{VERIFIED_DOC}/verification",
        json={"action": "reject"},
    )
    assert rejected.status_code == 200
    assert rejected.json()["doctor"]["verification_status"] == "rejected"
    assert any(row["action"] == "admin.reject_doctor" for row in store["audit_logs"])


def test_admin_audit_search_filter_and_csv_export(monkeypatch):
    store = _store()
    _install(monkeypatch, store, _user(ADMIN_ID, "admin"))

    searched = client.get("/admin/audit?q=assign_access")
    assert searched.status_code == 200
    assert searched.json()["total"] == 1
    assert searched.json()["items"][0]["action"] == "admin.assign_access"

    dated = client.get("/admin/audit?from=2026-12-15&to=2026-12-20")
    assert dated.status_code == 200
    assert dated.json()["total"] == 1

    exported = client.get("/admin/audit?action=admin.&format=csv")
    assert exported.status_code == 200
    assert "text/csv" in exported.headers["content-type"]
    text = exported.text
    assert "admin.create_doctor" in text
    assert "admin.assign_access" in text


def test_admin_still_blocked_from_clinical_lists(monkeypatch):
    store = _store()
    _install(monkeypatch, store, _user(ADMIN_ID, "admin"))
    resp = client.get("/patients")
    assert resp.status_code == 403
    assert "clinical" in resp.json()["error"]["message"].lower()


def test_csv_formula_injection_is_neutralized():
    assert csv_safe_cell("=1+1") == "'=1+1"
    csv_text = audit_logs_to_csv(
        [
            {
                "id": "1",
                "created_at": "2026-12-10T00:00:00+00:00",
                "action": "=HYPERLINK(\"http://evil\")",
                "resource_type": "profile",
                "resource_id": "abc",
                "patient_id": None,
                "ip": "127.0.0.1",
                "metadata": {"note": "ok"},
                "actor": {"full_name": "Admin", "email": "admin@demo", "role": "admin"},
            }
        ]
    )
    assert "'=HYPERLINK" in csv_text


def test_missing_verification_status_defaults_to_verified():
    assert normalize_verification_status(None, "doctor") == "verified"
    user = _user(VERIFIED_DOC, "doctor", "verified")
    ensure_doctor_verified(user)
    pending = _user(PENDING_DOC, "doctor", "pending")
    try:
        ensure_doctor_verified(pending)
        raise AssertionError("pending doctor should be blocked")
    except AppError as exc:
        assert exc.status_code == 403
