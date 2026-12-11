import React, { useState, useEffect } from 'react';
import {
  CheckCircle, XCircle, Clock, Zap, Shield,
  ExternalLink, BarChart3, AlertTriangle
} from 'lucide-react';

import { API_BASE_URL } from './lib/api.js';

const MODULE_META = {
  functional:       { label: 'Functional Testing',    color: '' },
  smoke:            { label: 'Smoke Testing',          color: '' },
  performance:      { label: 'Performance Testing',    color: '' },
  chaos:            { label: 'Chaos Testing',          color: '' },
  fuzz:             { label: 'Fuzz Testing',           color: '' },
  regression:       { label: 'Regression Testing',     color: '' },
  contract:         { label: 'Contract Testing',       color: '' },
  graphql:          { label: 'GraphQL Testing',        color: '' },
  'auto-discovery': { label: 'Auto-Discovery',         color: '' },
  'vibe-testing':   { label: 'Vibe Testing',           color: '' },
};

function moduleMeta(mod) {
  return MODULE_META[mod] || { label: mod, color: '' };
}

function fmt(isoString) {
  return new Date(isoString).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

export default function SharedReportApp({ token }) {
  const [run, setRun]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE_URL}/report/${token}`)
      .then(r => {
        if (r.status === 404) { setNotFound(true); return null; }
        return r.json();
      })
      .then(d => { if (d?.success) setRun(d.run); })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-fq-app flex items-center justify-center">
        <div className="text-fq-muted text-[13px] animate-pulse">Loading report...</div>
      </div>
    );
  }

  if (notFound || !run) {
    return (
      <div className="min-h-screen bg-fq-app flex items-center justify-center p-4">
        <div className="text-center max-w-sm">
          <AlertTriangle size={40} className="text-fq-warn mx-auto mb-4" />
          <h2 className="text-[15px] font-semibold text-fq-text mb-2">Report not found</h2>
          <p className="text-fq-muted text-[13px]">
            This link may be invalid or the report has been removed.
          </p>
        </div>
      </div>
    );
  }

  const meta = moduleMeta(run.module);
  const passRate = run.pass_rate ?? (run.total_tests > 0
    ? Math.round((run.passed / run.total_tests) * 100)
    : 0);

  return (
    <div className="min-h-screen bg-fq-app text-fq-text">

      {/* ── Shared-by banner ── */}
      <div className="bg-fq-app border-b border-fq-line py-3 px-4 text-center">
        <p className="text-[13px] text-fq-soft">
          Shared via{' '}
          <span className="font-semibold bg-fq-app text-fq-text">
            Flasqo
          </span>
          {' '}· API Testing Platform by EvoluneEdgeTech
        </p>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-12">

        {/* ── Status hero ── */}
        <div className="text-center mb-10">
          {run.overall_status === 'PASS' ? (
            <div className="w-20 h-20 bg-fq-pass-bg rounded-full flex items-center justify-center mx-auto mb-5">
              <CheckCircle size={44} className="text-fq-pass" />
            </div>
          ) : (
            <div className="w-20 h-20 bg-fq-fail-bg rounded-full flex items-center justify-center mx-auto mb-5">
              <XCircle size={44} className="text-fq-fail" />
            </div>
          )}

          <h1 className="text-[13px] font-semibold mb-2">
            {run.overall_status === 'PASS' ? 'All Tests Passed' : 'Tests Failed'}
          </h1>
          <p className="text-fq-muted text-[13px]">{fmt(run.executed_at)}</p>
        </div>

        {/* ── Module + URL card ── */}
        <div className="bg-fq-raised border border-fq-line rounded-md p-4 mb-6">
          <div className="flex items-center gap-3 mb-4">
            <div className={`px-3 py-1.5 rounded-full text-xs font-semibold bg-gradient-to-r ${meta.color} text-fq-text`}>
              {meta.label}
            </div>
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
              run.overall_status === 'PASS'
                ? 'bg-fq-pass-bg text-fq-pass border border-fq-pass'
                : 'bg-fq-fail-bg text-fq-fail border border-fq-fail-line'
            }`}>
              {run.overall_status}
            </span>
          </div>

          <div className="text-[13px] text-fq-soft font-mono break-all bg-fq-panel rounded px-4 py-3">
            {run.api_url}
          </div>
        </div>

        {/* ── Stat cards ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard
            label="Total Tests"
            value={run.total_tests}
            icon={<BarChart3 size={18} className="text-fq-link" />}
          />
          <StatCard
            label="Passed"
            value={run.passed}
            icon={<CheckCircle size={18} className="text-fq-pass" />}
            valueClass="text-fq-pass"
          />
          <StatCard
            label="Failed"
            value={run.failed}
            icon={<XCircle size={18} className="text-fq-fail" />}
            valueClass={run.failed > 0 ? 'text-fq-fail' : 'text-fq-text'}
          />
          <StatCard
            label="Pass Rate"
            value={`${passRate}%`}
            icon={<Zap size={18} className="text-fq-warn" />}
            valueClass={passRate === 100 ? 'text-fq-pass' : passRate >= 50 ? 'text-fq-warn' : 'text-fq-fail'}
          />
        </div>

        {/* ── Duration ── */}
        {run.duration_ms && (
          <div className="bg-fq-raised border border-fq-line rounded px-5 py-3 mb-8 flex items-center gap-3 text-[13px] text-fq-muted">
            <Clock size={15} />
            Completed in {run.duration_ms >= 1000
              ? `${(run.duration_ms / 1000).toFixed(2)}s`
              : `${run.duration_ms}ms`}
          </div>
        )}

        {/* ── Pass rate bar ── */}
        <div className="mb-10">
          <div className="flex justify-between text-xs text-fq-muted mb-2">
            <span>Pass rate</span>
            <span>{passRate}%</span>
          </div>
          <div className="w-full h-2.5 bg-fq-selected rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                passRate === 100 ? 'bg-fq-pass' : passRate >= 50 ? 'bg-fq-warn' : 'bg-fq-fail'
              }`}
              style={{ width: `${passRate}%` }}
            />
          </div>
        </div>

        {/* ── Full result drill-down ── */}
        {run.result_json && (
          <div className="mb-10">
            <h2 className="text-[13px] font-semibold text-fq-soft mb-3 uppercase tracking-wider">
              Full Results
            </h2>
            <ResultDetail module={run.module} data={run.result_json} />
          </div>
        )}

        {/* ── CTA ── */}
        <div className="text-center border-t border-fq-line pt-8">
          <p className="text-fq-muted text-[13px] mb-4">
            Want to run tests like this on your own APIs?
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

function StatCard({ label, value, icon, valueClass = 'text-fq-text' }) {
  return (
    <div className="bg-fq-raised border border-fq-line rounded p-4 text-center">
      <div className="flex justify-center mb-2">{icon}</div>
      <div className={`text-[13px] font-semibold ${valueClass}`}>{value}</div>
      <div className="text-xs text-fq-muted mt-1">{label}</div>
    </div>
  );
}

function ResultDetail({ module, data }) {
  // Vibe testing — scenario list (crawl, screenshot, code, apk modes)
  if (module === 'vibe-testing' && data.test_scenarios?.length > 0) {
    return (
      <div className="space-y-2">
        {data.test_scenarios.map((s, i) => (
          <div key={i} className="bg-fq-raised border border-fq-line rounded p-4">
            <div className="flex items-start justify-between gap-2 mb-1">
              <p className="text-[13px] font-medium text-fq-text">{s.title}</p>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-fq-raised text-fq-muted flex-shrink-0">
                {s.category}
              </span>
            </div>
            {s.steps?.length > 0 && (
              <ol className="mt-2 space-y-1">
                {s.steps.map((step, j) => (
                  <li key={j} className="text-xs text-fq-muted flex gap-2">
                    <span className="text-fq-soft flex-shrink-0">{j + 1}.</span>
                    {step}
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>
    );
  }

  // Vibe testing — visual comparison result
  if (module === 'vibe-testing' && data.overall_status) {
    const statusColor = data.overall_status === 'fail' ? 'text-fq-fail' : 'text-fq-pass';
    return (
      <div className="space-y-3">
        <div className="bg-fq-raised border border-fq-line rounded p-4 text-[13px]">
          <p className="font-semibold mb-1">
            Visual status:{' '}
            <span className={statusColor}>{data.overall_status?.toUpperCase()}</span>
          </p>
          {data.summary && <p className="text-fq-muted text-xs mt-1">{data.summary}</p>}
          {data.pixel_diff_score !== undefined && (
            <p className="text-fq-muted text-xs mt-1">{data.pixel_diff_score}% pixels changed</p>
          )}
        </div>
        {data.changes?.map((c, i) => (
          <div key={i} className="bg-fq-raised border border-fq-line rounded p-3">
            <p className="text-[13px] text-fq-text">{c.element}</p>
            <p className="text-xs text-fq-muted mt-0.5">{c.description}</p>
          </div>
        ))}
      </div>
    );
  }

  // Generic fallback — collapsible raw JSON
  return (
    <details className="bg-fq-panel border border-fq-line rounded p-4">
      <summary className="text-xs text-fq-muted cursor-pointer select-none">
        Raw JSON result
      </summary>
      <pre className="mt-3 text-xs text-fq-muted overflow-x-auto whitespace-pre-wrap break-all">
        {JSON.stringify(data, null, 2)}
      </pre>
    </details>
  );
}
