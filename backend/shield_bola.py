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
from collections import namedtuple
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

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


async def _discover_raw_endpoints(base_url: str, timeout: float = 15.0) -> List[Any]:
    """Discover raw endpoints via the OpenAPI parser. Shared by the single-level
    and nested classifiers so discovery runs once."""
    try:
        from auto_discovery import OpenAPIDiscoverer  # reuse the existing parser
        discoverer = OpenAPIDiscoverer(base_url, None, timeout=int(timeout))
        return await discoverer.discover()
    except Exception:
        return []


async def discover_object_resources(base_url: str, timeout: float = 15.0) -> List[ObjectResource]:
    """Discover endpoints (OpenAPI) and classify object endpoints that have a
    sibling collection. Returns [] if nothing usable is found (→ manual input)."""
    return classify_object_resources(await _discover_raw_endpoints(base_url, timeout))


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


# ── Uploaded spec / collection / HAR parsing (M3b) ─────────────────────────────
# When no OpenAPI spec is reachable, the user can upload one, a Postman
# collection, or a HAR capture. We parse any of them into (method, path)
# endpoints and run the same classifier.

_Ep = namedtuple("_Ep", ["method", "path"])
_HTTP_METHODS = {"get", "post", "put", "patch", "delete", "options", "head"}
# A path segment that looks like an object id: all digits, a UUID, or long hex.
_ID_SEG_RE = re.compile(r"^(\d+|[0-9a-fA-F]{8}-[0-9a-fA-F-]{27,}|[0-9a-fA-F]{16,})$")


def _load_json_or_yaml(content: str) -> Any:
    try:
        return json.loads(content)
    except Exception:
        import yaml  # available (used by auto_discovery)
        return yaml.safe_load(content)


def _templatize_path(path: str) -> str:
    return "/".join("{id}" if s and _ID_SEG_RE.match(s) else s for s in path.split("/"))


def _path_from_url(u: str) -> str:
    pr = urlparse(u if "://" in u else "http://x/" + u.lstrip("/"))
    return _templatize_path(pr.path or "/")


def _parse_openapi_content(spec: Any) -> List[_Ep]:
    eps = []
    for path, methods in ((spec or {}).get("paths") or {}).items():
        if isinstance(methods, dict):
            for m in methods:
                if m.lower() in _HTTP_METHODS:
                    eps.append(_Ep(m.upper(), path))
    return eps


def _parse_postman(coll: Any) -> List[_Ep]:
    eps: List[_Ep] = []

    def walk(items):
        for it in items or []:
            if isinstance(it, dict) and "item" in it:
                walk(it["item"])
            elif isinstance(it, dict) and "request" in it:
                req = it["request"] or {}
                method = (req.get("method") or "GET").upper()
                url = req.get("url")
                path = None
                if isinstance(url, dict):
                    segs = url.get("path") or []
                    parts = []
                    for s in segs:
                        if isinstance(s, str):
                            parts.append("{id}" if s.startswith(":") else s)
                        elif isinstance(s, dict):
                            parts.append(str(s.get("value", "")))
                    path = "/" + "/".join(p for p in parts if p != "")
                elif isinstance(url, str):
                    path = _path_from_url(url)
                if path:
                    eps.append(_Ep(method, path))

    walk((coll or {}).get("item"))
    return eps


def _parse_har(har: Any) -> List[_Ep]:
    eps = []
    for e in (((har or {}).get("log") or {}).get("entries") or []):
        req = (e or {}).get("request") or {}
        url = req.get("url")
        if url:
            eps.append(_Ep((req.get("method") or "GET").upper(), _path_from_url(url)))
    return eps


def parse_uploaded_endpoints(content: str, kind: str) -> List[_Ep]:
    data = _load_json_or_yaml(content)
    if kind == "openapi":
        return _parse_openapi_content(data)
    if kind == "postman":
        return _parse_postman(data)
    if kind == "har":
        return _parse_har(data)
    raise ValueError(f"unknown upload kind: {kind}")


