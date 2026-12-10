"""
Scheduled runs — a saved suite, re-run on a timer, with "what changed".
────────────────────────────────────────────────────────────────────────────
A schedule points at a saved test suite and an interval (hourly, daily or
weekly). A small loop inside the server picks up schedules that are due, runs
the suite with the same runner the CI trigger uses, records the run in Test
History (module "scheduled") and compares it, test by test, with the previous
run of that suite: newly failing, fixed, still failing, added, removed.

Safety:
  - Only suites the user can already trigger (owner or team member).
  - The target must be a public address in the cloud app (target_auth), checked
    again at every run, not only when the schedule is created.
  - At most MAX_SCHEDULES_PER_USER schedules, one per suite, hourly at most.
  - A due schedule is claimed with a conditional UPDATE, so two server
    processes never run the same one twice.

Alerts: a scheduled (not hand-started) run emails the schedule's owner when the
result changes for the worse, when it could not run, and when it is back to
passing. A schedule that stays broken does not email again on every run. The
email carries test names and short reasons only, never response bodies.

"Run now" starts the run in the background and returns at once; the page polls.

Set FLASQO_SCHEDULER=0 to stop the loop (schedules can still be run by hand).

Routes (prefixed /schedules, JWT auth):
  GET    ""                 schedules + the suites that can be scheduled
  POST   ""                 create  {suite_id, interval}
  PATCH  /{schedule_id}     {enabled?, interval?, notify?}
  DELETE /{schedule_id}
  POST   /{schedule_id}/run start a run now (background)
  POST   /run-suite         run a suite once, no schedule  {suite_id}
"""

# No `from __future__ import annotations` here: the rate-limit decorator wraps
# the handlers, and FastAPI can then no longer resolve string annotations.
import asyncio
import html
import logging
import os
import secrets as _secrets
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import Boolean, Column, DateTime, String, text
from sqlalchemy.orm import Session

from backend import (  # noqa: E402  (bound before this module is imported)
    Base, FRONTEND_URL, JSONB, SessionLocal, TestRunSessionDB, UserDB, deliver_email,
    email_delivery_available, engine, get_db, limiter, verify_token,
)
from ci_trigger import (  # noqa: E402
    TriggerRequest, _SUITE_OWNERSHIP_SQL, _get_suite, _get_user_id, _run_suite, tests_of,
)
import target_auth

logger = logging.getLogger("flasqo.schedules")

INTERVALS = {"hourly": timedelta(hours=1), "daily": timedelta(days=1), "weekly": timedelta(days=7)}
MAX_SCHEDULES_PER_USER = 10
TICK_SECONDS = max(5, int(os.getenv("FLASQO_SCHEDULER_TICK", "60")))
HISTORY_MODULE = "scheduled"
RUNNING_STALE = timedelta(minutes=15)   # a run marked "running" longer than this has died
ALERT_NAMES = 10                  # test names listed in one alert email


class ScheduleDB(Base):
    __tablename__ = "scheduled_runs"

    schedule_id     = Column(String, primary_key=True)
    user_id         = Column(String, nullable=False, index=True)     # ref: users.user_id
    suite_id        = Column(String, nullable=False, index=True)     # ref: test_suites.suite_id
    suite_name      = Column(String, nullable=False, default="")     # copy, for lists
    api_url         = Column(String, nullable=False, default="")     # copy, for lists
    interval        = Column(String, nullable=False, default="daily")
    enabled         = Column(Boolean, nullable=False, default=True)
    next_run_at     = Column(DateTime, nullable=False, index=True)
    last_run_at     = Column(DateTime, nullable=True)
    last_status     = Column(String, nullable=True)                  # passed | failed | error
    last_session_id = Column(String, nullable=True)                  # ref: test_run_sessions
    last_summary    = Column(JSONB, nullable=True)                   # counts + change, or {error}
    notify          = Column(Boolean, nullable=True, default=True)   # email the owner; NULL means yes
    running_since   = Column(DateTime, nullable=True)                # set while a run is in progress
    created_at      = Column(DateTime, default=datetime.utcnow)


Base.metadata.create_all(bind=engine)


