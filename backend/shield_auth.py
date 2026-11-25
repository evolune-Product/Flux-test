"""
Flasqo Shield — Broken authentication (OWASP API2:2023)
────────────────────────────────────────────────────────────────────────────
Authentication is "broken" when the server lets a request through without a
valid credential: it serves protected data to an anonymous caller, accepts a
garbage token, or — the classic JWT failure — never actually verifies the
token signature (so an `alg:none`, unsigned or tampered token still works).

Oracle — authenticated baseline + credential tampering (fully read-only):
  For each protected endpoint the caller lists, with one valid identity:
    1. Baseline: GET it with the identity's real credential. Must be 2xx, or we
       cannot assess it (reported inconclusive — usually wrong credentials).
    2. Control — no credential at all. If that already returns a 2xx, the
       endpoint simply is not protected:
         • same object as the baseline  → no_auth_required  (critical)
         • a different 2xx body         → anonymous_access  (high)
       and we stop (credential-tampering is moot on a public endpoint).
    3. Only when step 2 is blocked (the endpoint genuinely requires a
       credential) do we tamper the credential. A 2xx now proves the server
       checks "a token is present" but not "the token is valid":
         • a random invalid token           → invalid_credential_accepted
         • JWT with alg:none (unsigned)      → jwt_alg_none_accepted
         • JWT with the signature stripped   → jwt_signature_not_verified
         • JWT with the signature altered     → jwt_signature_not_verified

Every request is a GET/HEAD — nothing is created or changed — so this scan is
safe in any environment the owner permits. Evidence is data-minimized: statuses,
the variant, an object-match flag and a note; never the response body or the
token itself.
"""

from __future__ import annotations

import base64
import json
import uuid
from typing import Any, Dict, List, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

from shield_bola import Identity, auth_headers, fingerprint, _probe

_REQUEST_TIMEOUT = 10.0
_MAX_ENDPOINTS = 12
_READONLY = ("GET", "HEAD")
PRODUCTION = "production"


# ── Inputs ─────────────────────────────────────────────────────────────────────

class AuthEndpoint(BaseModel):
    name: str = ""
    method: str = "GET"                               # coerced to GET/HEAD (read-only)
    path: str                                         # a protected endpoint, e.g. "/api/me"


# ── Output ─────────────────────────────────────────────────────────────────────

class AuthEvidence(BaseModel):
    request: str
    variant: str                                      # no_auth | invalid_token | jwt_alg_none | ...
    baseline_status: int
    variant_status: int
    object_match: bool
    note: str


class AuthFinding(BaseModel):
    owasp: str = "API2:2023 Broken Authentication"
    category: str = "authentication"
    title: str
    severity: str                                     # critical | high | medium | low | info
    verdict: str
    endpoint: str
    variant: str
    description: str
    remediation: str
    evidence: AuthEvidence


class AuthResult(BaseModel):
    checks_total: int
    checks_passed: int                                # endpoints that properly enforced auth
    findings: List[AuthFinding]
    summary: Dict[str, int]
    endpoints_tested: List[str] = []
    environment: str = "staging"


# ── JWT forgery (no secret needed — we test whether the signature is checked) ───

def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(seg: str) -> bytes:
    pad = "=" * (-len(seg) % 4)
    return base64.urlsafe_b64decode(seg + pad)


def _parse_jwt(token: str) -> Optional[Tuple[List[str], Dict[str, Any]]]:
    """Return ([header_seg, payload_seg, sig_seg], decoded_header) for a JWT, else None."""
    parts = (token or "").split(".")
    if len(parts) != 3 or not parts[0] or not parts[1]:
        return None
    try:
        header = json.loads(_b64url_decode(parts[0]))
    except Exception:
        return None
    if not isinstance(header, dict) or "alg" not in header:
        return None
    return parts, header


