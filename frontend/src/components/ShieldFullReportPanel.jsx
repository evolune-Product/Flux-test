import React, { useCallback, useEffect, useState } from "react";
import { FileText, ExternalLink } from "lucide-react";
import { apiFetch } from "../lib/api.js";

/**
 * ShieldFullReportPanel
 * ────────────────────────────────────────────────────────────────────────────
 * Sits at the top of Shield's Report step. Combines the scans run in this
 * session into one consolidated report (executive summary, OWASP coverage,
 * pain points, findings, roadmap) that can be shared by link and exported.
 *
 * A scan is included when its result carries a `run_id`: the backend recorded
 * it and builds the report from its own record, never from what the browser
 * sends. The report opens in a new tab so the wizard, which holds secrets in
 * memory only, is not unmounted.
 *
 * @param {object} props
 * @param {{label: string, result: object|null}[]} props.scans  Every scan type with its current result.
 */

const RISK_COLOR = { critical: "#f87171", high: "#fb923c", medium: "#fbbf24", low: "#60a5fa" };

function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function ShieldFullReportPanel({ scans }) {
  const done = scans.filter((s) => s.result);
  const included = done.filter((s) => s.result.run_id);
  const skipped = done.length - included.length;

  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);   // { report_id, title }
  const [previous, setPrevious] = useState([]);

  const loadPrevious = useCallback(async () => {
    try {
      const res = await apiFetch("/shield/reports");
      if (!res.ok) return;
      const data = await res.json();
      setPrevious(data.reports || []);
    } catch {
      /* the list is a convenience; the panel works without it */
    }
  }, []);

  useEffect(() => { loadPrevious(); }, [loadPrevious]);

  const build = async () => {
    setBuilding(true);
    setError("");
    setCreated(null);
    try {
      const res = await apiFetch("/shield/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ run_ids: included.map((s) => s.result.run_id) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && typeof data.detail === "string" && data.detail) || "The report could not be built.");
      }
      setCreated({ report_id: data.report.report_id, title: data.report.title });
      loadPrevious();
    } catch (e) {
      setError(e.message);
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="rounded-2xl border border-blue-400/25 bg-slate-900/60 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs uppercase tracking-wider text-blue-400">Full security report</p>
          <h2 className="mt-1 text-lg font-bold text-white">One report for the whole assessment</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Combines the scans below into a single report with an executive summary, OWASP Top 10
            coverage, business pain points, every finding with its proof, and a remediation roadmap.
            Share it by link or export it as PDF, CSV or JSON.
          </p>
        </div>
        <button
          type="button"
          onClick={build}
          disabled={building || included.length === 0}
          className="inline-flex flex-shrink-0 items-center gap-2 rounded-lg bg-blue-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <FileText size={16} />
          {building ? "Building…" : "Build full report"}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {included.map((s) => (
          <span key={s.label} className="rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300">
            {s.label}
          </span>
        ))}
        {included.length === 0 && (
          <span className="text-xs text-slate-500">Run at least one scan to build a report.</span>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {included.length} scan{included.length === 1 ? "" : "s"} from this session will be included. Run more
        scans first to cover more of the OWASP Top 10.
        {skipped > 0 && ` ${skipped} result${skipped === 1 ? " is" : "s are"} not included (saved-scan re-runs are not recorded).`}
      </p>

      {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      {created && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-200">
          Report ready:
          <a
            href={`/shield/report/${created.report_id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-blue-400 hover:text-blue-300"
          >
            Open report <ExternalLink size={14} />
          </a>
          <span className="text-xs text-slate-500">Share and export options are on the report page.</span>
        </p>
      )}

      {previous.length > 0 && (
        <details className="mt-4 border-t border-white/10 pt-3">
          <summary className="cursor-pointer text-sm font-medium text-slate-300 hover:text-white">
            Previous reports ({previous.length})
          </summary>
          <ul className="mt-3 max-h-56 space-y-1.5 overflow-y-auto">
            {previous.map((r) => (
              <li key={r.report_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <a
                  href={`/shield/report/${r.report_id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-0 truncate font-medium text-slate-200 hover:text-white"
                >
                  {r.host}
                </a>
                <span className="text-xs" style={{ color: RISK_COLOR[r.risk?.worst] || "#34d399" }}>
                  {r.risk?.level}
                </span>
                <span className="text-xs text-slate-500">{formatDate(r.created_at)}</span>
                {r.shared && <span className="text-xs text-blue-400">shared</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
