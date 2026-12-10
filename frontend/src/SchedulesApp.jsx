import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellOff, CheckCircle2, Loader2, Pause, Play, Trash2, XCircle, AlertTriangle } from 'lucide-react';
import Page from './shell/Page.jsx';
import { Button, IconButton, Panel, Select } from './ui';
import TicketButton from './components/TicketButton.jsx';
import { apiFetch } from './lib/api.js';

// Schedules: a saved suite, re-run by the server on a timer. Each run is
// compared with the one before it, so the page says what changed, not only
// what failed.

async function readJson(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : `Request failed (HTTP ${res.status}).`);
  return data;
}

function when(iso) {
  if (!iso) return '';
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(seconds);
  const amount = abs < 3600 ? `${Math.max(1, Math.round(abs / 60))} min` : abs < 86400 ? `${Math.round(abs / 3600)} h` : `${Math.round(abs / 86400)} d`;
  return seconds >= 0 ? `in ${amount}` : `${amount} ago`;
}

const STATUS = {
  passed: { Icon: CheckCircle2, text: 'text-fq-pass', label: 'Passing' },
  failed: { Icon: XCircle, text: 'text-fq-fail', label: 'Failing' },
  error: { Icon: AlertTriangle, text: 'text-fq-warn', label: 'Could not run' },
};

function ChangeList({ title, names, tone }) {
  if (!names?.length) return null;
  return (
    <div>
      <p className={`text-xs font-semibold ${tone}`}>{title} ({names.length})</p>
      <ul className="mt-1 space-y-0.5">
        {names.slice(0, 8).map((n) => <li key={n} className="text-xs text-fq-soft truncate">• {n}</li>)}
        {names.length > 8 && <li className="text-xs text-fq-muted">… and {names.length - 8} more</li>}
      </ul>
    </div>
  );
}

