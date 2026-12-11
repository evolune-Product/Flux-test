"""
CI/CD Trigger Module — Flasqo
──────────────────────────────
API key management + pipeline-triggered test execution.

Reuses backend.py's shared Base/engine/get_db/SECRET_KEY (via `security` and
`verify_token`) instead of standing up a second database connection — this
module has no infrastructure of its own beyond its two tables.

Routes  (all prefixed /ci):
  POST   /ci/keys              Create API key          [JWT auth]
  GET    /ci/keys              List API keys           [JWT auth]
  DELETE /ci/keys/{key_id}     Revoke API key          [JWT auth]
  GET    /ci/whoami            Identify the caller     [API key auth]
  GET    /ci/suites            List triggerable suites [API key auth]
  POST   /ci/trigger           Sync suite execution    [API key auth]
  POST   /ci/trigger/async     Async suite execution   [API key auth]
  GET    /ci/run/{run_id}      Poll async run status   [API key auth]
  GET    /ci/runs              Dashboard run history   [JWT auth]
"""

import hashlib
import json
import os
import secrets
import sys
import time
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query

from rate_limit import rate_limited
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel
from sqlalchemy import Boolean, Column, DateTime, Integer, String, text
from sqlalchemy.orm import Session

# ── Path — ensure v3.py is importable ─────────────────────────────────────────
sys.path.insert(0, os.path.dirname(__file__))
from v3 import APITester  # noqa: E402
import target_auth  # noqa: E402

# ── Shared infrastructure — imported, never redeclared ─────────────────────────
# This import only resolves because backend.py imports this module (see the
# "CI/CD TRIGGER MODULE" block near the bottom of backend.py) *after* all of
# these names are already bound at module scope. Do not add a top-level
# `import ci_trigger` anywhere in backend.py itself, or this becomes circular.
from backend import Base, engine, get_db, security, verify_token, JSONB, TestRunSessionDB  # noqa: E402

_KEY_PREFIX  = "flq_live_"
_BACKEND_URL = os.getenv("BACKEND_URL", "https://flasqo.com")
# Where a finished run can be read: Test History, filtered to CI runs (sign-in required).
_HISTORY_URL = os.getenv("FRONTEND_URL", _BACKEND_URL).rstrip("/") + "/history?module=ci"


# ── SQLAlchemy Models ──────────────────────────────────────────────────────────

class APIKeyDB(Base):
    __tablename__ = "api_keys"

    key_id       = Column(String, primary_key=True)
    user_id      = Column(String, nullable=False, index=True)     # ref: users.user_id
    name         = Column(String,  nullable=False)
    key_hash     = Column(String,  nullable=False, unique=True)   # SHA-256 — never expose
    key_prefix   = Column(String,  nullable=False)                # first 16 chars for display
    is_active    = Column(Boolean, nullable=False, default=True)
    created_at   = Column(DateTime, default=datetime.utcnow)
    last_used_at = Column(DateTime, nullable=True)
    expires_at   = Column(DateTime, nullable=True)


class CIRunDB(Base):
    __tablename__ = "ci_runs"

    run_id            = Column(String, primary_key=True)
    suite_id          = Column(String, nullable=False, index=True) # ref: test_suites.suite_id
    user_id           = Column(String, nullable=False, index=True) # ref: users.user_id
    api_key_id        = Column(String, nullable=False)             # ref: api_keys.key_id
    status            = Column(String,  nullable=False, default="queued")  # queued|running|passed|failed|error
    triggered_by      = Column(String,  nullable=True)
    branch            = Column(String,  nullable=True)
    commit_sha        = Column(String,  nullable=True)
    environment       = Column(String,  nullable=True)
    base_url_override = Column(String,  nullable=True)
    total             = Column(Integer, nullable=True)
    passed            = Column(Integer, nullable=True)
    failed            = Column(Integer, nullable=True)
    duration_ms       = Column(Integer, nullable=True)
    results           = Column(JSONB,   nullable=True)
    error             = Column(String,  nullable=True)
    created_at        = Column(DateTime, default=datetime.utcnow)
    completed_at      = Column(DateTime, nullable=True)