def resources_from_upload(content: str, kind: str) -> List[ObjectResource]:
    """Parse an uploaded OpenAPI/Postman/HAR and classify object resources."""
    return classify_object_resources(parse_uploaded_endpoints(content, kind))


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


def _numeric(v: Any) -> Optional[int]:
    """Return v as an int if it is a (string) integer, else None."""
    if isinstance(v, bool):
        return None
    if isinstance(v, int):
        return v
    if isinstance(v, str) and v.strip().lstrip("-").isdigit():
        try:
            return int(v)
        except ValueError:
            return None
    return None


def _candidate_ids(owned_numeric: List[int], span: int, max_probes: int) -> List[int]:
    """Neighbours of owned ids (±1..span), excluding ids already owned."""
    owned = set(owned_numeric)
    cands = set()
    for oid in owned_numeric:
        for d in range(1, span + 1):
            cands.add(oid - d)
            cands.add(oid + d)
    cands = {c for c in cands if c > 0 and c not in owned}
    return sorted(cands)[:max_probes]


async def run_idor_enumeration(
    client: httpx.AsyncClient,
    base_url: str,
    endpoint: ResourceEndpoint,
    identities: List[Identity],
    owned_by_label: Dict[str, List[Any]],
    *,
    span: int = 5,
    max_probes: int = 40,
) -> List[BolaFinding]:
    """
    As each identity, probe object ids adjacent to the ones it owns. A 2xx for an
    id the identity does NOT own (and whose body differs from its own objects) is
    an IDOR: 'confirmed' when that id belongs to another test identity, otherwise
    'potential'. Read-only; only numeric ids can be enumerated.
    """
    if endpoint.method.upper() not in _READONLY_METHODS:
        return []
    base = base_url.rstrip("/")
    endpoint_label = f"{endpoint.method.upper()} {endpoint.path_template}"

    id_owner: Dict[int, str] = {}
    owned_numeric: Dict[str, List[int]] = {}
    for idn in identities:
        nums = []
        for v in owned_by_label.get(idn.label, []):
            n = _numeric(v)
            if n is not None:
                nums.append(n)
                id_owner[n] = idn.label
        owned_numeric[idn.label] = nums

    findings: List[BolaFinding] = []
    for owner in identities:
        owned_nums = owned_numeric.get(owner.label, [])
        if not owned_nums:
            continue
        # Fingerprint the owner's own objects so we never flag them as IDOR.
        owner_fps = set()
        for n in owned_nums:
            st, body = await _probe(client, endpoint.method,
                                    base + endpoint.path_template.replace("{id}", str(n)),
                                    auth_headers(owner))
            if 200 <= st < 300:
                owner_fps.add(fingerprint(body))

        for x in _candidate_ids(owned_nums, span, max_probes):
            st, body = await _probe(client, endpoint.method,
                                    base + endpoint.path_template.replace("{id}", str(x)),
                                    auth_headers(owner))
            if not (200 <= st < 300):
                continue
            fp = fingerprint(body)
            if fp == "∅empty" or fp in owner_fps:
                continue  # empty, or the owner's own object → not an IDOR
            victim = id_owner.get(x)
            masked = base + endpoint.path_template.replace("{id}", _mask(x))
            if victim and victim != owner.label:
                verdict, severity = "confirmed_idor", "high"
                title = f"IDOR: {owner.label} reached {victim}'s object by guessing the id"
                desc = (f"{owner.label} enumerated object id {x} (owned by {victim}) via "
                        f"{endpoint_label} and received it. Ids are guessable and not access-controlled.")
                note = f"{owner.label} received {victim}'s object via a guessed id."
                owner_label = victim
            else:
                verdict, severity = "potential_idor", "medium"
                title = f"IDOR: {owner.label} reached an object it does not own"
                desc = (f"{owner.label} enumerated object id {x} (not in its owned set) via "
                        f"{endpoint_label} and received a distinct object — likely broken object-level auth.")
                note = f"{owner.label} received a non-owned object via a guessed id."
                owner_label = "another user"
            findings.append(BolaFinding(
                title=title, severity=severity, verdict=verdict,
                owner_label=owner_label, actor_label=owner.label,
                endpoint=endpoint_label, description=desc,
                remediation=("Enforce object-level authorization for every id, and prefer "
                             "unguessable ids (UUIDs) over sequential integers."),
                evidence=BolaEvidence(request=f"{endpoint.method.upper()} {masked}",
                                      owner_status=st, actor_status=st, object_match=False, note=note),
            ))
    return findings