function ScheduleCard({ schedule, tickets, busy, onRun, onToggle, onInterval, onDelete, onNotify, alertsAvailable, intervals }) {
  const running = schedule.running;
  const status = STATUS[schedule.last_status];
  const summary = schedule.last_summary || {};
  const change = summary.change;
  const changed = change && !change.first_run && ['newly_failing', 'fixed', 'added', 'removed'].some((k) => change[k]?.length);
  return (
    <Panel data-testid="schedule-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold">{schedule.suite_name}</h3>
          <p className="truncate font-fq-mono text-xs text-fq-muted">{schedule.api_url}</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={schedule.interval} onChange={(e) => onInterval(e.target.value)} disabled={busy} aria-label="Interval"
                  className="!h-[26px] max-w-28 text-xs capitalize">
            {intervals.map((i) => <option key={i} value={i}>{i}</option>)}
          </Select>
          <Button variant="primary" size="sm" onClick={onRun} disabled={busy || running}>
            {busy || running ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />} {running ? 'Running…' : 'Run now'}
          </Button>
          <Button variant="outline" size="sm" onClick={onToggle} disabled={busy}>
            {schedule.enabled ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Resume</>}
          </Button>
          <IconButton label="Delete schedule" size="sm" onClick={onDelete} disabled={busy} className="hover:text-fq-fail"><Trash2 size={13} /></IconButton>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        {status ? (
          <span className={`inline-flex items-center gap-1.5 font-semibold ${status.text}`}><status.Icon size={14} /> {status.label}</span>
        ) : <span className="text-fq-muted">Has not run yet</span>}
        {summary.total != null && <span className="text-fq-muted">{summary.passed}/{summary.total} passed</span>}
        {schedule.last_run_at && <span className="text-fq-muted">last run {when(schedule.last_run_at)}</span>}
        <span className="text-fq-muted">{schedule.enabled ? `next run ${when(schedule.next_run_at)}` : 'paused'}</span>
        {alertsAvailable && (
          <button type="button" onClick={onNotify} disabled={busy} role="switch" aria-checked={schedule.notify}
                  title={schedule.notify ? 'Email alerts are on. Click to turn them off.' : 'Email alerts are off. Click to turn them on.'}
                  className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-medium disabled:opacity-50 ${schedule.notify ? 'border-fq-focus text-fq-link hover:bg-fq-info-bg' : 'border-fq-line-strong text-fq-muted hover:text-fq-text'}`}>
            {schedule.notify ? <Bell size={12} /> : <BellOff size={12} />} {schedule.notify ? 'Email alerts on' : 'Email alerts off'}
          </button>
        )}
        {schedule.last_status === 'failed' && schedule.last_session_id && (
          <TicketButton sessionId={schedule.last_session_id} tickets={tickets} />
        )}
      </div>

      {summary.error && <p className="mt-3 text-xs text-fq-warn">{summary.error}</p>}

      {change && (
        <div className="mt-3 rounded border border-fq-line bg-fq-app p-3" data-testid="schedule-change">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-fq-muted">What changed since the previous run</p>
          {change.first_run ? (
            <p className="mt-2 text-xs text-fq-muted">This was the first recorded run; the next one will be compared with it.</p>
          ) : changed ? (
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ChangeList title="Newly failing" names={change.newly_failing} tone="text-fq-fail" />
              <ChangeList title="Fixed" names={change.fixed} tone="text-fq-pass" />
              <ChangeList title="Added tests" names={change.added} tone="text-fq-soft" />
              <ChangeList title="Removed tests" names={change.removed} tone="text-fq-soft" />
            </div>
          ) : (
            <p className="mt-2 text-xs text-fq-muted">
              Nothing changed.{change.still_failing?.length ? ` ${change.still_failing.length} test${change.still_failing.length === 1 ? ' is' : 's are'} still failing.` : ''}
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}

export default function SchedulesApp() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [suiteId, setSuiteId] = useState('');
  const [interval, setIntervalName] = useState('daily');
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, t] = await Promise.all([
        apiFetch('/schedules').then(readJson),
        apiFetch('/tickets').then(readJson).catch(() => ({ tickets: [] })),
      ]);
      setData(d); setTickets(t.tickets);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // "Run now" returns at once; keep refreshing while any run is in progress.
  const anyRunning = Boolean(data?.schedules?.some((s) => s.running));
  useEffect(() => {
    if (!anyRunning) return undefined;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [anyRunning, load]);

  const act = async (id, work) => {
    setBusyId(id); setError('');
    try { await work(); await load(); } catch (err) { setError(err.message); } finally { setBusyId(''); }
  };
  const send = (path, method, body) => apiFetch(path, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  }).then(readJson);

  const scheduled = new Set((data?.schedules || []).map((s) => s.suite_id));
  const free = (data?.suites || []).filter((s) => !scheduled.has(s.suite_id));
  const chosen = free.some((s) => s.suite_id === suiteId) ? suiteId : (free[0]?.suite_id || '');

  return (
    <Page title="Schedules" subtitle="Saved suites that re-run on a timer" width="max-w-5xl" className="space-y-4">
        <div className="max-w-3xl text-xs leading-relaxed">
          <p className="text-fq-muted">
            A saved suite is re-run by the server every hour, day or week. Each run is compared with the one before it and recorded in Test History.
          </p>
          {data && (
            <p className="mt-1 text-fq-muted" data-testid="schedule-alert-note">
              {data.alerts_available
                ? <>When a scheduled run starts failing, cannot run, or passes again, an email goes to <span className="text-fq-soft">{data.alert_email}</span>.</>
                : 'Email alerts are not available on this server, so check this page for failures.'}
            </p>
          )}
        </div>

        {error && <p className="text-[13px] text-fq-fail" role="alert">{error}</p>}
        {!data && !error && <p className="text-[13px] text-fq-muted">Loading…</p>}

        {data && (
          <>
            <Panel title="Schedule a suite">
              {data.suites.length === 0 ? (
                <div className="text-fq-muted">
                  You have no saved suites yet. Run API Testing and use “Save as CI suite” on the results step.{' '}
                  <button type="button" onClick={() => navigate('/functional')} className="text-fq-link underline hover:text-fq-text">Go to API Testing</button>
                </div>
              ) : free.length === 0 ? (
                <p className="text-fq-muted">Every saved suite already has a schedule.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={chosen} onChange={(e) => setSuiteId(e.target.value)} aria-label="Suite" className="max-w-72">
                    {free.map((s) => <option key={s.suite_id} value={s.suite_id}>{s.suite_name}</option>)}
                  </Select>
                  <Select value={interval} onChange={(e) => setIntervalName(e.target.value)} aria-label="How often" className="max-w-28 capitalize">
                    {data.intervals.map((i) => <option key={i} value={i}>{i}</option>)}
                  </Select>
                  <Button variant="primary" disabled={busyId === 'new' || data.schedules.length >= data.max_schedules}
                          onClick={() => act('new', () => send('/schedules', 'POST', { suite_id: chosen, interval }))}>
                    Add schedule
                  </Button>
                  <span className="text-xs text-fq-muted">{data.schedules.length} of {data.max_schedules} used</span>
                </div>
              )}
            </Panel>

            <section className="space-y-3">
              {data.schedules.length === 0 && data.suites.length > 0 && (
                <p className="text-[13px] text-fq-muted">Nothing is scheduled yet.</p>
              )}
              {data.schedules.map((s) => (
                <ScheduleCard
                  key={s.schedule_id}
                  schedule={s}
                  intervals={data.intervals}
                  tickets={tickets.filter((t) => t.session_id === s.last_session_id)}
                  busy={busyId === s.schedule_id}
                  onRun={() => act(s.schedule_id, () => send(`/schedules/${s.schedule_id}/run`, 'POST'))}
                  onToggle={() => act(s.schedule_id, () => send(`/schedules/${s.schedule_id}`, 'PATCH', { enabled: !s.enabled }))}
                  alertsAvailable={data.alerts_available}
                  onNotify={() => act(s.schedule_id, () => send(`/schedules/${s.schedule_id}`, 'PATCH', { notify: !s.notify }))}
                  onInterval={(value) => act(s.schedule_id, () => send(`/schedules/${s.schedule_id}`, 'PATCH', { interval: value }))}
                  onDelete={() => { if (window.confirm(`Delete the schedule for “${s.suite_name}”? Past runs stay in Test History.`)) act(s.schedule_id, () => send(`/schedules/${s.schedule_id}`, 'DELETE')); }}
                />
              ))}
            </section>
          </>
        )}
    </Page>
  );
}