# backend.py's own Base.metadata.create_all(bind=engine) already ran (well
# before this module gets imported — see backend.py's router-mount section),
# so the two tables above need their own create_all call here. Safe to call
# twice: SQLAlchemy only creates tables that don't already exist.
Base.metadata.create_all(bind=engine)


# ── Pydantic Schemas ───────────────────────────────────────────────────────────

class CreateKeyRequest(BaseModel):
    name: str
    expires_in_days: Optional[int] = None   # None = never expires


class CreateKeyResponse(BaseModel):
    key_id: str
    name: str
    key: str                                # Full key — shown ONCE, never stored
    key_prefix: str
    created_at: str
    expires_at: Optional[str] = None


class KeyListItem(BaseModel):
    key_id: str
    name: str
    key_prefix: str
    is_active: bool
    created_at: str
    last_used_at: Optional[str] = None
    expires_at: Optional[str]   = None


class WhoAmIResponse(BaseModel):
    user_id: str
    key_id: str
    key_name: str
    is_active: bool


class SuiteListItem(BaseModel):
    suite_id: str
    suite_name: str


class TriggerRequest(BaseModel):
    suite_id: str
    environment: Optional[str]       = None
    base_url_override: Optional[str] = None
    triggered_by: Optional[str]      = "api"
    branch: Optional[str]            = None
    commit_sha: Optional[str]        = None
    timeout: Optional[int]           = 30


class FailureItem(BaseModel):
    test: str
    details: str


class TriggerResponse(BaseModel):
    run_id: str
    status: str
    suite_name: str
    total: int
    passed: int
    failed: int
    pass_rate: float
    duration_ms: int
    triggered_at: str
    completed_at: str
    report_url: str
    failures: List[FailureItem]


class AsyncTriggerResponse(BaseModel):
    run_id: str
    status: str
    poll_url: str
    message: str


class RunStatusResponse(BaseModel):
    run_id: str
    status: str
    suite_id: str
    total: Optional[int]               = None
    passed: Optional[int]              = None
    failed: Optional[int]              = None
    pass_rate: Optional[float]         = None
    duration_ms: Optional[int]         = None
    triggered_at: str
    completed_at: Optional[str]        = None
    report_url: Optional[str]          = None
    failures: Optional[List[FailureItem]] = None
    error: Optional[str]               = None


# ── API key lifecycle (generate / verify / revoke / list) ──────────────────────

class APIKeyService:
    """Owns every operation on an APIKeyDB row so route handlers stay thin.

    Not a framework — five methods, no pluggable hashing strategy or other
    speculative generality. SHA-256 of a long random token is already the
    correct choice for a machine-generated key of this length.
    """

    KEY_PREFIX = _KEY_PREFIX

    def __init__(self, db: Session):
        self.db = db

    @staticmethod
    def _hash(raw: str) -> str:
        return hashlib.sha256(raw.encode()).hexdigest()

    def generate(self, user_id: str, name: str, expires_in_days: Optional[int]) -> Tuple[APIKeyDB, str]:
        """Returns (persisted record, raw key). The raw key is never stored — show it once."""
        raw_key = self.KEY_PREFIX + secrets.token_urlsafe(32)
        expires_at = (
            datetime.utcnow() + timedelta(days=expires_in_days) if expires_in_days else None
        )
        record = APIKeyDB(
            key_id=f"key_{secrets.token_urlsafe(12)}",
            user_id=user_id,
            name=name.strip(),
            key_hash=self._hash(raw_key),
            key_prefix=raw_key[:16],
            is_active=True,
            created_at=datetime.utcnow(),
            expires_at=expires_at,
        )
        self.db.add(record)
        self.db.commit()
        self.db.refresh(record)
        return record, raw_key

    def verify(self, raw_key: str) -> APIKeyDB:
        """Look up an active, unexpired key by its hash; bumps last_used_at."""
        if not raw_key.startswith(self.KEY_PREFIX):
            raise HTTPException(status_code=401, detail=f"Invalid API key — expected {self.KEY_PREFIX}...")

        record = (
            self.db.query(APIKeyDB)
            .filter(APIKeyDB.key_hash == self._hash(raw_key), APIKeyDB.is_active == True)
            .first()
        )
        if not record:
            raise HTTPException(status_code=401, detail="Invalid or revoked API key")
        if record.expires_at and record.expires_at < datetime.utcnow():
            raise HTTPException(status_code=401, detail="API key has expired")

        record.last_used_at = datetime.utcnow()
        self.db.commit()
        return record

    def revoke(self, key_id: str, user_id: str) -> bool:
        key = (
            self.db.query(APIKeyDB)
            .filter(APIKeyDB.key_id == key_id, APIKeyDB.user_id == user_id)
            .first()
        )
        if not key:
            return False
        key.is_active = False
        self.db.commit()
        return True

    def list_for_user(self, user_id: str) -> List[APIKeyDB]:
        return (
            self.db.query(APIKeyDB)
            .filter(APIKeyDB.user_id == user_id)
            .order_by(APIKeyDB.created_at.desc())
            .all()
        )