def _jwt_variants(token: str) -> List[Tuple[str, str]]:
    """Forge signature-bypass variants of a JWT. Returns [(variant_name, forged_token)]."""
    parsed = _parse_jwt(token)
    if not parsed:
        return []
    (h, p, s), header = parsed
    out: List[Tuple[str, str]] = []

    none_header = dict(header)
    none_header["alg"] = "none"
    enc_none = _b64url_encode(json.dumps(none_header, separators=(",", ":")).encode())
    out.append(("jwt_alg_none", f"{enc_none}.{p}."))     # alg:none, empty signature

    out.append(("jwt_unsigned", f"{h}.{p}."))            # original header, signature stripped

    tampered = s[::-1]
    if tampered == s:
        tampered = (s + "A")
    out.append(("jwt_sig_tampered", f"{h}.{p}.{tampered}"))
    return out


# ── Credential variants ─────────────────────────────────────────────────────────

def _invalid_headers(identity: Identity) -> Dict[str, str]:
    """Headers carrying a syntactically-plausible but invalid credential."""
    t = (identity.auth_type or "bearer").lower()
    bogus = "flasqo-invalid-" + uuid.uuid4().hex
    if t == "api_key":
        return {identity.header_name or "Authorization": bogus}
    if t == "basic":
        raw = f"flasqo-invalid:{bogus}".encode()
        return {"Authorization": "Basic " + base64.b64encode(raw).decode()}
    return {"Authorization": f"Bearer {bogus}"}


_JWT_META: Dict[str, Tuple[str, str]] = {
    "jwt_alg_none": (
        "jwt_alg_none_accepted",
        "a JWT with alg=none and no signature"),
    "jwt_unsigned": (
        "jwt_signature_not_verified",
        "a JWT with its signature stripped"),
    "jwt_sig_tampered": (
        "jwt_signature_not_verified",
        "a JWT whose signature was altered"),
}

_REMEDIATION = (
    "Enforce authentication on every non-public endpoint. Verify the token "
    "signature with the expected algorithm (reject 'none' and algorithm "
    "confusion), check expiry and audience, and return 401 for any missing, "
    "malformed or unverifiable credential."
)


# ── Engine ─────────────────────────────────────────────────────────────────────

def _reached(baseline_fp: str, status: int, body: str) -> Tuple[bool, bool]:
    """(reached_authorized_state, matches_baseline_object) for a variant response."""
    if not (200 <= status < 300):
        return False, False
    fp = fingerprint(body)
    matched = fp == baseline_fp and baseline_fp != "∅empty"
    reached = matched or fp != "∅empty"       # a 2xx with real content, or the same object
    return reached, matched


