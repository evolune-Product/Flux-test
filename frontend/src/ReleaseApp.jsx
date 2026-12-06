import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, Clock, GitBranch, RefreshCw,
  ShieldAlert, ShieldCheck, XCircle,
} from 'lucide-react';
import ModuleLayout from './components/ModuleLayout';
import AreaTabs from './components/AreaTabs.jsx';
import { RELEASE_AREA_TABS } from './lib/areas.js';
import { apiFetch } from './lib/api.js';

// Release overview: "can I ship this API?", answered from what has already been
// run. This page never runs a test itself; every tile links to the area that does.

const VERDICT_STYLE = {
  ready:     { Icon: CheckCircle2,  box: 'border-emerald-500/40 bg-emerald-500/10', text: 'text-emerald-300' },
  attention: { Icon: AlertTriangle, box: 'border-amber-500/40 bg-amber-500/10',     text: 'text-amber-300' },
  blocked:   { Icon: ShieldAlert,   box: 'border-red-500/40 bg-red-500/10',         text: 'text-red-300' },
  untested:  { Icon: CircleDashed,  box: 'border-slate-600/60 bg-slate-800/40',     text: 'text-slate-300' },
};

const STATUS_STYLE = {
  pass: { Icon: CheckCircle2, text: 'text-emerald-400', label: 'Passing',    ring: 'border-emerald-500/30' },
  fail: { Icon: XCircle,      text: 'text-red-400',     label: 'Failing',    ring: 'border-red-500/40' },
  none: { Icon: CircleDashed, text: 'text-slate-500',   label: 'Not tested', ring: 'border-slate-700/60' },
};

