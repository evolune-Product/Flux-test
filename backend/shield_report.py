# -*- coding: utf-8 -*-
"""
Flasqo Shield — consolidated security report (share link + exports)
====================================================================

Turns the per-scan results of Shield's OWASP API Top 10 checks into ONE
assessment report that can be read by someone who was not at the keyboard:
an executive summary, an OWASP coverage matrix, business-level pain points,
every finding with its proof and fix, and a prioritised remediation roadmap.

How it fits together
--------------------
1. Recording. `ScanRecordingRoute` is the route class of the Shield router.
   When a scan endpoint answers 200 it stores the (already data-minimised)
   result as a *scan run* and adds its `run_id` to the response. Nothing about
   the scan endpoints themselves changes.

2. Building. `POST /shield/reports {run_ids}` builds the report from runs the
   caller owns. Because the report is built from what the server recorded, a
   client can never forge findings for a host it did not scan. The built
   document is stored frozen: a report is a point-in-time record.

3. Sharing. The owner can create a share link (unguessable token, expiry,
   revocable). `GET /shield/reports/shared/{token}` is public and read-only.

4. Exporting. PDF (ReportLab), CSV (findings) and JSON, for the owner and for
   holders of a valid share link.

Reports inherit Shield's evidence rule: statuses, flags, masked ids and notes
only — never response bodies, PII or credentials.
"""

import csv
import io
import json
import secrets
import time
from collections import deque
from datetime import datetime, timedelta
from threading import Lock
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse
from xml.sax.saxutils import escape as _xml_escape

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from fastapi.routing import APIRoute
from pydantic import BaseModel, Field
from sqlalchemy import Column, DateTime, String
from sqlalchemy.orm import Session

# Shared infrastructure — imported, never redeclared (resolves because backend.py
# imports the Shield modules near the bottom, after these names are bound).
from backend import (  # noqa: E402
    Base, engine, get_db, verify_token, JSONB, SECRET_KEY, ALGORITHM,
    FLASQO_LOCAL, LOCAL_USERNAME, SessionLocal,
)

# ── Limits ─────────────────────────────────────────────────────────────────────
_MAX_RUNS_PER_USER = 300          # oldest scan runs are pruned beyond this
_MAX_REPORTS_PER_USER = 100
_MAX_RUNS_PER_REPORT = 40
_SHARE_DAYS_ALLOWED = (7, 30, 90)
_SHARE_DAYS_DEFAULT = 30
_PUBLIC_RATE_WINDOW = 60
_PUBLIC_RATE_MAX = 60

# ── Catalogue ──────────────────────────────────────────────────────────────────
# scan endpoint (path after the router prefix) -> (scan_type, OWASP id, label)
SCAN_ENDPOINTS: Dict[str, tuple] = {
    "/scan":                 ("misconfig",       "API8",  "Security misconfiguration"),
    "/scan/bola":            ("bola",            "API1",  "Object-level authorization (BOLA / IDOR)"),
    "/scan/auth":            ("auth",            "API2",  "Broken authentication"),
    "/scan/mass-assignment": ("mass_assignment", "API3",  "Mass assignment"),
    "/scan/resource":        ("resource",        "API4",  "Resource consumption"),
    "/scan/bfla":            ("bfla",            "API5",  "Function-level authorization (BFLA)"),
    "/scan/race":            ("race",            "API6",  "Money flow: race / double-spend"),
    "/scan/amount":          ("amount",          "API6",  "Money flow: amount tampering"),
    "/scan/idempotency":     ("idempotency",     "API6",  "Money flow: idempotency replay"),
    "/scan/ssrf":            ("ssrf",            "API7",  "Server-side request forgery"),
    "/scan/inventory":       ("inventory",       "API9",  "Inventory management"),
    "/scan/consume":         ("consume",         "API10", "Unsafe third-party consumption"),
}
_SCAN_BY_TYPE = {v[0]: {"owasp_id": v[1], "label": v[2]} for v in SCAN_ENDPOINTS.values()}

# OWASP API Security Top 10 (2023): name, representative CWE, and what a
# failure means to the business — the "pain point" wording of the report.
OWASP: List[Dict[str, str]] = [
    {"id": "API1", "name": "Broken Object Level Authorization", "cwe": "CWE-639",
     "impact": "One customer can read or change another customer's records by changing an id. "
               "This is the most common cause of large-scale API data breaches."},
    {"id": "API2", "name": "Broken Authentication", "cwe": "CWE-287",
     "impact": "Requests are accepted without a valid identity, or with a forged token. "
               "An attacker can act as any user without knowing their credentials."},
    {"id": "API3", "name": "Broken Object Property Level Authorization", "cwe": "CWE-915",
     "impact": "Callers can set fields they must not control, such as role, balance or "
               "verification status, and so grant themselves privileges or value."},
    {"id": "API4", "name": "Unrestricted Resource Consumption", "cwe": "CWE-770",
     "impact": "The API can be driven to exhaust capacity or run up infrastructure and "
               "third-party costs; it also leaves credential-stuffing and scraping unthrottled."},
    {"id": "API5", "name": "Broken Function Level Authorization", "cwe": "CWE-285",
     "impact": "Ordinary or anonymous users can call administrative functions, which can "
               "expose or alter data across the whole customer base."},
    {"id": "API6", "name": "Unrestricted Access to Sensitive Business Flows", "cwe": "CWE-841",
     "impact": "Money-moving operations can be raced, replayed or given manipulated amounts, "
               "leading to direct financial loss and reconciliation failures."},
    {"id": "API7", "name": "Server Side Request Forgery", "cwe": "CWE-918",
     "impact": "The server can be made to send requests to internal systems or cloud "
               "metadata services, a common path to credential theft and lateral movement."},
    {"id": "API8", "name": "Security Misconfiguration", "cwe": "CWE-16",
     "impact": "Missing hardening (transport, headers, CORS, exposed debug paths, version "
               "banners) lowers the cost of every other attack and discloses internals."},
    {"id": "API9", "name": "Improper Inventory Management", "cwe": "CWE-1059",
     "impact": "Old or undocumented API versions and endpoints stay reachable without the "
               "controls and patches of the current version."},
    {"id": "API10", "name": "Unsafe Consumption of APIs", "cwe": "CWE-20",
     "impact": "Data and redirects from third-party services are trusted without validation, "
               "so a compromised or malicious upstream can attack this API and its users."},
]
_OWASP_BY_ID = {o["id"]: o for o in OWASP}

