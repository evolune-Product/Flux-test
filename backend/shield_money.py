"""
Flasqo Shield — Money-flow logic pack (M4a): race / double-spend oracle
────────────────────────────────────────────────────────────────────────────
The fintech-specific moat. A generic scanner cannot find this: it needs to
exercise a real business flow concurrently and reason about how many times an
operation that should succeed *at most once* actually succeeded.

The flagship check — RACE / DOUBLE-SPEND (a TOCTOU / check-then-act flaw):
  An endpoint that moves money or consumes a one-time resource (withdraw the
  full balance, redeem a single-use coupon, apply a credit) usually does:
        read balance → decide it's allowed → debit
  If those three steps are not atomic, two requests that arrive inside the same
  window both read the *old* balance, both decide "allowed", and both debit —
  the user spends the same money twice. This is the single most damaging class
  of API bug for a payments / wallet product.

How it decides (success-count oracle — the chosen model):
  The caller designates an operation that should succeed AT MOST ONCE
  (`expected_max_successes`, default 1). We fire N copies of it as close to
  simultaneously as possible (a tight burst aligned on a release gate), count
  how many the server actually accepted, and compare:
      observed successes  >  expected_max_successes   → confirmed_race (critical)
      observed successes  ≤  expected_max_successes   → protected (no finding)
  A "success" is a 2xx response, optionally further constrained to bodies that
  contain a caller-supplied marker (`success_contains`) so a 200 that actually
  says "insufficient funds" is not miscounted.

SAFETY — this is the one Shield check that executes real, irreversible financial
transitions, so the gates are the strictest in the product:
  • STAGING ONLY. `environment == "production"` is refused outright, here and at
    the endpoint. No `allow_destructive`-style override can turn it on.
  • The endpoint additionally requires an explicit money-flow consent flag,
    separate from the normal authorization checkbox, plus live ownership proof
    and the SSRF guard (enforced by the caller, exactly like the BOLA endpoint).
  • We do NOT attempt to "clean up" a double-spend — a successful race moves
    money we cannot reliably reverse. That irreversibility is *why* this is
    staging-only, and the report says so.
  • Concurrency and operation counts are capped so a scan can never be turned
    into a denial-of-service amplifier.

Evidence is data-minimized: a status-code breakdown, the success count and the
expected maximum — never the response bodies, which could carry balances or PII.
"""

from __future__ import annotations

import asyncio
import copy
import uuid
from typing import Any, Dict, List, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

# Reuse the identity model + header builder from the BOLA engine so a saved
# Shield identity works identically for a money-flow run.
from shield_bola import Identity, auth_headers

# ── Budgets (also enforced at the endpoint) ────────────────────────────────────
_REQUEST_TIMEOUT = 10.0        # seconds per request
_MAX_CONCURRENCY = 30          # most parallel fires per operation
_MAX_OPERATIONS = 5            # most operations per scan
_EVIDENCE_BODY_CAP = 4096      # chars read per response (to evaluate success only)

# Write methods are the only ones that make sense for a money-flow mutation.
_MONEY_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

PRODUCTION = "production"


# ── Inputs ─────────────────────────────────────────────────────────────────────

class RaceOperation(BaseModel):
    """A single business operation to hammer concurrently."""
    name: str = ""                                   # label for the report
    method: str = "POST"                             # POST | PUT | PATCH | DELETE
    path: str                                        # e.g. "/wallet/withdraw"
    body: Optional[Any] = None                       # JSON body (dict/list) or raw string
    content_type: str = "application/json"
    concurrency: int = 10                            # how many copies to fire at once
    expected_max_successes: int = 1                  # how many SHOULD succeed (≥ this many extra = race)
    success_contains: Optional[str] = None           # if set, a 2xx only counts when its body contains this


# ── Output ─────────────────────────────────────────────────────────────────────

class RaceEvidence(BaseModel):
    request: str                                     # method + path (no secrets)
    concurrency: int
    success_count: int
    expected_max_successes: int
    status_breakdown: Dict[str, int]                 # e.g. {"200": 3, "409": 7}
    note: str