def _migrate() -> None:
    """Add the columns newer than the table to a database that already has it."""
    from sqlalchemy import inspect as _inspect
    columns = {c["name"] for c in _inspect(engine).get_columns("scheduled_runs")}
    with engine.begin() as conn:
        if "notify" not in columns:
            conn.execute(text("ALTER TABLE scheduled_runs ADD COLUMN notify BOOLEAN"))
        if "running_since" not in columns:
            conn.execute(text("ALTER TABLE scheduled_runs ADD COLUMN running_since TIMESTAMP"))


try:
    _migrate()
except Exception as _exc:         # e.g. two workers starting at once; the columns then exist
    logger.warning("Schedules migration: %s", _exc)


# ── Comparing two runs ─────────────────────────────────────────────────────────

def compare_runs(previous: Optional[List[Dict[str, Any]]], current: List[Dict[str, Any]]) -> Dict[str, Any]:
    """What is different between the previous run of a suite and this one."""
    if previous is None:
        return {"first_run": True, "newly_failing": [], "fixed": [], "still_failing":
                [t["name"] for t in current if t["status"] == "FAIL"], "added": [], "removed": []}
    before = {t["name"]: t["status"] for t in previous}
    after = {t["name"]: t["status"] for t in current}
    return {
        "first_run": False,
        "newly_failing": [n for n, s in after.items() if s == "FAIL" and before.get(n) == "PASS"],
        "fixed":         [n for n, s in after.items() if s == "PASS" and before.get(n) == "FAIL"],
        "still_failing": [n for n, s in after.items() if s == "FAIL" and before.get(n) == "FAIL"],
        "added":         [n for n in after if n not in before],
        "removed":       [n for n in before if n not in after],
    }


def has_changes(change: Dict[str, Any]) -> bool:
    return any(change.get(k) for k in ("newly_failing", "fixed", "added", "removed"))


# ── Running a suite and recording it ───────────────────────────────────────────

def _previous_tests(db: Session, user_id: str, suite_id: str) -> Optional[List[Dict[str, Any]]]:
    rows = (db.query(TestRunSessionDB)
            .filter(TestRunSessionDB.user_id == user_id, TestRunSessionDB.module == HISTORY_MODULE)
            .order_by(TestRunSessionDB.executed_at.desc()).limit(200).all())
    for r in rows:
        if isinstance(r.result_json, dict) and r.result_json.get("suite_id") == suite_id:
            tests = r.result_json.get("tests")
            return tests if isinstance(tests, list) else []
    return None


def execute_suite_run(db: Session, user_id: str, suite_id: str, *, source: str,
                      schedule_id: Optional[str] = None) -> Dict[str, Any]:
    """Run the suite once (blocking), save it to history, return the summary.

    Raises HTTPException when the suite is gone, not the user's, or its target
    is not allowed.
    """
    suite = _get_suite(suite_id, user_id, db)
    target_auth.assert_public_url(suite["api_url"])
    if not suite["test_cases"]:
        raise HTTPException(status_code=400, detail="This suite has no test cases.")
    data = _run_suite(suite, TriggerRequest(suite_id=suite_id, triggered_by=source))
    tests = tests_of(data["results"])
    change = compare_runs(_previous_tests(db, user_id, suite_id), tests)
    session_id = _secrets.token_urlsafe(16)
    db.add(TestRunSessionDB(
        session_id=session_id, user_id=user_id, module=HISTORY_MODULE, api_url=suite["api_url"],
        total_tests=data["total"], passed=data["passed"], failed=data["failed"],
        duration_ms=data["duration_ms"], overall_status="PASS" if data["failed"] == 0 else "FAIL",
        result_json={"source": source, "schedule_id": schedule_id, "suite_id": suite_id,
                     "suite_name": suite["suite_name"], "tests": tests, "change": change},
        executed_at=datetime.utcnow(),
    ))
    db.commit()
    return {"session_id": session_id, "suite_id": suite_id, "suite_name": suite["suite_name"],
            "api_url": suite["api_url"], "status": "passed" if data["failed"] == 0 else "failed",
            "total": data["total"], "passed": data["passed"], "failed": data["failed"],
            "duration_ms": data["duration_ms"], "change": change}


def _record(schedule: ScheduleDB, summary: Dict[str, Any]) -> None:
    schedule.last_run_at = datetime.utcnow()
    schedule.last_status = summary["status"]
    schedule.last_session_id = summary["session_id"]
    schedule.last_summary = {k: summary[k] for k in ("total", "passed", "failed", "change")}
    schedule.suite_name = summary["suite_name"]
    schedule.api_url = summary["api_url"]


