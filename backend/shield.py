"""
Flasqo Shield — API Security Tester (M2 engine)
────────────────────────────────────────────────
First real, deterministic scan: OWASP API8 — Security Misconfiguration.

This is the slice that proves the Shield pipeline end to end:
  frontend Run step → POST /shield/scan → hardened checks → proof-backed
  findings → report view.

Design constraints (deliberate for M2):
  • Deterministic only — no AI. Every finding is produced by a concrete oracle
    (a header is absent, CORS reflects an origin, a debug path returns 200).
  • Read-only — only GET / OPTIONS / HEAD are ever sent. Nothing is created,
    changed or deleted on the target.
  • Stateless — results are returned to the caller and never persisted. No new
    database tables, so there is no stored scan data to leak.
  • SSRF-safe — the target host is resolved and every resolved IP is checked;
    private, loopback, link-local and cloud-metadata addresses are refused so
    this endpoint can never be used to reach internal infrastructure. Redirects
    are NOT followed, so a 3xx to an internal host cannot bypass the guard.

Shared infrastructure (verify_token, security, limiter) is imported from
backend.py — never redeclared. Like ci_trigger.py, this import only resolves
because backend.py imports this module *after* those names are bound, so the
include_router call must live near the bottom of backend.py.

Routes (prefixed /shield):
  POST /shield/scan     Run an API8 misconfiguration scan   [JWT auth]
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import ipaddress
import os
import socket
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse, urlunparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

# dnspython is used for the DNS-TXT ownership method; degrade gracefully if absent.
try:
    import dns.resolver as _dns_resolver  # type: ignore
except Exception:  # pragma: no cover - optional dependency
    _dns_resolver = None

# ── Shared infrastructure — imported, never redeclared ─────────────────────────
from backend import verify_token, SECRET_KEY  # noqa: E402
from rate_limit import exempt as rate_limit_exempt, rate_limited  # noqa: E402
from shield_bola import (  # noqa: E402  — BOLA/IDOR engine (M3a/M3b/M5)
    Identity, ResourceEndpoint, ObjectResource, BolaResult, run_bola_scan,
    resources_from_upload, NestedResource, nested_from_upload,
)
from shield_money import (  # noqa: E402  — money-flow logic pack (M4a/M4c)
    RaceOperation, MoneyResult, run_race_scan,
    AmountOperation, AmountResult, run_amount_scan,
    IdempotencyOperation, IdempotencyResult, run_idempotency_scan,
    _MAX_CONCURRENCY as _MONEY_MAX_CONCURRENCY,
    _MAX_OPERATIONS as _MONEY_MAX_OPERATIONS,
)
from shield_massassign import (  # noqa: E402  — mass assignment (M7, API3)
    MassAssignField, MassAssignOperation, MassAssignResult, run_mass_assignment_scan,
    _MAX_OPERATIONS as _MASS_MAX_OPERATIONS,
)
from shield_auth import (  # noqa: E402  — broken authentication (M8, API2)
    AuthEndpoint, AuthResult, run_auth_scan,
    _MAX_ENDPOINTS as _AUTH_MAX_ENDPOINTS,
)
from shield_resource import (  # noqa: E402  — unrestricted resource consumption (M9, API4)
    RateOperation, PaginationOperation, ResourceResult, run_resource_scan,
    _MAX_RATE_OPS as _RES_MAX_RATE_OPS, _MAX_PAGE_OPS as _RES_MAX_PAGE_OPS,
    _MAX_BURST as _RES_MAX_BURST,
)
from shield_bfla import (  # noqa: E402  — broken function level authorization (M10, API5)
    PrivilegedOperation, BflaResult, run_bfla_scan,
    _MAX_OPERATIONS as _BFLA_MAX_OPERATIONS, _MAX_LESSERS as _BFLA_MAX_LESSERS,
)
from shield_ssrf import (  # noqa: E402  — server-side request forgery (M11, API7)
    SsrfOperation, SsrfResult, run_ssrf_scan, DEFAULT_SINK as _SSRF_SINK,
    _MAX_OPERATIONS as _SSRF_MAX_OPERATIONS, _WAIT_MS_DEFAULT as _SSRF_WAIT_DEFAULT,
    _WAIT_MS_MAX as _SSRF_WAIT_MAX,
)
from shield_inventory import (  # noqa: E402  — improper inventory management (M12, API9)
    VersionInventory, EndpointInventory, InventoryResult, run_inventory_scan,
    _MAX_VERSION_INVENTORIES as _INV_MAX_VERSION, _MAX_ENDPOINT_INVENTORIES as _INV_MAX_ENDPOINT,
)
from shield_consume import (  # noqa: E402  — unsafe consumption of third-party APIs (M13, API10)
    ConsumeOperation, ConsumeResult, run_consume_scan, UPSTREAM_SINK as _CONSUME_SINK,
    canary_marker as _consume_canary, redirect_followed_token as _consume_redirect_token,
    _MAX_OPERATIONS as _CONSUME_MAX_OPERATIONS, _WAIT_MS_DEFAULT as _CONSUME_WAIT_DEFAULT,
    _WAIT_MS_MAX as _CONSUME_WAIT_MAX,
)

FLASQO_LOCAL = os.getenv("FLASQO_LOCAL", "0") == "1"

# Scan request budget — keeps a scan cheap and prevents the endpoint being used
# as a heavy external request amplifier.
_REQUEST_TIMEOUT = 8.0          # seconds per request
_MAX_EVIDENCE_CHARS = 1500      # how much response text we keep as proof
_SCAN_RATE = "10/minute"        # scans per client IP, across every scan type


# ── Request / response models ──────────────────────────────────────────────────

class ScanRequest(BaseModel):
    target: str = Field(..., description="Base URL of the API to scan")
    authorized: bool = Field(
        False,
        description="Caller confirms they are permitted to scan this target",
    )


class Evidence(BaseModel):
    request: str                      # e.g. "GET https://api.example.com/.env"
    response_status: Optional[int] = None
    detail: str = ""                  # the specific proof (header value, snippet)


class Finding(BaseModel):
    id: str
    owasp: str = "API8:2023 Security Misconfiguration"
    category: str
    title: str
    severity: str                     # critical | high | medium | low | info
    description: str
    remediation: str
    evidence: Evidence


class ScanResult(BaseModel):
    target: str
    started_at: float
    finished_at: float
    checks_total: int
    checks_passed: int
    findings: List[Finding]
    summary: dict                     # counts by severity


# ── SSRF guard ─────────────────────────────────────────────────────────────────

class TargetRejected(Exception):
    """Raised when a target URL is unsafe or disallowed."""


def _is_public_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    # Refuse anything that is not an ordinary routable public address.
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local      # covers 169.254.0.0/16 incl. cloud metadata
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def validate_target(raw: str) -> str:
    """
    Validate and normalise a target URL. Resolves the host and refuses any
    target that maps to a non-public address. Returns the normalised URL.
    Raises TargetRejected on any problem.
    """
    value = (raw or "").strip()
    if not value:
        raise TargetRejected("A target URL is required.")

    parsed = urlparse(value)
    if parsed.scheme not in ("http", "https"):
        raise TargetRejected("Only http and https targets are allowed.")
    if not parsed.hostname:
        raise TargetRejected("Could not parse a hostname from the target URL.")

    host = parsed.hostname

    # In hosted mode, resolve and block any non-public address. In local dev
    # (FLASQO_LOCAL=1) allow private hosts so developers can scan localhost.
    if not FLASQO_LOCAL:
        try:
            infos = socket.getaddrinfo(host, parsed.port or None, proto=socket.IPPROTO_TCP)
        except socket.gaierror:
            raise TargetRejected("The target hostname could not be resolved.")

        resolved = {info[4][0] for info in infos}
        if not resolved:
            raise TargetRejected("The target hostname did not resolve to any address.")
        for ip_str in resolved:
            if not _is_public_ip(ip_str):
                raise TargetRejected(
                    "The target resolves to a private or internal address and "
                    "cannot be scanned from a hosted runner."
                )

    # Normalise: strip any path/query/fragment — we scan the origin.
    normalised = urlunparse((parsed.scheme, parsed.netloc, "", "", "", ""))
    return normalised


def validate_target_host(raw: str) -> Tuple[str, str]:
    """Validate a target and return (origin_url, hostname)."""
    origin = validate_target(raw)
    host = urlparse(origin).hostname or ""
    return origin, host


# ── Ownership verification ─────────────────────────────────────────────────────
# Before Shield makes any authenticated, cross-identity request against a target
# (M3+), the caller must prove they control it. The proof is an HMAC token bound
# to (user, host) and signed with the server SECRET_KEY, so it is unforgeable and
# verifiable WITHOUT storing anything: we recompute the expected token and check
# the target actually publishes it, via a well-known file OR a DNS TXT record.
# The scan endpoints re-verify live at run time — a client cannot assert it.

_OWN_FILE_PATH = "/.well-known/flasqo-verify.txt"
_OWN_DNS_PREFIX = "_flasqo-verify"   # checked at _flasqo-verify.<host> and <host>
_OWN_TOKEN_PREFIX = "flasqo-verify="


def ownership_token(username: str, host: str) -> str:
    """Deterministic, unforgeable per-(user,host) token."""
    msg = f"flasqo-own:v1:{username}:{host.lower()}".encode()
    digest = hmac.new(SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()
    return _OWN_TOKEN_PREFIX + digest[:48]


async def _verify_via_file(origin: str, token: str) -> bool:
    url = origin.rstrip("/") + _OWN_FILE_PATH
    try:
        async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT, follow_redirects=False) as client:
            resp = await client.get(url)
    except httpx.RequestError:
        return False
    if resp.status_code != 200:
        return False
    body = (resp.text or "")[:4096]
    return token in body


def _verify_via_dns_sync(host: str, token: str) -> bool:
    if _dns_resolver is None:
        return False
    names = [f"{_OWN_DNS_PREFIX}.{host}", host]
    for name in names:
        try:
            answers = _dns_resolver.resolve(name, "TXT")
        except Exception:
            continue
        for rdata in answers:
            txt = b"".join(getattr(rdata, "strings", [])).decode("utf-8", "ignore") \
                if hasattr(rdata, "strings") else str(rdata)
            if token in txt:
                return True
    return False


async def verify_ownership(username: str, origin: str, host: str) -> Tuple[bool, Optional[str]]:
    """Return (verified, method). Tries the well-known file, then DNS TXT."""
    token = ownership_token(username, host)
    if await _verify_via_file(origin, token):
        return True, "file"
    # DNS lookups are blocking; run off the event loop.
    if await asyncio.to_thread(_verify_via_dns_sync, host, token):
        return True, "dns"
    return False, None


# ── Scan engine ────────────────────────────────────────────────────────────────

class MisconfigScanner:
    """OWASP API8 — Security Misconfiguration. Deterministic, read-only."""

    # Probe origin a scanner would try to see if CORS reflects it.
    _CORS_PROBE_ORIGIN = "https://shield-cors-probe.flasqo.invalid"

    # Security headers we expect on a well-configured API.
    _SECURITY_HEADERS = {
        "strict-transport-security": (
            "HSTS header missing", "high",
            "Add 'Strict-Transport-Security' so browsers force HTTPS.",
        ),
        "x-content-type-options": (
            "X-Content-Type-Options missing", "medium",
            "Add 'X-Content-Type-Options: nosniff' to stop MIME sniffing.",
        ),
        "x-frame-options": (
            "X-Frame-Options missing", "medium",
            "Add 'X-Frame-Options: DENY' (or a CSP frame-ancestors) to block clickjacking.",
        ),
        "content-security-policy": (
            "Content-Security-Policy missing", "medium",
            "Define a Content-Security-Policy to constrain what the response can load.",
        ),
        "referrer-policy": (
            "Referrer-Policy missing", "low",
            "Add 'Referrer-Policy: no-referrer' (or stricter) to limit referrer leakage.",
        ),
    }

    # Read-only paths that should not be publicly reachable.
    _SENSITIVE_PATHS = [
        "/.env", "/.git/config", "/actuator", "/actuator/health",
        "/debug", "/metrics", "/swagger-ui.html", "/server-status",
        "/.aws/credentials", "/config.json",
    ]

    def __init__(self, target: str):
        self.target = target
        self.findings: List[Finding] = []
        self.checks_total = 0
        self.checks_passed = 0

    def _add(self, *, cid, category, title, severity, description, remediation, evidence):
        self.findings.append(Finding(
            id=cid, category=category, title=title, severity=severity,
            description=description, remediation=remediation, evidence=evidence,
        ))

    async def run(self) -> ScanResult:
        started = time.time()
        # follow_redirects=False is a security choice: a redirect to an internal
        # host must never be auto-followed. verify=True keeps TLS validation on.
        limits = httpx.Limits(max_connections=8)
        async with httpx.AsyncClient(
            timeout=_REQUEST_TIMEOUT,
            follow_redirects=False,
            limits=limits,
            headers={"User-Agent": "Flasqo-Shield/1.0 (+security-scan)"},
        ) as client:
            try:
                root = await client.get(self.target)
            except httpx.RequestError as e:
                self._add(
                    cid="conn", category="connectivity",
                    title="Could not connect to target", severity="info",
                    description=f"The target did not respond: {type(e).__name__}.",
                    remediation="Confirm the URL is correct and reachable from the internet.",
                    evidence=Evidence(request=f"GET {self.target}", detail=str(e)[:200]),
                )
                return self._result(started)

            self._check_https()
            self._check_security_headers(root)
            self._check_server_banner(root)
            await self._check_cors(client)
            await self._check_verbose_errors(client)
            await self._check_sensitive_paths(client)

        return self._result(started)

    # ---- individual oracles ----

    def _check_https(self):
        self.checks_total += 1
        if self.target.startswith("https://"):
            self.checks_passed += 1
            return
        self._add(
            cid="https", category="transport",
            title="API not served over HTTPS", severity="high",
            description="Traffic to this API is unencrypted and can be read or modified in transit.",
            remediation="Serve the API over HTTPS and redirect HTTP to HTTPS.",
            evidence=Evidence(request=f"GET {self.target}", detail="Scheme is http://"),
        )

    def _check_security_headers(self, resp: httpx.Response):
        for header, (title, severity, remediation) in self._SECURITY_HEADERS.items():
            self.checks_total += 1
            if header in resp.headers:
                self.checks_passed += 1
            else:
                self._add(
                    cid=f"hdr-{header}", category="headers",
                    title=title, severity=severity,
                    description=f"The response is missing the '{header}' security header.",
                    remediation=remediation,
                    evidence=Evidence(
                        request=f"GET {self.target}",
                        response_status=resp.status_code,
                        detail=f"'{header}' not present in response headers.",
                    ),
                )

    def _check_server_banner(self, resp: httpx.Response):
        self.checks_total += 1
        server = resp.headers.get("server", "")
        powered = resp.headers.get("x-powered-by", "")
        # A version number in the banner is an information disclosure.
        disclosed = any(ch.isdigit() for ch in server) or bool(powered)
        if not disclosed:
            self.checks_passed += 1
            return
        detail = ", ".join(p for p in [f"Server: {server}" if server else "",
                                       f"X-Powered-By: {powered}" if powered else ""] if p)
        self._add(
            cid="banner", category="information-disclosure",
            title="Server software/version disclosed", severity="low",
            description="Response headers reveal the server software or framework version, helping an attacker target known CVEs.",
            remediation="Suppress or genericise the 'Server' and 'X-Powered-By' headers.",
            evidence=Evidence(request=f"GET {self.target}", response_status=resp.status_code, detail=detail),
        )

    async def _check_cors(self, client: httpx.AsyncClient):
        self.checks_total += 1
        try:
            resp = await client.get(self.target, headers={"Origin": self._CORS_PROBE_ORIGIN})
        except httpx.RequestError:
            self.checks_passed += 1
            return
        acao = resp.headers.get("access-control-allow-origin", "")
        acac = resp.headers.get("access-control-allow-credentials", "").lower()

        if self._CORS_PROBE_ORIGIN in acao:
            self._add(
                cid="cors-reflect", category="cors",
                title="CORS reflects any origin", severity="high" if acac == "true" else "medium",
                description="The API echoes an arbitrary Origin into Access-Control-Allow-Origin"
                            + (" together with credentials, exposing authenticated data cross-origin." if acac == "true" else "."),
                remediation="Validate Origin against an allow-list; never reflect it blindly.",
                evidence=Evidence(
                    request=f"GET {self.target}  (Origin: {self._CORS_PROBE_ORIGIN})",
                    response_status=resp.status_code,
                    detail=f"Access-Control-Allow-Origin: {acao}; Allow-Credentials: {acac or 'unset'}",
                ),
            )
        elif acao == "*" and acac == "true":
            self._add(
                cid="cors-wildcard-cred", category="cors",
                title="CORS wildcard with credentials", severity="high",
                description="Wildcard origin combined with credentials exposes authenticated responses to any site.",
                remediation="Do not combine Access-Control-Allow-Origin: * with credentials.",
                evidence=Evidence(request=f"GET {self.target}  (Origin: probe)",
                                  response_status=resp.status_code,
                                  detail="Access-Control-Allow-Origin: * with Allow-Credentials: true"),
            )
        else:
            self.checks_passed += 1

    async def _check_verbose_errors(self, client: httpx.AsyncClient):
        self.checks_total += 1
        probe = self.target + "/flasqo-shield-probe-404-" + str(int(time.time()))
        try:
            resp = await client.get(probe)
        except httpx.RequestError:
            self.checks_passed += 1
            return
        body = (resp.text or "")[:_MAX_EVIDENCE_CHARS]
        markers = ["Traceback (most recent call last)", "at java.", "at org.",
                   "System.Web", "stack trace", "SQLSTATE", "ORA-",
                   "Warning: ", "Fatal error", "Exception in thread"]
        hit = next((m for m in markers if m.lower() in body.lower()), None)
        if hit and resp.status_code >= 500:
            self._add(
                cid="verbose-error", category="error-handling",
                title="Verbose server error leaks internals", severity="medium",
                description="An unexpected request returned a stack trace or internal error detail, exposing framework and code information.",
                remediation="Return generic error bodies; log details server-side only.",
                evidence=Evidence(request=f"GET {probe}", response_status=resp.status_code,
                                  detail=f"Response contained: '{hit}'"),
            )
        else:
            self.checks_passed += 1

    async def _probe_path(self, client: httpx.AsyncClient, path: str):
        try:
            resp = await client.get(self.target + path)
            if resp.status_code == 200:
                return path, resp.status_code
        except httpx.RequestError:
            pass
        return None

    async def _check_sensitive_paths(self, client: httpx.AsyncClient):
        self.checks_total += 1
        results = await asyncio.gather(
            *[self._probe_path(client, p) for p in self._SENSITIVE_PATHS],
            return_exceptions=True,
        )
        exposed = [r for r in results if isinstance(r, tuple)]
        if not exposed:
            self.checks_passed += 1
            return
        for path, status in exposed:
            self._add(
                cid=f"exposed-{path}", category="exposure",
                title=f"Sensitive path reachable: {path}", severity="high",
                description=f"'{path}' is publicly reachable and commonly exposes secrets, config or internals.",
                remediation=f"Block public access to {path} or remove it from the deployment.",
                evidence=Evidence(request=f"GET {self.target}{path}", response_status=status,
                                  detail="Returned HTTP 200 to an unauthenticated request."),
            )

    def _result(self, started: float) -> ScanResult:
        summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
        for f in self.findings:
            summary[f.severity] = summary.get(f.severity, 0) + 1
        return ScanResult(
            target=self.target, started_at=started, finished_at=time.time(),
            checks_total=self.checks_total, checks_passed=self.checks_passed,
            findings=self.findings, summary=summary,
        )


# ── Router ─────────────────────────────────────────────────────────────────────

# Scan results are recorded for consolidated reports by the router's route class
# (see shield_report.py); the scan endpoints themselves stay unaware of it.
from shield_report import ScanRecordingRoute  # noqa: E402

shield_router = APIRouter(route_class=ScanRecordingRoute)

# ── Per-IP scan limit ──────────────────────────────────────────────────────────
# One counter for every scan type, kept in the app-wide store (rate_limit.py).
# A dependency rather than a slowapi decorator: the decorator wraps the endpoint
# in a way that breaks FastAPI's request-body detection in this module (the
# Pydantic body gets mis-read as a query param → 422).
_rate_limit = rate_limited(_SCAN_RATE, "shield-scan",
                           "Too many scans from this client; please wait a moment.")


@shield_router.post("/scan", response_model=ScanResult)
async def run_scan(
    payload: ScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """
    Run an OWASP API8 (Security Misconfiguration) scan against a target the
    caller is authorized to test. Deterministic and read-only.
    """
    if not payload.authorized:
        raise HTTPException(
            status_code=403,
            detail="You must confirm you are authorized to scan this target.",
        )
    try:
        target, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    # Mandatory, live ownership verification — a client cannot assert this.
    verified, _method = await verify_ownership(username, target, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    scanner = MisconfigScanner(target)
    try:
        return await scanner.run()
    except Exception:
        # Never leak internal exception detail to the caller.
        raise HTTPException(status_code=502, detail="The scan could not be completed.")


# ── Ownership verification endpoints ───────────────────────────────────────────

class OwnershipRequest(BaseModel):
    target: str = Field(..., description="Base URL of the API to verify ownership of")


class OwnershipMethodFile(BaseModel):
    path: str
    content: str
    example_url: str


class OwnershipMethodDns(BaseModel):
    name: str
    record: str


class OwnershipChallenge(BaseModel):
    target: str
    host: str
    token: str
    file: OwnershipMethodFile
    dns: OwnershipMethodDns


class OwnershipVerifyResult(BaseModel):
    target: str
    host: str
    verified: bool
    method: Optional[str] = None   # "file" | "dns" | None


@shield_router.post("/ownership/challenge", response_model=OwnershipChallenge)
async def ownership_challenge(
    payload: OwnershipRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Issue the per-(user,target) ownership token and publishing instructions."""
    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    token = ownership_token(username, host)
    return OwnershipChallenge(
        target=origin,
        host=host,
        token=token,
        file=OwnershipMethodFile(
            path=_OWN_FILE_PATH,
            content=token,
            example_url=origin.rstrip("/") + _OWN_FILE_PATH,
        ),
        dns=OwnershipMethodDns(
            name=f"{_OWN_DNS_PREFIX}.{host}",
            record=f'TXT "{token}"',
        ),
    )


