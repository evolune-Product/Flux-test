"""
Tickets — turn a failing run into a GitHub issue or a Jira issue.
────────────────────────────────────────────────────────────────────────────
A ticket is always created from a run in the user's own Test History, on an
explicit request, in a tracker the user connected. The text is built here, on
the server, from that run: counts, the names of the failing checks and a short
reason each. Response bodies and credentials are never put in a ticket.

GitHub uses the token of the existing "connect GitHub" flow. Jira uses a site
URL, an account email and an API token; the token is encrypted at rest
(target_auth) and never returned. The Jira site must be a public address, and
redirects are not followed.

One ticket per run and tracker: asking again returns the existing one.

Routes (prefixed /tickets, JWT auth):
  GET    /settings            what is connected (no secrets)
  PUT    /settings/github     {repo: "owner/name"}
  PUT    /settings/jira       {site_url, email, api_token, project_key, issue_type}
  DELETE /settings/jira
  GET    /preview?session_id= the title and text a ticket would have
  POST   ""                   {session_id, provider: github|jira, title?}
  GET    ""                   tickets already created
"""

# No `from __future__ import annotations` here: the rate-limit decorator wraps
# the handlers, and FastAPI can then no longer resolve string annotations.
import os
import re
import secrets as _secrets
from datetime import datetime
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import Column, DateTime, String, Text
from sqlalchemy.orm import Session

from backend import (  # noqa: E402  (bound before this module is imported)
    Base, JSONB, TestRunSessionDB, UserDB, engine, get_db, limiter, verify_token,
)
import target_auth

GITHUB_API = os.getenv("FLASQO_GITHUB_API", "https://api.github.com").rstrip("/")
MAX_ITEMS = 30
_REPO_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}$")
_PROJECT_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,19}$")

MODULE_LABELS = {
    "functional": "API Testing (REST)", "fuzz": "API Testing (fuzz)", "graphql": "API Testing (GraphQL)",
    "smoke": "Scan (health checks)", "auto-discovery": "Scan (discover)", "flow-builder": "Flows (canvas)",
    "integration": "Flows (multi-service)", "regression": "Changes (baseline)", "contract": "Changes (contract)",
    "performance": "Load", "chaos": "Load (resilience, simulated)", "shield": "Shield",
    "production-gate": "Production Gate", "scheduled": "Saved suite", "ci": "CI run", "vibe-testing": "Vibe testing",
}


class TicketSettingsDB(Base):
    __tablename__ = "ticket_settings"

    user_id     = Column(String, primary_key=True)            # ref: users.user_id
    github_repo = Column(String, nullable=True)               # "owner/name"
    jira        = Column(JSONB, nullable=True)                # {site_url, email, project_key, issue_type, _sealed}
    updated_at  = Column(DateTime, default=datetime.utcnow)


class TicketDB(Base):
    __tablename__ = "tickets"

    ticket_id  = Column(String, primary_key=True)
    user_id    = Column(String, nullable=False, index=True)   # ref: users.user_id
    session_id = Column(String, nullable=False, index=True)   # ref: test_run_sessions.session_id
    provider   = Column(String, nullable=False)               # github | jira
    key        = Column(String, nullable=False)               # "#12" or "API-34"
    url        = Column(Text, nullable=False)
    title      = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


Base.metadata.create_all(bind=engine)


# ── What goes into a ticket ────────────────────────────────────────────────────

_NAME_KEYS = ("name", "test", "test_name", "title", "check", "label", "endpoint", "url", "id")
_REASON_KEYS = ("details", "message", "error", "reason", "summary", "severity")
_FAIL_WORDS = {"fail", "failed", "error", "vulnerable"}


def _clean(value: Any, limit: int) -> str:
    """One line of plain text, cut to length, without any quoted response."""
    line = " ".join(str(value).split())
    for marker in ("Response:", "Response body:", "Body:"):
        line = line.split(marker, 1)[0]
    return line.strip()[:limit]


def _is_failure(item: Dict[str, Any]) -> bool:
    if item.get("passed") is False or item.get("success") is False or item.get("vulnerable") is True:
        return True
    status = item.get("status")
    return isinstance(status, str) and status.strip().lower() in _FAIL_WORDS