def _record_error(schedule: ScheduleDB, exc: Exception) -> None:
    detail = exc.detail if isinstance(exc, HTTPException) else type(exc).__name__
    schedule.last_run_at = datetime.utcnow()
    schedule.last_status = "error"
    schedule.last_summary = {"error": str(detail)[:300]}
    if isinstance(exc, HTTPException) and exc.status_code == 404:
        schedule.enabled = False                     # the suite was deleted or unshared


# ── Alerts ─────────────────────────────────────────────────────────────────────

def alert_kind(previous_status: Optional[str], status: str, change: Optional[Dict[str, Any]]) -> Optional[str]:
    """Which alert a scheduled run deserves, if any: 'failing', 'error' or 'recovered'.

    Only a change is worth an email. A schedule that was already failing alerts
    again only if more tests broke; one that keeps erroring does not repeat.
    """
    if status == "failed":
        if previous_status != "failed" or (change or {}).get("newly_failing"):
            return "failing"
    elif status == "error":
        if previous_status != "error":
            return "error"
    elif status == "passed" and previous_status in ("failed", "error"):
        return "recovered"
    return None


def _names_html(title: str, names: List[str]) -> str:
    if not names:
        return ""
    items = "".join(f"<li>{html.escape(n)}</li>" for n in names[:ALERT_NAMES])
    more = f"<li>and {len(names) - ALERT_NAMES} more</li>" if len(names) > ALERT_NAMES else ""
    return f'<p style="margin:16px 0 4px"><strong>{title} ({len(names)})</strong></p><ul style="margin:0;padding-left:20px">{items}{more}</ul>'


def build_alert(kind: str, schedule: ScheduleDB) -> Dict[str, str]:
    """Subject and HTML for an alert, from what the schedule row already holds."""
    summary = schedule.last_summary or {}
    change = summary.get("change") or {}
    name, url = schedule.suite_name or "Your suite", schedule.api_url or ""
    link = f"{FRONTEND_URL.rstrip('/')}/schedules"
    if kind == "failing":
        subject = f"Failing: {name} ({summary.get('failed', 0)} of {summary.get('total', 0)} tests)"
        headline = "A scheduled run is failing"
        body = (f"<p>{summary.get('passed', 0)} of {summary.get('total', 0)} tests passed.</p>"
                + _names_html("Newly failing", change.get("newly_failing") or [])
                + _names_html("Still failing", change.get("still_failing") or []))
    elif kind == "error":
        subject = f"Could not run: {name}"
        headline = "A scheduled run could not start"
        body = f"<p>{html.escape(str(summary.get('error') or 'The run did not complete.'))}</p>"
    else:
        subject = f"Passing again: {name}"
        headline = "A scheduled run is passing again"
        body = f"<p>All {summary.get('total', 0)} tests passed.</p>" + _names_html("Fixed", change.get("fixed") or [])
    page = f"""<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1f2937">
<h2 style="margin:0 0 4px">{headline}</h2>
<p style="margin:0;color:#6b7280">{html.escape(name)} · {html.escape(url)} · runs {html.escape(schedule.interval or '')}</p>
{body}
<p style="margin:24px 0"><a href="{link}" style="background:#2563eb;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Schedules</a></p>
<p style="font-size:13px;color:#6b7280">You get this because email alerts are on for this schedule. Turn them off on the Schedules page.</p>
</div>"""
    return {"subject": subject, "html": page, "link": link}


def maybe_alert(db: Session, schedule: ScheduleDB, previous_status: Optional[str]) -> Optional[str]:
    """Email the owner if this scheduled run changed the picture. Never raises."""
    try:
        if schedule.notify is False or not email_delivery_available():
            return None
        kind = alert_kind(previous_status, schedule.last_status or "", (schedule.last_summary or {}).get("change"))
        if not kind:
            return None
        owner = db.query(UserDB).filter(UserDB.user_id == schedule.user_id).first()
        if not owner or not owner.email:
            return None
        mail = build_alert(kind, schedule)
        return kind if deliver_email(owner.email, mail["subject"], mail["html"], mail["link"]) else None
    except Exception:
        logger.exception("Schedule alert failed")
        return None


# ── The loop ───────────────────────────────────────────────────────────────────