_SEVERITIES = ["critical", "high", "medium", "low", "info"]
_SEV_RANK = {s: i for i, s in enumerate(_SEVERITIES)}
# Exposure points per finding; the security score is 100 minus the capped sum.
_SEV_WEIGHT = {"critical": 40, "high": 15, "medium": 5, "low": 1, "info": 0}
_LEVELS = {  # worst severity present -> (risk level, grade)
    "critical": ("Critical", "F"), "high": ("High", "D"), "medium": ("Medium", "C"),
    "low": ("Low", "B"), None: ("No issues found", "A"),
}
# Evidence keys never copied into a report.
_EVIDENCE_DROP = {"probe_token"}

METHODOLOGY = [
    "Tests are run by Flasqo Shield against the live API, using the accounts and scope "
    "supplied by the tester. Every finding is backed by the request that proves it; "
    "nothing is inferred from version numbers or signatures alone.",
    "Authorization checks (API1, API3, API5) use two or more real identities and compare "
    "what each one can reach. Money-flow checks (API6) send concurrent, replayed and "
    "manipulated requests. SSRF and third-party checks (API7, API10) use out-of-band "
    "callbacks bound to a one-time token, so a hit is definitive.",
    "Before any check that authenticates to or attacks the API, ownership of the target is "
    "verified through a token published on the target host or in its DNS. Checks that burst "
    "traffic, mutate data or make the target call out are refused against production.",
    "Evidence is data-minimised: status codes, match flags, masked identifiers and notes. "
    "Response bodies, personal data and credentials are never stored in this report.",
    "Security score = 100 minus exposure points (critical 40, high 15, medium 5, low 1 per "
    "finding, capped at 100). The risk level is the highest severity found. Both describe "
    "only the categories marked as tested.",
]
LIMITATIONS = [
    "This is a point-in-time assessment of the endpoints and scope that were tested. "
    "Endpoints, roles or flows outside that scope are not covered.",
    "A category marked 'Not tested' was not assessed; it is not a pass.",
    "Automated testing complements, and does not replace, a manual penetration test or a "
    "formal VAPT audit where one is required by a regulator or customer.",
]


# ── Models ─────────────────────────────────────────────────────────────────────

class ShieldScanRunDB(Base):
    """One recorded scan result (data-minimised, exactly what the scan returned)."""
    __tablename__ = "shield_scan_runs"

    run_id      = Column(String, primary_key=True)
    username    = Column(String, nullable=False, index=True)
    host        = Column(String, nullable=False, index=True)
    target      = Column(String, nullable=False)
    scan_type   = Column(String, nullable=False)
    environment = Column(String, nullable=True)
    result      = Column(JSONB, nullable=False)
    created_at  = Column(DateTime, default=datetime.utcnow)


class ShieldReportDB(Base):
    """A built report, frozen at creation. `document` is what readers see."""
    __tablename__ = "shield_reports"

    report_id        = Column(String, primary_key=True)
    username         = Column(String, nullable=False, index=True)
    host             = Column(String, nullable=False)
    title            = Column(String, nullable=False)
    document         = Column(JSONB, nullable=False)
    share_token      = Column(String, nullable=True, unique=True, index=True)
    share_expires_at = Column(DateTime, nullable=True)   # None with a token = no expiry
    created_at       = Column(DateTime, default=datetime.utcnow)


# backend.py's own create_all already ran before this import; this creates the
# report tables too. Safe to call twice — only missing tables are created.
Base.metadata.create_all(bind=engine)


# ── Recording (route class of the Shield router) ───────────────────────────────

def _iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.replace(microsecond=0).isoformat() + "Z" if dt else None


def _host_of(target: str) -> str:
    raw = (target or "").strip()
    parsed = urlparse(raw if "://" in raw else "https://" + raw)
    return (parsed.hostname or "").lower()


def _request_username(request: Request) -> Optional[str]:
    """Who made this (already authenticated) request."""
    if FLASQO_LOCAL:
        return LOCAL_USERNAME
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        return None
    try:
        return jwt.decode(auth[7:], SECRET_KEY, algorithms=[ALGORITHM]).get("sub")
    except jwt.PyJWTError:
        return None


