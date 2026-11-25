"""
Flasqo Shield — Mass assignment (OWASP API3:2023)
────────────────────────────────────────────────────────────────────────────
Broken Object Property Level Authorization: the server binds the raw request
body to its data model, so a client can set properties it must not control —
`isAdmin`, `role`, `balance`, `verified`, `owner_id`. One extra field in a
signup or create call and an attacker escalates privilege, tops up a wallet,
or reassigns ownership.

Oracle — create-with-injection (safe, create-then-cross style):
  For each sensitive field, the tester POSTs a throwaway object whose body is a
  valid create body PLUS that field set to a probe value. We then decide whether
  the server bound it:
    • read-back: GET the created object; the field is persisted with the probe
      value → confirmed (definitive).
    • reflected: the create response echoes the field with the probe value.
  Every created object is DELETED afterwards — only scan-created objects are
  touched.

False-positive guard — the canary:
  Some servers echo any unknown field verbatim without binding it. Before
  testing, we create one object with a random canary field. If the canary is
  echoed, the server echoes everything, so reflection alone proves nothing: we
  then only report fields confirmed by read-back persistence.

Safety — this CREATES objects, so it is destructive. The caller gates it exactly
like mutation BOLA: explicit authorization, destructive opt-in, non-production,
live ownership proof and the SSRF guard. Evidence is data-minimized (the field,
the probe value and the detection method — never the whole object body).
"""

from __future__ import annotations

import json
import uuid
from typing import Any, Dict, List, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

from shield_bola import Identity, auth_headers, _created_id

_REQUEST_TIMEOUT = 10.0
_MAX_OPERATIONS = 5
_MAX_FIELDS = 40          # must exceed the curated set so caller extras are not truncated
_EVIDENCE_BODY_CAP = 8192
PRODUCTION = "production"

# Curated sensitive fields: name -> (probe value, severity). Tried on every op
# unless the field is already present in the caller's create body.
_SENSITIVE: Dict[str, Tuple[Any, str]] = {
    "isAdmin": (True, "critical"), "is_admin": (True, "critical"), "admin": (True, "critical"),
    "isSuperuser": (True, "critical"), "is_superuser": (True, "critical"),
    "superuser": (True, "critical"), "isStaff": (True, "high"), "is_staff": (True, "high"),
    "role": ("admin", "critical"), "roles": (["admin"], "critical"), "user_role": ("admin", "critical"),
    "permissions": (["*"], "critical"), "scopes": (["*"], "high"),
    "verified": (True, "high"), "is_verified": (True, "high"), "isVerified": (True, "high"),
    "email_verified": (True, "high"), "active": (True, "high"), "is_active": (True, "high"),
    "status": ("active", "high"),
    "balance": (999999, "high"), "credit": (999999, "high"), "credits": (999999, "high"),
    "wallet_balance": (999999, "high"), "points": (999999, "medium"),
    "owner_id": (999999, "medium"), "user_id": (999999, "medium"), "account_id": (999999, "medium"),
}


def _short(v: Any) -> str:
    return str(v)[:60]


def _safe_json(text: str) -> Any:
    try:
        return json.loads(text)
    except Exception:
        return None


def _loose_eq(a: Any, b: Any) -> bool:
    if isinstance(a, bool) or isinstance(b, bool):
        return bool(a) == bool(b)
    if a == b:
        return True
    try:
        return str(a).strip().lower() == str(b).strip().lower()
    except Exception:
        return False


def _value_eq(v: Any, want: Any) -> bool:
    if isinstance(want, list):
        if not isinstance(v, list):
            return False
        have = {str(x).lower() for x in v}
        return {str(x).lower() for x in want} <= have
    return _loose_eq(v, want)