class RaceFinding(BaseModel):
    owasp: str = "API6:2023 Unrestricted Access to Sensitive Business Flows"
    category: str = "business-logic"
    title: str
    severity: str                                    # critical | high | medium | low | info
    verdict: str                                     # confirmed_race | protected
    operation: str
    endpoint: str
    description: str
    remediation: str
    evidence: RaceEvidence


class MoneyResult(BaseModel):
    checks_total: int
    checks_passed: int                               # operations that resisted the race
    findings: List[RaceFinding]
    summary: Dict[str, int]
    operations_tested: List[str] = []
    environment: str = "staging"


# ── Helpers ────────────────────────────────────────────────────────────────────

def _is_success(status: int, body: str, success_contains: Optional[str]) -> bool:
    """A request 'succeeded' at the business level."""
    if not (200 <= status < 300):
        return False
    if success_contains:
        return success_contains.lower() in (body or "").lower()
    return True


def _request_kwargs(op: RaceOperation) -> Tuple[Dict[str, Any], Dict[str, str]]:
    """Build httpx kwargs + any extra headers for this operation's body."""
    body = op.body
    if body is None:
        return {}, {}
    if isinstance(body, (dict, list)):
        return {"json": body}, {}
    # Raw string body — send verbatim under the declared content type.
    return {"content": str(body)}, {"Content-Type": op.content_type or "text/plain"}


async def _fire_once(client: httpx.AsyncClient, method: str, url: str,
                     headers: Dict[str, str], kwargs: Dict[str, Any],
                     gate: asyncio.Event) -> Tuple[int, str]:
    """Wait on the shared release gate, then send exactly one request."""
    await gate.wait()
    try:
        resp = await client.request(method.upper(), url, headers=headers, **kwargs)
        return resp.status_code, (resp.text or "")[:_EVIDENCE_BODY_CAP]
    except httpx.RequestError:
        return 0, ""


# ── Oracle ─────────────────────────────────────────────────────────────────────

async def run_race_operation(
    client: httpx.AsyncClient,
    base_url: str,
    op: RaceOperation,
    identity: Identity,
) -> Optional[RaceFinding]:
    """
    Fire `op` concurrently as `identity` and decide whether a race exists.
    Returns a RaceFinding on confirmed_race, or None when the operation is
    properly serialized (protected).
    """
    method = (op.method or "POST").upper()
    if method not in _MONEY_METHODS:
        # A read cannot double-spend; refuse to treat it as a money op.
        return None

    url = base_url.rstrip("/") + "/" + (op.path or "").lstrip("/")
    headers = dict(auth_headers(identity))
    kwargs, extra_headers = _request_kwargs(op)
    headers.update(extra_headers)

    n = max(2, min(int(op.concurrency or 10), _MAX_CONCURRENCY))
    expected = max(0, int(op.expected_max_successes))
    label = op.name or (f"{method} {op.path}")

    # Align the burst: every task reaches the gate first, then we release them
    # together so the requests leave in as tight a cluster as possible. This
    # widens the window in which the server's check-then-act is non-atomic.
    gate = asyncio.Event()
    tasks = [
        asyncio.create_task(_fire_once(client, method, url, headers, kwargs, gate))
        for _ in range(n)
    ]
    # Yield control so every task is parked on gate.wait() before we release.
    await asyncio.sleep(0)
    gate.set()
    results = await asyncio.gather(*tasks)

    successes = 0
    breakdown: Dict[str, int] = {}
    for status, body in results:
        key = str(status) if status else "error"
        breakdown[key] = breakdown.get(key, 0) + 1
        if _is_success(status, body, op.success_contains):
            successes += 1

    if successes > expected:
        extra = successes - expected
        note = (
            f"{successes}/{n} concurrent requests succeeded where at most "
            f"{expected} should have — {extra} extra acceptance(s) indicate the "
            f"check-then-act is not atomic."
        )
        return RaceFinding(
            title=f"Race condition / double-spend: {label}",
            severity="critical",
            verdict="confirmed_race",
            operation=label,
            endpoint=f"{method} {op.path}",
            description=(
                "Firing this operation concurrently caused the server to accept "
                "it more times than its own limit allows. An attacker can exploit "
                "this timing window (TOCTOU) to spend the same balance, redeem a "
                "one-time credit, or consume a limited resource multiple times."
            ),
            remediation=(
                "Make the check-and-debit atomic: use a database transaction with "
                "row-level locking (SELECT ... FOR UPDATE), an atomic conditional "
                "update (UPDATE ... WHERE balance >= amount), a unique constraint, "
                "or an idempotency key — so only one of the concurrent requests can win."
            ),
            evidence=RaceEvidence(
                request=f"{method} {op.path}  ×{n} concurrent",
                concurrency=n,
                success_count=successes,
                expected_max_successes=expected,
                status_breakdown=breakdown,
                note=note,
            ),
        )

    # Protected — the server serialized the burst correctly.
    return None