_MUTATION_METHODS = ("PUT", "DELETE")


def _created_id(body_text: str, headers: Any) -> Optional[Any]:
    """Pull the id of a just-created object from a POST response body or Location."""
    try:
        data = json.loads(body_text)
        if isinstance(data, dict):
            v = _pick_id(data, "id")
            if v is not None:
                return v
        elif isinstance(data, (int, str)):
            return data
    except Exception:
        pass
    loc = headers.get("location") or headers.get("Location")
    if loc:
        seg = loc.rstrip("/").split("/")[-1]
        if seg:
            return seg
    return None


async def run_mutation_bola(
    client: httpx.AsyncClient,
    base_url: str,
    resource: ObjectResource,
    identities: List[Identity],
    create_body: Any,
    *,
    max_attackers: int = 2,
) -> List[BolaFinding]:
    """
    Create-then-cross write BOLA. The first identity CREATES a throwaway object;
    each other identity then attempts to modify/delete it. A 2xx means writes are
    not object-authorized (critical). Only objects the scan created are touched,
    and every one is cleaned up. DESTRUCTIVE — the caller is responsible for the
    gates (destructive opt-in, non-production, consent, ownership).
    """
    if not create_body:
        return []
    base = base_url.rstrip("/")
    coll_url = base + resource.collection_path
    obj_tmpl = resource.endpoint.path_template
    creator = identities[0]
    attackers = [a for a in identities if a.label != creator.label][:max_attackers]
    findings: List[BolaFinding] = []

    for attacker in attackers:
        for method in _MUTATION_METHODS:
            created_id = None
            try:
                try:
                    cr = await client.post(coll_url, headers=auth_headers(creator), json=create_body)
                except httpx.RequestError:
                    continue
                if not (200 <= cr.status_code < 300):
                    continue  # cannot create → cannot test safely
                created_id = _created_id((cr.text or "")[:8192], cr.headers)
                if created_id is None:
                    continue  # cannot determine id → cannot clean up → skip (avoid orphans)

                obj_url = base + obj_tmpl.replace("{id}", str(created_id))
                kwargs: Dict[str, Any] = {"headers": auth_headers(attacker)}
                if method == "PUT":
                    kwargs["json"] = create_body
                try:
                    at = await client.request(method, obj_url, **kwargs)
                    a_status = at.status_code
                except httpx.RequestError:
                    a_status = 0

                if 200 <= a_status < 300:
                    verb = "deleted" if method == "DELETE" else "modified"
                    masked = base + obj_tmpl.replace("{id}", _mask(created_id))
                    findings.append(BolaFinding(
                        title=f"Write BOLA: {attacker.label} {verb} {creator.label}'s object",
                        severity="critical", verdict="confirmed_write_bola",
                        owner_label=creator.label, actor_label=attacker.label,
                        endpoint=f"{method} {obj_tmpl}",
                        description=(f"{attacker.label} performed {method} on an object created by "
                                     f"{creator.label} and it succeeded — the API does not enforce "
                                     f"object-level authorization for writes."),
                        remediation=("Enforce object-level authorization on write and delete "
                                     "operations, not only on reads."),
                        evidence=BolaEvidence(
                            request=f"{method} {masked}", owner_status=cr.status_code,
                            actor_status=a_status, object_match=True,
                            note=f"{attacker.label}'s {method} on {creator.label}'s object returned {a_status}."),
                    ))

                # Cleanup: delete the throwaway object as the creator, unless the
                # attacker's DELETE already removed it.
                if not (method == "DELETE" and 200 <= a_status < 300):
                    try:
                        await client.request("DELETE", obj_url, headers=auth_headers(creator))
                    except httpx.RequestError:
                        pass
            except Exception:
                if created_id is not None:
                    try:
                        await client.request("DELETE", base + obj_tmpl.replace("{id}", str(created_id)),
                                             headers=auth_headers(creator))
                    except Exception:
                        pass
    return findings