def record_scan_run(username: str, scan_type: str, target: str,
                    environment: Optional[str], result: Dict[str, Any]) -> Optional[str]:
    """Store one scan result and return its run id (None if it cannot be attributed)."""
    host = _host_of(target)
    if not username or not host:
        return None
    db = SessionLocal()
    try:
        run_id = "run_" + secrets.token_urlsafe(12)
        db.add(ShieldScanRunDB(
            run_id=run_id, username=username, host=host, target=target.strip()[:500],
            scan_type=scan_type, environment=(environment or None), result=result,
            created_at=datetime.utcnow(),
        ))
        db.commit()
        # Keep the table bounded per user.
        stale = (db.query(ShieldScanRunDB.run_id)
                 .filter(ShieldScanRunDB.username == username)
                 .order_by(ShieldScanRunDB.created_at.desc())
                 .offset(_MAX_RUNS_PER_USER).all())
        if stale:
            db.query(ShieldScanRunDB).filter(
                ShieldScanRunDB.run_id.in_([r[0] for r in stale])
            ).delete(synchronize_session=False)
            db.commit()
        _record_in_history(db, username, scan_type, target, result, run_id)
        return run_id
    finally:
        db.close()


def _record_in_history(db, username: str, scan_type: str, target: str,
                       result: Dict[str, Any], run_id: str) -> None:
    """Add the scan to the user's Test History, next to every other module's runs.

    Counts only: the number of checks and how many produced a finding. The
    findings themselves stay in the Shield report. Never fails the scan.
    """
    try:
        from backend import TestRunSessionDB, UserDB          # bound by the time a scan runs
        user = db.query(UserDB).filter(UserDB.username == username).first()
        if not user:
            return
        findings = result.get("findings") if isinstance(result, dict) else None
        failed = len(findings) if isinstance(findings, list) else 0
        checks = result.get("checks_total") if isinstance(result, dict) else None
        total = max(int(checks), failed) if isinstance(checks, (int, float)) else failed
        db.add(TestRunSessionDB(
            session_id=secrets.token_urlsafe(16), user_id=user.user_id, module="shield",
            api_url=target.strip()[:500], total_tests=total, passed=total - failed, failed=failed,
            overall_status="FAIL" if failed else "PASS",
            result_json={"scan_type": scan_type, "shield_run_id": run_id,
                         "results": [{"test": f"Shield scan: {scan_type}",
                                      "status": "FAIL" if failed else "PASS",
                                      "details": f"{failed} finding(s). Open Shield to build the full report."}]},
            executed_at=datetime.utcnow(),
        ))
        db.commit()
    except Exception:
        db.rollback()


class ScanRecordingRoute(APIRoute):
    """Records the result of every successful Shield scan and returns its run id.

    Used as `APIRouter(route_class=ScanRecordingRoute)`. Routes that are not scan
    endpoints pass through untouched, and a recording failure never fails a scan.
    """

    def get_route_handler(self):
        original = super().get_route_handler()
        tail = self.path[self.path.rfind("/scan"):] if "/scan" in self.path else ""
        scan = SCAN_ENDPOINTS.get(tail)
        if not scan or "POST" not in (self.methods or set()):
            return original

        async def handler(request: Request):
            response = await original(request)
            if response.status_code != 200:
                return response
            try:
                result = json.loads(response.body)
                sent = await request.json()        # body is cached by Starlette
                run_id = record_scan_run(
                    _request_username(request), scan[0], str(sent.get("target") or ""),
                    sent.get("environment") or result.get("environment"), result,
                )
                if run_id:
                    result["run_id"] = run_id
                    return JSONResponse(result)
            except Exception as exc:               # never break a scan over bookkeeping
                print(f"[shield-report] could not record scan run: {type(exc).__name__}")
            return response

        return handler


# ── Report builder (pure) ──────────────────────────────────────────────────────

def _sev(value: Any) -> str:
    s = str(value or "info").lower()
    return s if s in _SEV_RANK else "info"


def _clean_evidence(evidence: Any) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    if not isinstance(evidence, dict):
        return out
    for key, value in evidence.items():
        if key in _EVIDENCE_DROP or value is None or value == "":
            continue
        if isinstance(value, (bool, int, float)):
            out[key] = value
        elif isinstance(value, str):
            out[key] = value[:400]
        elif isinstance(value, dict):
            out[key] = ", ".join(f"{k}: {v}" for k, v in list(value.items())[:12])[:400]
    return out


