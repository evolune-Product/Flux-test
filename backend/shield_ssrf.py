"""
Flasqo Shield — Server-Side Request Forgery (OWASP API7:2023)
────────────────────────────────────────────────────────────────────────────
SSRF is the one check that cannot be decided from the target's own response
alone: the vulnerability is that the *server* can be tricked into making an
outbound request to an attacker-chosen URL (a webhook sink, an "import from
URL" feature, an avatar fetcher, a PDF renderer…). A generic scanner that only
reads the HTTP reply can't see that the server quietly fetched an internal
address. The deterministic signal is OUT-OF-BAND: we hand the feature a URL that
points back at a listener we control, and watch whether the listener is hit.

Oracle — out-of-band callback (primary, definitive):
  For each operation that accepts a URL, we mint a one-time, unguessable token,
  build a callback URL on Flasqo's own public host ({callback_base}/{token}),
  inject it into the designated field (body dot-path, query param or header),
  and send the request. If our callback listener records a hit for that token
  within the wait window, the target server fetched an attacker-supplied URL →
      confirmed SSRF (ssrf_oob, critical).
  The hit is proof the request originated server-side; the token binds it to
  this exact probe so a stray/stale callback can never produce a false positive.

Oracle — in-band differential (secondary, suspected):
  When no callback fires (the target has no outbound egress to us, or fetches
  asynchronously), we compare two responses: the external probe above (a URL we
  control, reachable) versus an internal-metadata URL (169.254.169.254). If the
  internal probe returns 2xx with a *different, non-empty* body than the external
  one, the response content depends on what the server fetched internally →
      suspected SSRF (ssrf_inband_suspected, medium) — flagged for manual review.
  If both responses look the same (e.g. the endpoint just queues the fetch and
  always replies "accepted"), nothing is claimed.

SAFETY:
  • Staging-only. SSRF probing makes the target emit real outbound requests and
    may exercise a URL-ingesting feature with side effects, so production is
    refused outright (ValueError), with no override — the same stance as the
    resource-consumption and money-flow checks.
  • No cleanup is attempted: an outbound fetch the server already made cannot be
    undone (which is exactly why this is staging-only).
Evidence is data-minimized: the inject location, the probe token, the callback
source and latency, and statuses — never response bodies or the credential.
"""

from __future__ import annotations

import asyncio
import secrets
import time
from threading import Lock
from typing import Any, Dict, List, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

from shield_bola import Identity, auth_headers, fingerprint

_REQUEST_TIMEOUT = 10.0
_MAX_OPERATIONS = 8
_WAIT_MS_DEFAULT = 6000
_WAIT_MS_MAX = 15000
_POLL_INTERVAL = 0.25
PRODUCTION = "production"

# Internal address used for the in-band differential probe. The target — not
# Shield — is the one asked to fetch this; Shield only injects it as a string.
_INTERNAL_TARGET = "http://169.254.169.254/latest/meta-data/"


# ── Out-of-band callback sink ───────────────────────────────────────────────────
# Shared, in-process registry of callback hits. The public callback route writes
# to it; a running scan polls it. In-memory is correct for the current
# single-worker deployment; a multi-worker deployment must back this with a
# shared store (Redis) so a callback that lands on another worker is still seen.