@shield_router.post("/ownership/verify", response_model=OwnershipVerifyResult)
async def ownership_verify(
    payload: OwnershipRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Check whether the caller has published the ownership token for the target."""
    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    verified, method = await verify_ownership(username, origin, host)
    return OwnershipVerifyResult(target=origin, host=host, verified=verified, method=method)


# ── BOLA / IDOR scan endpoint (M3a, step 4) ────────────────────────────────────
# The flagship. Gated hard: auth + rate limit + explicit authorization + LIVE
# ownership re-verification + SSRF guard, all BEFORE any authenticated,
# cross-identity request is made. Identity secrets arrive over TLS, are used only
# in memory to build auth headers, and are never logged or persisted.

_BOLA_MAX_RESOURCES = 25
_BOLA_MAX_IDS = 10


class BolaIdentityIn(BaseModel):
    label: str = Field(..., max_length=80)
    auth_type: str = "bearer"                 # bearer | api_key | basic
    secret: str = ""
    header_name: str = "Authorization"
    username: Optional[str] = None


class BolaResourceIn(BaseModel):
    method: str = "GET"
    path_template: str                        # must contain {id}
    collection_path: str
    id_param: str = "id"


class BolaSpecUpload(BaseModel):
    kind: str                                           # openapi | postman | har
    content: str = Field(..., max_length=5_000_000)     # ~5 MB cap


class BolaScanRequest(BaseModel):
    target: str
    authorized: bool = False
    identities: List[BolaIdentityIn]
    resources: Optional[List[BolaResourceIn]] = None   # manual resources (highest priority)
    spec: Optional[BolaSpecUpload] = None              # uploaded OpenAPI/Postman/HAR
    max_resources: int = _BOLA_MAX_RESOURCES
    max_ids: int = _BOLA_MAX_IDS
    enumerate_ids: bool = True                          # IDOR: probe neighbouring ids
    allow_destructive: bool = False                     # enable write/delete (mutation) BOLA
    environment: str = "staging"                        # mutation never runs on "production"
    mutation_bodies: Optional[Dict[str, Any]] = None    # collection_path -> sample create body


@shield_router.post("/scan/bola", response_model=BolaResult)
async def run_bola_scan_endpoint(
    payload: BolaScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run a multi-identity BOLA/IDOR scan against a target the caller owns."""
    if not payload.authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    if len(payload.identities) < 2:
        raise HTTPException(status_code=400,
                            detail="At least two test identities are required to prove authorization bugs.")

    # SSRF guard + normalise.
    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    # Mandatory, live ownership verification — a client cannot assert this.
    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    identities = [
        Identity(label=i.label, auth_type=i.auth_type, secret=i.secret,
                 header_name=i.header_name, username=i.username)
        for i in payload.identities
    ]

    # Resource precedence: explicit manual > uploaded spec/collection/HAR > auto-discovery.
    resources: Optional[List[ObjectResource]] = None
    nested: Optional[List[NestedResource]] = None
    if payload.resources:
        resources = []
        for r in payload.resources:
            if "{id}" not in r.path_template:
                raise HTTPException(status_code=400,
                                    detail=f"Resource template '{r.path_template}' must contain '{{id}}'.")
            resources.append(ObjectResource(
                endpoint=ResourceEndpoint(method=r.method, path_template=r.path_template,
                                          name=r.path_template),
                collection_path=r.collection_path, id_param=r.id_param,
            ))
    elif payload.spec:
        if payload.spec.kind not in ("openapi", "postman", "har"):
            raise HTTPException(status_code=400,
                                detail="Upload kind must be one of: openapi, postman, har.")
        try:
            resources = resources_from_upload(payload.spec.content, payload.spec.kind)
            nested = nested_from_upload(payload.spec.content, payload.spec.kind)
        except Exception:
            raise HTTPException(status_code=400,
                                detail="Could not parse the uploaded spec / collection / HAR.")

    try:
        return await run_bola_scan(
            origin, identities,
            resources=resources,
            nested_resources=nested,
            max_resources=max(1, min(payload.max_resources, _BOLA_MAX_RESOURCES)),
            max_ids=max(1, min(payload.max_ids, _BOLA_MAX_IDS)),
            enumerate_ids=payload.enumerate_ids,
            # Mutation (write) BOLA is destructive: only when explicitly opted in
            # AND the target is not production.
            allow_mutation=(payload.allow_destructive and payload.environment.lower() != "production"),
            mutation_bodies=payload.mutation_bodies,
        )
    except Exception:
        # Never leak internal detail (which could echo a credential) to the caller.
        raise HTTPException(status_code=502, detail="The BOLA scan could not be completed.")


# ── Money-flow race / double-spend endpoint (M4a) ──────────────────────────────
# The fintech moat, and the only Shield check that executes real, irreversible
# financial transitions. The gates are the strictest in the product:
#   auth → rate limit → explicit authorization → DISTINCT money-flow consent →
#   STAGING ONLY (production refused outright, no override) → SSRF guard →
#   LIVE ownership re-verification → run_race_scan.
# Unlike mutation BOLA, there is no "allow_destructive overrides production": a
# double-spend cannot be reliably reversed, so production is never permitted.

class RaceOperationIn(BaseModel):
    name: str = Field("", max_length=120)
    method: str = "POST"                               # POST | PUT | PATCH | DELETE
    path: str                                          # e.g. "/wallet/withdraw"
    body: Optional[Any] = None                         # JSON body (object/array) or raw string
    content_type: str = "application/json"
    concurrency: int = 10
    expected_max_successes: int = 1                    # how many SHOULD succeed at most
    success_contains: Optional[str] = None             # a 2xx only counts if its body contains this


class MoneyScanRequest(BaseModel):
    target: str
    authorized: bool = False                           # general authorization checkbox
    money_flow_consent: bool = False                   # DISTINCT consent: this moves real money
    environment: str = "staging"                       # production is refused outright
    identity: BolaIdentityIn                           # the account whose balance/credit is hammered
    operations: List[RaceOperationIn]


@shield_router.post("/scan/race", response_model=MoneyResult)
async def run_race_scan_endpoint(
    payload: MoneyScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run a money-flow race / double-spend scan against a staging target the caller owns."""
    if not payload.authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    # A distinct, explicit acknowledgement — this check executes real transactions.
    if not payload.money_flow_consent:
        raise HTTPException(
            status_code=403,
            detail="Money-flow tests execute real transactions; you must give explicit money-flow consent.",
        )
    # STAGING ONLY — hard gate, no override. A double-spend cannot be reversed.
    if (payload.environment or "").strip().lower() == "production":
        raise HTTPException(
            status_code=403,
            detail="Money-flow tests are not permitted against production. Point Shield at a staging/sandbox environment.",
        )
    if not payload.operations:
        raise HTTPException(status_code=400, detail="At least one money operation is required.")

    # SSRF guard + normalise.
    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    # Mandatory, live ownership verification — a client cannot assert this.
    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    identity = Identity(
        label=payload.identity.label, auth_type=payload.identity.auth_type,
        secret=payload.identity.secret, header_name=payload.identity.header_name,
        username=payload.identity.username,
    )

    operations = [
        RaceOperation(
            name=o.name, method=o.method, path=o.path, body=o.body,
            content_type=o.content_type,
            concurrency=max(2, min(int(o.concurrency or 10), _MONEY_MAX_CONCURRENCY)),
            expected_max_successes=max(0, int(o.expected_max_successes)),
            success_contains=o.success_contains,
        )
        for o in payload.operations[:_MONEY_MAX_OPERATIONS]
    ]

    try:
        return await run_race_scan(origin, identity, operations, environment=payload.environment)
    except ValueError as e:
        # Defensive: the engine also refuses production.
        raise HTTPException(status_code=403, detail=str(e))
    except Exception:
        # Never leak internal detail (which could echo a credential) to the caller.
        raise HTTPException(status_code=502, detail="The money-flow scan could not be completed.")


# ── Secondary money-flow checks (M4c): amount tampering + idempotency replay ────
# Same strict gate chain as the race scan, factored into one helper. Both execute
# real transactions, so both are staging-only with a distinct money-flow consent.

async def _money_flow_gate(
    username: str, target: str, authorized: bool, money_flow_consent: bool,
    environment: str, has_operations: bool,
) -> str:
    """Run the shared money-flow gate chain and return the normalised origin."""
    if not authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    if not money_flow_consent:
        raise HTTPException(
            status_code=403,
            detail="Money-flow tests execute real transactions; you must give explicit money-flow consent.",
        )
    if (environment or "").strip().lower() == "production":
        raise HTTPException(
            status_code=403,
            detail="Money-flow tests are not permitted against production. Point Shield at a staging/sandbox environment.",
        )
    if not has_operations:
        raise HTTPException(status_code=400, detail="At least one money operation is required.")
    try:
        origin, host = validate_target_host(target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))
    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )
    return origin


def _money_identity(i: "BolaIdentityIn") -> Identity:
    return Identity(label=i.label, auth_type=i.auth_type, secret=i.secret,
                    header_name=i.header_name, username=i.username)


class AmountOperationIn(BaseModel):
    name: str = Field("", max_length=120)
    method: str = "POST"                               # POST | PUT | PATCH
    path: str
    body: Dict[str, Any]                               # a VALID baseline body
    amount_field: str = "amount"                       # dot-path to the field to tamper
    variants: Optional[List[str]] = None               # subset: negative|zero|huge|string|precision


class AmountScanRequest(BaseModel):
    target: str
    authorized: bool = False
    money_flow_consent: bool = False
    environment: str = "staging"
    identity: BolaIdentityIn
    operations: List[AmountOperationIn]


@shield_router.post("/scan/amount", response_model=AmountResult)
async def run_amount_scan_endpoint(
    payload: AmountScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run a negative / malformed amount validation scan against a staging target the caller owns."""
    origin = await _money_flow_gate(
        username, payload.target, payload.authorized, payload.money_flow_consent,
        payload.environment, bool(payload.operations),
    )
    identity = _money_identity(payload.identity)
    operations = [
        AmountOperation(name=o.name, method=o.method, path=o.path, body=o.body,
                        amount_field=o.amount_field, variants=o.variants)
        for o in payload.operations[:_MONEY_MAX_OPERATIONS]
    ]
    try:
        return await run_amount_scan(origin, identity, operations, environment=payload.environment)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception:
        raise HTTPException(status_code=502, detail="The amount scan could not be completed.")


class IdempotencyOperationIn(BaseModel):
    name: str = Field("", max_length=120)
    method: str = "POST"                               # POST | PUT | PATCH
    path: str
    body: Dict[str, Any]
    idempotency_header: Optional[str] = None           # e.g. "Idempotency-Key"
    id_field: Optional[str] = None                     # dot-path to the created id in the response
    replays: int = 3


class IdempotencyScanRequest(BaseModel):
    target: str
    authorized: bool = False
    money_flow_consent: bool = False
    environment: str = "staging"
    identity: BolaIdentityIn
    operations: List[IdempotencyOperationIn]


@shield_router.post("/scan/idempotency", response_model=IdempotencyResult)
async def run_idempotency_scan_endpoint(
    payload: IdempotencyScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run an idempotency-key replay (double-charge) scan against a staging target the caller owns."""
    origin = await _money_flow_gate(
        username, payload.target, payload.authorized, payload.money_flow_consent,
        payload.environment, bool(payload.operations),
    )
    identity = _money_identity(payload.identity)
    operations = [
        IdempotencyOperation(name=o.name, method=o.method, path=o.path, body=o.body,
                             idempotency_header=o.idempotency_header, id_field=o.id_field,
                             replays=o.replays)
        for o in payload.operations[:_MONEY_MAX_OPERATIONS]
    ]
    try:
        return await run_idempotency_scan(origin, identity, operations, environment=payload.environment)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception:
        raise HTTPException(status_code=502, detail="The idempotency scan could not be completed.")


# ── Mass assignment endpoint (M7, OWASP API3) ──────────────────────────────────
# Creates throwaway objects with injected sensitive fields, so it is destructive:
# gated like mutation BOLA — auth → rate → authorized → destructive opt-in →
# production refused → operations → SSRF → live ownership → run. Only scan-created
# objects are ever touched, and each is deleted.

class MassAssignFieldIn(BaseModel):
    name: str = Field(..., max_length=120)
    value: Optional[Any] = None


class MassAssignOperationIn(BaseModel):
    name: str = Field("", max_length=120)
    collection_path: str
    create_body: Dict[str, Any]
    fields: Optional[List[MassAssignFieldIn]] = None     # EXTRA fields; merged with the curated set
    object_template: Optional[str] = None                # "/users/{id}" for read-back + cleanup
    id_param: str = "id"


class MassAssignScanRequest(BaseModel):
    target: str
    authorized: bool = False
    allow_destructive: bool = False                      # this test creates objects
    environment: str = "staging"
    identity: BolaIdentityIn
    operations: List[MassAssignOperationIn]


@shield_router.post("/scan/mass-assignment", response_model=MassAssignResult)
async def run_mass_assignment_endpoint(
    payload: MassAssignScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run a mass-assignment (API3) scan against a staging target the caller owns."""
    if not payload.authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    if not payload.allow_destructive:
        raise HTTPException(
            status_code=403,
            detail="Mass-assignment tests create throwaway objects; enable destructive tests to run them.",
        )
    if (payload.environment or "").strip().lower() == "production":
        raise HTTPException(
            status_code=403,
            detail="Mass-assignment tests are not permitted against production. Use a staging/sandbox target.",
        )
    if not payload.operations:
        raise HTTPException(status_code=400, detail="At least one create operation is required.")

    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    identity = Identity(
        label=payload.identity.label, auth_type=payload.identity.auth_type,
        secret=payload.identity.secret, header_name=payload.identity.header_name,
        username=payload.identity.username,
    )
    operations = [
        MassAssignOperation(
            name=o.name, collection_path=o.collection_path, create_body=o.create_body,
            fields=[MassAssignField(name=f.name, value=f.value) for f in (o.fields or [])] or None,
            object_template=o.object_template, id_param=o.id_param,
        )
        for o in payload.operations[:_MASS_MAX_OPERATIONS]
    ]
    try:
        return await run_mass_assignment_scan(origin, identity, operations, environment=payload.environment)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception:
        raise HTTPException(status_code=502, detail="The mass-assignment scan could not be completed.")


# ── Broken authentication endpoint (M8, API2) ──────────────────────────────────
# A fully read-only scan: it establishes an authenticated baseline on each
# protected endpoint, then checks whether the server accepts no credential, an
# invalid token, or (for JWTs) an alg:none / stripped / tampered signature.
# Because every request is a GET/HEAD it is safe in any environment, so the gate
# is the read-only chain (no destructive / money-flow consent, no production
# refusal): auth → rate limit → explicit authorization → one identity → at least
# one endpoint → SSRF guard → LIVE ownership → run_auth_scan.

class AuthEndpointIn(BaseModel):
    name: str = Field("", max_length=120)
    method: str = "GET"                                # coerced to GET/HEAD server-side
    path: str                                          # a protected endpoint, e.g. "/api/me"


class AuthScanRequest(BaseModel):
    target: str
    authorized: bool = False
    environment: str = "staging"
    identity: BolaIdentityIn                           # one valid identity
    endpoints: List[AuthEndpointIn]


@shield_router.post("/scan/auth", response_model=AuthResult)
async def run_auth_scan_endpoint(
    payload: AuthScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run a broken-authentication (API2) scan against a target the caller owns."""
    if not payload.authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    if not payload.identity.secret:
        raise HTTPException(status_code=400,
                            detail="A valid identity with a credential is required to test authentication.")
    if not payload.endpoints:
        raise HTTPException(status_code=400, detail="At least one protected endpoint is required.")

    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    identity = Identity(
        label=payload.identity.label, auth_type=payload.identity.auth_type,
        secret=payload.identity.secret, header_name=payload.identity.header_name,
        username=payload.identity.username,
    )
    endpoints = [
        AuthEndpoint(name=e.name, method=e.method, path=e.path)
        for e in payload.endpoints[:_AUTH_MAX_ENDPOINTS]
    ]
    try:
        return await run_auth_scan(origin, identity, endpoints, environment=payload.environment)
    except Exception:
        raise HTTPException(status_code=502, detail="The authentication scan could not be completed.")


# ── Unrestricted resource consumption endpoint (M9, API4) ──────────────────────
# Two bounded, read-only checks (missing rate limiting + unbounded pagination).
# It is the only check whose point is extra traffic, so — like the money-flow
# scans — it is STAGING ONLY (production refused outright, no override). Gate:
# auth → rate limit → explicit authorization → not production → at least one
# operation → SSRF guard → LIVE ownership → run_resource_scan. The burst size,
# operation counts and huge page value are all capped inside the engine.

class RateOperationIn(BaseModel):
    name: str = Field("", max_length=120)
    method: str = "GET"                                # coerced to GET/HEAD server-side
    path: str
    burst: int = 20
    success_contains: Optional[str] = None


class PaginationOperationIn(BaseModel):
    name: str = Field("", max_length=120)
    method: str = "GET"
    collection_path: str
    limit_param: str = "limit"
    huge_value: int = 100000


class ResourceScanRequest(BaseModel):
    target: str
    authorized: bool = False
    environment: str = "staging"
    identity: BolaIdentityIn
    rate_operations: Optional[List[RateOperationIn]] = None
    pagination_operations: Optional[List[PaginationOperationIn]] = None


@shield_router.post("/scan/resource", response_model=ResourceResult)
async def run_resource_scan_endpoint(
    payload: ResourceScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run an unrestricted-resource-consumption (API4) scan against a staging target the caller owns."""
    if not payload.authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    if (payload.environment or "").strip().lower() == "production":
        raise HTTPException(
            status_code=403,
            detail="Resource-consumption tests generate bursts of traffic and are not permitted "
                   "against production. Use a staging/sandbox target.",
        )
    rate_ops = payload.rate_operations or []
    page_ops = payload.pagination_operations or []
    if not rate_ops and not page_ops:
        raise HTTPException(status_code=400, detail="At least one rate or pagination operation is required.")

    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    identity = Identity(
        label=payload.identity.label, auth_type=payload.identity.auth_type,
        secret=payload.identity.secret, header_name=payload.identity.header_name,
        username=payload.identity.username,
    )
    rate = [
        RateOperation(name=o.name, method=o.method, path=o.path,
                      burst=max(2, min(o.burst, _RES_MAX_BURST)), success_contains=o.success_contains)
        for o in rate_ops[:_RES_MAX_RATE_OPS]
    ]
    page = [
        PaginationOperation(name=o.name, method=o.method, collection_path=o.collection_path,
                            limit_param=o.limit_param, huge_value=o.huge_value)
        for o in page_ops[:_RES_MAX_PAGE_OPS]
    ]
    try:
        return await run_resource_scan(origin, identity, rate, page, environment=payload.environment)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception:
        raise HTTPException(status_code=502, detail="The resource-consumption scan could not be completed.")


# ── Broken function level authorization endpoint (M10, API5) ───────────────────
# BFLA: a lesser identity invoking an admin-only function. Read-only privileged
# operations (GET/HEAD) are safe and run in any environment; mutating privileged
# operations EXECUTE a real admin action that cannot be cleaned up, so they run
# only under allow_destructive AND non-production (the destructive BOLA gate).
# Gate: auth → rate → authorized → at least one op + one actor (lesser/unauth) →
# SSRF → live ownership → run_bfla_scan.

class BflaOperationIn(BaseModel):
    name: str = Field("", max_length=120)
    method: str = "GET"
    path: str                                          # e.g. "/admin/users"
    body: Optional[Any] = None                         # JSON body for a mutating op
    content_type: str = "application/json"


class BflaScanRequest(BaseModel):
    target: str
    authorized: bool = False
    environment: str = "staging"
    admin: Optional[BolaIdentityIn] = None             # optional privileged baseline
    lessers: List[BolaIdentityIn] = []                 # low-privilege identities
    include_unauth: bool = True
    allow_destructive: bool = False                    # enable mutating privileged ops
    operations: List[BflaOperationIn]


@shield_router.post("/scan/bfla", response_model=BflaResult)
async def run_bfla_scan_endpoint(
    payload: BflaScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run a broken-function-level-authorization (API5) scan against a target the caller owns."""
    if not payload.authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    if not payload.operations:
        raise HTTPException(status_code=400, detail="At least one privileged operation is required.")
    has_lesser = any((l.secret or "").strip() for l in payload.lessers)
    if not has_lesser and not payload.include_unauth:
        raise HTTPException(
            status_code=400,
            detail="Provide at least one lesser identity, or enable the unauthenticated probe.",
        )

    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    admin = (
        Identity(label=payload.admin.label, auth_type=payload.admin.auth_type,
                 secret=payload.admin.secret, header_name=payload.admin.header_name,
                 username=payload.admin.username)
        if payload.admin and (payload.admin.secret or "").strip() else None
    )
    lessers = [
        Identity(label=l.label, auth_type=l.auth_type, secret=l.secret,
                 header_name=l.header_name, username=l.username)
        for l in payload.lessers[:_BFLA_MAX_LESSERS] if (l.secret or "").strip()
    ]
    operations = [
        PrivilegedOperation(name=o.name, method=o.method, path=o.path,
                            body=o.body, content_type=o.content_type)
        for o in payload.operations[:_BFLA_MAX_OPERATIONS]
    ]
    try:
        return await run_bfla_scan(
            origin, admin, lessers, operations,
            include_unauth=payload.include_unauth,
            # Mutating privileged ops execute real admin actions: opt-in, non-production only.
            allow_mutation=(payload.allow_destructive and payload.environment.lower() != "production"),
            environment=payload.environment,
        )
    except Exception:
        raise HTTPException(status_code=502, detail="The BFLA scan could not be completed.")


# ── Server-side request forgery endpoint (M11, API7) ───────────────────────────
# SSRF needs an out-of-band signal: Flasqo publishes a public callback listener,
# the scan injects a one-time callback URL into a URL-accepting field, and a hit
# on the listener proves the target made the outbound request. A conservative
# in-band differential (internal metadata vs the reachable external probe) is the
# secondary signal. Staging-only (the target emits real outbound requests).
#
# The callback route below is intentionally PUBLIC and un-rate-limited: the party
# that hits it is the *target server*, from an arbitrary IP, not the Flasqo user.
# It records nothing but a token, a source and a method into an in-process sink.

_SSRF_CALLBACK_PATH = "/ssrf/callback"          # resolves to /shield/ssrf/callback


def _ssrf_callback_base(request: Request) -> str:
    """Public base the target must be able to reach to call us back."""
    configured = (os.getenv("SHIELD_PUBLIC_URL") or "").strip()
    root = configured or str(request.base_url)
    return root.rstrip("/") + "/shield" + _SSRF_CALLBACK_PATH


@shield_router.api_route(
    _SSRF_CALLBACK_PATH + "/{token}",
    methods=["GET", "POST", "PUT", "HEAD", "OPTIONS"],
    include_in_schema=False,
)
async def ssrf_callback(token: str, request: Request):
    """Public out-of-band listener. A hit here means a target fetched our URL."""
    source = request.client.host if request.client else ""
    _SSRF_SINK.record((token or "")[:128], source=source, method=request.method)
    return {"ok": True}


class SsrfOperationIn(BaseModel):
    name: str = Field("", max_length=120)
    method: str = "POST"
    path: str                                          # e.g. "/webhooks"
    body: Optional[Any] = None                         # base JSON body (body injection)
    content_type: str = "application/json"
    url_location: str = "body"                         # body | query | header
    url_field: str = "url"                             # dot-path / param name / header name


class SsrfScanRequest(BaseModel):
    target: str
    authorized: bool = False
    environment: str = "staging"
    ssrf_consent: bool = False                         # distinct from the generic authorization flag
    identity: Optional[BolaIdentityIn] = None          # optional auth for the URL-accepting feature
    include_inband: bool = True                        # also try the internal-metadata differential
    wait_ms: int = _SSRF_WAIT_DEFAULT                  # how long to wait for a callback
    operations: List[SsrfOperationIn]


@shield_router.post("/scan/ssrf", response_model=SsrfResult)
async def run_ssrf_scan_endpoint(
    payload: SsrfScanRequest,
    request: Request,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run a server-side-request-forgery (API7) scan against a staging target the caller owns."""
    if not payload.authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    if not payload.ssrf_consent:
        raise HTTPException(
            status_code=403,
            detail="SSRF testing makes the target emit outbound requests; enable the SSRF consent to proceed.",
        )
    if (payload.environment or "").strip().lower() == "production":
        raise HTTPException(
            status_code=403,
            detail="SSRF tests are not permitted against production. Use a staging/sandbox target.",
        )
    if not payload.operations:
        raise HTTPException(status_code=400, detail="At least one URL-accepting operation is required.")

    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    identity = (
        Identity(label=payload.identity.label, auth_type=payload.identity.auth_type,
                 secret=payload.identity.secret, header_name=payload.identity.header_name,
                 username=payload.identity.username)
        if payload.identity and (payload.identity.secret or "").strip() else None
    )
    operations = [
        SsrfOperation(
            name=o.name, method=o.method, path=o.path, body=o.body, content_type=o.content_type,
            url_location=(o.url_location if o.url_location in ("body", "query", "header") else "body"),
            url_field=o.url_field or "url",
        )
        for o in payload.operations[:_SSRF_MAX_OPERATIONS]
    ]
    callback_base = _ssrf_callback_base(request)
    try:
        return await run_ssrf_scan(
            origin, identity, operations,
            sink=_SSRF_SINK, callback_base=callback_base,
            wait_ms=max(500, min(payload.wait_ms, _SSRF_WAIT_MAX)),
            include_inband=payload.include_inband,
            environment=payload.environment,
        )
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception:
        raise HTTPException(status_code=502, detail="The SSRF scan could not be completed.")


# ── Improper inventory management endpoint (M12, API9) ─────────────────────────
# Measures inventory drift read-only: deprecated/undocumented API versions still
# reachable, and shadow endpoints absent from the documented surface. Safe in any
# environment (GET/HEAD only). Gate: auth → rate → authorized → at least one
# inventory (version or endpoint) → SSRF → live ownership → run.

class VersionInventoryIn(BaseModel):
    name: str = Field("", max_length=120)
    path_template: str                                 # contains "{v}", e.g. "/{v}/users"
    current: str                                       # the current version token, e.g. "v3"
    known: List[str] = []
    probe: List[str] = []


class EndpointInventoryIn(BaseModel):
    name: str = Field("", max_length=120)
    documented: List[str] = []
    candidates: List[str] = []


class InventoryScanRequest(BaseModel):
    target: str
    authorized: bool = False
    environment: str = "staging"
    identity: Optional[BolaIdentityIn] = None          # optional auth for the probes
    version_inventories: List[VersionInventoryIn] = []
    endpoint_inventories: List[EndpointInventoryIn] = []


@shield_router.post("/scan/inventory", response_model=InventoryResult)
async def run_inventory_scan_endpoint(
    payload: InventoryScanRequest,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run an improper-inventory-management (API9) scan against a target the caller owns."""
    if not payload.authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    version_invs = payload.version_inventories or []
    endpoint_invs = payload.endpoint_inventories or []
    if not version_invs and not endpoint_invs:
        raise HTTPException(status_code=400,
                            detail="At least one version or endpoint inventory is required.")

    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    identity = (
        Identity(label=payload.identity.label, auth_type=payload.identity.auth_type,
                 secret=payload.identity.secret, header_name=payload.identity.header_name,
                 username=payload.identity.username)
        if payload.identity and (payload.identity.secret or "").strip() else None
    )
    versions = [
        VersionInventory(name=v.name, path_template=v.path_template, current=v.current,
                         known=v.known, probe=v.probe)
        for v in version_invs[:_INV_MAX_VERSION]
    ]
    endpoints = [
        EndpointInventory(name=e.name, documented=e.documented, candidates=e.candidates)
        for e in endpoint_invs[:_INV_MAX_ENDPOINT]
    ]
    try:
        return await run_inventory_scan(origin, identity, versions, endpoints,
                                        environment=payload.environment)
    except Exception:
        raise HTTPException(status_code=502, detail="The inventory scan could not be completed.")


# ── Unsafe consumption of third-party APIs endpoint (M13, API10) ───────────────
# Flasqo becomes the malicious upstream the target consumes. We inject a
# Flasqo-controlled upstream URL into a URL-ingesting op and serve a hostile
# response: a 302 to a second token (detects blind redirect following) and a
# unique canary (detects unvalidated reflection). Staging-only.
#
# The /upstream/* routes below are PUBLIC and un-rate-limited: the TARGET fetches
# them, from an arbitrary IP. They record nothing but a token and serve a crafted
# response.

_CONSUME_UPSTREAM_PATH = "/upstream"             # resolves to /shield/upstream


def _consume_upstream_base(request: Request) -> str:
    configured = (os.getenv("SHIELD_PUBLIC_URL") or "").strip()
    root = configured or str(request.base_url)
    return root.rstrip("/") + "/shield" + _CONSUME_UPSTREAM_PATH


@shield_router.api_route(_CONSUME_UPSTREAM_PATH + "/redirect/{token}",
                         methods=["GET", "POST", "HEAD"], include_in_schema=False)
async def consume_upstream_redirect(token: str, request: Request):
    """Hostile upstream: record the fetch, then 302 the consumer at a second token."""
    token = (token or "")[:128]
    src = request.client.host if request.client else ""
    _CONSUME_SINK.record(token, source=src, method=request.method)
    base = _consume_upstream_base(request)
    target = base + "/sink/" + _consume_redirect_token(token)
    return Response(status_code=302, headers={"Location": target})


@shield_router.api_route(_CONSUME_UPSTREAM_PATH + "/sink/{token}",
                         methods=["GET", "POST", "HEAD"], include_in_schema=False)
async def consume_upstream_sink(token: str, request: Request):
    """Redirect destination — a hit here proves the consumer followed the 302."""
    src = request.client.host if request.client else ""
    _CONSUME_SINK.record((token or "")[:128], source=src, method=request.method)
    return {"ok": True}


@shield_router.api_route(_CONSUME_UPSTREAM_PATH + "/canary/{token}",
                         methods=["GET", "POST", "HEAD"], include_in_schema=False)
async def consume_upstream_canary(token: str, request: Request):
    """Hostile upstream: return a unique marker to detect unvalidated reflection."""
    token = (token or "")[:128]
    _CONSUME_SINK.record(token, source=(request.client.host if request.client else ""),
                         method=request.method)
    return {"data": _consume_canary(token), "note": "flasqo upstream probe"}


class ConsumeOperationIn(BaseModel):
    name: str = Field("", max_length=120)
    method: str = "POST"
    path: str
    body: Optional[Any] = None
    content_type: str = "application/json"
    url_location: str = "body"
    url_field: str = "url"


class ConsumeScanRequest(BaseModel):
    target: str
    authorized: bool = False
    environment: str = "staging"
    consume_consent: bool = False                      # distinct consent (target makes outbound calls)
    identity: Optional[BolaIdentityIn] = None
    include_redirect: bool = True
    include_reflection: bool = True
    wait_ms: int = _CONSUME_WAIT_DEFAULT
    operations: List[ConsumeOperationIn]


# The out-of-band routes are hit by the *target*, in bursts, during a scan.
# Limiting them would turn real hits into missed findings.
for _public in (ssrf_callback, consume_upstream_redirect, consume_upstream_sink, consume_upstream_canary):
    rate_limit_exempt(_public)


@shield_router.post("/scan/consume", response_model=ConsumeResult)
async def run_consume_scan_endpoint(
    payload: ConsumeScanRequest,
    request: Request,
    username: str = Depends(verify_token),
    _rl: None = Depends(_rate_limit),
):
    """Run an unsafe-consumption-of-third-party-APIs (API10) scan against a staging target the caller owns."""
    if not payload.authorized:
        raise HTTPException(status_code=403,
                            detail="You must confirm you are authorized to scan this target.")
    if not payload.consume_consent:
        raise HTTPException(
            status_code=403,
            detail="These tests make the target fetch a Flasqo-controlled upstream; enable the consent to proceed.",
        )
    if (payload.environment or "").strip().lower() == "production":
        raise HTTPException(
            status_code=403,
            detail="Unsafe-consumption tests are not permitted against production. Use a staging/sandbox target.",
        )
    if not payload.operations:
        raise HTTPException(status_code=400, detail="At least one URL-ingesting operation is required.")

    try:
        origin, host = validate_target_host(payload.target)
    except TargetRejected as e:
        raise HTTPException(status_code=400, detail=str(e))

    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(
            status_code=403,
            detail="Target ownership is not verified. Complete the ownership step (file or DNS) first.",
        )

    identity = (
        Identity(label=payload.identity.label, auth_type=payload.identity.auth_type,
                 secret=payload.identity.secret, header_name=payload.identity.header_name,
                 username=payload.identity.username)
        if payload.identity and (payload.identity.secret or "").strip() else None
    )
    operations = [
        ConsumeOperation(
            name=o.name, method=o.method, path=o.path, body=o.body, content_type=o.content_type,
            url_location=(o.url_location if o.url_location in ("body", "query", "header") else "body"),
            url_field=o.url_field or "url",
        )
        for o in payload.operations[:_CONSUME_MAX_OPERATIONS]
    ]
    upstream_base = _consume_upstream_base(request)
    try:
        return await run_consume_scan(
            origin, identity, operations,
            sink=_CONSUME_SINK, upstream_base=upstream_base,
            wait_ms=max(500, min(payload.wait_ms, _CONSUME_WAIT_MAX)),
            include_redirect=payload.include_redirect,
            include_reflection=payload.include_reflection,
            environment=payload.environment,
        )
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception:
        raise HTTPException(status_code=502, detail="The unsafe-consumption scan could not be completed.")