def run_due_once(limit: int = 5) -> int:
    """Run the schedules that are due. Returns how many this process ran."""
    ran = 0
    db = SessionLocal()
    try:
        now = datetime.utcnow()
        due = (db.query(ScheduleDB)
               .filter(ScheduleDB.enabled.is_(True), ScheduleDB.next_run_at <= now)
               .order_by(ScheduleDB.next_run_at).limit(limit).all())
        for schedule in due:
            step = INTERVALS.get(schedule.interval, INTERVALS["daily"])
            # Claim it: only one process gets rowcount 1 for a given due time.
            claimed = db.execute(
                text("UPDATE scheduled_runs SET next_run_at = :next "
                     "WHERE schedule_id = :id AND next_run_at = :old"),
                {"next": now + step, "id": schedule.schedule_id, "old": schedule.next_run_at}).rowcount
            db.commit()
            if claimed != 1:
                continue
            db.refresh(schedule)
            previous_status = schedule.last_status
            schedule.running_since = datetime.utcnow()
            db.commit()
            try:
                _record(schedule, execute_suite_run(db, schedule.user_id, schedule.suite_id,
                                                    source="schedule", schedule_id=schedule.schedule_id))
            except Exception as exc:                 # one bad schedule must not stop the others
                db.rollback()
                _record_error(schedule, exc)
            schedule.running_since = None
            db.commit()
            maybe_alert(db, schedule, previous_status)
            ran += 1
    finally:
        db.close()
    return ran


async def scheduler_loop() -> None:
    logger.info("Scheduler started (checks every %ss)", TICK_SECONDS)
    while True:
        try:
            await asyncio.to_thread(run_due_once)
        except Exception:
            logger.exception("Scheduler pass failed")
        await asyncio.sleep(TICK_SECONDS)


_loop_task: Optional[asyncio.Task] = None


async def start_scheduler() -> None:
    """Startup hook, registered by backend.py."""
    global _loop_task
    if os.getenv("FLASQO_SCHEDULER", "1") == "1" and _loop_task is None:
        _loop_task = asyncio.create_task(scheduler_loop())


# ── Routes ─────────────────────────────────────────────────────────────────────

class ScheduleIn(BaseModel):
    suite_id: str
    interval: str = "daily"


class SchedulePatch(BaseModel):
    enabled: Optional[bool] = None
    interval: Optional[str] = None
    notify: Optional[bool] = None


class RunSuiteIn(BaseModel):
    suite_id: str


def _iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.isoformat() + "Z" if dt else None


def _out(s: ScheduleDB) -> Dict[str, Any]:
    return {"schedule_id": s.schedule_id, "suite_id": s.suite_id, "suite_name": s.suite_name,
            "api_url": s.api_url, "interval": s.interval, "enabled": bool(s.enabled),
            "next_run_at": _iso(s.next_run_at), "last_run_at": _iso(s.last_run_at),
            "last_status": s.last_status, "last_session_id": s.last_session_id,
            "last_summary": s.last_summary, "notify": s.notify is not False, "running": _is_running(s)}


def _is_running(s: ScheduleDB) -> bool:
    return bool(s.running_since and datetime.utcnow() - s.running_since < RUNNING_STALE)


def _check_interval(value: str) -> str:
    if value not in INTERVALS:
        raise HTTPException(status_code=400, detail="Interval must be hourly, daily or weekly.")
    return value