def failing_items(result_json: Any) -> List[Dict[str, str]]:
    """Failing checks found anywhere in a run's stored result, whatever module
    wrote it: a name and a short reason, nothing else."""
    found: List[Dict[str, str]] = []

    def walk(node: Any, depth: int) -> None:
        if depth > 4 or len(found) >= MAX_ITEMS:
            return
        if isinstance(node, list):
            for child in node[:500]:
                if isinstance(child, dict) and _is_failure(child):
                    name = next((child[k] for k in _NAME_KEYS if child.get(k)), None)
                    reason = next((child[k] for k in _REASON_KEYS
                                   if isinstance(child.get(k), (str, int, float)) and child.get(k) != ""), "")
                    if name and len(found) < MAX_ITEMS:
                        found.append({"name": _clean(name, 160), "reason": _clean(reason, 200)})
                else:
                    walk(child, depth + 1)
        elif isinstance(node, dict):
            for child in node.values():
                walk(child, depth + 1)

    walk(result_json, 0)
    return found


def _host(url: str) -> str:
    value = (url or "").strip()
    parsed = urlparse(value if "://" in value else "https://" + value)
    return parsed.netloc or value[:80] or "the API"


def build_ticket(run: TestRunSessionDB) -> Dict[str, Any]:
    area = MODULE_LABELS.get(run.module, run.module)
    host = _host(run.api_url)
    result = run.result_json if isinstance(run.result_json, dict) else {}
    if result.get("suite_name"):
        area = f"{area} “{_clean(result['suite_name'], 80)}”"
    items = failing_items(run.result_json)
    change = result.get("change") if isinstance(result.get("change"), dict) else {}
    title = f"[Flasqo] {run.failed} failing check{'' if run.failed == 1 else 's'} on {host} ({area})"
    lines = [
        f"Flasqo found {run.failed} failing check{'' if run.failed == 1 else 's'} out of {run.total_tests} on {host}.",
        "",
        f"* Area: {area}",
        f"* Target: {_clean(run.api_url, 200)}",
        f"* Run at: {run.executed_at.strftime('%Y-%m-%d %H:%M')} UTC",
        f"* Result: {run.passed} passed, {run.failed} failed",
    ]
    if items:
        lines += ["", "Failing checks:"]
        lines += [f"* {i['name']}" + (f": {i['reason']}" if i["reason"] else "") for i in items]
        if run.failed > len(items):
            lines.append(f"* … and {run.failed - len(items)} more")
    if change and not change.get("first_run"):
        for key, label in (("newly_failing", "Newly failing since the previous run"),
                           ("fixed", "Fixed since the previous run")):
            names = [_clean(n, 160) for n in (change.get(key) or [])[:MAX_ITEMS]]
            if names:
                lines += ["", f"{label}:"] + [f"* {n}" for n in names]
    lines += ["", f"Created from Flasqo Test History (run {run.session_id})."]
    return {"title": title[:250], "body": "\n".join(lines), "failing": len(items)}


# ── Settings ───────────────────────────────────────────────────────────────────

class GithubSettingsIn(BaseModel):
    repo: str = Field(..., max_length=160)


class JiraSettingsIn(BaseModel):
    site_url: str = Field(..., max_length=300)
    email: str = Field(..., max_length=200)
    api_token: str = Field(..., min_length=1, max_length=500)
    project_key: str = Field(..., max_length=20)
    issue_type: str = Field("Bug", max_length=40)


class TicketIn(BaseModel):
    session_id: str
    provider: str
    title: Optional[str] = Field(None, max_length=250)