def build_report(runs: List[Dict[str, Any]], *, report_id: str, title: str,
                 host: str, generated_by: str, generated_at: datetime) -> Dict[str, Any]:
    """Build the report document from scan runs (dicts with scan_type, result,
    environment, created_at, run_id). When a scan type appears more than once,
    only its most recent run is used."""
    latest: Dict[str, Dict[str, Any]] = {}
    for run in sorted(runs, key=lambda r: r["created_at"]):
        latest[run["scan_type"]] = run
    used = sorted(latest.values(), key=lambda r: (int(_SCAN_BY_TYPE[r["scan_type"]]["owasp_id"][3:]), r["scan_type"]))

    findings: List[Dict[str, Any]] = []
    scans: List[Dict[str, Any]] = []
    for run in used:
        meta = _SCAN_BY_TYPE[run["scan_type"]]
        result = run["result"] or {}
        raw_findings = result.get("findings") or []
        scans.append({
            "run_id": run["run_id"], "scan_type": run["scan_type"], "label": meta["label"],
            "owasp_id": meta["owasp_id"], "environment": run.get("environment") or "",
            "ran_at": _iso(run["created_at"]),
            "checks_total": int(result.get("checks_total") or 0),
            "checks_passed": int(result.get("checks_passed") or 0),
            "findings": len(raw_findings),
        })
        for f in raw_findings:
            if not isinstance(f, dict):
                continue
            evidence = _clean_evidence(f.get("evidence"))
            findings.append({
                "owasp_id": meta["owasp_id"],
                "owasp": _OWASP_BY_ID[meta["owasp_id"]]["name"],
                "cwe": _OWASP_BY_ID[meta["owasp_id"]]["cwe"],
                "scan_type": run["scan_type"], "scan_label": meta["label"],
                "title": str(f.get("title") or "Untitled finding")[:300],
                "severity": _sev(f.get("severity")),
                "verdict": str(f.get("verdict") or "")[:80],
                "endpoint": str(f.get("endpoint") or evidence.get("request") or "")[:400],
                "description": str(f.get("description") or "")[:2000],
                "impact": _OWASP_BY_ID[meta["owasp_id"]]["impact"],
                "remediation": str(f.get("remediation") or "")[:2000],
                "evidence": evidence,
                # The same evidence, labelled for display.
                "proof": [{"label": evidence_label(k), "value": _evidence_value(v)}
                          for k, v in evidence.items()],
                "detected_at": _iso(run["created_at"]),
            })

    findings.sort(key=lambda f: (_SEV_RANK[f["severity"]], int(f["owasp_id"][3:]), f["title"]))
    for i, f in enumerate(findings, 1):
        f["ref"] = f"SH-{i:03d}"

    totals = {s: sum(1 for f in findings if f["severity"] == s) for s in _SEVERITIES}
    actionable = [f for f in findings if f["severity"] != "info"]
    worst = min((f["severity"] for f in actionable), key=lambda s: _SEV_RANK[s], default=None)
    exposure = min(100, sum(_SEV_WEIGHT[f["severity"]] for f in findings))
    level, grade = _LEVELS[worst]

    coverage = []
    for cat in OWASP:
        cat_scans = [s for s in scans if s["owasp_id"] == cat["id"]]
        cat_findings = [f for f in actionable if f["owasp_id"] == cat["id"]]
        cat_worst = min((f["severity"] for f in cat_findings), key=lambda s: _SEV_RANK[s], default=None)
        coverage.append({
            "id": cat["id"], "name": cat["name"], "cwe": cat["cwe"],
            "tested": bool(cat_scans),
            "status": "not_tested" if not cat_scans else ("fail" if cat_findings else "pass"),
            "findings": len(cat_findings), "worst": cat_worst,
            "checks_total": sum(s["checks_total"] for s in cat_scans),
            "checks_passed": sum(s["checks_passed"] for s in cat_scans),
            "scans": [s["label"] for s in cat_scans],
        })

    pain_points = []
    for cov in coverage:
        if cov["status"] != "fail":
            continue
        cat_findings = [f for f in actionable if f["owasp_id"] == cov["id"]]
        endpoints: List[str] = []
        for f in cat_findings:
            if f["endpoint"] and f["endpoint"] not in endpoints:
                endpoints.append(f["endpoint"])
        pain_points.append({
            "owasp_id": cov["id"], "name": cov["name"], "worst": cov["worst"],
            "count": len(cat_findings), "impact": _OWASP_BY_ID[cov["id"]]["impact"],
            "endpoints": endpoints[:5], "more_endpoints": max(0, len(endpoints) - 5),
            "refs": [f["ref"] for f in cat_findings],
        })
    pain_points.sort(key=lambda p: (_SEV_RANK[p["worst"]], -p["count"]))

    roadmap = []
    for label, sevs, when in (
        ("Fix immediately", ("critical", "high"), "Before the next release; treat as a production risk."),
        ("Fix in the next release", ("medium",), "Plan into the current development cycle."),
        ("Schedule", ("low",), "Hardening work; batch with routine maintenance."),
    ):
        items: List[Dict[str, Any]] = []
        for f in actionable:
            if f["severity"] not in sevs:
                continue
            match = next((i for i in items if i["owasp_id"] == f["owasp_id"] and i["action"] == f["remediation"]), None)
            if match:
                match["refs"].append(f["ref"])
            else:
                items.append({"owasp_id": f["owasp_id"], "action": f["remediation"],
                              "severity": f["severity"], "refs": [f["ref"]]})
        if items:
            roadmap.append({"priority": label, "when": when, "items": items})

    tested = [c for c in coverage if c["tested"]]
    return {
        "version": 1,
        "report_id": report_id,
        "title": title,
        "host": host,
        "generated_at": _iso(generated_at),
        "generated_by": generated_by,
        "environments": sorted({s["environment"] for s in scans if s["environment"]}),
        "risk": {"level": level, "grade": grade, "score": 100 - exposure, "worst": worst},
        "totals": {
            **totals, "findings": len(findings), "actionable": len(actionable),
            "checks_total": sum(s["checks_total"] for s in scans),
            "checks_passed": sum(s["checks_passed"] for s in scans),
            "categories_tested": len(tested),
            "categories_failed": sum(1 for c in tested if c["status"] == "fail"),
        },
        "coverage": coverage,
        "pain_points": pain_points,
        "findings": findings,
        "roadmap": roadmap,
        "scans": scans,
        "methodology": METHODOLOGY,
        "limitations": LIMITATIONS,
    }


# ── Exports ────────────────────────────────────────────────────────────────────

