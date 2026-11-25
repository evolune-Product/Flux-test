"""
Flasqo Shield — Unrestricted resource consumption (OWASP API4:2023)
────────────────────────────────────────────────────────────────────────────
An API is "unrestricted" when a client can make it do unbounded work: no rate
limit (so credential-stuffing, scraping and cost-amplification are free) or no
cap on how much a single request returns (so `?limit=1000000` dumps the whole
table and runs up the bill). Both are resource / cost exhaustion, not data
exposure, and a generic scanner rarely checks them against a live service.

Two bounded, read-only checks:

  1. MISSING RATE LIMITING — fire a small, capped burst of identical GETs and
     watch for any throttling signal: a 429 / 503, a `Retry-After`, or any
     `X-RateLimit-*` / `RateLimit-*` header (an API that emits those HAS a
     limiter, even if our modest burst did not trip it). If every request in
     the burst succeeded and no throttle signal appeared at all → the endpoint
     is unthrottled (high).

  2. UNBOUNDED PAGINATION — request a collection with a tiny page size, then
     with a very large one. If the large page is honored (far more items, or a
     far larger body, above an absolute floor) the server has no page-size cap
     and a client can pull arbitrarily much in one call (medium).

SAFETY — this is the only Shield check whose whole point is extra traffic, so it
is deliberately conservative:
  • STAGING ONLY. `environment == "production"` is refused outright (hammering
    production is itself harmful); there is no override.
  • Read-only (GET/HEAD) so nothing is created, charged or mutated.
  • The burst size, operation counts and the huge page value are all capped, so
    a scan can never be turned into a denial-of-service amplifier.
Evidence is data-minimized: counts, sizes and a status breakdown — never bodies.
"""

from __future__ import annotations

import asyncio
import json
from typing import Any, Dict, List, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

from shield_bola import Identity, auth_headers

# ── Budgets (also enforced at the endpoint) ─────────────────────────────────────
_REQUEST_TIMEOUT = 10.0
_MAX_BURST = 50               # a single operation never fires more than this
_DEFAULT_BURST = 20
_MAX_RATE_OPS = 5
_MAX_PAGE_OPS = 5
_HUGE_DEFAULT = 100000        # the "large" page size we ask for
_HUGE_CAP = 1_000_000
_BODY_SIZE_FLOOR = 50_000     # bytes: a "large" response must exceed this to flag
_ITEM_FLOOR = 50             # items: a "large" page must exceed this to flag
_READONLY = ("GET", "HEAD")
PRODUCTION = "production"

# Headers whose mere presence proves the API has a rate limiter.
_RATELIMIT_HEADERS = (
    "retry-after", "x-ratelimit-limit", "x-ratelimit-remaining", "x-rate-limit-limit",
    "x-rate-limit-remaining", "ratelimit-limit", "ratelimit-remaining", "ratelimit",
)
_THROTTLE_STATUS = (429, 503)


# ── Inputs ─────────────────────────────────────────────────────────────────────

class RateOperation(BaseModel):
    name: str = ""
    method: str = "GET"                                # coerced to GET/HEAD
    path: str                                          # endpoint to burst
    burst: int = _DEFAULT_BURST
    success_contains: Optional[str] = None             # a 2xx only counts if body has this


class PaginationOperation(BaseModel):
    name: str = ""
    method: str = "GET"
    collection_path: str                               # a list endpoint, e.g. "/api/items"
    limit_param: str = "limit"                         # query param that sets page size
    huge_value: int = _HUGE_DEFAULT


# ── Output ─────────────────────────────────────────────────────────────────────

class ResourceEvidence(BaseModel):
    request: str
    detail: str                                        # human-readable measurement line
    status_breakdown: Dict[str, int] = {}


class ResourceFinding(BaseModel):
    owasp: str = "API4:2023 Unrestricted Resource Consumption"
    category: str = "resource-consumption"
    check: str                                         # rate_limit | pagination
    title: str
    severity: str                                      # high | medium | low
    verdict: str                                       # no_rate_limiting | unbounded_pagination
    endpoint: str
    description: str
    remediation: str
    evidence: ResourceEvidence


