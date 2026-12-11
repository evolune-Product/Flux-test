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

const RISK_COLOR = { critical: "text-fq-fail", high: "text-fq-fail", medium: "text-fq-warn", low: "text-fq-info" };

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
    <div className="rounded-md border border-fq-focus bg-fq-panel p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-fq-mono text-xs uppercase tracking-wider text-fq-link">Full security report</p>
          <h2 className="mt-1 text-[13px] font-semibold text-fq-text">One report for the whole assessment</h2>
          <p className="mt-1 max-w-2xl text-[13px] text-fq-muted">
            Combines the scans below into a single report with an executive summary, OWASP Top 10
            coverage, business pain points, every finding with its proof, and a remediation roadmap.
            Share it by link or export it as PDF, CSV or JSON.
          </p>
        </div>
        <button
          type="button"
          onClick={build}
          disabled={building || included.length === 0}
          className="inline-flex h-8 flex-shrink-0 items-center gap-2 rounded bg-fq-action px-3 text-[13px] font-semibold text-fq-on-action transition-colors duration-200 hover:bg-fq-action-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <FileText size={16} />
          {building ? "Building…" : "Build full report"}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {included.map((s) => (
          <span key={s.label} className="rounded-md border border-fq-line px-2.5 py-1 text-xs text-fq-soft">
            {s.label}
          </span>
        ))}
        {included.length === 0 && (
          <span className="text-xs text-fq-muted">Run at least one scan to build a report.</span>
        )}
      </div>
      <p className="mt-2 text-xs text-fq-muted">
        {included.length} scan{included.length === 1 ? "" : "s"} from this session will be included. Run more
        scans first to cover more of the OWASP Top 10.
        {skipped > 0 && ` ${skipped} result${skipped === 1 ? " is" : "s are"} not included (saved-scan re-runs are not recorded).`}
      </p>

      {error && <p className="mt-3 text-[13px] text-fq-fail">{error}</p>}
      {created && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-fq-soft">
          Report ready:
          <a
            href={`/shield/report/${created.report_id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-fq-link hover:text-fq-link"
          >
            Open report <ExternalLink size={14} />
          </a>
          <span className="text-xs text-fq-muted">Share and export options are on the report page.</span>
        </p>
      )}

      {previous.length > 0 && (
        <details className="mt-4 border-t border-fq-line pt-3">
          <summary className="cursor-pointer text-[13px] font-medium text-fq-soft hover:text-fq-text">
            Previous reports ({previous.length})
          </summary>
          <ul className="mt-3 max-h-56 space-y-1.5 overflow-y-auto">
            {previous.map((r) => (
              <li key={r.report_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                <a
                  href={`/shield/report/${r.report_id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-0 truncate font-medium text-fq-soft hover:text-fq-text"
                >
                  {r.host}
                </a>
                <span className={`text-xs ${RISK_COLOR[r.risk?.worst] || "text-fq-pass"}`}>
                  {r.risk?.level}
                </span>
                <span className="text-xs text-fq-muted">{formatDate(r.created_at)}</span>
                {r.shared && <span className="text-xs text-fq-link">shared</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