async def run_auth_check(client: httpx.AsyncClient, base_url: str,
                         ep: AuthEndpoint, identity: Identity) -> List[AuthFinding]:
    base = base_url.rstrip("/")
    method = (ep.method or "GET").upper()
    if method not in _READONLY:
        method = "GET"
    path = "/" + (ep.path or "").lstrip("/")
    url = base + path
    label = ep.name or f"{method} {path}"
    ep_tag = f"{method} {path}"
    findings: List[AuthFinding] = []

    # 1) Authenticated baseline — must succeed, or we cannot judge the rest.
    b_status, b_body = await _probe(client, method, url, auth_headers(identity))
    if not (200 <= b_status < 300):
        findings.append(AuthFinding(
            title=f"Could not establish an authenticated baseline for {path}",
            severity="info", verdict="inconclusive", endpoint=ep_tag, variant="baseline",
            description=(
                f"The identity's own authenticated request returned {b_status}, so the "
                "endpoint could not be assessed. Check the credential, path and method."),
            remediation="Provide a valid credential and a protected endpoint that returns 2xx when authenticated.",
            evidence=AuthEvidence(request=f"{method} {path}", variant="baseline",
                                  baseline_status=b_status, variant_status=b_status,
                                  object_match=False, note="authenticated baseline was not 2xx"),
        ))
        return findings
    baseline_fp = fingerprint(b_body)

    # 2) Control: no credential at all.
    n_status, n_body = await _probe(client, method, url, {})
    n_reached, n_matched = _reached(baseline_fp, n_status, n_body)
    if n_reached:
        findings.append(AuthFinding(
            title=(f"No authentication required for {path}" if n_matched
                   else f"Anonymous access to {path}"),
            severity=("critical" if n_matched else "high"),
            verdict=("no_auth_required" if n_matched else "anonymous_access"),
            endpoint=ep_tag, variant="no_auth",
            description=(
                "The endpoint returned a success response to a request that carried no "
                + ("credential at all, serving the same object the authenticated identity sees. "
                   if n_matched else
                   "credential at all. It must require authentication but does not. ")
                + "Any anonymous caller can reach it."),
            remediation=_REMEDIATION,
            evidence=AuthEvidence(request=f"{method} {path}  (no Authorization header)",
                                  variant="no_auth", baseline_status=b_status, variant_status=n_status,
                                  object_match=n_matched,
                                  note=("same object as the authenticated baseline" if n_matched
                                        else "success response without any credential")),
        ))
        # Public endpoint — credential tampering is meaningless here.
        return findings

    # 3) Endpoint is genuinely protected → tamper the credential.
    variants: List[Tuple[str, Dict[str, str]]] = [("invalid_token", _invalid_headers(identity))]
    if (identity.auth_type or "bearer").lower() == "bearer":
        for vname, forged in _jwt_variants(identity.secret or ""):
            variants.append((vname, {"Authorization": f"Bearer {forged}"}))

    any_bypass = False
    for vname, headers in variants:
        v_status, v_body = await _probe(client, method, url, headers)
        reached, matched = _reached(baseline_fp, v_status, v_body)
        if not reached:
            continue
        any_bypass = True
        if vname == "invalid_token":
            verdict = "invalid_credential_accepted"
            severity = "critical" if matched else "high"
            what = "a random, invalid token"
        else:
            verdict, what = _JWT_META[vname]
            severity = "critical"
        findings.append(AuthFinding(
            title=f"Broken authentication: {what} was accepted on {path}",
            severity=severity, verdict=verdict, endpoint=ep_tag, variant=vname,
            description=(
                f"The endpoint rejects a request with no credential (returns {n_status}) but "
                f"accepted {what} and returned a success response"
                + (", serving the same object the valid credential returns. " if matched else ". ")
                + "The server checks that a credential is present but does not verify that it is valid."),
            remediation=_REMEDIATION,
            evidence=AuthEvidence(request=f"{method} {path}  ({what})", variant=vname,
                                  baseline_status=b_status, variant_status=v_status,
                                  object_match=matched,
                                  note=("same object as the authenticated baseline" if matched
                                        else "success response from an invalid credential")),
        ))

    if not any_bypass:
        # No finding: the endpoint required auth and rejected every tampered credential.
        pass
    return findings


async def run_auth_scan(base_url: str, identity: Identity,
                        endpoints: List[AuthEndpoint],
                        environment: str = "staging") -> AuthResult:
    eps = endpoints[:_MAX_ENDPOINTS]
    findings: List[AuthFinding] = []
    tested: List[str] = []
    passed = 0
    async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+auth-scan)"}) as client:
        for ep in eps:
            method = (ep.method or "GET").upper()
            if method not in _READONLY:
                method = "GET"
            label = ep.name or f"{method} /{(ep.path or '').lstrip('/')}"
            tested.append(label)
            fs = await run_auth_check(client, base_url, ep, identity)
            # An endpoint "passes" only when it was assessable and raised no real finding.
            real = [f for f in fs if f.severity != "info"]
            findings.extend(fs)
            if not real and not any(f.verdict == "inconclusive" for f in fs):
                passed += 1

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return AuthResult(checks_total=len(eps), checks_passed=passed, findings=findings,
                      summary=summary, endpoints_tested=tested, environment=environment)