# ════════════════════════════════════════════════════════════════════════════
# M5 — nested-resource BOLA
# ════════════════════════════════════════════════════════════════════════════
# The single-level oracle above only handles trailing-{id} shapes (/orders/{id}).
# Real fintech APIs nest objects under a parent: /accounts/{accountId}/cards/{cardId},
# /users/{userId}/payees/{payeeId}. To test one we must fill a whole CHAIN of ids,
# and to know which chains an identity owns we walk the collection tree:
#   GET /accounts (→ accountIds) → GET /accounts/{accountId}/cards (→ cardIds)
# giving (accountId, cardId) TUPLES. The oracle then asks every other identity for
# another identity's full tuple. Read-only; same gates as the single-level scan.

class NestedResource(BaseModel):
    """A multi-path-param object endpoint and the collection chain to harvest it."""
    object_template: str                 # positional, e.g. "/accounts/{p0}/cards/{p1}"
    display_template: str                # original names, e.g. "/accounts/{accountId}/cards/{cardId}"
    params: List[str]                    # original param names, in path order
    collections: List[str]              # positional collection per level; collections[k] uses {p0..p(k-1)}
    collection_display: str = ""        # terminal collection, original names (mutation_bodies key)


def _fill_positional(template: str, values: Tuple[Any, ...]) -> str:
    out = template
    for i, v in enumerate(values):
        out = out.replace("{p" + str(i) + "}", str(v))
    return out


def classify_nested_resources(endpoints: List[Any]) -> List[NestedResource]:
    """Pick GET object endpoints with ≥2 path params whose terminal segment is a
    param and whose every parent collection exists as a GET endpoint."""
    get_paths = {e.path for e in endpoints if getattr(e, "method", "").upper() == "GET"}
    resources: List[NestedResource] = []
    seen = set()
    for e in endpoints:
        if getattr(e, "method", "").upper() != "GET":
            continue
        segs = (e.path or "").strip("/").split("/")
        if not segs or segs == [""]:
            continue
        param_idx = [i for i, s in enumerate(segs) if s.startswith("{") and s.endswith("}")]
        if len(param_idx) < 2:
            continue                     # single-param handled by classify_object_resources
        if not (segs[-1].startswith("{") and segs[-1].endswith("}")):
            continue                     # object endpoint: terminal segment is the id

        def positionalize(prefix_segs: List[str]) -> str:
            out, n = [], 0
            for s in prefix_segs:
                if s.startswith("{") and s.endswith("}"):
                    out.append("{p" + str(n) + "}"); n += 1
                else:
                    out.append(s)
            return "/" + "/".join(out)

        params = [segs[i].strip("{}") for i in param_idx]
        collections_orig = ["/" + "/".join(segs[:i]) for i in param_idx]
        collections_pos = [positionalize(segs[:i]) for i in param_idx]
        if not all(c in get_paths for c in collections_orig):
            continue                     # need every parent collection to harvest ids
        object_template = positionalize(segs)
        if object_template in seen:
            continue
        seen.add(object_template)
        resources.append(NestedResource(
            object_template=object_template,
            display_template="/" + "/".join(segs),
            params=params, collections=collections_pos,
            collection_display=collections_orig[-1],
        ))
    return resources


def nested_from_upload(content: str, kind: str) -> List[NestedResource]:
    """Parse an uploaded OpenAPI/Postman/HAR and classify nested object resources."""
    return classify_nested_resources(parse_uploaded_endpoints(content, kind))


