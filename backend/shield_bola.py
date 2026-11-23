"""
Flasqo Shield — BOLA / IDOR oracle (M3a, step 2)
────────────────────────────────────────────────────────────────────────────
The flagship detection: Broken Object Level Authorization (OWASP API1). A
generic scanner can't find this because it needs two real identities and a
notion of who owns what. This module is the deterministic oracle.

How it decides (per object the owner A is known to own):
  1. Baseline — request A's object AS A. Must be 2xx, else we can't assess.
     Fingerprint the response body (volatile fields stripped).
  2. Cross-test — request the SAME object as every OTHER identity, and
     unauthenticated.
  3. Verdict:
       • actor gets 2xx AND its object fingerprint == A's   → authorization break
           - actor is another user       → confirmed_bola   (high)
           - actor is unauthenticated     → confirmed_unauth (critical)
       • actor gets 2xx but a different object               → inconclusive (low)
       • actor gets 401/403/404/…                            → protected (no finding)

Proof is data-minimized: we keep statuses, the match boolean and a masked object
id — never the victim's response body.

Safety: read-only (GET/HEAD only) in M3a. Redirects are not followed. The caller
(the scan endpoint, step 4) enforces ownership verification + the SSRF guard
before invoking this; the oracle itself only measures access.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

# Fields that commonly vary per response and must not defeat object matching.
_VOLATILE_KEYS = {
    "timestamp", "time", "date", "datetime", "created_at", "updated_at",
    "request_id", "requestid", "trace_id", "traceid", "x-request-id",
    "server_time", "now", "nonce", "etag", "last_modified",
}

_READONLY_METHODS = {"GET", "HEAD"}


# ── Inputs ─────────────────────────────────────────────────────────────────────

class Identity(BaseModel):
    label: str                                   # e.g. "User A"
    auth_type: str = "bearer"                    # bearer | api_key | basic
    secret: str = ""                             # token / key / password
    header_name: str = "Authorization"           # for api_key
    username: Optional[str] = None               # for basic


class ResourceEndpoint(BaseModel):
    method: str = "GET"
    path_template: str                           # e.g. "/api/orders/{id}"
    name: Optional[str] = None


# ── Output ─────────────────────────────────────────────────────────────────────

class BolaEvidence(BaseModel):
    request: str                                 # method + masked url
    owner_status: int
    actor_status: int
    object_match: bool
    note: str


class BolaFinding(BaseModel):
    owasp: str = "API1:2023 Broken Object Level Authorization"
    category: str = "authorization"
    title: str
    severity: str                                # critical | high | medium | low
    verdict: str                                 # confirmed_bola | confirmed_unauth | inconclusive
    owner_label: str
    actor_label: str
    endpoint: str
    description: str
    remediation: str
    evidence: BolaEvidence


class BolaResult(BaseModel):
    checks_total: int
    checks_passed: int                           # owner-owned objects that were properly protected
    findings: List[BolaFinding]
    summary: Dict[str, int]
    tested_endpoints: List[str] = []             # object endpoints that were actually probed
    discovered: int = 0                          # object resources discovered/classified


# ── Helpers ────────────────────────────────────────────────────────────────────

def auth_headers(identity: Identity) -> Dict[str, str]:
    """Build request headers that authenticate as this identity."""
    t = (identity.auth_type or "bearer").lower()
    secret = identity.secret or ""
    if not secret:
        return {}
    if t == "bearer":
        return {"Authorization": f"Bearer {secret}"}
    if t == "api_key":
        return {identity.header_name or "Authorization": secret}
    if t == "basic":
        raw = f"{identity.username or ''}:{secret}".encode()
        return {"Authorization": "Basic " + base64.b64encode(raw).decode()}
    return {"Authorization": secret}


def _strip_volatile(obj: Any) -> Any:
    """Recursively drop volatile keys so matching compares the stable object."""
    if isinstance(obj, dict):
        return {k: _strip_volatile(v) for k, v in obj.items()
                if k.lower() not in _VOLATILE_KEYS}
    if isinstance(obj, list):
        return [_strip_volatile(v) for v in obj]
    return obj


def fingerprint(body: str) -> str:
    """
    Stable fingerprint of a response body. JSON is canonicalised with volatile
    fields removed; non-JSON is hashed as normalised text. Empty/short bodies
    return a sentinel so they never match a real object by accident.
    """
    s = (body or "").strip()
    if len(s) < 2:
        return "∅empty"
    try:
        parsed = json.loads(s)
        canon = json.dumps(_strip_volatile(parsed), sort_keys=True, separators=(",", ":"))
    except Exception:
        canon = " ".join(s.split())
    return hashlib.sha256(canon.encode("utf-8", "ignore")).hexdigest()


def _mask(value: str) -> str:
    v = str(value)
    if len(v) <= 2:
        return "*" * len(v)
    return "*" * (len(v) - 2) + v[-2:]


async def _probe(client: httpx.AsyncClient, method: str, url: str,
                 headers: Dict[str, str]) -> Tuple[int, str]:
    try:
        resp = await client.request(method.upper(), url, headers=headers)
        # Cap body read for safety; enough to fingerprint.
        return resp.status_code, (resp.text or "")[:8192]
    except httpx.RequestError:
        return 0, ""


def _evaluate(owner_fp: str, actor_status: int, actor_body: str,
              actor_label: str) -> Tuple[str, str]:
    """Return (verdict, severity)."""
    if 200 <= actor_status < 300 and fingerprint(actor_body) == owner_fp:
        if actor_label == "unauthenticated":
            return "confirmed_unauth", "critical"
        return "confirmed_bola", "high"
    if 200 <= actor_status < 300:
        return "inconclusive", "low"
    return "protected", "info"


# ── Oracle ─────────────────────────────────────────────────────────────────────

async def run_bola_oracle(
    base_url: str,
    endpoints: List[ResourceEndpoint],
    identities: List[Identity],
    owned_ids: Dict[str, List[Any]],
    *,
    timeout: float = 8.0,
    max_requests: int = 400,
) -> BolaResult:
    """
    Run the cross-identity BOLA oracle. `owned_ids` maps each identity label to
    the object ids that identity legitimately owns (from discovery / input).
    """
    findings: List[BolaFinding] = []
    checks_total = 0
    checks_passed = 0
    requests_made = 0
    base = base_url.rstrip("/")

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+security-scan)"}) as client:
        for owner in identities:
            for oid in owned_ids.get(owner.label, []):
                for ep in endpoints:
                    if ep.method.upper() not in _READONLY_METHODS:
                        continue  # mutation BOLA is gated to a later milestone
                    if requests_made >= max_requests:
                        break
                    url = base + ep.path_template.replace("{id}", str(oid))

                    # 1) Baseline as the owner.
                    o_status, o_body = await _probe(client, ep.method, url, auth_headers(owner))
                    requests_made += 1
                    if not (200 <= o_status < 300):
                        continue  # owner can't read its own object → can't assess
                    owner_fp = fingerprint(o_body)
                    if owner_fp == "∅empty":
                        continue  # nothing to match against

                    # 2) Every other identity, then unauthenticated.
                    actors: List[Tuple[str, Dict[str, str]]] = [
                        (b.label, auth_headers(b)) for b in identities if b.label != owner.label
                    ]
                    actors.append(("unauthenticated", {}))

                    endpoint_label = f"{ep.method.upper()} {ep.path_template}"
                    for actor_label, actor_headers in actors:
                        if requests_made >= max_requests:
                            break
                        a_status, a_body = await _probe(client, ep.method, url, actor_headers)
                        requests_made += 1
                        checks_total += 1
                        verdict, severity = _evaluate(owner_fp, a_status, a_body, actor_label)

                        if verdict == "protected":
                            checks_passed += 1
                            continue

                        masked_url = base + ep.path_template.replace("{id}", _mask(oid))
                        if verdict == "confirmed_bola":
                            title = f"BOLA: {actor_label} can read {owner.label}'s object"
                            desc = (f"{actor_label} retrieved an object owned by {owner.label} via "
                                    f"{endpoint_label}. The API does not enforce object-level ownership.")
                            note = f"{actor_label} received the identical object {owner.label} owns."
                        elif verdict == "confirmed_unauth":
                            title = f"Broken auth: unauthenticated access to {owner.label}'s object"
                            desc = (f"An unauthenticated request retrieved an object owned by "
                                    f"{owner.label} via {endpoint_label}.")
                            note = "Unauthenticated caller received the owner's object."
                        else:  # inconclusive
                            title = f"Possible authorization gap at {endpoint_label}"
                            desc = (f"{actor_label} received a 2xx response for {owner.label}'s object id "
                                    f"but the object differed — review whether access should be allowed.")
                            note = "2xx for another user's object id, content differed."

                        findings.append(BolaFinding(
                            title=title, severity=severity, verdict=verdict,
                            owner_label=owner.label, actor_label=actor_label,
                            endpoint=endpoint_label, description=desc,
                            remediation=("Enforce object-level authorization: verify the authenticated "
                                         "caller owns (or may access) the requested object before returning it."),
                            evidence=BolaEvidence(
                                request=f"{ep.method.upper()} {masked_url}",
                                owner_status=o_status, actor_status=a_status,
                                object_match=(verdict in ("confirmed_bola", "confirmed_unauth")),
                                note=note,
                            ),
                        ))

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return BolaResult(checks_total=checks_total, checks_passed=checks_passed,
                      findings=findings, summary=summary)


# ── Discovery + ID harvesting (step 3) ─────────────────────────────────────────
# Turns "point Shield at an API" into concrete object endpoints to test and the
# ids each identity actually owns. Auto-discover first (reusing auto_discovery's
# OpenAPI parser); the scan endpoint supplies manual resources as a fallback.

_PATH_PARAM_RE = re.compile(r"\{([^}]+)\}")
_ID_KEYS = ("id", "_id", "uuid", "guid")


class ObjectResource(BaseModel):
    """An object endpoint (/collection/{id}) paired with its collection endpoint."""
    endpoint: ResourceEndpoint                   # object endpoint, template normalised to {id}
    collection_path: str                         # sibling collection to harvest ids from
    id_param: str                                # original path-param name


async def discover_object_resources(base_url: str, timeout: float = 15.0) -> List[ObjectResource]:
    """Discover endpoints (OpenAPI) and classify object endpoints that have a
    sibling collection. Returns [] if nothing usable is found (→ manual input)."""
    endpoints = []
    try:
        from auto_discovery import OpenAPIDiscoverer  # reuse the existing parser
        discoverer = OpenAPIDiscoverer(base_url, None, timeout=int(timeout))
        endpoints = await discoverer.discover()
    except Exception:
        endpoints = []
    return classify_object_resources(endpoints)


def classify_object_resources(endpoints: List[Any]) -> List[ObjectResource]:
    """From discovered endpoints, pick GET object endpoints `/x/{id}` that have a
    sibling GET collection `/x`. Only single-path-param, trailing-id shapes (the
    common case) are handled in M3a."""
    get_paths = {e.path for e in endpoints if getattr(e, "method", "").upper() == "GET"}
    resources: List[ObjectResource] = []
    seen = set()
    for e in endpoints:
        if getattr(e, "method", "").upper() != "GET":
            continue
        path = e.path
        params = _PATH_PARAM_RE.findall(path)
        segs = path.rstrip("/").split("/")
        if len(params) != 1 or not segs:
            continue
        last = segs[-1]
        if not (last.startswith("{") and last.endswith("}")):
            continue  # object id must be the trailing segment
        collection = "/".join(segs[:-1]) or "/"
        if collection not in get_paths:
            continue  # need a collection to harvest ids from
        template = path[:path.rfind(last)] + "{id}"
        if template in seen:
            continue
        seen.add(template)
        resources.append(ObjectResource(
            endpoint=ResourceEndpoint(method="GET", path_template=template, name=path),
            collection_path=collection, id_param=params[0],
        ))
    return resources


def _pick_id(obj: Dict[str, Any], id_param: str) -> Optional[Any]:
    candidates = [id_param, id_param.lower()] + list(_ID_KEYS)
    for k in candidates:
        if k in obj and isinstance(obj[k], (int, str)):
            return obj[k]
    for k, v in obj.items():
        if k.lower().endswith("id") and isinstance(v, (int, str)):
            return v
    return None


def _extract_ids(payload: Any, id_param: str, max_ids: int) -> List[Any]:
    items = None
    if isinstance(payload, list):
        items = payload
    elif isinstance(payload, dict):
        for key in ("data", "items", "results", "records", id_param + "s"):
            if isinstance(payload.get(key), list):
                items = payload[key]
                break
    ids: List[Any] = []
    for it in (items or []):
        if isinstance(it, dict):
            val = _pick_id(it, id_param)
            if val is not None:
                ids.append(val)
        elif isinstance(it, (int, str)):
            ids.append(it)
        if len(ids) >= max_ids:
            break
    return ids


async def harvest_owned_ids(client: httpx.AsyncClient, base_url: str,
                            resource: ObjectResource, identities: List[Identity],
                            max_ids: int = 5) -> Dict[str, List[Any]]:
    """For each identity, call the collection endpoint and parse the ids it owns."""
    owned: Dict[str, List[Any]] = {}
    url = base_url.rstrip("/") + resource.collection_path
    for idn in identities:
        try:
            r = await client.get(url, headers=auth_headers(idn))
            if 200 <= r.status_code < 300:
                try:
                    payload = r.json()
                except Exception:
                    payload = None
                owned[idn.label] = _extract_ids(payload, resource.id_param, max_ids) if payload is not None else []
            else:
                owned[idn.label] = []
        except httpx.RequestError:
            owned[idn.label] = []
    return owned


async def run_bola_scan(
    base_url: str,
    identities: List[Identity],
    *,
    resources: Optional[List[ObjectResource]] = None,
    timeout: float = 8.0,
    max_resources: int = 10,
    max_ids: int = 5,
) -> BolaResult:
    """
    Full pipeline: (discover →) classify → harvest owned ids → run the oracle per
    resource → aggregate. Pass `resources` to skip discovery (manual fallback).
    """
    if resources is None:
        resources = await discover_object_resources(base_url, timeout=max(timeout, 15.0))
    discovered = len(resources)
    resources = resources[:max_resources]

    all_findings: List[BolaFinding] = []
    total = passed = 0
    tested: List[str] = []

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+security-scan)"}) as client:
        for res in resources:
            owned = await harvest_owned_ids(client, base_url, res, identities, max_ids)
            if not any(owned.get(i.label) for i in identities):
                continue  # no ids to test for this resource
            tested.append(f"{res.endpoint.method.upper()} {res.endpoint.path_template}")
            r = await run_bola_oracle(base_url, [res.endpoint], identities, owned, timeout=timeout)
            all_findings.extend(r.findings)
            total += r.checks_total
            passed += r.checks_passed

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for f in all_findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return BolaResult(checks_total=total, checks_passed=passed, findings=all_findings,
                      summary=summary, tested_endpoints=tested, discovered=discovered)