_EVIDENCE_LABELS = {
    "request": "Request", "response_status": "Response status", "detail": "Detail",
    "owner_status": "Owner status", "actor_status": "Other identity status",
    "object_match": "Same object returned", "note": "Note", "concurrency": "Concurrent requests",
    "success_count": "Succeeded", "expected_max_successes": "Should succeed at most",
    "status_breakdown": "Status breakdown", "sent_value": "Value sent",
    "baseline_status": "Baseline status", "variant_status": "Variant status",
    "variant": "Variant", "field": "Field", "create_status": "Create status",
    "detection": "Detected by", "admin_status": "Admin status", "actor_label": "Identity",
    "inject_location": "Injected at", "external_status": "Status (external URL)",
    "callback_source": "Callback received from", "callback_latency_ms": "Callback latency (ms)",
    "internal_status": "Status (internal URL)", "status": "Status",
    "control_status": "Control status", "target_status": "Target status",
    "redirect_followed": "Redirect followed", "reflected": "Upstream data reflected",
}


def evidence_label(key: str) -> str:
    return _EVIDENCE_LABELS.get(key) or key.replace("_", " ").capitalize()


def _evidence_value(value: Any) -> str:
    return ("Yes" if value else "No") if isinstance(value, bool) else str(value)


def report_csv(doc: Dict[str, Any]) -> bytes:
    """Findings as CSV (UTF-8 with BOM so Excel opens it correctly)."""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Ref", "Severity", "OWASP", "Category", "CWE", "Title", "Endpoint",
                "Verdict", "Description", "Business impact", "Remediation", "Evidence",
                "Scan", "Detected at"])
    for f in doc.get("findings", []):
        evidence = "; ".join(f"{evidence_label(k)}: {_evidence_value(v)}" for k, v in f["evidence"].items())
        row = [f["ref"], f["severity"], f["owasp_id"], f["owasp"], f["cwe"], f["title"],
               f["endpoint"], f["verdict"], f["description"], f["impact"], f["remediation"],
               evidence, f["scan_label"], f["detected_at"]]
        # Neutralise spreadsheet formula injection from target-controlled text.
        w.writerow([("'" + c) if isinstance(c, str) and c[:1] in "=+-@" else c for c in row])
    return ("﻿" + buf.getvalue()).encode("utf-8")


_PDF_REPLACE = {"→": "->", "←": "<-", "∅": "(none)", "≥": ">=",
                "≤": "<=", "≠": "!=", "✓": "yes", "✗": "no", " ": " "}


def _p(text: Any) -> str:
    """Text safe for a ReportLab Paragraph with the built-in (cp1252) fonts."""
    s = str(text if text is not None else "")
    for src, dst in _PDF_REPLACE.items():
        s = s.replace(src, dst)
    return _xml_escape(s.encode("cp1252", "replace").decode("cp1252"))


