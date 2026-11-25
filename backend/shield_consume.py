"""
Flasqo Shield — Unsafe Consumption of Third-Party APIs (OWASP API10:2023)
────────────────────────────────────────────────────────────────────────────
API10 is the mirror image of SSRF. SSRF is about the server fetching an URL an
attacker supplied; API10 is about what the server does with the RESPONSE it gets
back from an upstream/third-party service. Teams routinely trust upstream data
far more than user input — they follow its redirects, swallow its body without a
size or schema check, and reflect or store it unsanitised. A compromised or
malicious third party then owns the consumer.

Flasqo tests this by BECOMING the malicious upstream. For an operation on the
target that ingests data from a URL (an "import from URL", a webhook result
fetch, an avatar/preview fetcher), we inject a Flasqo-controlled upstream URL and
serve a hostile response, then watch the target:

  1. BLIND REDIRECT FOLLOWING (out-of-band, definitive) — our upstream answers a
     302 pointing at a SECOND Flasqo token. If that second token is then hit, the
     target followed an upstream redirect it should not trust →
         unsafe_redirect_follow (high). This is the classic pivot: an upstream
     can redirect the consumer at internal services or the metadata endpoint.

  2. UNVALIDATED UPSTREAM REFLECTION (content canary) — our upstream returns a
     unique canary marker. If the target's own response echoes that marker, it
     passed upstream content straight through without validation/sanitisation →
         unsafe_upstream_reflection (medium).

SAFETY: staging-only (the target makes real outbound requests to our upstream,
with no cleanup possible) — the same stance as SSRF. Evidence is data-minimized:
the inject location, the probe token, the target status and the two signal flags
— never response bodies or credentials.
"""

from __future__ import annotations

import asyncio
import secrets
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

from shield_bola import Identity
from shield_ssrf import CallbackSink, _build_request, _send

_MAX_OPERATIONS = 8
_WAIT_MS_DEFAULT = 6000
_WAIT_MS_MAX = 15000
_POLL_INTERVAL = 0.25
PRODUCTION = "production"

CANARY_PREFIX = "FLASQO-CANARY-"
_REDIRECT_PREFIX = "r"                        # derived token the redirect route points at


# Process-wide sink the public upstream routes write to and a scan polls.
UPSTREAM_SINK = CallbackSink()


def canary_marker(token: str) -> str:
    return CANARY_PREFIX + token


def redirect_followed_token(token: str) -> str:
    """The derived token the /redirect route 302s toward; a hit means it was followed."""
    return _REDIRECT_PREFIX + token


# ── Inputs ─────────────────────────────────────────────────────────────────────

class ConsumeOperation(BaseModel):
    name: str = ""
    method: str = "POST"
    path: str                                          # the target op that ingests a URL
    body: Optional[Any] = None
    content_type: str = "application/json"
    url_location: str = "body"                         # body | query | header
    url_field: str = "url"


# ── Output ─────────────────────────────────────────────────────────────────────

class ConsumeEvidence(BaseModel):
    request: str
    inject_location: str
    probe_token: str
    target_status: int
    redirect_followed: bool = False
    reflected: bool = False
    note: str = ""


class ConsumeFinding(BaseModel):
    owasp: str = "API10:2023 Unsafe Consumption of APIs"
    category: str = "third-party"
    check: str                                         # redirect | reflection
    title: str
    severity: str                                      # high | medium | low | info
    verdict: str                                       # unsafe_redirect_follow | unsafe_upstream_reflection
    operation: str
    endpoint: str
    description: str
    remediation: str
    evidence: ConsumeEvidence


class ConsumeResult(BaseModel):
    checks_total: int
    checks_passed: int
    findings: List[ConsumeFinding]
    summary: Dict[str, int]
    operations_tested: List[str] = []
    environment: str = "staging"


_REMEDIATION = (
    "Treat third-party/upstream responses as untrusted input. Do not follow their "
    "redirects (or restrict them to an allow-list and re-validate each hop), enforce "
    "a response size and time limit, validate the body against a strict schema and "
    "content-type, and sanitise or encode any upstream data before reflecting, "
    "storing or acting on it. Verify TLS on every upstream call."
)


# ── Engine ──────────────────────────────────────────────────────────────────────

def _inject_label(op: ConsumeOperation) -> str:
    return f"{(op.url_location or 'body').lower()}:{op.url_field or 'url'}"


