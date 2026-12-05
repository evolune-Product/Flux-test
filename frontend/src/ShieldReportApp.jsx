import React, { useCallback, useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Download, Link2, Copy, Check } from "lucide-react";
import { apiFetch } from "./lib/api.js";
import ModuleLayout from "./components/ModuleLayout.jsx";
import ShieldReportView from "./components/ShieldReportView.jsx";

/**
 * ShieldReportApp — the owner's view of a Shield consolidated report
 * (/shield/report/:reportId). Shows the report plus the two things only the
 * owner can do: export it (PDF / CSV / JSON) and manage its public share link
 * (create with an expiry, copy, revoke).
 */

const EXPIRY_OPTIONS = [
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
  { value: null, label: "No expiry" },
];
const BTN =
  "inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm font-medium text-slate-300 transition-colors duration-200 hover:border-white/25 hover:text-white disabled:opacity-50";

function shareUrl(token) {
  return `${window.location.origin}/report/shield/${token}`;
}

export default function ShieldReportApp({ user, onLogout }) {
  const { reportId } = useParams();
  const [state, setState] = useState({ loading: true, error: "", report: null });
  const [share, setShare] = useState({ shared: false, share_token: null, share_expires_at: null });
  const [expiry, setExpiry] = useState(30);
  const [busy, setBusy] = useState("");          // "share" | "revoke" | "pdf" | "csv" | "json"
  const [actionError, setActionError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/shield/reports/${reportId}`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) throw new Error((data && typeof data.detail === "string" && data.detail) || "This report could not be loaded.");
        setState({ loading: false, error: "", report: data.report });
        setShare({ shared: data.shared, share_token: data.share_token, share_expires_at: data.share_expires_at });
      } catch (e) {
        if (!cancelled) setState({ loading: false, error: e.message, report: null });
      }
    })();
    return () => { cancelled = true; };
  }, [reportId]);

  const exportAs = useCallback(async (format) => {
    setBusy(format);
    setActionError("");
    try {
      const res = await apiFetch(`/shield/reports/${reportId}/export?format=${format}`);
      if (!res.ok) throw new Error("The export could not be created.");
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `flasqo-shield-${state.report?.host || "report"}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy("");
    }
  }, [reportId, state.report]);

  const updateShare = useCallback(async (create) => {
    setBusy(create ? "share" : "revoke");
    setActionError("");
    setCopied(false);
    try {
      const res = await apiFetch(`/shield/reports/${reportId}/share`, create
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expires_days: expiry }) }
        : { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && typeof data.detail === "string" && data.detail) || "The share link could not be updated.");
      setShare(data);
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy("");
    }
  }, [reportId, expiry]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl(share.share_token));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setActionError("Copy failed. Select the link and copy it manually.");
    }
  };

  return (
    <ModuleLayout
      title="Flasqo Shield"
      subtitle="Security report"
      user={user}
      onLogout={onLogout}
      className="text-white"
    >
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {state.loading && <p className="text-sm text-slate-400">Loading report…</p>}
        {state.error && (
          <div className="rounded-2xl border border-white/10 bg-slate-900/60 px-5 py-6 text-center">
            <p className="text-sm text-slate-300">{state.error}</p>
            <Link to="/shield" className="mt-3 inline-block text-sm font-medium text-blue-400 hover:text-blue-300">
              Back to Shield
            </Link>
          </div>
        )}
        {state.report && (
          <>
            {/* Owner toolbar: export + share */}
            <div className="mb-6 rounded-2xl border border-white/10 bg-slate-900/60 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-2 font-mono text-xs uppercase tracking-wider text-slate-500">Export</span>
                {["pdf", "csv", "json"].map((format) => (
                  <button key={format} type="button" className={BTN} disabled={Boolean(busy)} onClick={() => exportAs(format)}>
                    <Download size={15} />
                    {busy === format ? "Preparing…" : format.toUpperCase()}
                  </button>
                ))}
              </div>

              <div className="mt-4 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-2 font-mono text-xs uppercase tracking-wider text-slate-500">Share link</span>
                  {share.shared ? (
                    <>
                      <input
                        readOnly
                        value={shareUrl(share.share_token)}
                        onFocus={(e) => e.target.select()}
                        aria-label="Share link"
                        className="min-w-0 flex-1 rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 font-mono text-xs text-slate-200 outline-none focus:border-blue-400/60"
                      />
                      <button type="button" className={BTN} onClick={copyLink}>
                        {copied ? <Check size={15} /> : <Copy size={15} />}
                        {copied ? "Copied" : "Copy"}
                      </button>
                      <button type="button" className={BTN} disabled={Boolean(busy)} onClick={() => updateShare(false)}>
                        {busy === "revoke" ? "Revoking…" : "Revoke"}
                      </button>
                    </>
                  ) : (
                    <>
                      <label className="text-sm text-slate-400" htmlFor="share-expiry">Expires after</label>
                      <select
                        id="share-expiry"
                        value={expiry === null ? "none" : String(expiry)}
                        onChange={(e) => setExpiry(e.target.value === "none" ? null : Number(e.target.value))}
                        className="rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-200 outline-none focus:border-blue-400/60"
                      >
                        {EXPIRY_OPTIONS.map((o) => (
                          <option key={o.label} value={o.value === null ? "none" : String(o.value)}>{o.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => updateShare(true)}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-500 px-3 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-blue-400 disabled:opacity-50"
                      >
                        <Link2 size={15} />
                        {busy === "share" ? "Creating…" : "Create share link"}
                      </button>
                    </>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  {share.shared
                    ? `Anyone with this link can read and download this report without logging in${
                        share.share_expires_at
                          ? ` until ${new Date(share.share_expires_at).toLocaleDateString(undefined, { dateStyle: "medium" })}`
                          : ", with no expiry"
                      }. Revoke it to cut access immediately.`
                    : "This report is private. A share link lets someone without a Flasqo account read it."}
                </p>
              </div>
              {actionError && <p className="mt-3 text-sm text-red-300">{actionError}</p>}
            </div>

            <ShieldReportView report={state.report} />
          </>
        )}
      </main>
    </ModuleLayout>
  );
}