def _user(username: str, db: Session) -> UserDB:
    user = db.query(UserDB).filter(UserDB.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _settings(db: Session, user_id: str, create: bool = False) -> Optional[TicketSettingsDB]:
    row = db.query(TicketSettingsDB).filter(TicketSettingsDB.user_id == user_id).first()
    if not row and create:
        row = TicketSettingsDB(user_id=user_id)
        db.add(row)
    return row


def _settings_out(user: UserDB, row: Optional[TicketSettingsDB]) -> Dict[str, Any]:
    jira = row.jira if row and isinstance(row.jira, dict) else None
    return {
        "github": {"connected": bool(user.github_token), "username": user.github_username,
                   "repo": row.github_repo if row else None},
        "jira": ({"configured": True, "site_url": jira.get("site_url"), "email": jira.get("email"),
                  "project_key": jira.get("project_key"), "issue_type": jira.get("issue_type")}
                 if jira else {"configured": False}),
    }


async def _jira_site(raw: str) -> str:
    site = (raw or "").strip().rstrip("/")
    if "://" not in site:
        site = "https://" + site
    parsed = urlparse(site)
    if parsed.path not in ("", "/") or parsed.query or parsed.username:
        raise HTTPException(status_code=400, detail="Enter only the Jira site address, like https://yourteam.atlassian.net")
    await target_auth.guard_url(site)
    return f"{parsed.scheme}://{parsed.netloc}"


tickets_router = APIRouter()


@tickets_router.get("/settings")
def get_settings(username: str = Depends(verify_token), db: Session = Depends(get_db)):
    user = _user(username, db)
    return _settings_out(user, _settings(db, user.user_id))


@tickets_router.put("/settings/github")
def set_github_repo(payload: GithubSettingsIn, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    user = _user(username, db)
    repo = payload.repo.strip().removeprefix("https://github.com/").strip("/")
    if not _REPO_RE.match(repo):
        raise HTTPException(status_code=400, detail="Enter the repository as owner/name.")
    row = _settings(db, user.user_id, create=True)
    row.github_repo, row.updated_at = repo, datetime.utcnow()
    db.commit()
    return _settings_out(user, row)


@tickets_router.put("/settings/jira")
async def set_jira(payload: JiraSettingsIn, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    user = _user(username, db)
    site = await _jira_site(payload.site_url)
    project = payload.project_key.strip().upper()
    if not _PROJECT_RE.match(project):
        raise HTTPException(status_code=400, detail="Enter the Jira project key, like API or PLAT.")
    email, token = payload.email.strip(), payload.api_token.strip()
    # Check the credentials now, so a typo shows up here and not on the first ticket.
    try:
        async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
            resp = await client.get(f"{site}/rest/api/2/myself", auth=(email, token))
    except httpx.HTTPError:
        raise HTTPException(status_code=400, detail="The Jira site could not be reached.")
    if resp.status_code != 200:
        raise HTTPException(status_code=400, detail="Jira did not accept this email and API token.")
    row = _settings(db, user.user_id, create=True)
    row.jira = {"site_url": site, "email": email, "project_key": project,
                "issue_type": payload.issue_type.strip() or "Bug",
                "_sealed": target_auth.encrypt_json({"api_token": token})}
    row.updated_at = datetime.utcnow()
    db.commit()
    return _settings_out(user, row)


@tickets_router.delete("/settings/jira")
def delete_jira(username: str = Depends(verify_token), db: Session = Depends(get_db)):
    user = _user(username, db)
    row = _settings(db, user.user_id)
    if row:
        row.jira = None
        db.commit()
    return _settings_out(user, row)


# ── Creating ───────────────────────────────────────────────────────────────────

def _run(db: Session, user_id: str, session_id: str) -> TestRunSessionDB:
    run = db.query(TestRunSessionDB).filter(TestRunSessionDB.session_id == session_id,
                                            TestRunSessionDB.user_id == user_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    return run


def _ticket_out(t: TicketDB, existing: bool = False) -> Dict[str, Any]:
    return {"ticket_id": t.ticket_id, "session_id": t.session_id, "provider": t.provider, "key": t.key,
            "url": t.url, "title": t.title, "created_at": t.created_at.isoformat() + "Z", "existing": existing}


async def _create_github(user: UserDB, row: Optional[TicketSettingsDB], title: str, body: str) -> Dict[str, str]:
    github_token = target_auth.open_text(user.github_token)
    if not github_token:
        raise HTTPException(status_code=400, detail="Connect GitHub first.")
    if not row or not row.github_repo:
        raise HTTPException(status_code=400, detail="Choose the repository tickets should go to.")
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
            resp = await client.post(
                f"{GITHUB_API}/repos/{row.github_repo}/issues",
                headers={"Authorization": f"Bearer {github_token}", "Accept": "application/vnd.github+json",
                         "User-Agent": "flasqo"},
                json={"title": title, "body": body})
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="GitHub could not be reached.")
    if resp.status_code == 404:
        raise HTTPException(status_code=400, detail=f"GitHub could not find {row.github_repo}, or issues are turned off for it.")
    if resp.status_code in (401, 403):
        raise HTTPException(status_code=400, detail="GitHub refused the request. Reconnect GitHub and try again.")
    if resp.status_code != 201:
        raise HTTPException(status_code=502, detail=f"GitHub answered {resp.status_code}.")
    data = resp.json()
    return {"key": f"#{data.get('number')}", "url": str(data.get("html_url") or "")}


async def _create_jira(row: Optional[TicketSettingsDB], title: str, body: str) -> Dict[str, str]:
    jira = row.jira if row and isinstance(row.jira, dict) else None
    if not jira:
        raise HTTPException(status_code=400, detail="Connect Jira first.")
    token = target_auth.open_auth(jira).get("api_token")
    if not token:
        raise HTTPException(status_code=400, detail="The saved Jira token can no longer be read. Connect Jira again.")
    site = jira["site_url"]
    await target_auth.guard_url(site)              # checked again: DNS can change after saving
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
            resp = await client.post(
                f"{site}/rest/api/2/issue", auth=(jira["email"], token),
                json={"fields": {"project": {"key": jira["project_key"]}, "summary": title,
                                 "description": body, "issuetype": {"name": jira.get("issue_type") or "Bug"}}})
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="Jira could not be reached.")
    if resp.status_code in (401, 403):
        raise HTTPException(status_code=400, detail="Jira refused the request. Check the API token and project permissions.")
    if resp.status_code not in (200, 201):
        raise HTTPException(status_code=400, detail=f"Jira answered {resp.status_code}. Check the project key and issue type.")
    key = str(resp.json().get("key") or "")
    return {"key": key, "url": f"{site}/browse/{key}"}


@tickets_router.get("/preview")
def preview_ticket(session_id: str, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    user = _user(username, db)
    return build_ticket(_run(db, user.user_id, session_id))


@tickets_router.get("")
def list_tickets(username: str = Depends(verify_token), db: Session = Depends(get_db)):
    user = _user(username, db)
    rows = (db.query(TicketDB).filter(TicketDB.user_id == user.user_id)
            .order_by(TicketDB.created_at.desc()).limit(300).all())
    return {"tickets": [_ticket_out(t) for t in rows]}


@tickets_router.post("")
@limiter.limit("10/minute")
async def create_ticket(request: Request, payload: TicketIn, username: str = Depends(verify_token),
                        db: Session = Depends(get_db)):
    user = _user(username, db)
    if payload.provider not in ("github", "jira"):
        raise HTTPException(status_code=400, detail="Provider must be github or jira.")
    run = _run(db, user.user_id, payload.session_id)
    if run.overall_status == "PASS":
        raise HTTPException(status_code=400, detail="This run passed; there is nothing to report.")
    existing = db.query(TicketDB).filter(TicketDB.user_id == user.user_id, TicketDB.session_id == run.session_id,
                                         TicketDB.provider == payload.provider).first()
    if existing:
        return _ticket_out(existing, existing=True)
    built = build_ticket(run)
    title = " ".join((payload.title or "").split())[:250] or built["title"]
    row = _settings(db, user.user_id)
    made = (await _create_github(user, row, title, built["body"]) if payload.provider == "github"
            else await _create_jira(row, title, built["body"]))
    ticket = TicketDB(ticket_id="tkt_" + _secrets.token_urlsafe(12), user_id=user.user_id, session_id=run.session_id,
                      provider=payload.provider, key=made["key"], url=made["url"], title=title,
                      created_at=datetime.utcnow())
    db.add(ticket)
    db.commit()
    return _ticket_out(ticket)