def _verify_api_key(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db),
) -> Dict[str, str]:
    """Validate a Flasqo API key (CI pipelines / EvoluneOS). Returns {user_id, key_id}."""
    if not credentials:
        raise HTTPException(status_code=401, detail="Missing API key")
    key = APIKeyService(db).verify(credentials.credentials)
    return {"user_id": key.user_id, "key_id": key.key_id}


# ── DB Helpers (raw SQL avoids cross-module SQLAlchemy model conflicts) ─────────

def _get_user_id(username: str, db: Session) -> str:
    row = db.execute(
        text("SELECT user_id FROM users WHERE username = :u"),
        {"u": username},
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="User not found")
    return row[0]


# Shared ownership rule for `test_suites` — direct ownership or team membership.
# Used by both _get_suite (single suite, filtered further by suite_id) and
# _list_suites (a picker listing) so the two queries can never silently drift
# apart on who's allowed to see what.
_SUITE_OWNERSHIP_SQL = """
    s.created_by = :uid
    OR EXISTS (
        SELECT 1 FROM team_members tm
        WHERE  tm.team_id = s.team_id
          AND  tm.user_id = :uid
    )
"""


def _get_suite(suite_id: str, user_id: str, db: Session) -> Dict[str, Any]:
    """Fetch suite and verify ownership (direct or via team membership)."""
    row = db.execute(
        text(f"""
            SELECT s.suite_id, s.suite_name, s.api_url, s.auth_config, s.test_cases, s.created_by
            FROM   test_suites s
            WHERE  s.suite_id = :sid
              AND  ({_SUITE_OWNERSHIP_SQL})
        """),
        {"sid": suite_id, "uid": user_id},
    ).fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Suite not found or access denied")

    def _coerce(val):
        if val is None:
            return None
        return val if isinstance(val, (dict, list)) else json.loads(val)

    return {
        "suite_id":   row[0],
        "suite_name": row[1],
        "api_url":    row[2],
        # Stored sealed (or as a reference to a saved API profile); resolved
        # with the suite creator's profiles, since a pipeline has no user session.
        "auth_config": target_auth.resolve_auth(_coerce(row[3]) or {}, db, user_id=row[5]),
        "test_cases":  _coerce(row[4]) or [],
    }


def _list_suites(user_id: str, db: Session) -> List[Dict[str, str]]:
    """List suites the user can trigger — same ownership rule as _get_suite."""
    rows = db.execute(
        text(f"""
            SELECT s.suite_id, s.suite_name
            FROM   test_suites s
            WHERE  {_SUITE_OWNERSHIP_SQL}
            ORDER BY s.suite_name
        """),
        {"uid": user_id},
    ).fetchall()
    return [{"suite_id": r[0], "suite_name": r[1]} for r in rows]


