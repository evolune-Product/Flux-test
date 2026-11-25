"""
Flasqo Shield — Broken Function Level Authorization (OWASP API5:2023)
────────────────────────────────────────────────────────────────────────────
BFLA is the sibling of BOLA (API1), but about FUNCTIONS, not objects. BOLA asks
"can user B read user A's object through the same endpoint?" BFLA asks "can a
regular user invoke a function reserved for admins?" — list every user, promote
an account, delete arbitrary records, read the admin dashboard, or call an
admin-only HTTP method (DELETE where a user may only GET). The object is beside
the point; the privilege to run the operation is the thing that is broken.

Oracle — privileged function reached by a lesser identity:
  The caller designates operations that should require elevated privilege and
  provides a low-privilege ("lesser") identity (optionally an admin identity too,
  and/or an unauthenticated probe). For each privileged operation:
    • (read ops, if an admin identity is given) Baseline AS ADMIN — confirms the
      function actually works and is privileged (must be 2xx), and fingerprints
      the admin response so a lesser 2xx returning the SAME data is unambiguous.
    • Call the operation as each lesser identity, and unauthenticated. A 2xx means
      the admin-only function executed for someone who must not reach it:
          lesser user          → bfla          (high)
          unauthenticated      → bfla_unauth   (critical)
          any mutating method  → bfla_write    (critical)
    • 401 / 403 / 404 → the function is properly gated (no finding).

SAFETY:
  • Read-only privileged operations (GET/HEAD) run by default and are safe in any
    environment — they only read admin surfaces.
  • Mutating privileged operations (POST/PUT/PATCH/DELETE) EXECUTE a real admin
    action that cannot be cleaned up (there is no throwaway object to attack, as
    in mutation BOLA). They therefore run only when the caller opts in
    (`allow_mutation`) AND the target is not production — exactly the gate used
    for destructive BOLA. We do NOT run an admin baseline for a mutating op (that
    would execute it); the lesser/unauth attempt is the whole test.
Evidence is data-minimized: statuses, a match flag and a note — never bodies.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

from shield_bola import Identity, auth_headers, fingerprint, _READONLY_METHODS

_REQUEST_TIMEOUT = 10.0
_MAX_OPERATIONS = 12
_MAX_LESSERS = 5
PRODUCTION = "production"


# ── Inputs ─────────────────────────────────────────────────────────────────────

class PrivilegedOperation(BaseModel):
    name: str = ""
    method: str = "GET"                                # GET/HEAD safe; others gated
    path: str                                          # e.g. "/admin/users"
    body: Optional[Any] = None                         # JSON body for a mutating op
    content_type: str = "application/json"


# ── Output ─────────────────────────────────────────────────────────────────────

class BflaEvidence(BaseModel):
    request: str
    admin_status: int                                  # 0 if no admin baseline was run
    actor_status: int
    actor_label: str
    object_match: bool
    note: str


class BflaFinding(BaseModel):
    owasp: str = "API5:2023 Broken Function Level Authorization"
    category: str = "authorization"
    title: str
    severity: str                                      # critical | high | medium | low
    verdict: str                                       # bfla | bfla_unauth | bfla_write | inconclusive
    operation: str
    endpoint: str
    actor_label: str
    description: str
    remediation: str
    evidence: BflaEvidence


class BflaResult(BaseModel):
    checks_total: int
    checks_passed: int
    findings: List[BflaFinding]
    summary: Dict[str, int]
    operations_tested: List[str] = []
    environment: str = "staging"


_REMEDIATION = (
    "Enforce function-level authorization on the server for every privileged "
    "operation: check the caller's role/permission on each request (deny by "
    "default), gate admin routes and admin-only HTTP methods, and never rely on "
    "the UI hiding them. Return 403 for an authenticated non-privileged caller."
)


# ── Engine ──────────────────────────────────────────────────────────────────────

async def _probe(client: httpx.AsyncClient, method: str, url: str,
                 headers: Dict[str, str], body: Any, content_type: str) -> Tuple[int, str]:
    try:
        kwargs: Dict[str, Any] = {"headers": dict(headers)}
        if body is not None and method not in _READONLY_METHODS:
            if isinstance(body, (dict, list)):
                kwargs["json"] = body
            else:
                kwargs["content"] = str(body)
                kwargs["headers"]["Content-Type"] = content_type
        resp = await client.request(method, url, **kwargs)
        return resp.status_code, (resp.text or "")[:8192]
    except httpx.RequestError:
        return 0, ""


def _grade(method: str, actor_label: str, status: int, body: str,
           admin_fp: Optional[str]) -> Optional[Tuple[str, str, bool]]:
    """Return (verdict, severity, object_match) when the actor reached the function, else None."""
    if not (200 <= status < 300):
        return None                                    # 401/403/404/5xx → not reached
    is_mutation = method.upper() not in _READONLY_METHODS
    matched = bool(admin_fp and admin_fp != "∅empty" and fingerprint(body) == admin_fp)
    if is_mutation:
        return "bfla_write", "critical", matched
    if actor_label == "unauthenticated":
        return "bfla_unauth", "critical", matched
    return "bfla", "high", matched


async def run_bfla_check(client: httpx.AsyncClient, base_url: str, op: PrivilegedOperation,
                         admin: Optional[Identity], lessers: List[Identity],
                         include_unauth: bool, allow_mutation: bool) -> Tuple[List[BflaFinding], bool]:
    """Test one privileged operation. Returns (findings, assessed)."""
    method = (op.method or "GET").upper()
    is_mutation = method not in _READONLY_METHODS
    if is_mutation and not allow_mutation:
        return [], False                               # gated off: not assessed
    path = "/" + (op.path or "").lstrip("/")
    url = base_url.rstrip("/") + path
    ep = f"{method} {path}"
    label = op.name or ep
    findings: List[BflaFinding] = []

    # Admin baseline — read ops only (a mutating baseline would execute the action).
    admin_status = 0
    admin_fp: Optional[str] = None
    if admin is not None and not is_mutation:
        admin_status, admin_body = await _probe(client, method, url, auth_headers(admin), None, op.content_type)
        if not (200 <= admin_status < 300):
            # Can't confirm the function works for an admin → don't guess on lessers.
            findings.append(BflaFinding(
                title=f"Could not confirm privileged function {path}",
                severity="info", verdict="inconclusive", operation=label, endpoint=ep,
                actor_label=admin.label,
                description=(f"The admin identity's own request returned {admin_status}, so this "
                            "operation could not be assessed. Check the path, method and admin credential."),
                remediation="Provide an admin credential and a privileged operation that returns 2xx for the admin.",
                evidence=BflaEvidence(request=ep, admin_status=admin_status, actor_status=admin_status,
                                      actor_label=admin.label, object_match=False,
                                      note="admin baseline was not 2xx"),
            ))
            return findings, False
        admin_fp = fingerprint(admin_body)

    # Actors: every lesser identity, then unauthenticated.
    actors: List[Tuple[str, Dict[str, str]]] = [(l.label, auth_headers(l)) for l in lessers]
    if include_unauth:
        actors.append(("unauthenticated", {}))

    for actor_label, headers in actors:
        status, body = await _probe(client, method, url, headers, op.body, op.content_type)
        graded = _grade(method, actor_label, status, body, admin_fp)
        if graded is None:
            continue
        verdict, severity, matched = graded
        who = "An unauthenticated caller" if actor_label == "unauthenticated" else f"The lesser identity '{actor_label}'"
        action = "executed" if is_mutation else "accessed"
        findings.append(BflaFinding(
            title=f"Broken function-level authorization: {ep} reachable by {actor_label}",
            severity=severity, verdict=verdict, operation=label, endpoint=ep, actor_label=actor_label,
            description=(
                f"{who} {action} the privileged operation {ep} and received a success response"
                + (", returning the same data the admin sees. " if matched else ". ")
                + "This function must be restricted to privileged roles."),
            remediation=_REMEDIATION,
            evidence=BflaEvidence(
                request=ep + ("" if actor_label != "unauthenticated" else "  (no credential)"),
                admin_status=admin_status, actor_status=status, actor_label=actor_label,
                object_match=matched,
                note=("executed a privileged mutating action" if is_mutation
                      else ("same response as the admin baseline" if matched
                            else "success response on an admin-only function")),
            ),
        ))
    return findings, True


async def run_bfla_scan(base_url: str, admin: Optional[Identity], lessers: List[Identity],
                        operations: List[PrivilegedOperation], *,
                        include_unauth: bool = True, allow_mutation: bool = False,
                        environment: str = "staging") -> BflaResult:
    ops = operations[:_MAX_OPERATIONS]
    lessers = lessers[:_MAX_LESSERS]
    findings: List[BflaFinding] = []
    tested: List[str] = []
    passed = 0

    async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+bfla-scan)"}) as client:
        for op in ops:
            method = (op.method or "GET").upper()
            path = "/" + (op.path or "").lstrip("/")
            label = op.name or f"{method} {path}"
            fs, assessed = await run_bfla_check(client, base_url, op, admin, lessers,
                                                include_unauth, allow_mutation)
            # Keep any findings (including an inconclusive note); a gated-off mutating
            # op returns none and is neither counted nor listed.
            findings.extend(fs)
            if assessed:
                tested.append(label)
                if not any(f.severity != "info" for f in fs):
                    passed += 1

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return BflaResult(checks_total=len(tested), checks_passed=passed, findings=findings,
                      summary=summary, operations_tested=tested, environment=environment)