class ResourceResult(BaseModel):
    checks_total: int
    checks_passed: int
    findings: List[ResourceFinding]
    summary: Dict[str, int]
    operations_tested: List[str] = []
    environment: str = "staging"


# ── Helpers ──────────────────────────────────────────────────────────────────

def _readonly_method(m: Optional[str]) -> str:
    m = (m or "GET").upper()
    return m if m in _READONLY else "GET"


def _count_items(body: str) -> Optional[int]:
    """Best-effort count of list items in a JSON collection response."""
    try:
        parsed = json.loads(body or "")
    except Exception:
        return None
    if isinstance(parsed, list):
        return len(parsed)
    if isinstance(parsed, dict):
        for key in ("data", "items", "results", "records", "rows", "content"):
            v = parsed.get(key)
            if isinstance(v, list):
                return len(v)
    return None


async def _fire(client: httpx.AsyncClient, method: str, url: str,
                headers: Dict[str, str]) -> Tuple[int, Dict[str, str], str]:
    try:
        resp = await client.request(method, url, headers=headers)
        return resp.status_code, {k.lower(): v for k, v in resp.headers.items()}, (resp.text or "")
    except httpx.RequestError:
        return 0, {}, ""


def _is_success(status: int, body: str, needle: Optional[str]) -> bool:
    if not (200 <= status < 300):
        return False
    return (needle in body) if needle else True


# ── Check 1: missing rate limiting ──────────────────────────────────────────────

async def run_rate_check(client: httpx.AsyncClient, base_url: str,
                         op: RateOperation, identity: Identity) -> Optional[ResourceFinding]:
    method = _readonly_method(op.method)
    url = base_url.rstrip("/") + "/" + (op.path or "").lstrip("/")
    headers = auth_headers(identity)
    n = max(2, min(op.burst or _DEFAULT_BURST, _MAX_BURST))
    label = op.name or f"{method} /{(op.path or '').lstrip('/')}"

    results = await asyncio.gather(*[_fire(client, method, url, headers) for _ in range(n)])

    breakdown: Dict[str, int] = {}
    successes = 0
    throttled = False
    has_rl_headers = False
    for status, hdrs, body in results:
        breakdown[str(status)] = breakdown.get(str(status), 0) + 1
        if _is_success(status, body, op.success_contains):
            successes += 1
        if status in _THROTTLE_STATUS:
            throttled = True
        if any(h in hdrs for h in _RATELIMIT_HEADERS):
            has_rl_headers = True

    # Any throttle signal at all → the endpoint is rate-limited: no finding.
    if throttled or has_rl_headers:
        return None
    # Flag only when EVERY request in the burst succeeded with no throttle signal.
    if successes < n:
        return None
    return ResourceFinding(
        check="rate_limit",
        title=f"No rate limiting on {method} /{(op.path or '').lstrip('/')}",
        severity="high", verdict="no_rate_limiting",
        endpoint=f"{method} /{(op.path or '').lstrip('/')}",
        description=(
            f"A burst of {n} identical requests all returned success, with no 429/503, no "
            "Retry-After and no rate-limit headers. The endpoint applies no throttling, so an "
            "attacker can brute-force credentials, scrape data or drive up cost without limit."),
        remediation=(
            "Enforce per-client rate limits (by API key / token / IP) with 429 responses and "
            "Retry-After. Add stricter limits and lockout/backoff on authentication and other "
            "sensitive flows, and surface RateLimit-* headers."),
        evidence=ResourceEvidence(
            request=f"{method} /{(op.path or '').lstrip('/')}  ×{n} (burst)",
            detail=f"{successes}/{n} succeeded · no 429/503 · no rate-limit headers",
            status_breakdown=breakdown),
    )


# ── Check 2: unbounded pagination ────────────────────────────────────────────────