async def harvest_nested_tuples(client: httpx.AsyncClient, base_url: str,
                                resource: NestedResource, identities: List[Identity],
                                max_ids: int = 5, max_tuples: int = 25) -> Dict[str, List[Tuple[Any, ...]]]:
    """For each identity, walk the collection chain and return the full id tuples it owns."""
    base = base_url.rstrip("/")
    owned: Dict[str, List[Tuple[Any, ...]]] = {}
    for idn in identities:
        partials: List[Tuple[Any, ...]] = [()]      # tuples built so far
        for level, coll_pos in enumerate(resource.collections):
            nxt: List[Tuple[Any, ...]] = []
            for prefix in partials:
                url = base + _fill_positional(coll_pos, prefix)
                try:
                    r = await client.get(url, headers=auth_headers(idn))
                    payload = r.json() if 200 <= r.status_code < 300 else None
                except Exception:
                    payload = None
                ids = _extract_ids(payload, resource.params[level], max_ids) if payload is not None else []
                for v in ids:
                    nxt.append(prefix + (v,))
                    if len(nxt) >= max_tuples:
                        break
                if len(nxt) >= max_tuples:
                    break
            partials = nxt
            if not partials:
                break
        # Keep only complete tuples (one value per param).
        owned[idn.label] = [t for t in partials if len(t) == len(resource.params)]
    return owned


async def run_nested_bola_oracle(
    base_url: str,
    resource: NestedResource,
    identities: List[Identity],
    owned_tuples: Dict[str, List[Tuple[Any, ...]]],
    *,
    timeout: float = 8.0,
    max_requests: int = 400,
) -> BolaResult:
    """Cross-identity oracle over full id tuples for a nested resource. Read-only."""
    findings: List[BolaFinding] = []
    checks_total = checks_passed = requests_made = 0
    base = base_url.rstrip("/")
    endpoint_label = f"GET {resource.display_template}"

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+security-scan)"}) as client:
        for owner in identities:
            for tup in owned_tuples.get(owner.label, []):
                if requests_made >= max_requests:
                    break
                url = base + _fill_positional(resource.object_template, tup)
                o_status, o_body = await _probe(client, "GET", url, auth_headers(owner))
                requests_made += 1
                if not (200 <= o_status < 300):
                    continue
                owner_fp = fingerprint(o_body)
                if owner_fp == "∅empty":
                    continue

                actors: List[Tuple[str, Dict[str, str]]] = [
                    (b.label, auth_headers(b)) for b in identities if b.label != owner.label
                ]
                actors.append(("unauthenticated", {}))
                masked_url = base + _fill_positional(resource.object_template,
                                                     tuple(_mask(v) for v in tup))
                for actor_label, actor_headers in actors:
                    if requests_made >= max_requests:
                        break
                    a_status, a_body = await _probe(client, "GET", url, actor_headers)
                    requests_made += 1
                    checks_total += 1
                    verdict, severity = _evaluate(owner_fp, a_status, a_body, actor_label)
                    if verdict == "protected":
                        checks_passed += 1
                        continue
                    if verdict == "confirmed_bola":
                        title = f"Nested BOLA: {actor_label} can read {owner.label}'s object"
                        desc = (f"{actor_label} retrieved a nested object owned by {owner.label} via "
                                f"{endpoint_label}. The API does not enforce object-level ownership "
                                f"across the full resource path.")
                        note = f"{actor_label} received the identical nested object {owner.label} owns."
                    elif verdict == "confirmed_unauth":
                        title = f"Nested broken auth: unauthenticated access to {owner.label}'s object"
                        desc = (f"An unauthenticated request retrieved a nested object owned by "
                                f"{owner.label} via {endpoint_label}.")
                        note = "Unauthenticated caller received the owner's nested object."
                    else:
                        title = f"Possible nested authorization gap at {endpoint_label}"
                        desc = (f"{actor_label} received a 2xx for {owner.label}'s nested path but the "
                                f"object differed — review whether access should be allowed.")
                        note = "2xx for another user's nested path, content differed."
                    findings.append(BolaFinding(
                        title=title, severity=severity, verdict=verdict,
                        owner_label=owner.label, actor_label=actor_label,
                        endpoint=endpoint_label, description=desc,
                        remediation=("Enforce object-level authorization on the full path: verify the "
                                     "caller owns the parent AND the child, not just that the ids exist."),
                        evidence=BolaEvidence(
                            request=f"GET {masked_url}", owner_status=o_status, actor_status=a_status,
                            object_match=(verdict in ("confirmed_bola", "confirmed_unauth")), note=note,
                        ),
                    ))

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return BolaResult(checks_total=checks_total, checks_passed=checks_passed,
                      findings=findings, summary=summary)


