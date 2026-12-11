import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle, XCircle, BarChart3, Activity,
  Clock, Zap, RefreshCw, Shield, ExternalLink, AlertTriangle
} from 'lucide-react';

import { API_BASE_URL } from './lib/api.js';
const REFRESH_INTERVAL = 30; // seconds

const MODULE_META = {
  functional:       { label: 'Functional',    color: '' },
  smoke:            { label: 'Smoke',          color: '' },
  performance:      { label: 'Performance',    color: '' },
  chaos:            { label: 'Chaos',          color: '' },
  fuzz:             { label: 'Fuzz',           color: '' },
  regression:       { label: 'Regression',     color: '' },
  contract:         { label: 'Contract',       color: '' },
  graphql:          { label: 'GraphQL',        color: '' },
  'auto-discovery': { label: 'Auto Discovery', color: '' },
  'vibe-testing':   { label: 'Vibe Testing',   color: '' },
};

function moduleMeta(mod) {
  return MODULE_META[mod] || { label: mod, color: '' };
}

function relativeTime(isoString) {
  const diff = (Date.now() - new Date(isoString).getTime()) / 1000;
  if (diff < 60)    return 'just now';
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function fmt(isoString) {
  return new Date(isoString).toLocaleString(undefined, {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

// ── Inline SVG trend chart (reused pattern) ──────────────────────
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
        const x      = i * (barW + gap);
        return (
          <g key={d.date}>
            {failH > 0 && <rect x={x} y={H - totalH} width={barW} height={failH} fill="var(--fq-fail)" opacity="0.7" rx="2" />}
            {passH > 0 && <rect x={x} y={H - totalH + failH} width={barW} height={passH} fill="var(--fq-pass)" opacity="0.7" rx="2" />}
            <text x={x + barW / 2} y={H + 16} textAnchor="middle" fontSize="10" fill="var(--fq-muted)">
              {d.date.slice(5)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ── Main component ────────────────────────────────────────────────
export default function SharedDashboardApp({ token }) {
  const [data, setData]         = useState(null);
  const [loading, setLoading]   = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [countdown, setCountdown] = useState(REFRESH_INTERVAL);
  const [refreshing, setRefreshing] = useState(false);

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await fetch(`${API_BASE_URL}/dashboard/${token}`);
      if (res.status === 404) { setNotFound(true); return; }
      const json = await res.json();
      if (json.success) {
        setData(json);
        setCountdown(REFRESH_INTERVAL);
      }
    } catch {
      if (!silent && !data) setNotFound(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- adding data would re-create fetchDashboard after every fetch and re-run the initial-fetch effect in a loop
  }, [token]);

  // Initial fetch
  useEffect(() => { fetchDashboard(false); }, [fetchDashboard]);

  // Auto-refresh countdown
  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          fetchDashboard(true);
          return REFRESH_INTERVAL;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [fetchDashboard]);

  // ── Loading ──────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-fq-app flex items-center justify-center">
        <div className="text-fq-muted text-[13px] animate-pulse">Loading dashboard...</div>
      </div>
    );
  }

  // ── Not found ────────────────────────────────────────────────────
  if (notFound || !data) {
    return (
      <div className="min-h-screen bg-fq-app flex items-center justify-center p-4">
        <div className="text-center max-w-sm">
          <AlertTriangle size={40} className="text-fq-warn mx-auto mb-4" />
          <h2 className="text-[15px] font-semibold text-fq-text mb-2">Dashboard not found</h2>
          <p className="text-fq-muted text-[13px]">This link may be invalid or the dashboard has been removed.</p>
        </div>
      </div>
    );
  }

  const passRate = data.pass_rate ?? 0;
  const moduleCount = Object.keys(data.modules || {}).length;

  return (
    <div className="min-h-screen bg-fq-app text-fq-text">

      {/* ── Top banner ── */}
      <div className="bg-fq-app border-b border-fq-line py-3 px-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between flex-wrap gap-3">
          <p className="text-[13px] text-fq-soft">
            <span className="font-semibold bg-fq-app text-fq-text">
              Flasqo
            </span>
            {' '}· Live Testing Dashboard shared by{' '}
            <span className="text-fq-text font-semibold">{data.username}</span>
          </p>
          <div className="flex items-center gap-2 text-xs text-fq-muted">
            {refreshing ? (
              <RefreshCw size={12} className="animate-spin text-fq-link" />
            ) : (
              <Clock size={12} />
            )}
            <span>
              {refreshing ? 'Refreshing...' : `Refreshes in ${countdown}s`}
            </span>
            <button
              onClick={() => fetchDashboard(true)}
              className="ml-2 px-2 py-1 rounded-md bg-fq-raised hover:bg-fq-selected transition-colors"
            >
              Refresh now
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">

        {/* ── Page title ── */}
        <div>
          <h1 className="text-[13px] font-semibold text-fq-text">Test Dashboard</h1>
          <p className="text-fq-muted text-[13px] mt-1">
            Last updated {fmt(data.refreshed_at)}
          </p>
        </div>

        {/* ── Summary stat cards ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard
            icon={<BarChart3 size={20} className="text-fq-link" />}
            label="Total Runs"
            value={data.total_runs}
          />
          <StatCard
            icon={<CheckCircle size={20} className="text-fq-pass" />}
            label="Pass Rate"
            value={`${passRate}%`}
            sub={`${data.total_passed} passed`}
            valueClass={passRate === 100 ? 'text-fq-pass' : passRate >= 50 ? 'text-fq-warn' : 'text-fq-fail'}
          />
          <StatCard
            icon={<XCircle size={20} className="text-fq-fail" />}
            label="Total Failed"
            value={data.total_failed}
            valueClass={data.total_failed > 0 ? 'text-fq-fail' : 'text-fq-text'}
          />
          <StatCard
            icon={<Activity size={20} className="text-fq-shield" />}
            label="Modules Active"
            value={moduleCount}
          />
        </div>

        {/* ── Module breakdown ── */}
        {moduleCount > 0 && (
          <div className="bg-fq-raised border border-fq-line rounded-md p-4">
            <h2 className="text-[13px] font-semibold text-fq-soft uppercase tracking-wider mb-4">
              Modules Used
            </h2>
            <div className="flex flex-wrap gap-2">
              {Object.entries(data.modules).map(([mod, count]) => {
                const meta = moduleMeta(mod);
                return (
                  <div
                    key={mod}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold bg-gradient-to-r ${meta.color} text-fq-text flex items-center gap-1.5`}
                  >
                    {meta.label}
                    <span className="bg-fq-selected rounded px-1.5 py-0.5 text-[10px]">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── 7-day trend ── */}
        {data.daily_trend && (
          <div className="bg-fq-raised border border-fq-line rounded-md p-4">
            <div className="flex items-center gap-2 mb-4">
              <Zap size={16} className="text-fq-warn" />
              <span className="text-[13px] font-semibold text-fq-soft">7-Day Test Trend</span>
              <div className="flex items-center gap-3 ml-auto text-xs text-fq-muted">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-fq-pass inline-block opacity-70" /> Passed
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-fq-fail inline-block opacity-70" /> Failed
                </span>
              </div>
            </div>
            <TrendChart trend={data.daily_trend} />
          </div>
        )}

        {/* ── Pass rate bar ── */}
        <div className="bg-fq-raised border border-fq-line rounded-md p-4">
          <div className="flex justify-between text-xs text-fq-muted mb-2">
            <span>Overall pass rate</span>
            <span>{passRate}%</span>
          </div>
          <div className="w-full h-3 bg-fq-selected rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ${
                passRate === 100 ? 'bg-fq-pass' : passRate >= 50 ? 'bg-fq-warn' : 'bg-fq-fail'
              }`}
              style={{ width: `${passRate}%` }}
            />
          </div>
        </div>

        {/* ── Recent runs ── */}
        <div>
          <h2 className="text-[13px] font-semibold text-fq-soft uppercase tracking-wider mb-4">
            Recent Runs
          </h2>
          {data.recent_runs.length === 0 ? (
            <div className="text-center py-12 bg-fq-raised border border-fq-line rounded-md">
              <BarChart3 size={36} className="text-fq-muted mx-auto mb-3" />
              <p className="text-fq-muted text-[13px]">No runs recorded yet</p>
            </div>
          ) : (
            <div className="space-y-2">
              {data.recent_runs.map(run => {
                const meta     = moduleMeta(run.module);
                const pr       = run.total_tests > 0
                  ? Math.round((run.passed / run.total_tests) * 100) : 0;
                return (
                  <div
                    key={run.session_id}
                    className="bg-fq-raised border border-fq-line rounded px-5 py-4 flex items-center gap-4 hover:border-fq-line-strong transition-colors"
                  >
                    {/* status bar */}
                    <div className={`w-1.5 h-10 rounded-full flex-shrink-0 ${run.overall_status === 'PASS' ? 'bg-fq-pass' : 'bg-fq-fail'}`} />

                    {/* module badge */}
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full bg-gradient-to-r ${meta.color} text-fq-text flex-shrink-0`}>
                      {meta.label}
                    </span>

                    {/* URL + time */}
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] text-fq-soft truncate">{run.api_url}</p>
                      <p className="text-xs text-fq-muted mt-0.5 flex items-center gap-1">
                        <Clock size={10} /> {relativeTime(run.executed_at)}
                      </p>
                    </div>

                    {/* stats */}
                    <div className="flex items-center gap-3 flex-shrink-0 text-xs">
                      <span className="text-fq-muted">{run.total_tests} tests</span>
                      <span className="text-fq-pass">{run.passed}✓</span>
                      <span className="text-fq-fail">{run.failed}✗</span>
                      <span className={`font-semibold ${pr === 100 ? 'text-fq-pass' : pr >= 50 ? 'text-fq-warn' : 'text-fq-fail'}`}>
                        {pr}%
                      </span>
                    </div>

                    {/* overall badge */}
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0 ${
                      run.overall_status === 'PASS'
                        ? 'bg-fq-pass-bg text-fq-pass border border-fq-pass'
                        : 'bg-fq-fail-bg text-fq-fail border border-fq-fail-line'
                    }`}>
                      {run.overall_status}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── CTA ── */}
        <div className="text-center border-t border-fq-line pt-8">
          <p className="text-fq-muted text-[13px] mb-4">
            Want to run your own API tests and share a live dashboard like this?
          </p>
          <a
            href="/"
            className="inline-flex items-center gap-2 px-4 py-3 bg-fq-app rounded text-[13px] font-semibold transition-all shadow-lg"
          >
            <Shield size={16} />
            Try Flasqo for free
            <ExternalLink size={14} />
          </a>
          <p className="text-fq-muted text-xs mt-4">No credit card required</p>
        </div>

      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────
function StatCard({ icon, label, value, sub, valueClass = 'text-fq-text' }) {
  return (
    <div className="bg-fq-raised border border-fq-line rounded-md p-4 flex flex-col gap-2">
      <div className="flex items-center gap-2 text-fq-muted text-xs font-medium uppercase tracking-wide">
        {icon} {label}
      </div>
      <div className={`text-[13px] font-semibold ${valueClass}`}>{value}</div>
      {sub && <div className="text-xs text-fq-muted">{sub}</div>}
    </div>
  );
}