def _mine(db: Session, user_id: str, schedule_id: str) -> ScheduleDB:
    s = db.query(ScheduleDB).filter(ScheduleDB.schedule_id == schedule_id,
                                    ScheduleDB.user_id == user_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Schedule not found")
    return s


def list_suites(db: Session, user_id: str) -> List[Dict[str, Any]]:
    rows = db.execute(text(f"SELECT s.suite_id, s.suite_name, s.api_url FROM test_suites s "
                           f"WHERE {_SUITE_OWNERSHIP_SQL} ORDER BY s.suite_name"), {"uid": user_id}).fetchall()
    return [{"suite_id": r[0], "suite_name": r[1], "api_url": r[2]} for r in rows]


schedules_router = APIRouter()


@schedules_router.get("")
def get_schedules(username: str = Depends(verify_token), db: Session = Depends(get_db)):
    user_id = _get_user_id(username, db)
    rows = (db.query(ScheduleDB).filter(ScheduleDB.user_id == user_id)
            .order_by(ScheduleDB.created_at.desc()).all())
    owner = db.query(UserDB).filter(UserDB.user_id == user_id).first()
    return {"schedules": [_out(s) for s in rows], "suites": list_suites(db, user_id),
            "max_schedules": MAX_SCHEDULES_PER_USER, "intervals": list(INTERVALS),
            "alerts_available": email_delivery_available(), "alert_email": owner.email if owner else None}


@schedules_router.post("")
def create_schedule(payload: ScheduleIn, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    user_id = _get_user_id(username, db)
    interval = _check_interval(payload.interval)
    suite = _get_suite(payload.suite_id, user_id, db)
    target_auth.assert_public_url(suite["api_url"])
    mine = db.query(ScheduleDB).filter(ScheduleDB.user_id == user_id).all()
    if any(s.suite_id == payload.suite_id for s in mine):
        raise HTTPException(status_code=409, detail="This suite already has a schedule.")
    if len(mine) >= MAX_SCHEDULES_PER_USER:
        raise HTTPException(status_code=400, detail=f"At most {MAX_SCHEDULES_PER_USER} schedules per account.")
    s = ScheduleDB(schedule_id="sch_" + _secrets.token_urlsafe(12), user_id=user_id, suite_id=payload.suite_id,
                   suite_name=suite["suite_name"], api_url=suite["api_url"], interval=interval, enabled=True,
                   next_run_at=datetime.utcnow() + INTERVALS[interval], created_at=datetime.utcnow())
    db.add(s)
    db.commit()
    return _out(s)


@schedules_router.patch("/{schedule_id}")
def update_schedule(schedule_id: str, payload: SchedulePatch, username: str = Depends(verify_token),
                    db: Session = Depends(get_db)):
    s = _mine(db, _get_user_id(username, db), schedule_id)
    if payload.interval is not None:
        s.interval = _check_interval(payload.interval)
        s.next_run_at = datetime.utcnow() + INTERVALS[s.interval]
    if payload.enabled is not None:
        if payload.enabled and not s.enabled:
            s.next_run_at = datetime.utcnow() + INTERVALS[s.interval]
        s.enabled = payload.enabled
    if payload.notify is not None:
        s.notify = payload.notify
    db.commit()
    return _out(s)


@schedules_router.delete("/{schedule_id}")
def delete_schedule(schedule_id: str, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    s = _mine(db, _get_user_id(username, db), schedule_id)
    db.delete(s)
    db.commit()
    return {"deleted": True}


@schedules_router.post("/run-suite")
@limiter.limit("10/minute")
def run_suite_once(request: Request, payload: RunSuiteIn, username: str = Depends(verify_token),
                   db: Session = Depends(get_db)):
    """Run a saved suite once, now, and record it like a scheduled run."""
    user_id = _get_user_id(username, db)
    return execute_suite_run(db, user_id, payload.suite_id, source="manual")


@schedules_router.post("/{schedule_id}/run")
@limiter.limit("10/minute")
def run_schedule_now(request: Request, schedule_id: str, background: BackgroundTasks,
                     username: str = Depends(verify_token), db: Session = Depends(get_db)):
    """Start a run in the background and answer at once; the page polls GET /schedules.
    No alert email for a hand-started run: the person is looking at the page."""
    user_id = _get_user_id(username, db)
    s = _mine(db, user_id, schedule_id)
    if _is_running(s):
        raise HTTPException(status_code=409, detail="This schedule is already running.")
    # Refuse now, not in the background, what can be known now.
    suite = _get_suite(s.suite_id, user_id, db)
    target_auth.assert_public_url(suite["api_url"])
    s.running_since = datetime.utcnow()
    db.commit()
    background.add_task(_run_in_background, s.schedule_id, user_id)
    return {"schedule": _out(s), "started": True}


def _run_in_background(schedule_id: str, user_id: str) -> None:
    db = SessionLocal()
    try:
        s = db.query(ScheduleDB).filter(ScheduleDB.schedule_id == schedule_id).first()
        if not s:
            return
        try:
            _record(s, execute_suite_run(db, user_id, s.suite_id, source="manual", schedule_id=schedule_id))
        except Exception as exc:
            db.rollback()
            _record_error(s, exc)
        s.running_since = None
        db.commit()
    except Exception:
        logger.exception("Background run failed")
    finally:
        db.close()