async def run_nested_idor(
    client: httpx.AsyncClient,
    base_url: str,
    resource: NestedResource,
    identities: List[Identity],
    owned_tuples: Dict[str, List[Tuple[Any, ...]]],
    *,
    span: int = 5,
    max_probes: int = 30,
) -> List[BolaFinding]:
    """Enumerate the TERMINAL id under each owned parent prefix. A 2xx for a
    non-owned terminal (distinct body) is an IDOR on the nested child. Read-only,
    numeric terminals only."""
    base = base_url.rstrip("/")
    endpoint_label = f"GET {resource.display_template}"

    tuple_owner: Dict[Tuple[Any, ...], str] = {}
    for idn in identities:
        for t in owned_tuples.get(idn.label, []):
            tuple_owner[t] = idn.label

    findings: List[BolaFinding] = []
    for owner in identities:
        own_tuples = owned_tuples.get(owner.label, [])
        if not own_tuples:
            continue
        # Fingerprint the owner's own nested objects so we never flag them.
        owner_fps = set()
        for t in own_tuples:
            st, body = await _probe(client, "GET", base + _fill_positional(resource.object_template, t),
                                    auth_headers(owner))
            if 200 <= st < 300:
                owner_fps.add(fingerprint(body))

        probes = 0
        for t in own_tuples:
            parent, term = t[:-1], t[-1]
            tnum = _numeric(term)
            if tnum is None:
                continue
            for cand in _candidate_ids([tnum], span, max_probes):
                if probes >= max_probes:
                    break
                full = parent + (cand,)
                if full in tuple_owner and tuple_owner[full] == owner.label:
                    continue  # the owner's own object
                st, body = await _probe(client, "GET",
                                        base + _fill_positional(resource.object_template, full),
                                        auth_headers(owner))
                probes += 1
                if not (200 <= st < 300):
                    continue
                fp = fingerprint(body)
                if fp == "∅empty" or fp in owner_fps:
                    continue
                victim = tuple_owner.get(full)
                masked = base + _fill_positional(resource.object_template,
                                                 parent + (_mask(cand),))
                if victim and victim != owner.label:
                    verdict, severity = "confirmed_idor", "high"
                    title = f"Nested IDOR: {owner.label} reached {victim}'s object by guessing the child id"
                    desc = (f"{owner.label} enumerated the terminal id {cand} (owned by {victim}) under "
                            f"its own parent via {endpoint_label} and received it.")
                    note = f"{owner.label} received {victim}'s nested object via a guessed child id."
                    owner_label = victim
                else:
                    verdict, severity = "potential_idor", "medium"
                    title = f"Nested IDOR: {owner.label} reached a child it does not own"
                    desc = (f"{owner.label} enumerated terminal id {cand} (not in its owned set) via "
                            f"{endpoint_label} and received a distinct object.")
                    note = f"{owner.label} received a non-owned nested object via a guessed child id."
                    owner_label = "another user"
                findings.append(BolaFinding(
                    title=title, severity=severity, verdict=verdict,
                    owner_label=owner_label, actor_label=owner.label,
                    endpoint=endpoint_label, description=desc,
                    remediation=("Enforce object-level authorization on nested children and prefer "
                                 "unguessable ids (UUIDs) over sequential integers."),
                    evidence=BolaEvidence(request=f"GET {masked}", owner_status=st, actor_status=st,
                                          object_match=False, note=note),
                ))
    return findings