class CallbackSink:
    def __init__(self, ttl_seconds: float = 600.0) -> None:
        self._ttl = ttl_seconds
        self._lock = Lock()
        self._registered: Dict[str, float] = {}      # token -> registered_at
        self._hits: Dict[str, Dict[str, Any]] = {}    # token -> hit record

    def _evict(self, now: float) -> None:
        stale = [t for t, ts in self._registered.items() if now - ts > self._ttl]
        for t in stale:
            self._registered.pop(t, None)
            self._hits.pop(t, None)

    def register(self, token: str) -> None:
        now = time.time()
        with self._lock:
            self._evict(now)
            self._registered[token] = now

    def record(self, token: str, *, source: str = "", method: str = "") -> bool:
        """Record an inbound callback. Returns True if the token was expected."""
        now = time.time()
        with self._lock:
            if token not in self._registered:
                return False
            # Keep only the first hit; latency is measured from registration.
            self._hits.setdefault(token, {
                "source": source, "method": method,
                "latency_ms": int((now - self._registered[token]) * 1000),
            })
            return True

    def was_hit(self, token: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            hit = self._hits.get(token)
            return dict(hit) if hit else None

    def forget(self, token: str) -> None:
        with self._lock:
            self._registered.pop(token, None)
            self._hits.pop(token, None)


# Process-wide default sink the endpoint layer wires the public callback route to.
DEFAULT_SINK = CallbackSink()


# ── Inputs ─────────────────────────────────────────────────────────────────────

class SsrfOperation(BaseModel):
    name: str = ""
    method: str = "POST"                               # usually POST/PUT; GET ok too
    path: str                                          # e.g. "/webhooks" or "/import"
    body: Optional[Any] = None                         # base JSON body (for body injection)
    content_type: str = "application/json"
    url_location: str = "body"                         # body | query | header
    url_field: str = "url"                             # body dot-path, query param, or header name


# ── Output ─────────────────────────────────────────────────────────────────────

class SsrfEvidence(BaseModel):
    request: str                                       # method + path + inject location
    inject_location: str                               # e.g. "body:url" / "query:target" / "header:X-Url"
    probe_token: str                                   # the one-time token (not secret-bearing)
    external_status: int                               # status when fed the reachable callback URL
    callback_source: str = ""                          # source host recorded by the listener (OOB only)
    callback_latency_ms: int = 0                       # time from inject to callback (OOB only)
    internal_status: int = 0                           # status when fed the internal URL (in-band only)
    note: str = ""


class SsrfFinding(BaseModel):
    owasp: str = "API7:2023 Server Side Request Forgery"
    category: str = "ssrf"
    title: str
    severity: str                                      # critical | high | medium | low | info
    verdict: str                                       # ssrf_oob | ssrf_inband_suspected | inconclusive
    operation: str
    endpoint: str
    description: str
    remediation: str
    evidence: SsrfEvidence


class SsrfResult(BaseModel):
    checks_total: int
    checks_passed: int
    findings: List[SsrfFinding]
    summary: Dict[str, int]
    operations_tested: List[str] = []
    environment: str = "staging"


_REMEDIATION = (
    "Do not fetch user-supplied URLs directly. Validate against an allow-list of "
    "schemes and hosts, resolve the hostname and refuse private, loopback, "
    "link-local (169.254.0.0/16, incl. cloud metadata) and reserved addresses, "
    "and re-check after every redirect (or disable redirects). Fetch from an "
    "egress-restricted network segment that cannot reach internal services or the "
    "metadata endpoint, and require IMDSv2 so a leaked URL alone cannot read "
    "credentials."
)


# ── Injection ────────────────────────────────────────────────────────────────────

def _set_by_path(obj: Dict[str, Any], dotpath: str, value: Any) -> None:
    """Set a nested value by dot-path, creating intermediate dicts as needed."""
    keys = [k for k in (dotpath or "").split(".") if k]
    if not keys:
        return
    cur = obj
    for k in keys[:-1]:
        nxt = cur.get(k)
        if not isinstance(nxt, dict):
            nxt = {}
            cur[k] = nxt
        cur = nxt
    cur[keys[-1]] = value


def _build_request(op: SsrfOperation, base_url: str, identity: Optional[Identity],
                   probe_url: str) -> Tuple[str, str, Dict[str, str], Any, str]:
    """Return (method, url, headers, body, content_type) with the probe URL injected."""
    method = (op.method or "POST").upper()
    path = "/" + (op.path or "").lstrip("/")
    url = base_url.rstrip("/") + path
    headers = dict(auth_headers(identity)) if identity else {}
    location = (op.url_location or "body").lower()
    field = op.url_field or "url"
    body: Any = None

    if location == "query":
        sep = "&" if "?" in url else "?"
        url = f"{url}{sep}{field}={probe_url}"
    elif location == "header":
        headers[field] = probe_url
    else:  # body
        base = op.body if isinstance(op.body, dict) else {}
        body = dict(base)
        _set_by_path(body, field, probe_url)
    return method, url, headers, body, op.content_type


def _inject_label(op: SsrfOperation) -> str:
    return f"{(op.url_location or 'body').lower()}:{op.url_field or 'url'}"


async def _send(client: httpx.AsyncClient, method: str, url: str,
                headers: Dict[str, str], body: Any, content_type: str) -> Tuple[int, str]:
    try:
        kwargs: Dict[str, Any] = {"headers": dict(headers)}
        if body is not None and method not in ("GET", "HEAD"):
            if isinstance(body, (dict, list)):
                kwargs["json"] = body
            else:
                kwargs["content"] = str(body)
                kwargs["headers"]["Content-Type"] = content_type
        resp = await client.request(method, url, **kwargs)
        return resp.status_code, (resp.text or "")[:8192]
    except httpx.RequestError:
        return 0, ""


# ── Engine ──────────────────────────────────────────────────────────────────────

async def run_ssrf_operation(client: httpx.AsyncClient, base_url: str, op: SsrfOperation,
                             identity: Optional[Identity], sink: CallbackSink,
                             callback_base: str, *, wait_ms: int,
                             include_inband: bool) -> List[SsrfFinding]:
    """Test one URL-accepting operation. Returns 0 or 1 finding."""
    method = (op.method or "POST").upper()
    path = "/" + (op.path or "").lstrip("/")
    ep = f"{method} {path}"
    label = op.name or ep
    inject = _inject_label(op)

    # ── Primary: out-of-band callback ──
    token = "ssrf" + secrets.token_hex(16)
    sink.register(token)
    probe_url = callback_base.rstrip("/") + "/" + token
    m, url, headers, body, ct = _build_request(op, base_url, identity, probe_url)
    ext_status, ext_body = await _send(client, m, url, headers, body, ct)

    deadline = time.time() + max(0.0, wait_ms) / 1000.0
    hit: Optional[Dict[str, Any]] = None
    while time.time() < deadline:
        hit = sink.was_hit(token)
        if hit:
            break
        await asyncio.sleep(_POLL_INTERVAL)
    sink.forget(token)

    if hit:
        return [SsrfFinding(
            title=f"Server-side request forgery (out-of-band confirmed): {ep}",
            severity="critical", verdict="ssrf_oob", operation=label, endpoint=ep,
            description=(
                f"The operation {ep} fetched a URL supplied in the request ({inject}). "
                "A callback to a Flasqo-controlled listener was received, proving the server "
                "made an outbound request to an attacker-chosen destination. An attacker can "
                "redirect this at internal services or the cloud metadata endpoint."),
            remediation=_REMEDIATION,
            evidence=SsrfEvidence(
                request=f"{ep}  ({inject})", inject_location=inject, probe_token=token,
                external_status=ext_status, callback_source=str(hit.get("source", "")),
                callback_latency_ms=int(hit.get("latency_ms", 0)),
                note="out-of-band callback received from the target server",
            ),
        )]

    # ── Secondary: in-band differential (internal vs external) ──
    if include_inband:
        m2, url2, headers2, body2, ct2 = _build_request(op, base_url, identity, _INTERNAL_TARGET)
        int_status, int_body = await _send(client, m2, url2, headers2, body2, ct2)
        internal_reached = (
            200 <= int_status < 300
            and fingerprint(int_body) != "∅empty"
            and fingerprint(int_body) != fingerprint(ext_body)
        )
        if internal_reached:
            return [SsrfFinding(
                title=f"Possible server-side request forgery (in-band differential): {ep}",
                severity="medium", verdict="ssrf_inband_suspected", operation=label, endpoint=ep,
                description=(
                    f"No out-of-band callback fired, but feeding {ep} an internal metadata URL "
                    f"({inject}) returned a different, non-empty response than a reachable external "
                    "URL did. The response appears to depend on content the server fetched "
                    "internally, which suggests SSRF. Confirm manually before acting."),
                remediation=_REMEDIATION,
                evidence=SsrfEvidence(
                    request=f"{ep}  ({inject})", inject_location=inject, probe_token=token,
                    external_status=ext_status, internal_status=int_status,
                    note="internal-metadata probe differed from the external probe",
                ),
            )]

    return []


async def run_ssrf_scan(base_url: str, identity: Optional[Identity],
                        operations: List[SsrfOperation], *,
                        sink: Optional[CallbackSink] = None, callback_base: str = "",
                        wait_ms: int = _WAIT_MS_DEFAULT, include_inband: bool = True,
                        environment: str = "staging") -> SsrfResult:
    if (environment or "").strip().lower() == PRODUCTION:
        raise ValueError(
            "SSRF tests make the target emit outbound requests and are not permitted "
            "against production. Use a staging/sandbox target."
        )
    if not callback_base:
        raise ValueError("A callback base URL is required for out-of-band SSRF testing.")

    sink = sink or DEFAULT_SINK
    ops = operations[:_MAX_OPERATIONS]
    wait_ms = max(500, min(int(wait_ms or _WAIT_MS_DEFAULT), _WAIT_MS_MAX))
    findings: List[SsrfFinding] = []
    tested: List[str] = []
    passed = 0

    async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+ssrf-scan)"}) as client:
        for op in ops:
            method = (op.method or "POST").upper()
            path = "/" + (op.path or "").lstrip("/")
            label = op.name or f"{method} {path}"
            fs = await run_ssrf_operation(client, base_url, op, identity, sink, callback_base,
                                          wait_ms=wait_ms, include_inband=include_inband)
            findings.extend(fs)
            tested.append(label)
            if not any(f.severity != "info" for f in fs):
                passed += 1

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return SsrfResult(checks_total=len(tested), checks_passed=passed, findings=findings,
                      summary=summary, operations_tested=tested, environment=environment)