async def run_race_scan(
    base_url: str,
    identity: Identity,
    operations: List[RaceOperation],
    environment: str = "staging",
) -> MoneyResult:
    """
    Run every designated money operation concurrently and aggregate findings.

    STAGING ONLY: this executes real, irreversible transactions. A production
    environment is refused here as a defensive second line — the endpoint also
    refuses it before ever calling this function.
    """
    if (environment or "").strip().lower() == PRODUCTION:
        raise ValueError("Money-flow tests are not permitted against production.")

    ops = operations[:_MAX_OPERATIONS]
    findings: List[RaceFinding] = []
    tested: List[str] = []
    passed = 0

    limits = httpx.Limits(
        max_connections=_MAX_CONCURRENCY,
        max_keepalive_connections=_MAX_CONCURRENCY,
    )
    async with httpx.AsyncClient(
        timeout=_REQUEST_TIMEOUT,
        follow_redirects=False,                 # a 3xx must never be auto-followed
        limits=limits,
        headers={"User-Agent": "Flasqo-Shield/1.0 (+money-flow-scan)"},
    ) as client:
        for op in ops:
            label = op.name or (f"{(op.method or 'POST').upper()} {op.path}")
            tested.append(label)
            finding = await run_race_operation(client, base_url, op, identity)
            if finding:
                findings.append(finding)
            else:
                passed += 1

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1

    return MoneyResult(
        checks_total=len(ops),
        checks_passed=passed,
        findings=findings,
        summary=summary,
        operations_tested=tested,
        environment=environment,
    )


# ════════════════════════════════════════════════════════════════════════════
# M4c — secondary money-flow checks
# ════════════════════════════════════════════════════════════════════════════
# These share the race check's spine (one spender identity, JSON writes,
# staging-only, data-minimized evidence) but each has its own oracle and its own
# result type, exactly like the config / BOLA / race scans coexist.

_JSON_WRITE_METHODS = {"POST", "PUT", "PATCH"}
_MAX_REPLAYS = 6


def _get_path(obj: Any, dotted: str) -> Tuple[Any, bool]:
    """Read a dot-path (e.g. 'payment.amount') from a nested dict."""
    cur = obj
    for part in (dotted or "").split("."):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        else:
            return None, False
    return cur, True


def _set_path(obj: Any, dotted: str, value: Any) -> Tuple[Any, bool]:
    """Return a deep copy of obj with the dot-path set. Never creates new keys."""
    new = copy.deepcopy(obj)
    parts = (dotted or "").split(".")
    cur = new
    for part in parts[:-1]:
        if isinstance(cur, dict) and isinstance(cur.get(part), dict):
            cur = cur[part]
        else:
            return new, False
    last = parts[-1]
    if isinstance(cur, dict) and last in cur:
        cur[last] = value
        return new, True
    return new, False


async def _probe_json(client: httpx.AsyncClient, method: str, url: str,
                      headers: Dict[str, str], body: Any) -> Tuple[int, str]:
    try:
        kwargs: Dict[str, Any] = {} if body is None else {"json": body}
        resp = await client.request(method.upper(), url, headers=headers, **kwargs)
        return resp.status_code, (resp.text or "")[:_EVIDENCE_BODY_CAP]
    except httpx.RequestError:
        return 0, ""


def _status_key(status: int) -> str:
    return str(status) if status else "error"


