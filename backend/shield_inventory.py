"""
Flasqo Shield — Improper Inventory Management (OWASP API9:2023)
────────────────────────────────────────────────────────────────────────────
API9 is not an attack on one endpoint; it is the risk of the organisation having
LOST TRACK of what it exposes. Old API versions that were never retired, "temporary"
internal or beta routes that quietly went to production, endpoints that exist but
appear in no spec — each is a live attack surface nobody is watching or patching.

This module measures inventory drift deterministically, read-only:

  1. API VERSION INVENTORY — given a path template with a {v} placeholder and the
     version the caller considers current, probe a set of version tokens:
       • a version the caller lists as known but is not current, still reachable
             → deprecated_version_exposed (medium) — retire it.
       • a version the caller did NOT list, reachable
             → undocumented_version (high) — a version nobody is tracking is live.
     The current version must itself be reachable (else the template is wrong →
     inconclusive). A control probe with a nonsense version guards against servers
     that answer every path: if the control is "present", nothing is claimed.

  2. ENDPOINT INVENTORY (documentation drift) — given the set of paths the caller
     documents and a set of candidate paths to probe, any candidate that is
     reachable but absent from the documented set is a shadow/zombie endpoint
             → undocumented_endpoint (medium).
     A control probe with a random path guards against catch-all servers.

"Reachable / present" = the route resolves: any status other than 404 (and other
than a transport failure). 401/403/405 still prove the route EXISTS, which is the
inventory signal, so they count as present.

SAFETY: read-only (GET/HEAD) — safe in any environment, no mutation, no bursts.
Evidence is data-minimized: the probed request, its status, the control status
and a short note — never response bodies.
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

from shield_bola import Identity, auth_headers

_REQUEST_TIMEOUT = 10.0
_MAX_VERSION_INVENTORIES = 5
_MAX_ENDPOINT_INVENTORIES = 5
_MAX_VERSIONS = 12
_MAX_CANDIDATES = 40
_READONLY = ("GET", "HEAD")

_DEFAULT_VERSIONS = ["v1", "v2", "v3", "v4"]
_CONTROL_VERSION = "v0x9zq7"                 # a version token that should 404
_CONTROL_PATH = "/flasqo-inventory-probe-x9zq7"

# Inventory-sprawl candidate paths (distinct from the API8 debug/secrets set).
_DEFAULT_CANDIDATES = [
    "/internal", "/internal/api", "/beta", "/legacy", "/old", "/deprecated",
    "/test", "/staging", "/admin/api", "/private", "/v0",
]


# ── Inputs ─────────────────────────────────────────────────────────────────────

class VersionInventory(BaseModel):
    name: str = ""
    path_template: str                       # contains "{v}", e.g. "/{v}/users"
    current: str                             # the one version that should be live, e.g. "v3"
    known: List[str] = []                    # versions the caller documents/knows about
    probe: List[str] = []                    # extra version tokens to try (merged with defaults)


class EndpointInventory(BaseModel):
    name: str = ""
    documented: List[str] = []               # paths the caller's spec documents
    candidates: List[str] = []               # paths to probe (merged with a small default set)


# ── Output ─────────────────────────────────────────────────────────────────────

class InventoryEvidence(BaseModel):
    request: str
    status: int
    control_status: int = 0
    note: str = ""


class InventoryFinding(BaseModel):
    owasp: str = "API9:2023 Improper Inventory Management"
    category: str = "inventory"
    check: str                               # version | endpoint
    title: str
    severity: str                            # high | medium | low | info
    verdict: str                             # deprecated_version_exposed | undocumented_version
                                             # | undocumented_endpoint | inconclusive
    endpoint: str
    description: str
    remediation: str
    evidence: InventoryEvidence


class InventoryResult(BaseModel):
    checks_total: int
    checks_passed: int
    findings: List[InventoryFinding]
    summary: Dict[str, int]
    probes_tested: List[str] = []
    environment: str = "staging"


_REMEDIATION_VERSION = (
    "Maintain an authoritative inventory of every API version and host. Retire and "
    "turn OFF deprecated versions instead of leaving them running, and make sure no "
    "version is reachable that is not in your documented, patched inventory."
)
_REMEDIATION_ENDPOINT = (
    "Keep an up-to-date spec that matches exactly what is deployed. Remove or gate "
    "endpoints that are not meant to be public (internal, beta, legacy, test), and "
    "reconcile the live surface against the spec in CI so shadow endpoints cannot drift in."
)


# ── Helpers ──────────────────────────────────────────────────────────────────────

def _norm_path(p: str) -> str:
    p = "/" + (p or "").strip().lstrip("/")
    if len(p) > 1 and p.endswith("/"):
        p = p.rstrip("/")
    return p


def _fill_version(template: str, v: str) -> str:
    if "{v}" in template:
        return _norm_path(template.replace("{v}", v))
    # No placeholder → treat the version as a path prefix.
    return _norm_path("/" + v + _norm_path(template))


def _present(status: int) -> bool:
    """The route resolves (exists) — anything but a transport failure or a 404."""
    return status != 0 and status != 404


async def _probe(client: httpx.AsyncClient, url: str, headers: Dict[str, str]) -> int:
    try:
        resp = await client.get(url, headers=dict(headers))
        return resp.status_code
    except httpx.RequestError:
        return 0


# ── Engine ──────────────────────────────────────────────────────────────────────

async def run_version_inventory(client: httpx.AsyncClient, base_url: str,
                                 vi: VersionInventory, headers: Dict[str, str]
                                 ) -> Tuple[List[InventoryFinding], bool]:
    """Probe version tokens for one template. Returns (findings, assessed)."""
    current = (vi.current or "").strip()
    label = vi.name or vi.path_template
    base = base_url.rstrip("/")
    if not current or "{v}" not in vi.path_template and not vi.path_template:
        return [], False

    # The current version must itself be reachable, else the template is wrong.
    cur_status = await _probe(client, base + _fill_version(vi.path_template, current), headers)
    if not _present(cur_status):
        return [InventoryFinding(
            check="version", title=f"Could not confirm the current API version for {label}",
            severity="info", verdict="inconclusive",
            endpoint=_fill_version(vi.path_template, current),
            description=(f"The current version '{current}' returned {cur_status} for this template, "
                        "so version inventory could not be assessed. Check the path template and version token."),
            remediation=_REMEDIATION_VERSION,
            evidence=InventoryEvidence(request=f"GET {_fill_version(vi.path_template, current)}",
                                       status=cur_status, note="current version not reachable"),
        )], False

    # Control: a nonsense version must 404, else the server answers everything.
    ctrl_status = await _probe(client, base + _fill_version(vi.path_template, _CONTROL_VERSION), headers)
    if _present(ctrl_status):
        return [InventoryFinding(
            check="version", title=f"Version inventory inconclusive for {label}",
            severity="info", verdict="inconclusive",
            endpoint=_fill_version(vi.path_template, "{v}"),
            description=("A nonsense version token was also reachable, so this server does not 404 on "
                        "unknown versions and real versions cannot be told apart. Not assessed."),
            remediation=_REMEDIATION_VERSION,
            evidence=InventoryEvidence(request=f"GET {_fill_version(vi.path_template, _CONTROL_VERSION)}",
                                       status=ctrl_status, control_status=ctrl_status,
                                       note="server does not 404 on unknown versions"),
        )], False

    known = {k.strip() for k in vi.known if k.strip()}
    tokens: List[str] = []
    for t in (vi.probe or []) + _DEFAULT_VERSIONS + list(known) + [current]:
        t = (t or "").strip()
        if t and t != current and t not in tokens:
            tokens.append(t)
    tokens = tokens[:_MAX_VERSIONS]

    findings: List[InventoryFinding] = []
    for t in tokens:
        url = _fill_version(vi.path_template, t)
        status = await _probe(client, base + url, headers)
        if not _present(status):
            continue
        # A version the caller explicitly lists as known (but not current) → deprecated.
        # A version not in a non-empty known set → undocumented (nobody is tracking it).
        if known and t not in known:
            verdict, severity, note = ("undocumented_version", "high",
                                       "a version not in the documented inventory is live")
            desc = (f"Version '{t}' is reachable at {url} but is not in the documented version "
                    f"inventory. An untracked version is unmonitored and likely unpatched.")
        else:
            verdict, severity, note = ("deprecated_version_exposed", "medium",
                                       "an older version is still reachable")
            desc = (f"Version '{t}' is still reachable at {url} while '{current}' is current. "
                    "Deprecated versions should be turned off, not merely superseded.")
        findings.append(InventoryFinding(
            check="version", title=f"API version '{t}' still exposed: {url}",
            severity=severity, verdict=verdict, endpoint=url,
            description=desc, remediation=_REMEDIATION_VERSION,
            evidence=InventoryEvidence(request=f"GET {url}", status=status,
                                       control_status=ctrl_status, note=note),
        ))
    return findings, True


async def run_endpoint_inventory(client: httpx.AsyncClient, base_url: str,
                                 ei: EndpointInventory, headers: Dict[str, str]
                                 ) -> Tuple[List[InventoryFinding], bool]:
    """Probe candidate paths and flag reachable ones absent from the documented set."""
    label = ei.name or "endpoint inventory"
    base = base_url.rstrip("/")
    documented = {_norm_path(p) for p in (ei.documented or []) if (p or "").strip()}

    candidates: List[str] = []
    for c in (ei.candidates or []) + _DEFAULT_CANDIDATES:
        c = _norm_path(c)
        if c and c not in candidates:
            candidates.append(c)
    candidates = candidates[:_MAX_CANDIDATES]
    if not candidates:
        return [], False

    # Control: a random path must 404, else the server answers everything.
    ctrl_status = await _probe(client, base + _CONTROL_PATH, headers)
    if _present(ctrl_status):
        return [InventoryFinding(
            check="endpoint", title=f"Endpoint inventory inconclusive for {label}",
            severity="info", verdict="inconclusive", endpoint=_CONTROL_PATH,
            description=("A random non-existent path was also reachable, so this server does not 404 on "
                        "unknown paths and shadow endpoints cannot be told apart. Not assessed."),
            remediation=_REMEDIATION_ENDPOINT,
            evidence=InventoryEvidence(request=f"GET {_CONTROL_PATH}", status=ctrl_status,
                                       control_status=ctrl_status, note="server does not 404 on unknown paths"),
        )], False

    findings: List[InventoryFinding] = []
    for path in candidates:
        if path in documented:
            continue
        status = await _probe(client, base + path, headers)
        if not _present(status):
            continue
        findings.append(InventoryFinding(
            check="endpoint", title=f"Undocumented endpoint reachable: {path}",
            severity="medium", verdict="undocumented_endpoint", endpoint=path,
            description=(f"The endpoint {path} is reachable (HTTP {status}) but is not in the documented "
                        "API surface. Shadow endpoints are unmonitored and a common foothold."),
            remediation=_REMEDIATION_ENDPOINT,
            evidence=InventoryEvidence(request=f"GET {path}", status=status,
                                       control_status=ctrl_status,
                                       note="reachable but not in the documented set"),
        ))
    return findings, True


async def run_inventory_scan(base_url: str, identity: Optional[Identity],
                             version_inventories: List[VersionInventory],
                             endpoint_inventories: List[EndpointInventory], *,
                             environment: str = "staging") -> InventoryResult:
    vis = version_inventories[:_MAX_VERSION_INVENTORIES]
    eis = endpoint_inventories[:_MAX_ENDPOINT_INVENTORIES]
    headers = auth_headers(identity) if identity else {}
    findings: List[InventoryFinding] = []
    tested: List[str] = []
    passed = 0

    async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT, follow_redirects=False,
                                 headers={"User-Agent": "Flasqo-Shield/1.0 (+inventory-scan)"}) as client:
        for vi in vis:
            label = vi.name or f"versions {vi.path_template}"
            fs, assessed = await run_version_inventory(client, base_url, vi, headers)
            findings.extend(fs)
            if assessed:
                tested.append(label)
                if not any(f.severity != "info" for f in fs):
                    passed += 1
        for ei in eis:
            label = ei.name or "endpoint inventory"
            fs, assessed = await run_endpoint_inventory(client, base_url, ei, headers)
            findings.extend(fs)
            if assessed:
                tested.append(label)
                if not any(f.severity != "info" for f in fs):
                    passed += 1

    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for f in findings:
        summary[f.severity] = summary.get(f.severity, 0) + 1
    return InventoryResult(checks_total=len(tested), checks_passed=passed, findings=findings,
                           summary=summary, probes_tested=tested, environment=environment)
