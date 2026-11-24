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