# ── Negative / malformed amount ────────────────────────────────────────────────
# Oracle: establish that a VALID body succeeds (baseline 2xx), then tamper the
# designated amount field with each malicious variant and re-send once. If the
# server returns 2xx for a value it should reject, that's a validation gap.

_AMOUNT_VARIANTS = ["negative", "zero", "huge", "string", "precision"]

_VARIANT_META = {
    "negative":  ("high",   "a negative amount",
                  "A negative amount can reverse the money flow — e.g. a negative transfer or refund credits the attacker instead of debiting them."),
    "zero":      ("low",    "a zero amount",
                  "A zero-amount transaction may bypass minimums, fees or limits and create free operations."),
    "huge":      ("medium", "an oversized amount",
                  "An extreme amount can trigger integer overflow or exceed intended per-transaction limits."),
    "string":    ("medium", "a non-numeric amount",
                  "A string where a number is expected can bypass numeric validation or break downstream parsing/ledgering."),
    "precision": ("low",    "an over-precise amount",
                  "Sub-unit precision (fractions of the smallest currency unit) can be abused for rounding / salami attacks."),
}


class AmountEvidence(BaseModel):
    request: str
    sent_value: str
    baseline_status: int
    variant_status: int
    note: str


class AmountFinding(BaseModel):
    owasp: str = "API6:2023 Unrestricted Access to Sensitive Business Flows"
    category: str = "business-logic"
    title: str
    severity: str
    verdict: str                                     # accepted_<variant> | inconclusive
    operation: str
    endpoint: str
    description: str
    remediation: str
    evidence: AmountEvidence


class AmountResult(BaseModel):
    checks_total: int
    checks_passed: int
    findings: List[AmountFinding]
    summary: Dict[str, int]
    operations_tested: List[str] = []
    environment: str = "staging"


class AmountOperation(BaseModel):
    name: str = ""
    method: str = "POST"
    path: str
    body: Dict[str, Any]                             # a VALID request body (baseline)
    amount_field: str = "amount"                     # dot-path to the field to tamper
    variants: Optional[List[str]] = None             # subset of _AMOUNT_VARIANTS; default all


def _variant_value(baseline: Any, variant: str) -> Any:
    try:
        base = float(baseline)
    except (TypeError, ValueError):
        base = 100.0
    if variant == "negative":
        return -abs(base) if base else -100
    if variant == "zero":
        return 0
    if variant == "huge":
        return 10 ** 15
    if variant == "string":
        return f"{base}x"                            # type confusion
    if variant == "precision":
        return round(base + 0.0001, 6)
    return base


async def run_amount_check(client: httpx.AsyncClient, base_url: str,
                           op: AmountOperation, identity: Identity) -> List[AmountFinding]:
    method = (op.method or "POST").upper()
    if method not in _JSON_WRITE_METHODS:
        return []
    url = base_url.rstrip("/") + "/" + (op.path or "").lstrip("/")
    headers = {**auth_headers(identity), "Content-Type": "application/json"}
    label = op.name or f"{method} {op.path}"

    base_status, _ = await _probe_json(client, method, url, headers, op.body)
    baseline_value, found = _get_path(op.body, op.amount_field)
    if not (200 <= base_status < 300) or not found:
        reason = ("the baseline request did not succeed" if not (200 <= base_status < 300)
                  else f"the amount field '{op.amount_field}' was not found in the body")
        return [AmountFinding(
            title=f"Amount check skipped: {label}", severity="info", verdict="inconclusive",
            operation=label, endpoint=f"{method} {op.path}",
            description=f"Could not assess amount validation because {reason}.",
            remediation="Provide a valid body (and credentials) and the correct amount field path so variants can be tested.",
            evidence=AmountEvidence(request=f"{method} {op.path}", sent_value="—",
                                    baseline_status=base_status, variant_status=0,
                                    note=reason),
        )]

    findings: List[AmountFinding] = []
    for variant in (op.variants or _AMOUNT_VARIANTS):
        if variant not in _VARIANT_META:
            continue
        tampered, ok = _set_path(op.body, op.amount_field, _variant_value(baseline_value, variant))
        if not ok:
            continue
        status, _ = await _probe_json(client, method, url, headers, tampered)
        if 200 <= status < 300:
            sev, phrase, why = _VARIANT_META[variant]
            sent = _get_path(tampered, op.amount_field)[0]
            findings.append(AmountFinding(
                title=f"Accepts {phrase}: {label}", severity=sev, verdict=f"accepted_{variant}",
                operation=label, endpoint=f"{method} {op.path}",
                description=f"The API returned a success status for {phrase} on '{op.amount_field}'. {why}",
                remediation="Validate amounts server-side: enforce type, sign, min/max bounds and the currency's smallest unit before any money moves.",
                evidence=AmountEvidence(
                    request=f"{method} {op.path}  ({op.amount_field}={sent!r})",
                    sent_value=str(sent), baseline_status=base_status, variant_status=status,
                    note=f"baseline (valid) → HTTP {base_status}; {variant} → HTTP {status} (accepted).",
                ),
            ))
    return findings