async def run_redirect_check(client: httpx.AsyncClient, base_url: str, op: ConsumeOperation,
                             identity: Optional[Identity], sink: CallbackSink,
                             upstream_base: str, wait_ms: int) -> List[ConsumeFinding]:
    method = (op.method or "POST").upper()
    ep = f"{method} /{(op.path or '').lstrip('/')}"
    inject = _inject_label(op)
    token = "cns" + secrets.token_hex(14)
    followed = redirect_followed_token(token)
    sink.register(token)
    sink.register(followed)
    upstream_url = upstream_base.rstrip("/") + "/redirect/" + token

    m, url, headers, body, ct = _build_request(op, base_url, identity, upstream_url)
    status, _ = await _send(client, m, url, headers, body, ct)

    deadline = time.time() + max(0.0, wait_ms) / 1000.0
    hit = None
    while time.time() < deadline:
        hit = sink.was_hit(followed)
        if hit:
            break
        await asyncio.sleep(_POLL_INTERVAL)
    sink.forget(token)
    sink.forget(followed)

    if not hit:
        return []
    return [ConsumeFinding(
        check="redirect", title=f"Unsafe consumption: upstream redirect followed by {ep}",
        severity="high", verdict="unsafe_redirect_follow", operation=op.name or ep, endpoint=ep,
        description=(f"{ep} fetched a URL supplied in the request ({inject}) and then FOLLOWED a 302 "
                    "redirect from that upstream to a second Flasqo-controlled location. An upstream "
                    "the target trusts can redirect it at internal services or the cloud metadata "
                    "endpoint; upstream redirects must not be followed blindly."),
        remediation=_REMEDIATION,
        evidence=ConsumeEvidence(request=f"{ep}  ({inject})", inject_location=inject, probe_token=token,
                                 target_status=status, redirect_followed=True,
                                 note="target followed an upstream 302 to a Flasqo-controlled host"),
    )]


async def run_reflection_check(client: httpx.AsyncClient, base_url: str, op: ConsumeOperation,
                               identity: Optional[Identity], sink: CallbackSink,
                               upstream_base: str) -> List[ConsumeFinding]:
    method = (op.method or "POST").upper()
    ep = f"{method} /{(op.path or '').lstrip('/')}"
    inject = _inject_label(op)
    token = "cnr" + secrets.token_hex(14)
    sink.register(token)
    upstream_url = upstream_base.rstrip("/") + "/canary/" + token
    marker = canary_marker(token)

    m, url, headers, body, ct = _build_request(op, base_url, identity, upstream_url)
    status, target_body = await _send(client, m, url, headers, body, ct)
    sink.forget(token)

    if marker not in (target_body or ""):
        return []
    return [ConsumeFinding(
        check="reflection", title=f"Unsafe consumption: upstream content reflected by {ep}",
        severity="medium", verdict="unsafe_upstream_reflection", operation=op.name or ep, endpoint=ep,
        description=(f"{ep} fetched a URL supplied in the request ({inject}) and echoed the upstream "
                    "response back unchanged — a unique marker we served from the upstream appeared in "
                    "the target's own response. Upstream data passed through without validation or "
                    "sanitisation can carry injection or malformed content into the consumer."),
        remediation=_REMEDIATION,
        evidence=ConsumeEvidence(request=f"{ep}  ({inject})", inject_location=inject, probe_token=token,
                                 target_status=status, reflected=True,
                                 note="a Flasqo upstream marker was reflected in the target response"),
    )]


async def run_consume_operation(client: httpx.AsyncClient, base_url: str, op: ConsumeOperation,
                                identity: Optional[Identity], sink: CallbackSink, upstream_base: str, *,
                                wait_ms: int, include_redirect: bool,
                                include_reflection: bool) -> List[ConsumeFinding]:
    findings: List[ConsumeFinding] = []
    if include_redirect:
        findings += await run_redirect_check(client, base_url, op, identity, sink, upstream_base, wait_ms)
    if include_reflection:
        findings += await run_reflection_check(client, base_url, op, identity, sink, upstream_base)
    return findings


async def run_consume_scan(base_url: str, identity: Optional[Identity],
                           operations: List[ConsumeOperation], *,
                           sink: Optional[CallbackSink] = None, upstream_base: str = "",
                           wait_ms: int = _WAIT_MS_DEFAULT, include_redirect: bool = True,
                           include_reflection: bool = True, environment: str = "staging") -> ConsumeResult:
    if (environment or "").strip().lower() == PRODUCTION:
        raise ValueError(
            "Unsafe-consumption tests make the target fetch a Flasqo-controlled upstream and are not "
            "permitted against production. Use a staging/sandbox target."
        )
    if not upstream_base:
        raise ValueError("An upstream base URL is required for unsafe-consumption testing.")

    sink = sink or UPSTREAM_SINK
    ops = operations[:_MAX_OPERATIONS]
    wait_ms = max(500, min(int(wait_ms or _WAIT_MS_DEFAULT), _WAIT_MS_MAX))
    findings: List[ConsumeFinding] = []
    tested: List[str] = []
    passed = 0

    async with httpx.AsyncClient(timeout=10.0, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+consume-scan)"}) as client:
        for op in ops:
            method = (op.method or "POST").upper()
            label = op.name or f"{method} /{(op.path or '').lstrip('/')}"
            fs = await run_consume_operation(client, base_url, op, identity, sink, upstream_base,
                                             wait_ms=wait_ms, include_redirect=include_redirect,
                                             include_reflection=include_reflection)
            findings.extend(fs)
            tested.append(label)
            if not any(f.severity != "info" for f in fs):
                passed += 1

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return ConsumeResult(checks_total=len(tested), checks_passed=passed, findings=findings,
                         summary=summary, operations_tested=tested, environment=environment)