def _contains_value(obj: Any, field: str, want: Any) -> bool:
    """Deep-search a JSON value for key `field` set to `want` (handles nesting)."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == field and _value_eq(v, want):
                return True
            if _contains_value(v, field, want):
                return True
        return False
    if isinstance(obj, list):
        return any(_contains_value(v, field, want) for v in obj)
    return False


# ── Inputs ─────────────────────────────────────────────────────────────────────

class MassAssignField(BaseModel):
    name: str
    value: Optional[Any] = None                    # probe; default chosen by name


class MassAssignOperation(BaseModel):
    name: str = ""
    collection_path: str                           # POST target, e.g. "/users"
    create_body: Dict[str, Any]                    # a valid create body
    fields: Optional[List[MassAssignField]] = None  # EXTRA fields; always merged with the curated set
    object_template: Optional[str] = None          # "/users/{id}" for read-back + cleanup
    id_param: str = "id"


# ── Output ─────────────────────────────────────────────────────────────────────

class MassAssignEvidence(BaseModel):
    request: str
    field: str
    sent_value: str
    create_status: int
    detection: str                                 # persisted | reflected
    note: str


class MassAssignFinding(BaseModel):
    owasp: str = "API3:2023 Broken Object Property Level Authorization"
    category: str = "mass-assignment"
    title: str
    severity: str
    verdict: str                                   # mass_assignment
    operation: str
    endpoint: str
    field: str
    description: str
    remediation: str
    evidence: MassAssignEvidence


class MassAssignResult(BaseModel):
    checks_total: int
    checks_passed: int
    findings: List[MassAssignFinding]
    summary: Dict[str, int]
    operations_tested: List[str] = []
    environment: str = "staging"


# ── Engine ─────────────────────────────────────────────────────────────────────

def _fields_for(op: MassAssignOperation) -> List[Tuple[str, Any, str]]:
    """Merge the curated sensitive set with any caller-supplied extra fields.
    Returns [(name, probe_value, severity)], skipping names already in the body."""
    out: List[Tuple[str, Any, str]] = []
    seen = set()
    for name, (probe, sev) in _SENSITIVE.items():
        if name in op.create_body or name in seen:
            continue
        seen.add(name)
        out.append((name, probe, sev))
    for f in (op.fields or []):
        if f.name in op.create_body or f.name in seen:
            continue
        seen.add(f.name)
        probe = f.value if f.value is not None else _SENSITIVE.get(f.name, ("flasqo_probe_" + uuid.uuid4().hex[:6], None))[0]
        sev = _SENSITIVE.get(f.name, (None, "medium"))[1]
        out.append((f.name, probe, sev))
    return out[:_MAX_FIELDS]


async def run_mass_assignment_check(client: httpx.AsyncClient, base_url: str,
                                    op: MassAssignOperation, identity: Identity) -> List[MassAssignFinding]:
    base = base_url.rstrip("/")
    coll_url = base + "/" + (op.collection_path or "").lstrip("/")
    headers = {**auth_headers(identity), "Content-Type": "application/json"}
    label = op.name or f"POST {op.collection_path}"

    def obj_url(cid: Any) -> str:
        if op.object_template and "{id}" in op.object_template:
            return base + "/" + op.object_template.lstrip("/").replace("{id}", str(cid))
        return coll_url.rstrip("/") + "/" + str(cid)

    async def cleanup(cid: Any) -> None:
        if cid is None:
            return
        try:
            await client.request("DELETE", obj_url(cid), headers=headers)
        except httpx.RequestError:
            pass

    # Canary — does the server echo arbitrary unknown fields?
    canary = "flasqo_canary_" + uuid.uuid4().hex[:8]
    echoes_everything = False
    cid0 = None
    try:
        cr = await client.post(coll_url, headers=headers, json={**op.create_body, canary: canary})
        if 200 <= cr.status_code < 300:
            cid0 = _created_id((cr.text or "")[:_EVIDENCE_BODY_CAP], cr.headers)
            echoes_everything = _contains_value(_safe_json((cr.text or "")[:_EVIDENCE_BODY_CAP]), canary, canary)
    except httpx.RequestError:
        pass
    await cleanup(cid0)

    findings: List[MassAssignFinding] = []
    for name, probe, sev in _fields_for(op):
        cid = None
        create_status = 0
        try:
            try:
                cr = await client.post(coll_url, headers=headers, json={**op.create_body, name: probe})
            except httpx.RequestError:
                continue
            create_status = cr.status_code
            if not (200 <= create_status < 300):
                continue
            body_text = (cr.text or "")[:_EVIDENCE_BODY_CAP]
            cid = _created_id(body_text, cr.headers)
            reflected = _contains_value(_safe_json(body_text), name, probe)

            persisted = False
            if op.object_template and cid is not None:
                try:
                    rb = await client.get(obj_url(cid), headers=headers)
                    if 200 <= rb.status_code < 300:
                        persisted = _contains_value(_safe_json((rb.text or "")[:_EVIDENCE_BODY_CAP]), name, probe)
                except httpx.RequestError:
                    pass

            if persisted:
                detection = "persisted"
            elif reflected and not echoes_everything:
                detection = "reflected"
            else:
                detection = None            # not bound, or an unreliable echo

            if detection:
                findings.append(MassAssignFinding(
                    title=f"Mass assignment: client can set '{name}'",
                    severity=sev or "medium", verdict="mass_assignment",
                    operation=label, endpoint=f"POST {op.collection_path}", field=name,
                    description=(
                        f"A create request that included '{name}' had that value "
                        + ("persisted on the created object (read-back confirmed). "
                           if detection == "persisted" else
                           "reflected in the response, while an unrelated canary field was NOT echoed — "
                           "so the server bound it to the model. ")
                        + f"Clients must not be able to set '{name}'."),
                    remediation=(
                        "Bind only an explicit allow-list of client-settable properties (a DTO / input "
                        "schema), never the raw request body. Set privileged, status, ownership and "
                        "balance fields server-side only."),
                    evidence=MassAssignEvidence(
                        request=f"POST {op.collection_path}  (+{name}={_short(probe)})",
                        field=name, sent_value=_short(probe), create_status=create_status,
                        detection=detection,
                        note=("read-back GET confirmed the value persisted" if detection == "persisted"
                              else "value reflected in the create response; canary field was not echoed"),
                    ),
                ))
        finally:
            await cleanup(cid)
    return findings


async def run_mass_assignment_scan(base_url: str, identity: Identity,
                                   operations: List[MassAssignOperation],
                                   environment: str = "staging") -> MassAssignResult:
    if (environment or "").strip().lower() == PRODUCTION:
        raise ValueError("Mass-assignment tests are not permitted against production.")
    ops = operations[:_MAX_OPERATIONS]
    findings: List[MassAssignFinding] = []
    tested: List[str] = []
    passed = 0
    async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+mass-assignment-scan)"}) as client:
        for op in ops:
            label = op.name or f"POST {op.collection_path}"
            tested.append(label)
            fs = await run_mass_assignment_check(client, base_url, op, identity)
            if fs:
                findings.extend(fs)
            else:
                passed += 1

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return MassAssignResult(checks_total=len(ops), checks_passed=passed, findings=findings,
                            summary=summary, operations_tested=tested, environment=environment)