async def run_amount_scan(base_url: str, identity: Identity,
                          operations: List[AmountOperation],
                          environment: str = "staging") -> AmountResult:
    if (environment or "").strip().lower() == PRODUCTION:
        raise ValueError("Money-flow tests are not permitted against production.")
    ops = operations[:_MAX_OPERATIONS]
    findings: List[AmountFinding] = []
    tested: List[str] = []
    passed = 0
    async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+money-flow-scan)"}) as client:
        for op in ops:
            label = op.name or f"{(op.method or 'POST').upper()} {op.path}"
            tested.append(label)
            findings.extend(await run_amount_check(client, base_url, op, identity))
    # An op "passed" when it produced no actionable (non-info) finding.
    actionable_ops = {f.operation for f in findings if f.severity != "info"}
    passed = len(tested) - len(actionable_ops)
    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return AmountResult(checks_total=len(ops), checks_passed=passed, findings=findings,
                        summary=summary, operations_tested=tested, environment=environment)


# ── Idempotency-key replay (double-charge) ─────────────────────────────────────
# Oracle: replay the SAME request several times (with the same idempotency key if
# the API uses one). If more than one replay succeeds AND distinct resources are
# created, the operation is not idempotent — a retried payment double-charges.

class IdempotencyEvidence(BaseModel):
    request: str
    replays: int
    success_count: int
    distinct_resources: int
    status_breakdown: Dict[str, int]
    idempotency_header: Optional[str] = None
    note: str


class IdempotencyFinding(BaseModel):
    owasp: str = "API6:2023 Unrestricted Access to Sensitive Business Flows"
    category: str = "business-logic"
    title: str
    severity: str
    verdict: str                                     # idempotency_key_ignored | duplicate_created | possible_duplicate
    operation: str
    endpoint: str
    description: str
    remediation: str
    evidence: IdempotencyEvidence


class IdempotencyResult(BaseModel):
    checks_total: int
    checks_passed: int
    findings: List[IdempotencyFinding]
    summary: Dict[str, int]
    operations_tested: List[str] = []
    environment: str = "staging"


class IdempotencyOperation(BaseModel):
    name: str = ""
    method: str = "POST"
    path: str
    body: Dict[str, Any]
    idempotency_header: Optional[str] = None         # e.g. "Idempotency-Key"; sent identical on each replay
    id_field: Optional[str] = None                   # dot-path to the created resource id in the response
    replays: int = 3


_ID_KEYS = ["id", "_id", "uuid", "guid", "transaction_id", "charge_id", "payment_id", "reference", "ref"]


def _extract_resource_id(body_text: str, id_field: Optional[str]) -> Optional[str]:
    import json as _json
    try:
        obj = _json.loads(body_text)
    except Exception:
        return None
    if id_field:
        val, ok = _get_path(obj, id_field)
        return str(val) if ok and val is not None else None
    if isinstance(obj, dict):
        # try common id keys, including one level of nesting (e.g. {"data": {"id": ..}})
        for container in [obj] + [v for v in obj.values() if isinstance(v, dict)]:
            for k in _ID_KEYS:
                if k in container and container[k] is not None:
                    return str(container[k])
    return None