function ago(iso) {
  if (!iso) return '';
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  if (seconds < 90) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} d ago`;
}

function AreaTile({ area, onOpen }) {
  const s = STATUS_STYLE[area.status] || STATUS_STYLE.none;
  return (
    <div className={`rounded-2xl border ${s.ring} bg-slate-900/50 p-5 flex flex-col gap-3`} data-testid={`area-${area.key}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white">{area.label}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{area.what}</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${s.text}`}>
          <s.Icon size={15} /> {s.label}
        </span>
      </div>

      {area.checks.length > 0 ? (
        <ul className="space-y-1.5">
          {area.checks.map((c) => (
            <li key={c.label} className="flex items-center justify-between gap-3 text-xs">
              <span className={c.status === 'fail' ? 'text-red-300' : 'text-slate-300'}>{c.label}</span>
              <span className="text-slate-500 whitespace-nowrap">
                {c.total ? `${c.passed}/${c.total} passed · ` : ''}{ago(c.executed_at)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-500">Nothing has been run in this area for this API.</p>
      )}

      <div className="mt-auto flex items-center justify-between pt-1">
        {area.stale ? (
          <span className="inline-flex items-center gap-1 text-xs text-amber-300"><Clock size={12} /> Out of date</span>
        ) : <span />}
        <button
          type="button" onClick={() => onOpen(area.route)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-300 hover:text-white transition-colors"
        >
          {area.status === 'none' ? 'Run it' : 'Open'} <ArrowRight size={12} />
        </button>
      </div>
    </div>
  );
}

export default function ReleaseApp({ user, onLogout }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (host) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/release/overview${host ? `?host=${encodeURIComponent(host)}` : ''}`);
      if (!res.ok) throw new Error('The overview could not be loaded.');
      setData(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // /release?host=api.example.com (from the command bar) opens on that API.
  useEffect(() => { load(new URLSearchParams(window.location.search).get('host') || undefined); }, [load]);

  const verdict = data?.verdict;
  const v = VERDICT_STYLE[verdict?.level] || VERDICT_STYLE.untested;

  return (
    <ModuleLayout
      title="Release"
      subtitle="Can this API ship?"
      user={user}
      onLogout={onLogout}
      headerControls={<AreaTabs tabs={RELEASE_AREA_TABS} />}
      className="text-white"
    >
      <main className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Which API */}
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="release-target" className="text-sm font-semibold text-slate-400">API</label>
          <select
            id="release-target"
            className="px-3 py-2 bg-slate-900/60 border border-slate-700/70 rounded-lg text-sm text-white outline-none focus:border-blue-500/60 min-w-[16rem]"
            value={data?.selected || ''}
            onChange={(e) => load(e.target.value)}
            disabled={loading || !data?.targets?.length}
          >
            {!data?.targets?.length && <option value="">No APIs tested yet</option>}
            {(data?.targets || []).map((t) => (
              <option key={t.host} value={t.host}>{t.host} — {t.runs} run{t.runs === 1 ? '' : 's'}, last {ago(t.last_activity)}</option>
            ))}
          </select>
          <button
            type="button" onClick={() => load(data?.selected)} disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-600/60 text-slate-300 hover:text-white hover:bg-white/5 disabled:opacity-40"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <p className="text-xs text-slate-500">Built from your last 90 days of runs. Nothing is run from this page.</p>
        </div>

        {error && <p className="text-sm text-red-300">{error}</p>}

        {data && (
          <>
            {/* Verdict */}
            <section className={`rounded-2xl border ${v.box} p-6`} data-testid="release-verdict" data-level={verdict.level}>
              <div className="flex items-start gap-4">
                <v.Icon size={30} className={`${v.text} flex-shrink-0 mt-0.5`} />
                <div className="min-w-0">
                  <h1 className={`text-2xl font-bold ${v.text}`}>{verdict.title}</h1>
                  {data.selected && (
                    <p className="text-sm text-slate-400 mt-1">
                      {data.selected} · {data.covered} of {data.of} areas tested
                    </p>
                  )}
                  <ul className="mt-3 space-y-1.5">
                    {verdict.reasons.map((reason) => (
                      <li key={reason} className="text-sm text-slate-200 flex gap-2">
                        <span className="text-slate-500">•</span><span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {data.selected ? (
              <>
                {/* Areas */}
                <section>
                  <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wide mb-3">Test areas</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {data.areas.map((area) => <AreaTile key={area.key} area={area} onOpen={navigate} />)}
                  </div>
                </section>

                {/* Gate + pipeline */}
                <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-slate-700/60 bg-slate-900/50 p-5 flex flex-col gap-3" data-testid="release-gate">
                    <div className="flex items-center gap-2">
                      <ShieldCheck size={18} className="text-violet-300" />
                      <h3 className="text-base font-bold text-white">Production Gate</h3>
                    </div>
                    {data.gate ? (
                      <p className="text-sm text-slate-300">
                        Last run: <span className="font-semibold text-white">{data.gate.decision}</span> with a score
                        of <span className="font-semibold text-white">{data.gate.score}/100</span>, {ago(data.gate.executed_at)}
                        {data.gate.stale && <span className="text-amber-300"> (out of date)</span>}.
                      </p>
                    ) : (
                      <p className="text-sm text-slate-400">
                        The gate runs health, security, load, functional, rate-limit and data-integrity suites in one
                        pass and gives a deploy decision. It has not been run for this API.
                      </p>
                    )}
                    <button
                      type="button" onClick={() => navigate('/prod-gate')}
                      className="mt-auto self-start inline-flex items-center gap-1 text-xs font-semibold text-blue-300 hover:text-white"
                    >
                      {data.gate ? 'Run the gate again' : 'Run the gate'} <ArrowRight size={12} />
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-700/60 bg-slate-900/50 p-5 flex flex-col gap-3" data-testid="release-ci">
                    <div className="flex items-center gap-2">
                      <GitBranch size={18} className="text-sky-300" />
                      <h3 className="text-base font-bold text-white">CI/CD pipeline</h3>
                    </div>
                    {data.ci.suites === 0 ? (
                      <p className="text-sm text-slate-400">
                        No suite is saved for this API. Run API Testing and use “Save as CI suite” on the results step,
                        then trigger it from your pipeline.
                      </p>
                    ) : data.ci.last_run ? (
                      <p className="text-sm text-slate-300">
                        {data.ci.suites} suite{data.ci.suites === 1 ? '' : 's'} saved. Last pipeline run of
                        “{data.ci.last_run.suite_name}”:{' '}
                        <span className={`font-semibold ${data.ci.last_run.status === 'passed' ? 'text-emerald-300' : data.ci.last_run.status === 'failed' || data.ci.last_run.status === 'error' ? 'text-red-300' : 'text-white'}`}>
                          {data.ci.last_run.status}
                        </span>
                        {data.ci.last_run.branch ? ` on ${data.ci.last_run.branch}` : ''}, {ago(data.ci.last_run.created_at)}.
                      </p>
                    ) : (
                      <p className="text-sm text-slate-400">
                        {data.ci.suites} suite{data.ci.suites === 1 ? '' : 's'} saved, but no pipeline has triggered
                        {data.ci.suites === 1 ? ' it' : ' them'} yet.
                      </p>
                    )}
                    <button
                      type="button" onClick={() => navigate('/ci-trigger')}
                      className="mt-auto self-start inline-flex items-center gap-1 text-xs font-semibold text-blue-300 hover:text-white"
                    >
                      Set up the pipeline <ArrowRight size={12} />
                    </button>
                  </div>
                </section>

                <p className="text-xs text-slate-500 leading-relaxed">
                  How the verdict is decided: open Shield findings or a “DO NOT DEPLOY” gate decision block a release.
                  Any other failing area, a “NEEDS ATTENTION” gate decision, a failed pipeline run, results older
                  than {data.stale_after_days} days, or no API Testing run at all ask for attention. Areas that were
                  never run are listed but do not block.
                </p>
              </>
            ) : (
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => navigate('/auto-discovery')}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold">Start with a scan</button>
                <button type="button" onClick={() => navigate('/functional')}
                  className="px-4 py-2.5 rounded-xl border border-slate-600/60 text-sm font-semibold text-slate-200 hover:bg-white/5">Go to API Testing</button>
              </div>
            )}
          </>
        )}
      </main>
    </ModuleLayout>
  );
}