def _with_param(base_url: str, path: str, param: str, value: Any) -> str:
    p = "/" + (path or "").lstrip("/")
    sep = "&" if "?" in p else "?"
    return base_url.rstrip("/") + f"{p}{sep}{param}={value}"


async def run_pagination_check(client: httpx.AsyncClient, base_url: str,
                               op: PaginationOperation, identity: Identity) -> Optional[ResourceFinding]:
    headers = auth_headers(identity)
    param = op.limit_param or "limit"
    huge = max(1000, min(op.huge_value or _HUGE_DEFAULT, _HUGE_CAP))
    disp = f"GET /{(op.collection_path or '').lstrip('/')}"

    s1, _h1, b1 = await _fire(client, "GET", _with_param(base_url, op.collection_path, param, 1), headers)
    s2, _h2, b2 = await _fire(client, "GET", _with_param(base_url, op.collection_path, param, huge), headers)
    if not (200 <= s1 < 300 and 200 <= s2 < 300):
        return None

    c1, c2 = _count_items(b1), _count_items(b2)
    len1, len2 = len(b1), len(b2)

    honored_by_count = (c1 is not None and c2 is not None
                        and c2 >= _ITEM_FLOOR and c2 > max(c1, 1) * 10)
    honored_by_size = (c1 is None or c2 is None) and len2 >= _BODY_SIZE_FLOOR and len2 > max(len1, 1) * 10
    if not (honored_by_count or honored_by_size):
        return None

    if honored_by_count:
        detail = f"?{param}=1 → {c1} item(s); ?{param}={huge} → {c2} items (page-size cap not enforced)"
    else:
        detail = f"?{param}=1 → {len1} B; ?{param}={huge} → {len2} B (response grows with the requested size)"

    return ResourceFinding(
        check="pagination",
        title=f"Unbounded page size on {disp}",
        severity="medium", verdict="unbounded_pagination",
        endpoint=disp,
        description=(
            f"Requesting the collection with {param}={huge} returned a far larger result than a "
            "small page, so the server honors an arbitrarily large page size. A single request "
            "can pull the whole dataset, exhausting memory, bandwidth and database time."),
        remediation=(
            "Cap the page size server-side (clamp the client's value to a sane maximum), require "
            "pagination with a bounded default, and prefer cursor-based paging for large collections."),
        evidence=ResourceEvidence(
            request=f"GET /{(op.collection_path or '').lstrip('/')}?{param}=1  vs  ?{param}={huge}",
            detail=detail),
    )


# ── Orchestrator ────────────────────────────────────────────────────────────────

async def run_resource_scan(base_url: str, identity: Identity,
                            rate_operations: Optional[List[RateOperation]] = None,
                            pagination_operations: Optional[List[PaginationOperation]] = None,
                            environment: str = "staging") -> ResourceResult:
    if (environment or "").strip().lower() == PRODUCTION:
        raise ValueError("Resource-consumption tests are not permitted against production.")
    rate_ops = (rate_operations or [])[:_MAX_RATE_OPS]
    page_ops = (pagination_operations or [])[:_MAX_PAGE_OPS]
    findings: List[ResourceFinding] = []
    tested: List[str] = []
    passed = 0

    async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+resource-scan)"}) as client:
        for op in rate_ops:
            label = op.name or f"rate: /{(op.path or '').lstrip('/')}"
            tested.append(label)
            f = await run_rate_check(client, base_url, op, identity)
            if f:
                findings.append(f)
            else:
                passed += 1
        for op in page_ops:
            label = op.name or f"page: /{(op.collection_path or '').lstrip('/')}"
            tested.append(label)
            f = await run_pagination_check(client, base_url, op, identity)
            if f:
                findings.append(f)
            else:
                passed += 1

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return ResourceResult(checks_total=len(rate_ops) + len(page_ops), checks_passed=passed,
                          findings=findings, summary=summary, operations_tested=tested,
                          environment=environment)