async def run_idempotency_check(client: httpx.AsyncClient, base_url: str,
                                op: IdempotencyOperation, identity: Identity) -> Optional[IdempotencyFinding]:
    method = (op.method or "POST").upper()
    if method not in _JSON_WRITE_METHODS:
        return None
    url = base_url.rstrip("/") + "/" + (op.path or "").lstrip("/")
    headers = {**auth_headers(identity), "Content-Type": "application/json"}
    key = None
    if op.idempotency_header:
        key = "flasqo-" + uuid.uuid4().hex
        headers[op.idempotency_header] = key          # SAME key on every replay
    label = op.name or f"{method} {op.path}"

    n = max(2, min(int(op.replays or 3), _MAX_REPLAYS))
    statuses: List[int] = []
    ids: List[Optional[str]] = []
    for _ in range(n):
        status, body = await _probe_json(client, method, url, headers, op.body)
        statuses.append(status)
        ids.append(_extract_resource_id(body, op.id_field) if 200 <= status < 300 else None)

    successes = sum(1 for s in statuses if 200 <= s < 300)
    distinct = {i for i in ids if i is not None}
    breakdown: Dict[str, int] = {}
    for s in statuses:
        breakdown[_status_key(s)] = breakdown.get(_status_key(s), 0) + 1

    verdict = severity = title = description = None
    if op.idempotency_header:
        if len(distinct) > 1 or (successes > 1 and not distinct):
            verdict, severity = "idempotency_key_ignored", "high"
            title = f"Idempotency key ignored: {label}"
            description = (f"Replaying the request with the SAME '{op.idempotency_header}' produced "
                           f"{len(distinct) or successes} successful responses. The server does not honour "
                           f"the idempotency key, so a retried payment is processed more than once.")
    else:
        if len(distinct) > 1:
            verdict, severity = "duplicate_created", "high"
            title = f"Duplicate charge on replay: {label}"
            description = (f"Replaying the identical request created {len(distinct)} distinct resources. "
                           f"There is no replay protection, so a client retry (or a double-click) double-charges.")
        elif successes > 1:
            verdict, severity = "possible_duplicate", "medium"
            title = f"No replay protection: {label}"
            description = (f"{successes} of {n} identical replays succeeded. The endpoint has no idempotency key; "
                           f"if this creates a charge each time it can double-charge on retries.")

    if not verdict:
        return None

    note = (f"{successes}/{n} replays succeeded"
            + (f", {len(distinct)} distinct resource id(s)" if distinct else "")
            + (f"; idempotency header '{op.idempotency_header}' was sent identically each time" if op.idempotency_header else "; no idempotency key was used"))
    return IdempotencyFinding(
        title=title, severity=severity, verdict=verdict, operation=label,
        endpoint=f"{method} {op.path}",
        description=description,
        remediation=("Require and honour an idempotency key on money-moving endpoints: persist the first "
                     "result keyed by it and return that same result for any retry, within a transaction, so a "
                     "replay never creates a second charge."),
        evidence=IdempotencyEvidence(
            request=f"{method} {op.path}  ×{n} replays",
            replays=n, success_count=successes, distinct_resources=len(distinct),
            status_breakdown=breakdown, idempotency_header=op.idempotency_header, note=note,
        ),
    )


async def run_idempotency_scan(base_url: str, identity: Identity,
                               operations: List[IdempotencyOperation],
                               environment: str = "staging") -> IdempotencyResult:
    if (environment or "").strip().lower() == PRODUCTION:
        raise ValueError("Money-flow tests are not permitted against production.")
    ops = operations[:_MAX_OPERATIONS]
    findings: List[IdempotencyFinding] = []
    tested: List[str] = []
    passed = 0
    async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+money-flow-scan)"}) as client:
        for op in ops:
            label = op.name or f"{(op.method or 'POST').upper()} {op.path}"
            tested.append(label)
            f = await run_idempotency_check(client, base_url, op, identity)
            if f:
                findings.append(f)
            else:
                passed += 1
    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return IdempotencyResult(checks_total=len(ops), checks_passed=passed, findings=findings,
                             summary=summary, operations_tested=tested, environment=environment)
