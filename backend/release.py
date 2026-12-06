"""
Release overview — "can I ship this API?"
────────────────────────────────────────────────────────────────────────────
Reads what the user has already run (Test History, Production Gate sessions, CI
pipeline runs) and turns it into one answer per API: which areas were tested,
which passed, how fresh the results are, and a verdict with its reasons.

Nothing here runs a test or contacts the target. It is a read-only view over
existing rows, scoped to the logged-in user.

Routes (prefixed /release, JWT auth):
  GET /release/overview[?host=api.example.com]
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend import (  # noqa: E402  (bound before this module is imported)
    ProdGateSessionDB, TestRunSessionDB, UserDB, get_db, verify_token,
)

LOOKBACK_DAYS = 90
STALE_AFTER_DAYS = 7
MAX_RUNS = 1000

# The areas of the product, in the order they are shown, and the history
# modules that count towards each. Chaos is left out on purpose: it simulates
# failures in the browser and says nothing about the API itself.
AREAS = [
    {"key": "scan",    "label": "Scan",        "route": "/auto-discovery", "modules": ["auto-discovery", "smoke"],
     "what": "Endpoints discovered and answering"},
    {"key": "test",    "label": "API Testing", "route": "/functional",     "modules": ["functional", "fuzz", "graphql", "scheduled"],
     "what": "Functional, security and fuzz tests"},
    {"key": "flows",   "label": "Flows",       "route": "/flow-builder",   "modules": ["flow-builder", "integration"],
     "what": "Multi-step scenarios"},
    {"key": "changes", "label": "Changes",     "route": "/regression",     "modules": ["regression", "contract"],
     "what": "Baselines and contracts"},
    {"key": "load",    "label": "Load",        "route": "/performance",    "modules": ["performance"],
     "what": "Behaviour under pressure"},
    {"key": "shield",  "label": "Shield",      "route": "/shield",         "modules": ["shield"],
     "what": "OWASP API Top 10 security scans"},
]
MODULE_LABELS = {
    "auto-discovery": "Discover", "smoke": "Health checks", "functional": "REST tests", "fuzz": "Fuzz tests",
    "graphql": "GraphQL tests", "flow-builder": "Canvas flow", "integration": "Multi-service scenario",
    "regression": "Baseline comparison", "contract": "Contract verification", "performance": "Performance run",
    "shield": "Shield scan", "scheduled": "Saved suite",
}


def host_of(url: Optional[str]) -> str:
    """Lower-case host[:port] of a URL, or '' when the value is not a URL."""
    value = (url or "").strip()
    if not value:
        return ""
    if "://" not in value:
        value = "https://" + value
    try:
        parsed = urlparse(value)
    except ValueError:
        return ""
    host = (parsed.hostname or "").lower()
    if not host or "." not in host and host != "localhost":
        return ""
    return f"{host}:{parsed.port}" if parsed.port else host


def _iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.isoformat() + "Z" if dt else None


def _area_state(area: Dict[str, Any], runs: List[TestRunSessionDB], now: datetime) -> Dict[str, Any]:
    """Latest result of each kind of run in the area, and the area's status.

    "Kind" is the module, and for Shield the individual scan type: a passing
    configuration scan must not hide a failing BOLA scan.
    """
    latest: Dict[str, TestRunSessionDB] = {}
    for r in runs:                                   # runs are newest first
        if r.module not in area["modules"]:
            continue
        kind = r.module
        if r.module == "shield" and isinstance(r.result_json, dict):
            kind = "shield:" + str(r.result_json.get("scan_type") or "scan")
        elif r.module == "scheduled" and isinstance(r.result_json, dict):
            kind = "scheduled:" + str(r.result_json.get("suite_name") or "suite")   # one line per suite
        latest.setdefault(kind, r)
    out = {"key": area["key"], "label": area["label"], "route": area["route"], "what": area["what"],
           "status": "none", "stale": False, "last_run": None, "checks": []}
    if not latest:
        return out
    for kind, r in latest.items():
        label = MODULE_LABELS.get(r.module, r.module)
        if kind.startswith("shield:"):
            label = "Shield: " + kind.split(":", 1)[1]
        elif kind.startswith("scheduled:"):
            label = "Suite: " + kind.split(":", 1)[1]
        out["checks"].append({
            "label": label, "status": "pass" if r.overall_status == "PASS" else "fail",
            "passed": r.passed, "failed": r.failed, "total": r.total_tests,
            "executed_at": _iso(r.executed_at),
        })
    newest = max(r.executed_at for r in latest.values())
    out["last_run"] = _iso(newest)
    out["stale"] = (now - newest) > timedelta(days=STALE_AFTER_DAYS)
    out["status"] = "fail" if any(c["status"] == "fail" for c in out["checks"]) else "pass"
    out["checks"].sort(key=lambda c: (c["status"] != "fail", c["label"]))
    return out


def _verdict(areas: List[Dict[str, Any]], gate: Optional[Dict[str, Any]],
             ci: Dict[str, Any]) -> Dict[str, Any]:
    """One level and the reasons for it. The rules, in order:

    blocked    Shield has open findings, or the Production Gate said DO NOT DEPLOY
    attention  any other area is failing, the gate said NEEDS ATTENTION, the last
               pipeline run failed, results are older than a week, or API Testing
               has never been run
    ready      everything that was tested is passing and fresh
    untested   nothing has been run against this API
    """
    by_key = {a["key"]: a for a in areas}
    covered = [a for a in areas if a["status"] != "none"]
    if not covered and not gate:
        return {"level": "untested", "title": "Nothing has been run against this API yet",
                "reasons": ["Start with Scan to find its endpoints, then run API Testing."]}
    blocking: List[str] = []
    warnings: List[str] = []
    if by_key["shield"]["status"] == "fail":
        failing = [c["label"] for c in by_key["shield"]["checks"] if c["status"] == "fail"]
        blocking.append(f"Shield has open security findings ({', '.join(failing)}).")
    if gate and gate["decision"] == "DO NOT DEPLOY":
        blocking.append(f"The last Production Gate run said DO NOT DEPLOY (score {gate['score']}/100).")
    for a in areas:
        if a["key"] != "shield" and a["status"] == "fail":
            failing = [c["label"] for c in a["checks"] if c["status"] == "fail"]
            warnings.append(f"{a['label']} has failing runs ({', '.join(failing)}).")
    if gate and gate["decision"] == "NEEDS ATTENTION":
        warnings.append(f"The last Production Gate run said NEEDS ATTENTION (score {gate['score']}/100).")
    if ci.get("last_run") and ci["last_run"]["status"] in ("failed", "error"):
        warnings.append(f"The last pipeline run of \"{ci['last_run']['suite_name']}\" {ci['last_run']['status']}.")
    stale = [a["label"] for a in covered if a["stale"]]
    if stale:
        warnings.append(f"Results older than {STALE_AFTER_DAYS} days: {', '.join(stale)}.")
    if by_key["test"]["status"] == "none":
        warnings.append("API Testing has not been run for this API.")
    missing = [a["label"] for a in areas if a["status"] == "none"]
    notes = [f"Not covered yet: {', '.join(missing)}."] if missing else []
    if blocking:
        return {"level": "blocked", "title": "Do not ship yet", "reasons": blocking + warnings + notes}
    if warnings:
        return {"level": "attention", "title": "Needs attention before shipping", "reasons": warnings + notes}
    return {"level": "ready", "title": "Ready on everything that was tested",
            "reasons": [f"{len(covered)} of {len(areas)} areas tested, all passing and less than "
                        f"{STALE_AFTER_DAYS} days old."] + notes}


def _ci_state(db: Session, user_id: str, host: str) -> Dict[str, Any]:
    out: Dict[str, Any] = {"suites": 0, "last_run": None}
    try:
        suites = db.execute(text("SELECT suite_id, suite_name, api_url FROM test_suites WHERE created_by = :u"),
                            {"u": user_id}).fetchall()
        mine = {s[0]: s[1] for s in suites if host_of(s[2]) == host}
        out["suites"] = len(mine)
        if mine:
            rows = db.execute(text(
                "SELECT suite_id, status, branch, passed, failed, created_at FROM ci_runs "
                "WHERE user_id = :u ORDER BY created_at DESC LIMIT 200"), {"u": user_id}).fetchall()
            for r in rows:
                if r[0] in mine:
                    created = r[5]
                    out["last_run"] = {
                        "suite_name": mine[r[0]], "status": r[1], "branch": r[2],
                        "passed": r[3], "failed": r[4],
                        "created_at": (created.isoformat() + "Z") if isinstance(created, datetime) else
                                      (str(created) if created else None),
                    }
                    break
    except Exception:
        db.rollback()          # the CI tables are optional; the overview works without them
    return out


release_router = APIRouter()


@release_router.get("/overview")
def release_overview(host: Optional[str] = None, username: str = Depends(verify_token),
                     db: Session = Depends(get_db)):
    user = db.query(UserDB).filter(UserDB.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    now = datetime.utcnow()
    since = now - timedelta(days=LOOKBACK_DAYS)
    runs = (db.query(TestRunSessionDB)
            .filter(TestRunSessionDB.user_id == user.user_id, TestRunSessionDB.executed_at >= since)
            .order_by(TestRunSessionDB.executed_at.desc()).limit(MAX_RUNS).all())
    gates = (db.query(ProdGateSessionDB)
             .filter(ProdGateSessionDB.user_id == user.user_id, ProdGateSessionDB.executed_at >= since)
             .order_by(ProdGateSessionDB.executed_at.desc()).limit(200).all())

    # Every API the user has run something against, most recent first.
    targets: Dict[str, Dict[str, Any]] = {}
    for when, url in sorted([(r.executed_at, r.api_url) for r in runs] +
                            [(g.executed_at, g.base_url) for g in gates], key=lambda x: x[0], reverse=True):
        h = host_of(url)
        if not h:
            continue
        t = targets.setdefault(h, {"host": h, "last_activity": _iso(when), "runs": 0})
        t["runs"] += 1
    target_list = list(targets.values())

    selected = host_of(host) if host else (target_list[0]["host"] if target_list else "")
    if not selected:
        return {"targets": target_list, "selected": None, "areas": [], "gate": None,
                "ci": {"suites": 0, "last_run": None}, "covered": 0, "of": len(AREAS),
                "verdict": {"level": "untested", "title": "Nothing has been run yet",
                            "reasons": ["Run a scan or a test and it will show up here."]},
                "stale_after_days": STALE_AFTER_DAYS}

    host_runs = [r for r in runs if host_of(r.api_url) == selected]
    areas = [_area_state(a, host_runs, now) for a in AREAS]
    gate_row = next((g for g in gates if host_of(g.base_url) == selected), None)
    gate = None
    if gate_row:
        gate = {"score": gate_row.score, "decision": gate_row.gate_decision,
                "executed_at": _iso(gate_row.executed_at),
                "stale": (now - gate_row.executed_at) > timedelta(days=STALE_AFTER_DAYS)}
    ci = _ci_state(db, user.user_id, selected)
    return {
        "targets": target_list, "selected": selected, "areas": areas, "gate": gate, "ci": ci,
        "covered": sum(1 for a in areas if a["status"] != "none"), "of": len(AREAS),
        "verdict": _verdict(areas, gate, ci), "stale_after_days": STALE_AFTER_DAYS,
    }
