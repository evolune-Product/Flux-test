import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellOff, CalendarClock, CheckCircle2, Loader2, Pause, Play, Trash2, XCircle, AlertTriangle } from 'lucide-react';
import ModuleLayout from './components/ModuleLayout';
import AreaTabs from './components/AreaTabs.jsx';
import TicketButton from './components/TicketButton.jsx';
import { RELEASE_AREA_TABS } from './lib/areas.js';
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
  passed: { Icon: CheckCircle2, text: 'text-emerald-400', label: 'Passing' },
  failed: { Icon: XCircle, text: 'text-red-400', label: 'Failing' },
  error: { Icon: AlertTriangle, text: 'text-amber-300', label: 'Could not run' },
};

function ChangeList({ title, names, tone }) {
  if (!names?.length) return null;
  return (
    <div>
      <p className={`text-xs font-semibold ${tone}`}>{title} ({names.length})</p>
      <ul className="mt-1 space-y-0.5">
        {names.slice(0, 8).map((n) => <li key={n} className="text-xs text-slate-300 truncate">• {n}</li>)}
        {names.length > 8 && <li className="text-xs text-slate-500">… and {names.length - 8} more</li>}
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
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/50 p-5" data-testid="schedule-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-white truncate">{schedule.suite_name}</h3>
          <p className="text-xs text-slate-500 truncate">{schedule.api_url}</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={schedule.interval} onChange={(e) => onInterval(e.target.value)} disabled={busy} aria-label="Interval"
                  className="px-2 py-1.5 bg-slate-950/60 border border-slate-700 rounded-lg text-xs text-white capitalize">
            {intervals.map((i) => <option key={i} value={i}>{i}</option>)}
          </select>
          <button type="button" onClick={onRun} disabled={busy || running}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50">
            {busy || running ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />} {running ? 'Running…' : 'Run now'}
          </button>
          <button type="button" onClick={onToggle} disabled={busy} title={schedule.enabled ? 'Pause' : 'Resume'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-600/60 text-xs font-semibold text-slate-300 hover:bg-white/5 disabled:opacity-50">
            {schedule.enabled ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Resume</>}
          </button>
          <button type="button" onClick={onDelete} disabled={busy} aria-label="Delete schedule" title="Delete schedule"
                  className="p-1.5 rounded-lg border border-slate-600/60 text-slate-400 hover:text-red-300 disabled:opacity-50"><Trash2 size={13} /></button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        {status ? (
          <span className={`inline-flex items-center gap-1.5 font-semibold ${status.text}`}><status.Icon size={14} /> {status.label}</span>
        ) : <span className="text-slate-500">Has not run yet</span>}
        {summary.total != null && <span className="text-slate-400">{summary.passed}/{summary.total} passed</span>}
        {schedule.last_run_at && <span className="text-slate-500">last run {when(schedule.last_run_at)}</span>}
        <span className="text-slate-500">{schedule.enabled ? `next run ${when(schedule.next_run_at)}` : 'paused'}</span>
        {alertsAvailable && (
          <button type="button" onClick={onNotify} disabled={busy} role="switch" aria-checked={schedule.notify}
                  title={schedule.notify ? 'Email alerts are on. Click to turn them off.' : 'Email alerts are off. Click to turn them on.'}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-semibold disabled:opacity-50 ${schedule.notify ? 'border-blue-400/40 text-blue-200 hover:bg-blue-400/10' : 'border-slate-600/60 text-slate-500 hover:text-slate-300'}`}>
            {schedule.notify ? <Bell size={12} /> : <BellOff size={12} />} {schedule.notify ? 'Email alerts on' : 'Email alerts off'}
          </button>
        )}
        {schedule.last_status === 'failed' && schedule.last_session_id && (
          <TicketButton sessionId={schedule.last_session_id} tickets={tickets} />
        )}
      </div>

      {summary.error && <p className="mt-3 text-xs text-amber-300">{summary.error}</p>}

      {change && (
        <div className="mt-4 rounded-xl border border-slate-700/50 bg-slate-950/40 p-4" data-testid="schedule-change">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">What changed since the previous run</p>
          {change.first_run ? (
            <p className="mt-2 text-xs text-slate-400">This was the first recorded run; the next one will be compared with it.</p>
          ) : changed ? (
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ChangeList title="Newly failing" names={change.newly_failing} tone="text-red-300" />
              <ChangeList title="Fixed" names={change.fixed} tone="text-emerald-300" />
              <ChangeList title="Added tests" names={change.added} tone="text-slate-300" />
              <ChangeList title="Removed tests" names={change.removed} tone="text-slate-300" />
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">
              Nothing changed.{change.still_failing?.length ? ` ${change.still_failing.length} test${change.still_failing.length === 1 ? ' is' : 's are'} still failing.` : ''}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function SchedulesApp({ user, onLogout }) {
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
    <ModuleLayout
      title="Release"
      subtitle="Schedules · suites that re-run on a timer"
      user={user}
      onLogout={onLogout}
      headerControls={<AreaTabs tabs={RELEASE_AREA_TABS} />}
      className="text-white"
    >
      <main className="max-w-5xl mx-auto px-6 py-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2"><CalendarClock size={22} className="text-blue-300" /> Schedules</h1>
          <p className="mt-1 text-sm text-slate-400">
            A saved suite is re-run by the server every hour, day or week. Each run is compared with the one before it and recorded in Test History.
          </p>
          {data && (
            <p className="mt-1 text-sm text-slate-400" data-testid="schedule-alert-note">
              {data.alerts_available
                ? <>When a scheduled run starts failing, cannot run, or passes again, an email goes to <span className="text-slate-200">{data.alert_email}</span>.</>
                : 'Email alerts are not available on this server, so check this page for failures.'}
            </p>
          )}
        </div>

        {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
        {!data && !error && <p className="text-sm text-slate-400">Loading…</p>}

        {data && (
          <>
            <section className="rounded-2xl border border-slate-700/60 bg-slate-900/50 p-5">
              <h2 className="text-sm font-semibold text-white">Schedule a suite</h2>
              {data.suites.length === 0 ? (
                <div className="mt-2 text-sm text-slate-400">
                  You have no saved suites yet. Run API Testing and use “Save as CI suite” on the results step.{' '}
                  <button type="button" onClick={() => navigate('/functional')} className="text-blue-300 hover:text-white underline">Go to API Testing</button>
                </div>
              ) : free.length === 0 ? (
                <p className="mt-2 text-sm text-slate-400">Every saved suite already has a schedule.</p>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <select value={chosen} onChange={(e) => setSuiteId(e.target.value)} aria-label="Suite"
                          className="px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-lg text-sm text-white min-w-[16rem]">
                    {free.map((s) => <option key={s.suite_id} value={s.suite_id}>{s.suite_name}</option>)}
                  </select>
                  <select value={interval} onChange={(e) => setIntervalName(e.target.value)} aria-label="How often"
                          className="px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-lg text-sm text-white capitalize">
                    {data.intervals.map((i) => <option key={i} value={i}>{i}</option>)}
                  </select>
                  <button type="button" disabled={busyId === 'new' || data.schedules.length >= data.max_schedules}
                          onClick={() => act('new', () => send('/schedules', 'POST', { suite_id: chosen, interval }))}
                          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white disabled:opacity-40">
                    Add schedule
                  </button>
                  <span className="text-xs text-slate-500">{data.schedules.length} of {data.max_schedules} used</span>
                </div>
              )}
            </section>

            <section className="space-y-4">
              {data.schedules.length === 0 && data.suites.length > 0 && (
                <p className="text-sm text-slate-500">Nothing is scheduled yet.</p>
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
      </main>
    </ModuleLayout>
  );
}