def report_pdf(doc: Dict[str, Any]) -> bytes:
    """Render the report as a PDF."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import (
        KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
    )

    ink, muted, line = colors.HexColor("#0f172a"), colors.HexColor("#64748b"), colors.HexColor("#e2e8f0")
    accent, soft = colors.HexColor("#2563eb"), colors.HexColor("#f8fafc")
    sev_color = {"critical": "#b91c1c", "high": "#c2410c", "medium": "#a16207",
                 "low": "#1d4ed8", "info": "#475569", None: "#15803d"}

    base = getSampleStyleSheet()["Normal"]
    def style(name, **kw):
        return ParagraphStyle(name, parent=base, fontName=kw.pop("fontName", "Helvetica"),
                              textColor=kw.pop("textColor", ink), **kw)
    s_title = style("t", fontName="Helvetica-Bold", fontSize=22, leading=27, spaceAfter=4)
    s_eyebrow = style("e", fontName="Helvetica-Bold", fontSize=8, leading=11, textColor=accent)
    s_h1 = style("h1", fontName="Helvetica-Bold", fontSize=14, leading=18, spaceBefore=14, spaceAfter=7)
    s_h2 = style("h2", fontName="Helvetica-Bold", fontSize=10.5, leading=14, spaceAfter=2)
    s_body = style("b", fontSize=9, leading=13.5)
    s_small = style("s", fontSize=8, leading=11.5, textColor=muted)
    s_cell = style("c", fontSize=8.5, leading=12)
    s_cell_b = style("cb", fontName="Helvetica-Bold", fontSize=8.5, leading=12)
    s_head = style("th", fontName="Helvetica-Bold", fontSize=7.5, leading=10, textColor=muted)
    s_mono = style("m", fontName="Courier", fontSize=7.5, leading=10.5, wordWrap="CJK")

    def sev_tag(sev):
        return f'<font color="{sev_color[sev]}"><b>{_p((sev or "none").upper())}</b></font>'

    def table(rows, widths, header=True, extra=()):
        t = Table(rows, colWidths=widths, repeatRows=1 if header else 0)
        cmds = [("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LINEBELOW", (0, 0), (-1, -1), 0.4, line),
                ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]
        if header:
            cmds.append(("BACKGROUND", (0, 0), (-1, 0), soft))
        t.setStyle(TableStyle(cmds + list(extra)))
        return t

    risk, totals = doc["risk"], doc["totals"]
    width = A4[0] - 36 * mm
    story: List[Any] = []

    # Cover block
    story += [
        Paragraph("FLASQO SHIELD  |  API SECURITY ASSESSMENT", s_eyebrow), Spacer(1, 5),
        Paragraph(_p(doc["title"]), s_title),
        Paragraph(_p(f"Target: {doc['host']}   |   Generated: {doc['generated_at']}   |   "
                     f"Report {doc['report_id']}"), s_small),
        Spacer(1, 12),
    ]
    env = ", ".join(doc.get("environments") or []) or "not specified"
    summary_rows = [[
        [Paragraph("RISK LEVEL", s_head),
         Paragraph(f'<font size="15" color="{sev_color[risk["worst"]]}"><b>{_p(risk["level"])}</b></font>', s_body)],
        [Paragraph("SECURITY SCORE", s_head),
         Paragraph(f'<font size="15"><b>{risk["score"]}</b></font> / 100   grade {_p(risk["grade"])}', s_body)],
        [Paragraph("CATEGORIES TESTED", s_head),
         Paragraph(f'<font size="15"><b>{totals["categories_tested"]}</b></font> of 10', s_body)],
        [Paragraph("CHECKS PASSED", s_head),
         Paragraph(f'<font size="15"><b>{totals["checks_passed"]}</b></font> of {totals["checks_total"]}', s_body)],
    ]]
    story.append(table(summary_rows, [width / 4] * 4, header=False,
                       extra=[("BOX", (0, 0), (-1, -1), 0.6, line), ("BACKGROUND", (0, 0), (-1, -1), soft),
                              ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 9)]))
    story.append(Spacer(1, 8))
    counts = "   ".join(f'{sev_tag(s)} {totals[s]}' for s in _SEVERITIES)
    story.append(Paragraph(f"Findings by severity:   {counts}", s_body))
    story.append(Paragraph(_p(f"Environment tested: {env}."), s_small))

    # Executive summary
    story.append(Paragraph("Executive summary", s_h1))
    if totals["actionable"]:
        lead = (f"Testing of {doc['host']} covered {totals['categories_tested']} of the 10 OWASP API "
                f"Security Top 10 categories and found {totals['actionable']} issue(s) across "
                f"{totals['categories_failed']} of them. The highest severity is {risk['worst']}.")
    else:
        lead = (f"Testing of {doc['host']} covered {totals['categories_tested']} of the 10 OWASP API "
                f"Security Top 10 categories and found no issues in the tested scope.")
    story.append(Paragraph(_p(lead), s_body))
    if totals["categories_tested"] < 10:
        story.append(Spacer(1, 3))
        story.append(Paragraph(_p(f"{10 - totals['categories_tested']} categories were not tested. "
                                  "The risk level and score describe the tested categories only."), s_small))

    if doc["pain_points"]:
        story.append(Paragraph("Key security pain points", s_h1))
        for pp in doc["pain_points"]:
            block = [
                Paragraph(f'{sev_tag(pp["worst"])}   {_p(pp["owasp_id"])}  {_p(pp["name"])}   '
                          f'<font color="#64748b">{pp["count"]} finding(s)</font>', s_h2),
                Paragraph(_p(pp["impact"]), s_body),
            ]
            if pp["endpoints"]:
                more = f" (+{pp['more_endpoints']} more)" if pp["more_endpoints"] else ""
                block.append(Paragraph(_p("Affected: " + ";  ".join(pp["endpoints"]) + more), s_small))
            block.append(Spacer(1, 8))
            story.append(KeepTogether(block))

    # Coverage matrix
    story.append(Paragraph("OWASP API Security Top 10 coverage", s_h1))
    status_text = {"pass": '<font color="#15803d"><b>PASS</b></font>',
                   "fail": '<font color="#b91c1c"><b>ISSUES FOUND</b></font>',
                   "not_tested": '<font color="#64748b">Not tested</font>'}
    rows = [[Paragraph(h, s_head) for h in ("ID", "CATEGORY", "RESULT", "FINDINGS", "HIGHEST", "CHECKS PASSED")]]
    for c in doc["coverage"]:
        rows.append([
            Paragraph(_p(c["id"]), s_cell_b),
            Paragraph(f'{_p(c["name"])}<br/><font size="7" color="#64748b">{_p(c["cwe"])}</font>', s_cell),
            Paragraph(status_text[c["status"]], s_cell),
            Paragraph(str(c["findings"]) if c["tested"] else "-", s_cell),
            Paragraph(sev_tag(c["worst"]) if c["worst"] else "-", s_cell),
            Paragraph(f'{c["checks_passed"]} / {c["checks_total"]}' if c["tested"] else "-", s_cell),
        ])
    story.append(table(rows, [width * x for x in (0.08, 0.40, 0.17, 0.10, 0.12, 0.13)]))

    # Roadmap
    if doc["roadmap"]:
        story.append(Paragraph("Remediation roadmap", s_h1))
        for bucket in doc["roadmap"]:
            story.append(Paragraph(_p(bucket["priority"]), s_h2))
            story.append(Paragraph(_p(bucket["when"]), s_small))
            story.append(Spacer(1, 3))
            rows = [[Paragraph(h, s_head) for h in ("OWASP", "ACTION", "FINDINGS")]]
            for item in bucket["items"]:
                rows.append([Paragraph(_p(item["owasp_id"]), s_cell_b),
                             Paragraph(_p(item["action"]), s_cell),
                             Paragraph(_p(", ".join(item["refs"])), s_cell)])
            story.append(table(rows, [width * x for x in (0.10, 0.68, 0.22)]))
            story.append(Spacer(1, 8))

    # Findings
    story.append(PageBreak())
    story.append(Paragraph("Detailed findings", s_h1))
    if not doc["findings"]:
        story.append(Paragraph("No findings were recorded in the tested scope.", s_body))
    for f in doc["findings"]:
        head = [
            Paragraph(f'{_p(f["ref"])}   {sev_tag(f["severity"])}   '
                      f'<font color="#64748b">{_p(f["owasp_id"])} {_p(f["owasp"])}  |  {_p(f["cwe"])}</font>', s_small),
            Paragraph(_p(f["title"]), s_h2),
        ]
        if f["endpoint"]:
            head.append(Paragraph(_p(f["endpoint"]), s_mono))
        head.append(Spacer(1, 3))
        rows = []
        for label, text in (("What was found", f["description"]), ("Business impact", f["impact"]),
                            ("How to fix", f["remediation"])):
            if text:
                rows.append([Paragraph(label, s_cell_b), Paragraph(_p(text), s_cell)])
        if f["evidence"]:
            proof = "<br/>".join(f'<b>{_p(evidence_label(k))}:</b> {_p(_evidence_value(v))}'
                                 for k, v in f["evidence"].items())
            rows.append([Paragraph("Proof", s_cell_b), Paragraph(proof, s_cell)])
        body = table(rows, [width * 0.20, width * 0.80], header=False) if rows else Spacer(1, 1)
        story.append(KeepTogether(head + [body, Spacer(1, 12)]))

    # Scope and method
    story.append(Paragraph("Scope of testing", s_h1))
    rows = [[Paragraph(h, s_head) for h in ("SCAN", "OWASP", "ENVIRONMENT", "RUN AT (UTC)", "CHECKS", "FINDINGS")]]
    for sc in doc["scans"]:
        rows.append([Paragraph(_p(sc["label"]), s_cell), Paragraph(_p(sc["owasp_id"]), s_cell),
                     Paragraph(_p(sc["environment"] or "-"), s_cell), Paragraph(_p(sc["ran_at"]), s_cell),
                     Paragraph(f'{sc["checks_passed"]} / {sc["checks_total"]}', s_cell),
                     Paragraph(str(sc["findings"]), s_cell)])
    story.append(table(rows, [width * x for x in (0.34, 0.09, 0.15, 0.20, 0.11, 0.11)]))
    story.append(Paragraph("Methodology", s_h1))
    for para in doc["methodology"]:
        story += [Paragraph(_p(para), s_body), Spacer(1, 4)]
    story.append(Paragraph("Limitations", s_h1))
    for para in doc["limitations"]:
        story += [Paragraph(_p(para), s_body), Spacer(1, 4)]

    def footer(canvas, pdf):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(muted)
        canvas.drawString(18 * mm, 10 * mm, f"Flasqo Shield  |  {doc['host']}  |  Confidential")
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {pdf.page}")
        canvas.restoreState()

    out = io.BytesIO()
    SimpleDocTemplate(
        out, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm,
        bottomMargin=18 * mm, title=str(doc["title"]), author="Flasqo Shield",
    ).build(story, onFirstPage=footer, onLaterPages=footer)
    return out.getvalue()


def _export(doc: Dict[str, Any], fmt: str) -> Response:
    name = "flasqo-shield-" + "".join(ch if ch.isalnum() or ch in ".-" else "-" for ch in doc["host"])
    if fmt == "pdf":
        body, media, ext = report_pdf(doc), "application/pdf", "pdf"
    elif fmt == "csv":
        body, media, ext = report_csv(doc), "text/csv; charset=utf-8", "csv"
    elif fmt == "json":
        body, media, ext = json.dumps(doc, indent=2).encode("utf-8"), "application/json", "json"
    else:
        raise HTTPException(status_code=400, detail="Unknown export format. Use pdf, csv or json.")
    return Response(content=body, media_type=media,
                    headers={"Content-Disposition": f'attachment; filename="{name}.{ext}"'})


# ── API ────────────────────────────────────────────────────────────────────────

report_router = APIRouter()

_public_hits: Dict[str, deque] = {}
_public_lock = Lock()


async def _public_rate_limit(request: Request):
    """Per-IP sliding window for the unauthenticated share endpoints."""
    ip = request.client.host if request.client else "unknown"
    now = time.time()
    with _public_lock:
        dq = _public_hits.setdefault(ip, deque())
        while dq and now - dq[0] > _PUBLIC_RATE_WINDOW:
            dq.popleft()
        if len(dq) >= _PUBLIC_RATE_MAX:
            raise HTTPException(status_code=429, detail="Too many requests; please wait a moment.")
        dq.append(now)


class CreateReportRequest(BaseModel):
    run_ids: List[str] = Field(..., min_length=1, max_length=_MAX_RUNS_PER_REPORT)
    title: Optional[str] = Field(None, max_length=160)


class ShareRequest(BaseModel):
    # Days until the link stops working; None = no expiry.
    expires_days: Optional[int] = _SHARE_DAYS_DEFAULT


def _share_state(row: ShieldReportDB) -> Dict[str, Any]:
    active = bool(row.share_token) and (row.share_expires_at is None or row.share_expires_at > datetime.utcnow())
    return {"shared": active, "share_token": row.share_token if active else None,
            "share_expires_at": _iso(row.share_expires_at) if active else None}


def _owned(db: Session, report_id: str, username: str) -> ShieldReportDB:
    row = db.query(ShieldReportDB).filter(
        ShieldReportDB.report_id == report_id, ShieldReportDB.username == username).first()
    if not row:
        raise HTTPException(status_code=404, detail="Report not found.")
    return row


def _shared(db: Session, token: str) -> ShieldReportDB:
    row = db.query(ShieldReportDB).filter(ShieldReportDB.share_token == token).first() if token else None
    if not row or (row.share_expires_at is not None and row.share_expires_at <= datetime.utcnow()):
        # Same answer for unknown, revoked and expired links.
        raise HTTPException(status_code=404, detail="This report link is not valid or has expired.")
    return row


def _public_document(doc: Dict[str, Any]) -> Dict[str, Any]:
    """The document as an outside reader gets it: no account name, no run ids."""
    out = {k: v for k, v in doc.items() if k != "generated_by"}
    out["scans"] = [{k: v for k, v in s.items() if k != "run_id"} for s in doc.get("scans", [])]
    return out


@report_router.post("")
def create_report(payload: CreateReportRequest, username: str = Depends(verify_token),
                  db: Session = Depends(get_db)):
    """Build a consolidated report from scan runs the caller owns (one host)."""
    run_ids = list(dict.fromkeys(payload.run_ids))
    rows = db.query(ShieldScanRunDB).filter(
        ShieldScanRunDB.username == username, ShieldScanRunDB.run_id.in_(run_ids)).all()
    if len(rows) != len(run_ids):
        raise HTTPException(status_code=404, detail="Some of these scan results are no longer available. Run the scans again.")
    hosts = {r.host for r in rows}
    if len(hosts) != 1:
        raise HTTPException(status_code=400, detail="A report covers one target. These scans were run against different hosts.")
    host = hosts.pop()
    now = datetime.utcnow()
    report_id = "rep_" + secrets.token_urlsafe(9)
    title = (payload.title or "").strip() or f"API security assessment: {host}"
    document = build_report(
        [{"run_id": r.run_id, "scan_type": r.scan_type, "result": r.result,
          "environment": r.environment, "created_at": r.created_at} for r in rows
         if r.scan_type in _SCAN_BY_TYPE],
        report_id=report_id, title=title, host=host, generated_by=username, generated_at=now,
    )
    db.add(ShieldReportDB(report_id=report_id, username=username, host=host, title=title,
                          document=document, created_at=now))
    db.commit()
    stale = (db.query(ShieldReportDB).filter(ShieldReportDB.username == username)
             .order_by(ShieldReportDB.created_at.desc()).offset(_MAX_REPORTS_PER_USER).all())
    for old in stale:
        db.delete(old)
    if stale:
        db.commit()
    return {"report": document, "shared": False, "share_token": None, "share_expires_at": None}


@report_router.get("")
def list_reports(username: str = Depends(verify_token), db: Session = Depends(get_db)):
    rows = (db.query(ShieldReportDB).filter(ShieldReportDB.username == username)
            .order_by(ShieldReportDB.created_at.desc()).limit(_MAX_REPORTS_PER_USER).all())
    return {"reports": [{
        "report_id": r.report_id, "title": r.title, "host": r.host, "created_at": _iso(r.created_at),
        "risk": (r.document or {}).get("risk"), "totals": (r.document or {}).get("totals"),
        **_share_state(r),
    } for r in rows]}


# Public (share link) routes are declared before "/{report_id}" so "shared" is
# never read as a report id.
@report_router.get("/shared/{token}")
def shared_report(token: str, _rl: None = Depends(_public_rate_limit), db: Session = Depends(get_db)):
    """Public, read-only view of a shared report."""
    row = _shared(db, token)
    return {"report": _public_document(row.document), "share_expires_at": _iso(row.share_expires_at)}


@report_router.get("/shared/{token}/export")
def shared_report_export(token: str, format: str = "pdf", _rl: None = Depends(_public_rate_limit),
                         db: Session = Depends(get_db)):
    return _export(_public_document(_shared(db, token).document), format.lower())


@report_router.get("/{report_id}")
def get_report(report_id: str, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    row = _owned(db, report_id, username)
    return {"report": row.document, **_share_state(row)}


@report_router.get("/{report_id}/export")
def export_report(report_id: str, format: str = "pdf", username: str = Depends(verify_token),
                  db: Session = Depends(get_db)):
    return _export(_owned(db, report_id, username).document, format.lower())


@report_router.post("/{report_id}/share")
def share_report(report_id: str, payload: ShareRequest, username: str = Depends(verify_token),
                 db: Session = Depends(get_db)):
    """Create (or replace) the report's share link. Replacing invalidates the old link."""
    if payload.expires_days is not None and payload.expires_days not in _SHARE_DAYS_ALLOWED:
        raise HTTPException(status_code=400, detail="Expiry must be 7, 30 or 90 days, or none.")
    row = _owned(db, report_id, username)
    row.share_token = secrets.token_urlsafe(24)
    row.share_expires_at = (datetime.utcnow() + timedelta(days=payload.expires_days)
                            if payload.expires_days else None)
    db.commit()
    return _share_state(row)


@report_router.delete("/{report_id}/share")
def unshare_report(report_id: str, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    """Revoke the share link; anyone holding it gets 'not valid' from now on."""
    row = _owned(db, report_id, username)
    row.share_token = None
    row.share_expires_at = None
    db.commit()
    return _share_state(row)


@report_router.delete("/{report_id}")
def delete_report(report_id: str, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    db.delete(_owned(db, report_id, username))
    db.commit()
    return {"deleted": True}
