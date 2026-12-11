import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, Clock, GitBranch, RefreshCw,
  ShieldAlert, ShieldCheck, XCircle,
} from 'lucide-react';
import Page from './shell/Page.jsx';
import { Button, Select } from './ui';
import { apiFetch } from './lib/api.js';

// Release overview: "can I ship this API?", answered from what has already been
// run. This page never runs a test itself; every tile links to the area that does.

const VERDICT_STYLE = {
  ready:     { Icon: CheckCircle2,  box: 'border-fq-pass bg-fq-pass-bg', text: 'text-fq-pass' },
  attention: { Icon: AlertTriangle, box: 'border-fq-warn bg-fq-warn-bg',     text: 'text-fq-warn' },
  blocked:   { Icon: ShieldAlert,   box: 'border-fq-fail-line bg-fq-fail-bg',         text: 'text-fq-fail' },
  untested:  { Icon: CircleDashed,  box: 'border-fq-line-strong bg-fq-raised',     text: 'text-fq-soft' },
};

const STATUS_STYLE = {
  pass: { Icon: CheckCircle2, text: 'text-fq-pass', label: 'Passing',    ring: 'border-fq-pass' },
  fail: { Icon: XCircle,      text: 'text-fq-fail',     label: 'Failing',    ring: 'border-fq-fail-line' },
  none: { Icon: CircleDashed, text: 'text-fq-muted',   label: 'Not tested', ring: 'border-fq-line' },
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
    <div className={`rounded-md border ${s.ring} bg-fq-panel p-4 flex flex-col gap-3`} data-testid={`area-${area.key}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-semibold text-fq-text">{area.label}</h3>
          <p className="text-xs text-fq-muted mt-0.5">{area.what}</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${s.text}`}>
          <s.Icon size={15} /> {s.label}
        </span>
      </div>

      {area.checks.length > 0 ? (
        <ul className="space-y-1.5">
          {area.checks.map((c) => (
            <li key={c.label} className="flex items-center justify-between gap-3 text-xs">
              <span className={c.status === 'fail' ? 'text-fq-fail' : 'text-fq-soft'}>{c.label}</span>
              <span className="text-fq-muted whitespace-nowrap">
                {c.total ? `${c.passed}/${c.total} passed · ` : ''}{ago(c.executed_at)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-fq-muted">Nothing has been run in this area for this API.</p>
      )}

      <div className="mt-auto flex items-center justify-between pt-1">
        {area.stale ? (
          <span className="inline-flex items-center gap-1 text-xs text-fq-warn"><Clock size={12} /> Out of date</span>
        ) : <span />}
        <button
          type="button" onClick={() => onOpen(area.route)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-fq-link hover:text-fq-text transition-colors"
        >
          {area.status === 'none' ? 'Run it' : 'Open'} <ArrowRight size={12} />
        </button>
      </div>
    </div>
  );
}

export default function ReleaseApp() {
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
    <Page
      title="Release overview"
      subtitle="From your last 90 days of runs. Nothing is run from this page."
      className="space-y-4"
      actions={(
        <>
          <label htmlFor="release-target" className="text-xs font-medium text-fq-muted">API</label>
          <Select
            id="release-target"
            className="!h-[26px] min-w-0 max-w-80 text-xs"
            value={data?.selected || ''}
            onChange={(e) => load(e.target.value)}
            disabled={loading || !data?.targets?.length}
          >
            {!data?.targets?.length && <option value="">No APIs tested yet</option>}
            {(data?.targets || []).map((t) => (
              <option key={t.host} value={t.host}>{t.host} — {t.runs} run{t.runs === 1 ? '' : 's'}, last {ago(t.last_activity)}</option>
            ))}
          </Select>
          <Button variant="outline" size="sm" onClick={() => load(data?.selected)} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
          </Button>
        </>
      )}
    >

        {error && <p className="text-[13px] text-fq-fail">{error}</p>}

        {data && (
          <>
            {/* Verdict */}
            <section className={`rounded-md border ${v.box} p-4`} data-testid="release-verdict" data-level={verdict.level}>
              <div className="flex items-start gap-4">
                <v.Icon size={22} className={`${v.text} flex-shrink-0 mt-0.5`} />
                <div className="min-w-0">
                  <h2 className={`text-base font-semibold ${v.text}`}>{verdict.title}</h2>
                  {data.selected && (
                    <p className="text-[13px] text-fq-muted mt-1">
                      {data.selected} · {data.covered} of {data.of} areas tested
                    </p>
                  )}
                  <ul className="mt-3 space-y-1.5">
                    {verdict.reasons.map((reason) => (
                      <li key={reason} className="text-[13px] text-fq-soft flex gap-2">
                        <span className="text-fq-muted">•</span><span>{reason}</span>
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
                  <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-fq-muted">Test areas</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {data.areas.map((area) => <AreaTile key={area.key} area={area} onOpen={navigate} />)}
                  </div>
                </section>

                {/* Gate + pipeline */}
                <section className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="rounded-md border border-fq-line bg-fq-panel p-4 flex flex-col gap-3" data-testid="release-gate">
                    <div className="flex items-center gap-2">
                      <ShieldCheck size={16} className="text-fq-shield" />
                      <h3 className="text-[13px] font-semibold text-fq-text">Production Gate</h3>
                    </div>
                    {data.gate ? (
                      <p className="text-[13px] text-fq-soft">
                        Last run: <span className="font-semibold text-fq-text">{data.gate.decision}</span> with a score
                        of <span className="font-semibold text-fq-text">{data.gate.score}/100</span>, {ago(data.gate.executed_at)}
                        {data.gate.stale && <span className="text-fq-warn"> (out of date)</span>}.
                      </p>
                    ) : (
                      <p className="text-[13px] text-fq-muted">
                        The gate runs health, security, load, functional, rate-limit and data-integrity suites in one
                        pass and gives a deploy decision. It has not been run for this API.
                      </p>
                    )}
                    <button
                      type="button" onClick={() => navigate('/prod-gate')}
                      className="mt-auto self-start inline-flex items-center gap-1 text-xs font-semibold text-fq-link hover:text-fq-text"
                    >
                      {data.gate ? 'Run the gate again' : 'Run the gate'} <ArrowRight size={12} />
                    </button>
                  </div>

                  <div className="rounded-md border border-fq-line bg-fq-panel p-4 flex flex-col gap-3" data-testid="release-ci">
                    <div className="flex items-center gap-2">
                      <GitBranch size={16} className="text-fq-link" />
                      <h3 className="text-[13px] font-semibold text-fq-text">CI/CD pipeline</h3>
                    </div>
                    {data.ci.suites === 0 ? (
                      <p className="text-[13px] text-fq-muted">
                        No suite is saved for this API. Run API Testing and use “Save as CI suite” on the results step,
                        then trigger it from your pipeline.
                      </p>
                    ) : data.ci.last_run ? (
                      <p className="text-[13px] text-fq-soft">
                        {data.ci.suites} suite{data.ci.suites === 1 ? '' : 's'} saved. Last pipeline run of
                        “{data.ci.last_run.suite_name}”:{' '}
                        <span className={`font-semibold ${data.ci.last_run.status === 'passed' ? 'text-fq-pass' : data.ci.last_run.status === 'failed' || data.ci.last_run.status === 'error' ? 'text-fq-fail' : 'text-fq-text'}`}>
                          {data.ci.last_run.status}
                        </span>
                        {data.ci.last_run.branch ? ` on ${data.ci.last_run.branch}` : ''}, {ago(data.ci.last_run.created_at)}.
                      </p>
                    ) : (
                      <p className="text-[13px] text-fq-muted">
                        {data.ci.suites} suite{data.ci.suites === 1 ? '' : 's'} saved, but no pipeline has triggered
                        {data.ci.suites === 1 ? ' it' : ' them'} yet.
                      </p>
                    )}
                    <button
                      type="button" onClick={() => navigate('/ci-trigger')}
                      className="mt-auto self-start inline-flex items-center gap-1 text-xs font-semibold text-fq-link hover:text-fq-text"
                    >
                      Set up the pipeline <ArrowRight size={12} />
                    </button>
                  </div>
                </section>

                <p className="text-xs text-fq-muted leading-relaxed">
                  How the verdict is decided: open Shield findings or a “DO NOT DEPLOY” gate decision block a release.
                  Any other failing area, a “NEEDS ATTENTION” gate decision, a failed pipeline run, results older
                  than {data.stale_after_days} days, or no API Testing run at all ask for attention. Areas that were
                  never run are listed but do not block.
                </p>
              </>
            ) : (
              <div className="flex flex-wrap gap-3">
                <Button variant="primary" onClick={() => navigate('/auto-discovery')}>Start with a scan</Button>
                <Button variant="outline" onClick={() => navigate('/functional')}>Go to API Testing</Button>
              </div>
            )}
          </>
        )}
    </Page>
  );
}