async def _harvest_parent_prefixes(client: httpx.AsyncClient, base_url: str,
                                   resource: NestedResource, identity: Identity,
                                   max_each: int = 3, max_prefixes: int = 5) -> List[Tuple[Any, ...]]:
    """Walk the parent levels only (all but the terminal) to find parent id
    prefixes the identity owns — so a throwaway child can be created under one."""
    base = base_url.rstrip("/")
    partials: List[Tuple[Any, ...]] = [()]
    for level in range(len(resource.params) - 1):      # parent levels only
        nxt: List[Tuple[Any, ...]] = []
        for prefix in partials:
            url = base + _fill_positional(resource.collections[level], prefix)
            try:
                r = await client.get(url, headers=auth_headers(identity))
                payload = r.json() if 200 <= r.status_code < 300 else None
            except Exception:
                payload = None
            ids = _extract_ids(payload, resource.params[level], max_each) if payload is not None else []
            for v in ids:
                nxt.append(prefix + (v,))
                if len(nxt) >= max_prefixes:
                    break
            if len(nxt) >= max_prefixes:
                break
        partials = nxt
        if not partials:
            break
    return [p for p in partials if len(p) == len(resource.params) - 1]


async def run_nested_mutation_bola(
    client: httpx.AsyncClient,
    base_url: str,
    resource: NestedResource,
    identities: List[Identity],
    create_body: Any,
    *,
    max_attackers: int = 2,
) -> List[BolaFinding]:
    """
    Create-then-cross write BOLA for a nested resource. The first identity creates
    a throwaway child under ITS OWN parent (harvested), each other identity tries
    to modify/delete it at the full nested path; a 2xx is a nested write BOLA
    (critical). Only objects the scan creates are touched, and every one is cleaned
    up. DESTRUCTIVE — the caller enforces the gates (opt-in, non-prod, consent).
    """
    if not create_body:
        return []
    base = base_url.rstrip("/")
    creator = identities[0]
    attackers = [a for a in identities if a.label != creator.label][:max_attackers]

    parents = await _harvest_parent_prefixes(client, base_url, resource, creator)
    if not parents:
        return []                                       # no owned parent → cannot create safely
    parent = parents[0]
    coll_url = base + _fill_positional(resource.collections[-1], parent)
    endpoint_disp = resource.display_template
    findings: List[BolaFinding] = []

    for attacker in attackers:
        for method in _MUTATION_METHODS:
            created_id = None
            obj_url = None
            try:
                try:
                    cr = await client.post(coll_url, headers=auth_headers(creator), json=create_body)
                except httpx.RequestError:
                    continue
                if not (200 <= cr.status_code < 300):
                    continue
                created_id = _created_id((cr.text or "")[:8192], cr.headers)
                if created_id is None:
                    continue                            # cannot determine id → cannot clean up → skip
                full = parent + (created_id,)
                obj_url = base + _fill_positional(resource.object_template, full)

                kwargs: Dict[str, Any] = {"headers": auth_headers(attacker)}
                if method == "PUT":
                    kwargs["json"] = create_body
                try:
                    at = await client.request(method, obj_url, **kwargs)
                    a_status = at.status_code
                except httpx.RequestError:
                    a_status = 0

                if 200 <= a_status < 300:
                    verb = "deleted" if method == "DELETE" else "modified"
                    masked = base + _fill_positional(resource.object_template,
                                                     parent + (_mask(created_id),))
                    findings.append(BolaFinding(
                        title=f"Nested write BOLA: {attacker.label} {verb} {creator.label}'s child object",
                        severity="critical", verdict="confirmed_write_bola",
                        owner_label=creator.label, actor_label=attacker.label,
                        endpoint=f"{method} {endpoint_disp}",
                        description=(f"{attacker.label} performed {method} on a nested object created by "
                                     f"{creator.label} under {creator.label}'s own parent — the API does not "
                                     f"enforce object-level authorization for writes on nested children."),
                        remediation=("Enforce object-level authorization on write/delete for nested resources: "
                                     "verify the caller owns the parent AND the child, not just that the path exists."),
                        evidence=BolaEvidence(
                            request=f"{method} {masked}", owner_status=cr.status_code,
                            actor_status=a_status, object_match=True,
                            note=f"{attacker.label}'s {method} on {creator.label}'s nested object returned {a_status}."),
                    ))

                # Cleanup: delete the throwaway child as the creator, unless the
                # attacker's DELETE already removed it.
                if not (method == "DELETE" and 200 <= a_status < 300):
                    try:
                        await client.request("DELETE", obj_url, headers=auth_headers(creator))
                    except httpx.RequestError:
                        pass
            except Exception:
                if obj_url is not None:
                    try:
                        await client.request("DELETE", obj_url, headers=auth_headers(creator))
                    except Exception:
                        pass
    return findings


