import React, { useState, useEffect, useCallback } from 'react';
import { BarChart3, Clock, Link2, Copy, Share2 } from 'lucide-react';

import { API_BASE_URL } from './lib/api.js';
import TicketButton from './components/TicketButton.jsx';
import Page from './shell/Page.jsx';
import { Badge, Button, Panel, cx } from './ui';

// ── module metadata ──────────────────────────────────────────────
const MODULE_META = {
  functional:       { label: 'Functional' },
  smoke:            { label: 'Smoke' },
  performance:      { label: 'Performance' },
  chaos:            { label: 'Chaos' },
  fuzz:             { label: 'Fuzz' },
  regression:       { label: 'Regression' },
  contract:         { label: 'Contract' },
  graphql:          { label: 'GraphQL' },
  'auto-discovery': { label: 'Auto Discovery' },
  'vibe-testing':   { label: 'Vibe Testing' },
  'flow-builder':   { label: 'Flow Builder' },
  integration:      { label: 'Integration' },
  'production-gate':{ label: 'Production Gate' },
  shield:           { label: 'Shield' },
  scheduled:        { label: 'Saved suite' },
  ci:               { label: 'CI run' },
};

function moduleMeta(mod) {
  return MODULE_META[mod] || { label: mod };
}

function relativeTime(isoString) {
  const diff = (Date.now() - new Date(isoString).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

// ── tiny inline SVG bar chart (7-day trend) ─────────────────────
function TrendChart({ trend }) {
  if (!trend || trend.length === 0) return null;

  const maxVal = Math.max(...trend.map(d => d.passed + d.failed), 1);
  const W = 420, H = 80, barW = 40, gap = 20;

  return (
    <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full" style={{ maxWidth: W }}>
      {trend.map((d, i) => {
        const totalH = ((d.passed + d.failed) / maxVal) * H;
        const passH  = (d.passed / maxVal) * H;
        const failH  = totalH - passH;
        const x = i * (barW + gap);
        const label = d.date.slice(5); // MM-DD

        return (
          <g key={d.date}>
            {/* fail portion (bottom) */}
            {failH > 0 && (
              <rect x={x} y={H - totalH} width={barW} height={failH}
                fill="var(--fq-fail)" opacity="0.8" rx="2" />
            )}
            {/* pass portion (top) */}
            {passH > 0 && (
              <rect x={x} y={H - totalH + failH} width={barW} height={passH}
                fill="var(--fq-pass)" opacity="0.8" rx="2" />
            )}
            {/* date label */}
            <text x={x + barW / 2} y={H + 16} textAnchor="middle"
              fontSize="10" fill="var(--fq-muted)">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ── main component ───────────────────────────────────────────────
export default function TestHistoryApp() {
  const [stats, setStats]       = useState(null);
  const [runs, setRuns]         = useState([]);
  const [total, setTotal]       = useState(0);
  const [page, setPage]         = useState(1);
  // /history?module=ci (the link a CI run returns) opens on that module.
  const [module, setModule]     = useState(() => new URLSearchParams(window.location.search).get('module') || '');
  const [loading, setLoading]   = useState(true);
  const [runsLoading, setRunsLoading] = useState(false);
  const [dashSharing, setDashSharing] = useState(false);
  const [dashCopied, setDashCopied]   = useState(false);
  const [tickets, setTickets]         = useState([]);   // GitHub / Jira issues already created from runs

  const authHeaders = () => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${localStorage.getItem('token')}`
  });

  const handleShareDashboard = async () => {
    setDashSharing(true);
    try {
      const res = await fetch(`${API_BASE_URL}/dashboard/share`, {
        method: 'POST',
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.success) {
        const url = `${window.location.origin}/dashboard/${data.token}`;
        await navigator.clipboard.writeText(url);
        setDashCopied(true);
        setTimeout(() => setDashCopied(false), 3000);
      }
    } catch {
      // silently ignore
    } finally {
      setDashSharing(false);
    }
  };

  // fetch summary stats once
  useEffect(() => {
    fetch(`${API_BASE_URL}/history/stats`, { headers: authHeaders() })
      .then(r => r.json())
      .then(d => { if (d.success) setStats(d); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // fetch runs when module filter or page changes
  const fetchRuns = useCallback(() => {
    setRunsLoading(true);
    const params = new URLSearchParams({ page, limit: 20 });
    if (module) params.set('module', module);

    fetch(`${API_BASE_URL}/history/runs?${params}`, { headers: authHeaders() })
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setRuns(d.runs);
          setTotal(d.total);
        }
      })
      .catch(() => {})
      .finally(() => setRunsLoading(false));
  }, [module, page]);

  useEffect(() => { fetchRuns(); }, [fetchRuns]);

  useEffect(() => {
    fetch(`${API_BASE_URL}/tickets`, { headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } })
      .then(r => (r.ok ? r.json() : { tickets: [] }))
      .then(d => setTickets(d.tickets || []))
      .catch(() => {});
  }, []);

  // reset to page 1 when module filter changes
  const handleModuleChange = (mod) => {
    setModule(mod);
    setPage(1);
  };

  const totalPages = Math.ceil(total / 20);

  return (
    <Page
      title="Test History"
      subtitle="Every run, from every module"
      width="max-w-7xl"
      className="space-y-4"
      actions={(
        <Button variant="outline" size="sm" onClick={handleShareDashboard} disabled={dashSharing} className={dashCopied ? 'text-fq-pass' : undefined}>
          {dashCopied ? <><Copy size={12} /> Link copied</> : <><Share2 size={12} /> Share dashboard</>}
        </Button>
      )}
    >
        {/* ── Summary Cards ── */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-[68px] rounded-md bg-fq-panel animate-pulse" />
            ))}
          </div>
        ) : stats ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="Total runs" value={stats.total_runs} />
            <StatCard label="Pass rate" value={`${stats.pass_rate}%`} sub={`${stats.total_passed} passed`} />
            <StatCard label="Failed checks" value={stats.total_failed} sub="across all modules" tone={stats.total_failed ? 'text-fq-fail' : undefined} />
            <StatCard label="Modules used" value={Object.keys(stats.modules || {}).length} />
          </div>
        ) : (
          <p className="text-fq-muted">The summary could not be loaded.</p>
        )}

        {/* ── 7-Day Trend ── */}
        {stats?.daily_trend && (
          <Panel
            title="Last 7 days"
            actions={(
              <div className="flex items-center gap-3 text-xs text-fq-muted">
                <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-fq-pass" /> Passed</span>
                <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-fq-fail" /> Failed</span>
              </div>
            )}
          >
            <TrendChart trend={stats.daily_trend} />
          </Panel>
        )}

        {/* ── Module Filter Tabs ── */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by module">
          {['', ...Object.keys(MODULE_META)].map(mod => {
            const active = module === mod;
            const meta = mod ? moduleMeta(mod) : { label: 'All' };
            return (
              <button
                key={mod || 'all'}
                type="button"
                aria-pressed={active}
                onClick={() => handleModuleChange(mod)}
                className={cx(
                  'h-[26px] rounded border px-2.5 text-xs transition-colors',
                  active ? 'border-fq-line-strong bg-fq-selected font-semibold text-fq-text' : 'border-fq-line text-fq-muted hover:bg-fq-raised hover:text-fq-text',
                )}
              >
                {meta.label}
                {mod && stats?.modules?.[mod]
                  ? <span className="ml-1.5 text-fq-muted">{stats.modules[mod]}</span>
                  : null}
              </button>
            );
          })}
        </div>

        {/* ── Runs List ── */}
        {runsLoading ? (
          <div className="space-y-1.5">
            {[...Array(5)].map((_, i) => <div key={i} className="h-11 rounded bg-fq-panel animate-pulse" />)}
          </div>
        ) : runs.length === 0 ? (
          <EmptyState module={module} />
        ) : (
          <div className="divide-y divide-fq-line overflow-hidden rounded-md border border-fq-line bg-fq-panel">
            {runs.map(run => (
              <RunRow key={run.session_id} run={run} tickets={tickets.filter(t => t.session_id === run.session_id)} />
            ))}
          </div>
        )}

        {/* ── Pagination ── */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3">
            <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Previous</Button>
            <span className="text-xs text-fq-muted">Page {page} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page === totalPages} onClick={() => setPage(p => p + 1)}>Next</Button>
          </div>
        )}
    </Page>
  );
}

// ── sub-components ───────────────────────────────────────────────

function StatCard({ label, value, sub, tone }) {
  return (
    <div className="rounded-md border border-fq-line bg-fq-panel px-4 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-fq-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className={cx('text-xl font-semibold', tone)}>{value}</span>
        {sub && <span className="text-xs text-fq-muted">{sub}</span>}
      </div>
    </div>
  );
}

function RunRow({ run, tickets = [] }) {
  const meta = moduleMeta(run.module);
  const passRate = run.total_tests > 0
    ? Math.round((run.passed / run.total_tests) * 100)
    : 0;
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied]   = useState(false);

  const handleShare = async () => {
    setSharing(true);
    try {
      const res = await fetch(`${API_BASE_URL}/history/runs/${run.session_id}/share`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!res.ok) throw new Error('Failed');
      const data = await res.json();
      const url = `${window.location.origin}/report/${data.share_token}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // silently ignore — clipboard may not be available in non-https
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 hover:bg-fq-raised" data-testid="history-run">
      <Badge tone={run.overall_status === 'PASS' ? 'pass' : 'fail'} className="w-14 justify-center">{run.overall_status === 'PASS' ? 'Pass' : 'Fail'}</Badge>

      <span className="w-28 flex-shrink-0 truncate text-xs text-fq-soft">{meta.label}</span>

      <div className="min-w-0 flex-1">
        <p className="truncate font-fq-mono text-xs text-fq-text">
          {run.result_json?.suite_name ? <span className="font-fq text-fq-muted">{run.result_json.suite_name} · </span> : null}
          {run.api_url}
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-fq-muted">
          <Clock size={11} /> {relativeTime(run.executed_at)}
          {run.module === 'ci' && run.result_json?.branch ? <span className="ml-2 font-fq-mono">{run.result_json.branch}{run.result_json.commit_sha ? ` @ ${run.result_json.commit_sha.slice(0, 7)}` : ''}</span> : null}
        </p>
      </div>

      <div className="flex flex-shrink-0 items-center gap-3 text-xs">
        <span className="text-fq-muted">{run.total_tests} tests</span>
        <span className="text-fq-pass">{run.passed} passed</span>
        <span className={run.failed ? 'text-fq-fail' : 'text-fq-muted'}>{run.failed} failed</span>
        <span className={`w-10 text-right font-semibold ${passRate === 100 ? 'text-fq-pass' : passRate >= 50 ? 'text-fq-warn' : 'text-fq-fail'}`}>{passRate}%</span>
      </div>

      {/* A failing run can become a GitHub or Jira issue */}
      {run.overall_status !== 'PASS' && <TicketButton sessionId={run.session_id} tickets={tickets} />}

      <Button variant="outline" size="sm" onClick={handleShare} disabled={sharing} title="Copy a shareable link" className={copied ? 'text-fq-pass' : undefined}>
        {copied ? <><Copy size={12} /> Copied</> : <><Link2 size={12} /> Share</>}
      </Button>
    </div>
  );
}

function EmptyState({ module }) {
  return (
    <div className="rounded-md border border-fq-line bg-fq-panel py-12 text-center">
      <BarChart3 size={28} className="mx-auto mb-3 text-fq-muted" />
      <p className="font-medium">No runs yet</p>
      <p className="mt-1 text-xs text-fq-muted">
        {module
          ? `No ${moduleMeta(module).label} runs recorded.`
          : 'Run any test module and your history will appear here.'}
      </p>
    </div>
  );
}