# ── Execution ──────────────────────────────────────────────────────────────────

def _run_suite(suite: Dict[str, Any], req: TriggerRequest) -> Dict[str, Any]:
    """Execute every test case in the suite. Returns structured result dict."""
    base_url = req.base_url_override or suite["api_url"]
    t0       = int(time.time() * 1000)

    tester = APITester(
        base_url         = base_url,
        auth_config      = suite["auth_config"],
        timeout          = req.timeout or 30,
        openai_api_key   = os.getenv("OPENAI_API_KEY"),
        enable_ai_analysis = False,    # CI runs must be fast — AI analysis disabled
    )

    for tc in suite["test_cases"]:
        tester.test_request(
            method          = tc.get("method", "GET"),
            endpoint        = tc.get("endpoint", ""),
            data            = tc.get("data") or tc.get("body"),
            expected_status = tc.get("expected_status", 200),
            headers         = tc.get("headers"),
            test_name       = tc.get("name") or tc.get("test_name") or tc.get("description"),
            params          = tc.get("params"),
            expected_schema = tc.get("expected_schema"),
            validate_body   = tc.get("validate_body", False),
        )

    duration_ms = int(time.time() * 1000) - t0
    results     = tester.results
    total       = len(results)
    passed      = sum(1 for r in results if r["status"] == "PASS")

    return {
        "total":       total,
        "passed":      passed,
        "failed":      total - passed,
        "duration_ms": duration_ms,
        "results":     results,
        "failures": [
            {"test": r["test"], "details": r["details"]}
            for r in results if r["status"] != "PASS"
        ],
    }


# ── Test History ───────────────────────────────────────────────────────────────
# A finished pipeline run is also written to Test History (module "ci"), so it
# sits beside every other run and can be turned into a ticket. Only test names,
# pass/fail and a short reason are kept there: never response bodies.

HISTORY_MODULE = "ci"
MAX_TESTS_KEPT = 300              # per run, in history


def short_reason(details: Any) -> str:
    """Why a test failed, without the response the runner appends to it."""
    text_ = " ".join(str(details or "").split())
    for marker in ("Response:", "Response body:", "Body:"):
        text_ = text_.split(marker, 1)[0]
    return text_.strip()[:200]