async def run_bola_scan(
    base_url: str,
    identities: List[Identity],
    *,
    resources: Optional[List[ObjectResource]] = None,
    nested_resources: Optional[List[NestedResource]] = None,
    timeout: float = 8.0,
    max_resources: int = 10,
    max_ids: int = 5,
    enumerate_ids: bool = True,
    allow_mutation: bool = False,
    mutation_bodies: Optional[Dict[str, Any]] = None,
) -> BolaResult:
    """
    Full pipeline: (discover →) classify → harvest owned ids → run the oracle per
    resource → aggregate. Handles both single-level (/x/{id}) and nested
    (/x/{a}/y/{b}) object resources. Pass `resources` / `nested_resources` to skip
    discovery (manual / upload fallback).
    """
    if resources is None and nested_resources is None:
        raw = await _discover_raw_endpoints(base_url, timeout=max(timeout, 15.0))
        resources = classify_object_resources(raw)
        nested_resources = classify_nested_resources(raw)
    resources = resources or []
    nested_resources = nested_resources or []
    discovered = len(resources) + len(nested_resources)
    resources = resources[:max_resources]
    nested_resources = nested_resources[:max_resources]

    all_findings: List[BolaFinding] = []
    total = passed = 0
    tested: List[str] = []

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+security-scan)"}) as client:
        for res in resources:
            owned = await harvest_owned_ids(client, base_url, res, identities, max_ids)
            mut_body = (mutation_bodies or {}).get(res.collection_path) if allow_mutation else None
            has_owned = any(owned.get(i.label) for i in identities)
            if not has_owned and not mut_body:
                continue  # nothing testable for this resource
            tested.append(f"{res.endpoint.method.upper()} {res.endpoint.path_template}")
            if has_owned:
                r = await run_bola_oracle(base_url, [res.endpoint], identities, owned, timeout=timeout)
                all_findings.extend(r.findings)
                total += r.checks_total
                passed += r.checks_passed
                if enumerate_ids:
                    all_findings.extend(
                        await run_idor_enumeration(client, base_url, res.endpoint, identities, owned)
                    )
            if mut_body:
                all_findings.extend(
                    await run_mutation_bola(client, base_url, res, identities, mut_body)
                )

        # Nested resources: read tuple cross-access + terminal-id IDOR, plus
        # create-then-cross write BOLA when a create body is supplied (destructive).
        for nres in nested_resources:
            owned_t = await harvest_nested_tuples(client, base_url, nres, identities, max_ids)
            nmut_body = (mutation_bodies or {}).get(nres.collection_display) if allow_mutation else None
            has_owned = any(owned_t.get(i.label) for i in identities)
            if not has_owned and not nmut_body:
                continue
            tested.append(f"GET {nres.display_template}")
            if has_owned:
                r = await run_nested_bola_oracle(base_url, nres, identities, owned_t, timeout=timeout)
                all_findings.extend(r.findings)
                total += r.checks_total
                passed += r.checks_passed
                if enumerate_ids:
                    all_findings.extend(
                        await run_nested_idor(client, base_url, nres, identities, owned_t)
                    )
            if nmut_body:
                all_findings.extend(
                    await run_nested_mutation_bola(client, base_url, nres, identities, nmut_body)
                )

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for f in all_findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return BolaResult(checks_total=total, checks_passed=passed, findings=all_findings,
                      summary=summary, tested_endpoints=tested, discovered=discovered)