def tests_of(results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Name + status (+ a short reason for failures). Response bodies are not kept."""
    seen: Dict[str, int] = {}
    out = []
    for r in results[:MAX_TESTS_KEPT]:
        name = str(r.get("test") or "Unnamed test")[:200]
        seen[name] = seen.get(name, 0) + 1
        if seen[name] > 1:                           # keep duplicate names apart
            name = f"{name} #{seen[name]}"
        row = {"name": name, "status": "PASS" if r.get("status") == "PASS" else "FAIL"}
        if row["status"] == "FAIL":
            row["details"] = short_reason(r.get("details"))
        out.append(row)
    return out


def record_in_history(db: Session, run: "CIRunDB", suite: Dict[str, Any], data: Dict[str, Any]) -> None:
    """Add a finished CI run to Test History. Never raises: the pipeline's
    answer must not depend on this bookkeeping."""
    try:
        db.add(TestRunSessionDB(
            session_id=secrets.token_urlsafe(16), user_id=run.user_id, module=HISTORY_MODULE,
            api_url=run.base_url_override or suite["api_url"],
            total_tests=data["total"], passed=data["passed"], failed=data["failed"],
            duration_ms=data["duration_ms"], overall_status="PASS" if data["failed"] == 0 else "FAIL",
            result_json={"source": "ci", "run_id": run.run_id, "suite_id": run.suite_id,
                         "suite_name": suite["suite_name"], "branch": run.branch,
                         "commit_sha": (run.commit_sha or "")[:40] or None, "environment": run.environment,
                         "triggered_by": run.triggered_by, "tests": tests_of(data["results"])},
            executed_at=datetime.utcnow(),
        ))
        db.commit()
    except Exception:
        db.rollback()


def _background_run(run_id: str, suite: Dict[str, Any], req: TriggerRequest) -> None:
    """Background task: runs outside request context — owns its own DB session."""
    from backend import SessionLocal
    db = SessionLocal()
    try:
        run        = db.query(CIRunDB).filter(CIRunDB.run_id == run_id).first()
        run.status = "running"
        db.commit()

        data = _run_suite(suite, req)

        run.status       = "passed" if data["failed"] == 0 else "failed"
        run.total        = data["total"]
        run.passed       = data["passed"]
        run.failed       = data["failed"]
        run.duration_ms  = data["duration_ms"]
        run.results      = data["results"]
        run.completed_at = datetime.utcnow()
        db.commit()
        record_in_history(db, run, suite, data)

    except Exception as exc:
        run = db.query(CIRunDB).filter(CIRunDB.run_id == run_id).first()
        if run:
            run.status       = "error"
            run.error        = str(exc)
            run.completed_at = datetime.utcnow()
    finally:
        db.commit()
        db.close()


# ── Shared response builder ────────────────────────────────────────────────────

def _build_run_response(run: CIRunDB) -> RunStatusResponse:
    failures  = None
    pass_rate = None

    if run.status in ("passed", "failed") and run.results:
        failures  = [
            FailureItem(test=r["test"], details=r["details"])
            for r in run.results if r.get("status") != "PASS"
        ]
        pass_rate = round(run.passed / run.total * 100, 1) if run.total else 0.0

    return RunStatusResponse(
        run_id       = run.run_id,
        status       = run.status,
        suite_id     = run.suite_id,
        total        = run.total,
        passed       = run.passed,
        failed       = run.failed,
        pass_rate    = pass_rate,
        duration_ms  = run.duration_ms,
        triggered_at = run.created_at.isoformat(),
        completed_at = run.completed_at.isoformat() if run.completed_at else None,
        report_url   = _HISTORY_URL if run.status in ("passed", "failed") else None,
        failures     = failures,
        error        = run.error,
    )


# ── Router ─────────────────────────────────────────────────────────────────────

router = APIRouter(prefix="/ci", tags=["CI/CD Trigger"])

# Each trigger runs a whole suite; both trigger routes share this counter.
_trigger_limit = rate_limited("30/minute", "ci-trigger")


# ── Key Management ──────────────────────────────────────────────────────────────

@router.post("/keys", response_model=CreateKeyResponse, status_code=201,
             dependencies=[Depends(rate_limited("10/minute", "ci-keys"))])
async def create_api_key(
    req: CreateKeyRequest,
    username: str = Depends(verify_token),
    db: Session   = Depends(get_db),
):
    """
    Create a CI/CD API key.
    The full key is returned **once only** — store it immediately and securely.
    It cannot be retrieved again after this response.
    """
    user_id = _get_user_id(username, db)
    record, raw_key = APIKeyService(db).generate(user_id, req.name, req.expires_in_days)

    return CreateKeyResponse(
        key_id     = record.key_id,
        name       = record.name,
        key        = raw_key,
        key_prefix = record.key_prefix,
        created_at = record.created_at.isoformat(),
        expires_at = record.expires_at.isoformat() if record.expires_at else None,
    )


@router.get("/keys", response_model=List[KeyListItem])
async def list_api_keys(
    username: str = Depends(verify_token),
    db: Session   = Depends(get_db),
):
    """List all CI/CD API keys belonging to the current user."""
    user_id = _get_user_id(username, db)
    keys    = APIKeyService(db).list_for_user(user_id)
    return [
        KeyListItem(
            key_id       = k.key_id,
            name         = k.name,
            key_prefix   = k.key_prefix,
            is_active    = k.is_active,
            created_at   = k.created_at.isoformat(),
            last_used_at = k.last_used_at.isoformat() if k.last_used_at else None,
            expires_at   = k.expires_at.isoformat() if k.expires_at else None,
        )
        for k in keys
    ]


@router.delete("/keys/{key_id}", status_code=200)
async def revoke_api_key(
    key_id: str,
    username: str = Depends(verify_token),
    db: Session   = Depends(get_db),
):
    """
    Revoke an API key immediately.
    Any CI pipeline (or EvoluneOS connection) using it will fail authentication
    on the next call.
    """
    user_id = _get_user_id(username, db)
    if not APIKeyService(db).revoke(key_id, user_id):
        raise HTTPException(status_code=404, detail="Key not found")
    return {"message": "API key revoked"}


# ── Identity & discovery (used by external callers, e.g. EvoluneOS) ────────────

@router.get("/whoami", response_model=WhoAmIResponse)
async def whoami(
    auth: Dict  = Depends(_verify_api_key),
    db: Session = Depends(get_db),
):
    """
    Identify the caller of a Flasqo API key — lets an external platform (e.g.
    EvoluneOS's Connections page) validate a pasted key and show which account
    it belongs to, before wiring up anything that depends on it.
    """
    key = db.query(APIKeyDB).filter(APIKeyDB.key_id == auth["key_id"]).first()
    if not key:
        raise HTTPException(status_code=404, detail="Key not found")
    return WhoAmIResponse(
        user_id  = auth["user_id"],
        key_id   = key.key_id,
        key_name = key.name,
        is_active = key.is_active,
    )


@router.get("/suites", response_model=List[SuiteListItem])
async def list_ci_suites(
    auth: Dict  = Depends(_verify_api_key),
    db: Session = Depends(get_db),
):
    """List suites the key owner can trigger — for a suite-picker dropdown."""
    return _list_suites(auth["user_id"], db)


# ── Trigger — Synchronous ──────────────────────────────────────────────────────

@router.post("/trigger", response_model=TriggerResponse, dependencies=[Depends(_trigger_limit)])
async def trigger_sync(
    req: TriggerRequest,
    fail_on_error: bool = Query(
        default=False,
        description=(
            "Return HTTP 422 when tests fail. "
            "Use with `curl --fail-with-body` to halt the pipeline on failure."
        ),
    ),
    auth: Dict = Depends(_verify_api_key),
    db: Session = Depends(get_db),
):
    """
    Run a saved test suite synchronously and return full results.

    **Minimal GitHub Actions step:**
    ```yaml
    - name: Flasqo Quality Gate
      run: |
        curl -sX POST "${{ env.FLASQO_URL }}/ci/trigger?fail_on_error=true" \\
          -H "Authorization: Bearer ${{ secrets.FLASQO_API_KEY }}" \\
          -H "Content-Type: application/json" \\
          -d '{"suite_id":"YOUR_SUITE_ID","branch":"${{ github.ref_name }}","commit_sha":"${{ github.sha }}","triggered_by":"github-actions"}' \\
          --fail-with-body
    ```
    """
    suite   = _get_suite(req.suite_id, auth["user_id"], db)
    target_auth.assert_public_url(req.base_url_override or suite["api_url"])
    run_id  = "run_" + secrets.token_urlsafe(12)
    started = datetime.utcnow()

    ci_run = CIRunDB(
        run_id            = run_id,
        suite_id          = req.suite_id,
        user_id           = auth["user_id"],
        api_key_id        = auth["key_id"],
        status            = "running",
        triggered_by      = req.triggered_by,
        branch            = req.branch,
        commit_sha        = req.commit_sha,
        environment       = req.environment,
        base_url_override = req.base_url_override,
        created_at        = started,
    )
    db.add(ci_run)
    db.commit()

    try:
        data = _run_suite(suite, req)
    except Exception as exc:
        ci_run.status       = "error"
        ci_run.error        = str(exc)
        ci_run.completed_at = datetime.utcnow()
        db.commit()
        raise HTTPException(status_code=500, detail=f"Execution error: {exc}")

    finished   = datetime.utcnow()
    run_status = "passed" if data["failed"] == 0 else "failed"

    ci_run.status       = run_status
    ci_run.total        = data["total"]
    ci_run.passed       = data["passed"]
    ci_run.failed       = data["failed"]
    ci_run.duration_ms  = data["duration_ms"]
    ci_run.results      = data["results"]
    ci_run.completed_at = finished
    db.commit()
    record_in_history(db, ci_run, suite, data)

    pass_rate = round(data["passed"] / data["total"] * 100, 1) if data["total"] else 0.0
    failures  = [FailureItem(**f) for f in data["failures"]]

    response = TriggerResponse(
        run_id       = run_id,
        status       = run_status,
        suite_name   = suite["suite_name"],
        total        = data["total"],
        passed       = data["passed"],
        failed       = data["failed"],
        pass_rate    = pass_rate,
        duration_ms  = data["duration_ms"],
        triggered_at = started.isoformat(),
        completed_at = finished.isoformat(),
        report_url   = _HISTORY_URL,
        failures     = failures,
    )

    if fail_on_error and run_status == "failed":
        raise HTTPException(status_code=422, detail=response.model_dump())

    return response


# ── Trigger — Asynchronous ─────────────────────────────────────────────────────

@router.post("/trigger/async", response_model=AsyncTriggerResponse, status_code=202,
             dependencies=[Depends(_trigger_limit)])
async def trigger_async(
    req: TriggerRequest,
    background_tasks: BackgroundTasks,
    auth: Dict = Depends(_verify_api_key),
    db: Session = Depends(get_db),
):
    """
    Queue a test suite run and return a run_id immediately (HTTP 202).
    Poll `GET /ci/run/{run_id}` until status is `passed`, `failed`, or `error`.

    Use this for large suites that exceed gateway timeout limits (>30 s), or
    when the caller (e.g. EvoluneOS's QA agent) wants to poll on its own schedule.
    """
    suite  = _get_suite(req.suite_id, auth["user_id"], db)
    target_auth.assert_public_url(req.base_url_override or suite["api_url"])
    run_id = "run_" + secrets.token_urlsafe(12)

    db.add(CIRunDB(
        run_id            = run_id,
        suite_id          = req.suite_id,
        user_id           = auth["user_id"],
        api_key_id        = auth["key_id"],
        status            = "queued",
        triggered_by      = req.triggered_by,
        branch            = req.branch,
        commit_sha        = req.commit_sha,
        environment       = req.environment,
        base_url_override = req.base_url_override,
        created_at        = datetime.utcnow(),
    ))
    db.commit()

    background_tasks.add_task(_background_run, run_id, suite, req)

    poll_url = f"{_BACKEND_URL}/ci/run/{run_id}"
    return AsyncTriggerResponse(
        run_id   = run_id,
        status   = "queued",
        poll_url = poll_url,
        message  = f"Suite queued. Poll {poll_url} for results.",
    )


# ── Run Status & History ───────────────────────────────────────────────────────

@router.get("/run/{run_id}", response_model=RunStatusResponse)
async def get_run_status(
    run_id: str,
    auth: Dict  = Depends(_verify_api_key),
    db: Session = Depends(get_db),
):
    """Poll the status of an async CI run by run_id."""
    run = db.query(CIRunDB).filter(
        CIRunDB.run_id  == run_id,
        CIRunDB.user_id == auth["user_id"],
    ).first()

    if not run:
        raise HTTPException(status_code=404, detail="Run not found")

    return _build_run_response(run)


@router.get("/runs", response_model=List[RunStatusResponse])
async def list_runs(
    limit: int    = Query(default=20, le=100, description="Max runs to return"),
    username: str = Depends(verify_token),
    db: Session   = Depends(get_db),
):
    """Return recent CI runs for the dashboard (JWT auth)."""
    user_id = _get_user_id(username, db)
    runs    = (
        db.query(CIRunDB)
        .filter(CIRunDB.user_id == user_id)
        .order_by(CIRunDB.created_at.desc())
        .limit(limit)
        .all()
    )
    return [_build_run_response(r) for r in runs]
