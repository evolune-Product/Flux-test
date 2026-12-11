import { useState, useEffect, useRef, useCallback } from "react";
import {
  Zap,
  ShieldCheck,
  Activity,
  Camera,
  FlaskConical,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Loader2,
  ExternalLink,
  Copy,
  Share2,
  Sparkles,
  Play,
} from "lucide-react";
import UrlScannerInput from "./components/UrlScannerInput";
import ModuleLayout from "./components/ModuleLayout";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

const PHASES = [
  {
    key: "smoke",
    icon: CheckCircle2,
    label: "Smoke",
    color: "var(--fq-pass)",
    glow: "var(--fq-pass-bg)",
    desc: "All routes responding",
  },
  {
    key: "functional",
    icon: FlaskConical,
    label: "Functional",
    color: "var(--fq-link)",
    glow: "var(--fq-info-bg)",
    desc: "AI test cases",
  },
  {
    key: "visual",
    icon: Camera,
    label: "Visual",
    color: "var(--fq-warn)",
    glow: "var(--fq-warn-bg)",
    desc: "Full-page screenshots",
  },
  {
    key: "security",
    icon: ShieldCheck,
    label: "Security",
    color: "var(--fq-fail)",
    glow: "var(--fq-fail-bg)",
    desc: "Headers & fuzz probes",
  },
  {
    key: "performance",
    icon: Activity,
    label: "Performance",
    color: "var(--fq-link)",
    glow: "var(--fq-info-bg)",
    desc: "Response time baseline",
  },
];

const ALL_CARDS = [
  ...PHASES,
  {
    key: "ai",
    icon: Sparkles,
    label: "AI Report",
    color: "var(--fq-shield)",
    glow: "var(--fq-info-bg)",
    desc: "AI synthesis",
  },
];

function getPhaseStatuses(progress) {
  if (progress < 25)
    return ["active", "pending", "pending", "pending", "pending"];
  if (progress < 75) return ["done", "active", "active", "active", "active"];
  return ["done", "done", "done", "done", "done"];
}

// ─── Phase status cards (during / after scan) ────────────────────────────────
function PhaseStatusRow({ statuses, done }) {
  return (
    <div className="flex gap-2 flex-wrap justify-center">
      {PHASES.map((phase, i) => {
        const Icon = phase.icon;
        const status = done ? "done" : statuses[i];
        const isActive = status === "active";
        const isDone = status === "done";
        return (
          <div
            key={phase.key}
            className="relative flex items-center gap-2.5 px-3.5 py-2.5 rounded-md border transition-all duration-500"
            style={{
              borderColor: isDone
                ? `color-mix(in srgb, ${phase.color} 21%, transparent)`
                : isActive
                  ? `color-mix(in srgb, ${phase.color} 33%, transparent)`
                  : "var(--fq-line)",
              background: isDone
                ? `color-mix(in srgb, ${phase.color} 4%, transparent)`
                : isActive
                  ? `color-mix(in srgb, ${phase.color} 7%, transparent)`
                  : "var(--fq-panel)",
              boxShadow: isActive
                ? 'none'
                : isDone
                  ? 'none'
                  : "none",
            }}
          >
            {isActive && (
              <div
                className="absolute inset-0 rounded-md opacity-15 blur-md"
                style={{
                  background: phase.color,
                  animation: "glowPulse 1.5s ease-in-out infinite",
                }}
              />
            )}
            <div
              className="relative w-6 h-6 rounded flex items-center justify-center flex-shrink-0"
              style={{
                background:
                  isDone || isActive
                    ? `color-mix(in srgb, ${phase.color} 13%, transparent)`
                    : "var(--fq-raised)",
              }}
            >
              {isDone ? (
                <CheckCircle2
                  size={13}
                  style={{
                    color: phase.color,
                    filter: `drop-shadow(0 0 3px ${phase.color})`,
                  }}
                />
              ) : isActive ? (
                <Loader2
                  size={13}
                  style={{
                    color: phase.color,
                    animation: "spin 0.8s linear infinite",
                  }}
                />
              ) : (
                <Icon size={13} className="text-fq-text" />
              )}
            </div>
            <span
              className="text-[11px] font-semibold"
              style={{
                color:
                  isDone || isActive ? phase.color : "var(--fq-disabled)",
              }}
            >
              {phase.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ─── Scan animation (full-width) ─────────────────────────────────────────────
function ScanVisual({ progress, phase }) {
  return (
    <div className="flex flex-col items-center py-10">
      <div className="relative w-52 h-52 flex items-center justify-center mb-8">
        {/* Outer decorative rings */}
        <div
          className="absolute inset-0 rounded-full"
          style={{
            border: "1px solid var(--fq-line-strong)",
            animation: "spinSlow 22s linear infinite",
          }}
        />
        <div
          className="absolute inset-4 rounded-full"
          style={{
            border: "1px solid var(--fq-line-strong)",
            animation: "spinSlow 16s linear infinite reverse",
          }}
        />
        <div
          className="absolute inset-8 rounded-full"
          style={{
            border: "1px solid var(--fq-focus)",
            animation: "spinSlow 11s linear infinite",
          }}
        />

        {/* Active arcs */}
        <div
          className="absolute inset-0 rounded-full border-2 border-transparent"
          style={{
            borderTopColor: "var(--fq-line-strong)",
            borderRightColor: "var(--fq-shield)",
            animation: "spin 1s linear infinite",
            filter: "none",
          }}
        />
        <div
          className="absolute inset-5 rounded-full border-2 border-transparent"
          style={{
            borderBottomColor: "var(--fq-focus)",
            borderLeftColor: "var(--fq-line-strong)",
            animation: "spin 1.7s linear infinite reverse",
            filter: "none",
          }}
        />

        {/* Core */}
        <div className="relative w-28 h-28">
          <div
            className="absolute inset-0 rounded-full opacity-35 blur-2xl"
            style={{
              background: "var(--fq-action)",
              animation: "glowPulse 1.5s ease-in-out infinite",
            }}
          />
          <div
            className="relative w-full h-full rounded-full flex items-center justify-center"
            style={{
              background:
                "var(--fq-info-bg)",
              border: "1px solid var(--fq-line-strong)",
              backdropFilter: "none",
            }}
          >
            <Zap
              size={36}
              className="text-fq-text"
              style={{
                filter: "none",
                animation: "glowPulse 1s ease-in-out infinite",
              }}
            />
          </div>
        </div>

        {/* Orbiting dots */}
        <div
          className="absolute inset-0"
          style={{ animation: "spin 3.5s linear infinite" }}
        >
          <div
            className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full"
            style={{ background: "var(--fq-action)", boxShadow: "none" }}
          />
        </div>
        <div
          className="absolute inset-2"
          style={{ animation: "spin 4.5s linear infinite reverse" }}
        >
          <div
            className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full"
            style={{ background: "var(--fq-action)", boxShadow: "none" }}
          />
        </div>
        <div
          className="absolute inset-7"
          style={{ animation: "spin 2.5s linear infinite" }}
        >
          <div
            className="absolute top-0 right-0 w-2 h-2 rounded-full"
            style={{ background: "var(--fq-action)", boxShadow: "none" }}
          />
        </div>
      </div>

      {/* Status */}
      <p
        className="text-fq-text font-semibold text-[15px] mb-1.5 text-center"
        style={{ textShadow: "none" }}
      >
        {phase || "Initializing scan…"}
      </p>
      <p className="text-fq-text text-[13px] font-mono mb-5">
        {progress}% complete
      </p>

      {/* Progress track */}
      <div
        className="w-72 h-[3px] rounded-full overflow-hidden"
        style={{ background: "var(--fq-raised)" }}
      >
        <div
          className="h-full rounded-full transition-all duration-700 relative overflow-hidden"
          style={{
            width: `${progress}%`,
            background: "var(--fq-action)",
          }}
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                "var(--fq-action)",
              animation: "shimmer 1.4s ease-in-out infinite",
            }}
          />
        </div>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function FullSendApp({ user, onLogout }) {
  const [url, setUrl] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanId, setScanId] = useState(null);
  const [reportToken, setReportToken] = useState(null);
  const [statusData, setStatusData] = useState(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [reportData, setReportData] = useState(null);
  const pollRef = useRef(null);
  const inputRef = useRef(null);

  // Fetch full report data once scan is complete
  useEffect(() => {
    if (done && reportToken) {
      fetch(`${API_BASE_URL}/fullsend/report/${reportToken}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => setReportData(data))
        .catch(() => {});
    }
  }, [done, reportToken]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const pollStatus = useCallback(
    async (sid) => {
      try {
        const resp = await fetch(`${API_BASE_URL}/fullsend/status/${sid}`);
        if (!resp.ok) return;
        const data = await resp.json();
        setStatusData(data);
        if (data.status === "complete") {
          stopPolling();
          setDone(true);
          setScanning(false);
        } else if (data.status === "error") {
          stopPolling();
          setError(data.error || "Scan failed.");
          setScanning(false);
        }
      } catch {
        /* keep polling */
      }
    },
    [stopPolling],
  );

  const handleScan = async (e) => {
    e.preventDefault();
    if (!url.trim()) return;
    setError("");
    setDone(false);
    setStatusData(null);
    setScanning(true);
    setScanId(null);
    setReportToken(null);
    try {
      const resp = await fetch(`${API_BASE_URL}/fullsend/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), user_id: user?.user_id }),
      });
      if (!resp.ok) {
        const err = await resp.json();
        throw new Error(err.detail || "Failed to start scan");
      }
      const data = await resp.json();
      setScanId(data.scan_id);
      setReportToken(data.report_token);
      pollRef.current = setInterval(() => pollStatus(data.scan_id), 2000);
    } catch (err) {
      setError(err.message || "Something went wrong");
      setScanning(false);
    }
  };

  const progress = statusData?.progress ?? 0;
  const phaseStatuses = getPhaseStatuses(progress);
  const reportPageUrl = reportToken
    ? `${window.location.origin}/report/fullsend/${reportToken}`
    : null;

  const copyLink = () => {
    if (!reportPageUrl) return;
    navigator.clipboard.writeText(reportPageUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const resetScan = () => {
    setDone(false);
    setScanning(false);
    setUrl("");
    setScanId(null);
    setReportToken(null);
    setStatusData(null);
    setReportData(null);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  return (
    <ModuleLayout
      title="FullSend"
      subtitle="Zero-config URL scan"
      user={user}
      onLogout={onLogout}
      className="text-fq-text"
    >
      {/* Subtle BETA corner tag — bottom-right, static, unobtrusive */}
      <div
        style={{
          position: "fixed",
          bottom: "20px",
          right: "24px",
          zIndex: 40,
          display: "flex",
          alignItems: "center",
          gap: "6px",
          pointerEvents: "none",
        }}
      >
        <span
          style={{
            fontSize: "10px",
            fontWeight: 600,
            letterSpacing: "0.18em",
            color: "var(--fq-disabled)",
            textTransform: "uppercase",
          }}
        >
          Beta
        </span>
        <div
          style={{
            width: "4px",
            height: "4px",
            borderRadius: "50%",
            background: "var(--fq-info-bg)",
          }}
        />
      </div>

      {/* ── Scanning state ── */}
      {scanning && (
        <div
          className="relative flex flex-col items-center justify-center min-h-[calc(var(--fq-page-h)_-_var(--fq-pagebar-h))] px-4 pt-8"
          style={{ animation: "fadeIn 0.4s ease-out" }}
        >
          <div className="w-full max-w-xl">
            <ScanVisual progress={progress} phase={statusData?.phase} />
            <div className="mt-4">
              <PhaseStatusRow statuses={phaseStatuses} done={false} />
            </div>
          </div>
        </div>
      )}

      {/* ── Done state ── */}
      {done && !scanning && (
        <div
          className="relative px-4 pt-8 pb-24 min-h-[calc(var(--fq-page-h)_-_var(--fq-pagebar-h))]"
          style={{ animation: "fadeInDown 0.5s ease-out" }}
        >
          <div className="w-full max-w-4xl mx-auto">
            {/* Header row — success + health score */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 mb-8 pt-4">
              <div className="flex items-center gap-4 flex-1">
                <div className="relative w-14 h-14 flex-shrink-0">
                  <div
                    className="absolute inset-0 rounded-full opacity-30 blur-lg"
                    style={{
                      background: "var(--fq-pass)",
                      animation: "glowPulse 2s ease-in-out infinite",
                    }}
                  />
                  <div
                    className="relative w-full h-full rounded-full flex items-center justify-center"
                    style={{
                      background: "var(--fq-pass-bg)",
                      border: "2px solid var(--fq-pass)",
                    }}
                  >
                    <CheckCircle2
                      size={26}
                      style={{
                        color: "var(--fq-pass)",
                        filter: "none",
                      }}
                    />
                  </div>
                </div>
                <div>
                  <h2 className="text-[13px] font-semibold text-fq-text leading-tight">
                    Report is live!
                  </h2>
                  <p className="text-fq-text text-[13px] mt-1">
                    {statusData?.phase} · Anyone with the link can view — no
                    login needed
                  </p>
                </div>
              </div>

              {/* Health score ring */}
              {reportData?.app_health_score != null &&
                (() => {
                  const score = reportData.app_health_score;
                  const color =
                    score >= 90
                      ? "var(--fq-pass)"
                      : score >= 70
                        ? "var(--fq-warn)"
                        : score >= 50
                          ? "var(--fq-warn)"
                          : "var(--fq-fail)";
                  const r = 38;
                  const circ = 2 * Math.PI * r;
                  return (
                    <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
                      <div className="relative w-20 h-20">
                        <svg
                          viewBox="0 0 100 100"
                          className="w-full h-full"
                          style={{ transform: "rotate(-90deg)" }}
                        >
                          <circle
                            cx="50"
                            cy="50"
                            r={r}
                            fill="none"
                            stroke="var(--fq-raised)"
                            strokeWidth="9"
                          />
                          <circle
                            cx="50"
                            cy="50"
                            r={r}
                            fill="none"
                            stroke={color}
                            strokeWidth="9"
                            strokeDasharray={`${(score / 100) * circ} ${circ}`}
                            strokeLinecap="round"
                            style={{ filter: `drop-shadow(0 0 5px ${color})` }}
                          />
                        </svg>
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span
                            className="text-[13px] font-semibold"
                            style={{ color }}
                          >
                            {score}
                          </span>
                        </div>
                      </div>
                      <span className="text-fq-text text-[10px] font-semibold tracking-widest uppercase">
                        Health
                      </span>
                    </div>
                  );
                })()}
            </div>

            {/* Phase status row */}
            <div className="mb-6">
              <PhaseStatusRow statuses={[]} done={true} />
            </div>

            {/* Detail cards — only when report data is fetched */}
            {reportData && (
              <div
                className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5"
                style={{ animation: "fadeInUp 0.4s ease-out" }}
              >
                {/* AI Executive Summary */}
                {reportData.executive_summary && (
                  <div
                    className="rounded-md p-4 border"
                    style={{
                      background: "var(--fq-info-bg)",
                      borderColor: "var(--fq-line-strong)",
                    }}
                  >
                    <div className="flex items-center gap-2 mb-3">
                      <Sparkles size={12} className="text-fq-text" />
                      <span className="text-[11px] font-semibold text-fq-text tracking-widest uppercase">
                        AI Summary
                      </span>
                    </div>
                    <p className="text-fq-text text-[13px] leading-relaxed">
                      {reportData.executive_summary}
                    </p>
                  </div>
                )}

                {/* Key metrics */}
                <div
                  className="rounded-md p-4 border"
                  style={{
                    background: "var(--fq-panel)",
                    borderColor: "var(--fq-line)",
                  }}
                >
                  <div className="flex items-center gap-2 mb-4">
                    <Activity size={12} className="text-fq-text" />
                    <span className="text-[11px] font-semibold text-fq-text tracking-widest uppercase">
                      Scan Results
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    {[
                      {
                        label: "Pages crawled",
                        val: reportData.pages_discovered ?? "—",
                        color: "var(--fq-link)",
                      },
                      {
                        label: "Smoke tests",
                        val: `${reportData.smoke?.passed ?? 0}/${reportData.smoke?.total ?? 0}`,
                        color: "var(--fq-pass)",
                      },
                      {
                        label: "Security issues",
                        val:
                          (reportData.security?.critical ?? 0) +
                          (reportData.security?.high ?? 0) +
                          (reportData.security?.medium ?? 0),
                        color: "var(--fq-fail)",
                      },
                      {
                        label: "Avg response",
                        val: reportData.performance?.avg_ms
                          ? `${reportData.performance.avg_ms}ms`
                          : "—",
                        color: "var(--fq-link)",
                      },
                    ].map((s, i) => (
                      <div key={i}>
                        <p
                          className="text-[13px] font-semibold leading-none mb-1"
                          style={{ color: s.color }}
                        >
                          {s.val}
                        </p>
                        <p className="text-fq-text text-[11px]">{s.label}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Priority actions */}
                {reportData.priority_actions?.length > 0 && (
                  <div
                    className="rounded-md p-4 border md:col-span-2"
                    style={{
                      background: "var(--fq-fail-bg)",
                      borderColor: "var(--fq-fail-line)",
                    }}
                  >
                    <div className="flex items-center gap-2 mb-3">
                      <ShieldCheck size={12} className="text-fq-text" />
                      <span className="text-[11px] font-semibold text-fq-text tracking-widest uppercase">
                        Top Priority Actions
                      </span>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      {reportData.priority_actions
                        .slice(0, 3)
                        .map((action, i) => (
                          <div key={i} className="flex items-start gap-3">
                            <span
                              className="flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold mt-0.5"
                              style={{
                                background: "var(--fq-fail-bg)",
                                color: "var(--fq-fail)",
                              }}
                            >
                              {i + 1}
                            </span>
                            <span className="text-fq-text text-[13px] leading-snug">
                              {action}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Report link card */}
            <div
              className="rounded-md border overflow-hidden mb-5"
              style={{
                borderColor: "var(--fq-pass)",
                background: "var(--fq-pass-bg)",
                backdropFilter: "none",
              }}
            >
              <div
                className="px-5 py-3.5 border-b text-xs font-mono text-fq-text truncate"
                style={{ borderColor: "var(--fq-line)" }}
              >
                {reportPageUrl}
              </div>
              <div className="p-4 flex gap-3">
                <button
                  onClick={() => window.open(reportPageUrl, "_blank")}
                  className="flex-1 flex items-center justify-center gap-2.5 py-3.5 rounded-md font-semibold text-[13px] transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
                  style={{
                    background: "var(--fq-action)",
                    boxShadow:
                      "none",
                  }}
                >
                  <ExternalLink size={15} />
                  View Full Report
                </button>
                <button
                  onClick={copyLink}
                  className="flex items-center justify-center gap-2 px-5 py-3.5 rounded-md font-medium text-[13px] border transition-all duration-200"
                  style={{
                    borderColor: copied
                      ? "var(--fq-pass)"
                      : "var(--fq-line-strong)",
                    background: copied
                      ? "var(--fq-pass-bg)"
                      : "var(--fq-raised)",
                    color: copied ? "var(--fq-pass)" : "var(--fq-soft)",
                  }}
                >
                  <Copy size={14} />
                  {copied ? "Copied!" : "Copy"}
                </button>
                <button
                  onClick={copyLink}
                  className="flex items-center justify-center px-4 py-3.5 rounded-md border border-fq-line transition-all duration-200 hover:border-fq-line-strong"
                  style={{
                    background: "var(--fq-raised)",
                    color: "var(--fq-soft)",
                  }}
                >
                  <Share2 size={14} />
                </button>
              </div>
            </div>

            {/* Scan another — now with real bottom breathing room */}
            <div className="text-center">
              <button
                onClick={resetScan}
                className="group inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[13px] font-medium transition-all duration-200 hover:scale-[1.03]"
                style={{
                  background: "var(--fq-raised)",
                  border: "1px solid var(--fq-line-strong)",
                  color: "var(--fq-soft)",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--fq-selected)";
                  e.currentTarget.style.color = "var(--fq-text)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "var(--fq-raised)";
                  e.currentTarget.style.color = "var(--fq-soft)";
                }}
              >
                <ArrowRight size={13} style={{ transform: "rotate(180deg)" }} />
                Scan another URL
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Idle / Input state ── */}
      {!scanning && !done && (
        <div className="relative min-h-[calc(var(--fq-page-h)_-_var(--fq-pagebar-h))] flex flex-col">
          {/* Split layout — sized to fit one screen on desktop without scrolling */}
          <div className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-[1fr_1.1fr] gap-8 xl:gap-12 items-center py-3">
            {/* LEFT — Branding */}
            <div style={{ animation: "fadeInLeft 0.65s ease-out both" }}>
              {/* Badge */}
              <div
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-semibold mb-[3vh] border"
                style={{
                  background: "var(--fq-info-bg)",
                  borderColor: "var(--fq-line-strong)",
                  color: "var(--fq-link)",
                }}
              >
                <Sparkles size={11} className="text-fq-text" />
                Zero Config · 5 Parallel Suites · AI Report
              </div>

              {/* Title — sized from the viewport height so the page fills the
                  screen on any display without scrolling */}
              <h1
                className="font-semibold leading-[0.9] tracking-tight mb-[3vh]"
                style={{ fontSize: "clamp(56px, 16.5vh, 170px)" }}
              >
                <span
                  className="block"
                  style={{
                    background:
                      "var(--fq-action)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                  }}
                >
                  Full
                </span>
                <span
                  className="block"
                  style={{
                    background:
                      "var(--fq-action)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                  }}
                >
                  Send
                </span>
              </h1>

              <p className="text-fq-text text-[15px] lg:text-base font-medium mb-2 leading-snug">
                Drop a URL. We test{" "}
                <em className="not-italic text-fq-text">everything.</em>
              </p>
              <p className="text-fq-text text-[13px] leading-relaxed mb-[3.5vh] max-w-md">
                Crawls every page, then runs smoke, functional, visual,
                security and performance tests. All in under 60s.
              </p>

              {/* Stats */}
              <div className="flex items-center gap-10">
                {[
                  { val: "<60s", label: "Total time" },
                  { val: "5", label: "Suites run" },
                  { val: "∞", label: "Shareable" },
                ].map((s, i) => (
                  <div key={i}>
                    <p
                      className="text-4xl font-semibold leading-none mb-1.5"
                      style={{
                        background: "var(--fq-action)",
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                      }}
                    >
                      {s.val}
                    </p>
                    <p className="text-fq-text text-[13px] font-medium">
                      {s.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* RIGHT — Scanner */}
            <div style={{ animation: "fadeInRight 0.65s ease-out 0.1s both" }}>
              {/* Input card */}
              <div className="relative mb-[2.5vh]">
                <UrlScannerInput
                  highlight
                  size="lg"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onSubmit={handleScan}
                  placeholder="https://yourapp.com"
                  buttonLabel="FULL SEND IT"
                  disabled={done}
                  error={error}
                  onClear={() => setUrl("")}
                  inputRef={inputRef}
                  inputFocused={inputFocused}
                  setInputFocused={setInputFocused}
                />
              </div>

              {/* Phase cards grid (mobile: 3×2, desktop: 3×2 with AI card) */}
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <div
                    className="flex-1 h-px"
                    style={{
                      background:
                        "var(--fq-raised)",
                    }}
                  />
                  <span className="text-fq-text text-xs font-semibold tracking-[0.15em] uppercase">
                    5 suites run in parallel
                  </span>
                  <div
                    className="flex-1 h-px"
                    style={{
                      background:
                        "var(--fq-raised)",
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {ALL_CARDS.map((card, i) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.key}
                        className="group relative flex flex-col justify-center rounded-md px-4 py-[1.4vh] border overflow-hidden cursor-default transition-colors duration-200 hover:border-fq-line-strong"
                        style={{
                          minHeight: "clamp(84px, 19.5vh, 220px)",
                          borderColor: "var(--fq-line)",
                          background: "var(--fq-panel)",
                          animationDelay: `${0.35 + i * 0.06}s`,
                        }}
                      >
                        <div
                          className="w-10 h-10 rounded flex items-center justify-center mb-[1.3vh]"
                          style={{
                            background: `color-mix(in srgb, ${card.color} 8%, transparent)`,
                            border: `1px solid color-mix(in srgb, ${card.color} 13%, transparent)`,
                          }}
                        >
                          <Icon size={18} style={{ color: card.color }} />
                        </div>
                        <p className="text-[13px] font-semibold text-fq-text mb-0.5">
                          {card.label}
                        </p>
                        <p className="text-xs text-fq-text leading-snug">
                          {card.desc}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
        @keyframes spinSlow { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
        @keyframes glowPulse { 0%,100%{opacity:0.25} 50%{opacity:0.75} }
        @keyframes gradientFlow {
          0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%}
        }
        @keyframes floatParticle {
          0%,100%{transform:translateY(0) translateX(0) scale(1);opacity:0.35}
          33%{transform:translateY(-28px) translateX(14px) scale(1.2);opacity:0.7}
          66%{transform:translateY(-12px) translateX(-9px) scale(0.9);opacity:0.45}
        }
        @keyframes slowDrift {
          0%,100%{transform:translate(0,0) scale(1)}
          50%{transform:translate(28px,-18px) scale(1.08)}
        }
        @keyframes shimmer {
          from{transform:translateX(-100%)} to{transform:translateX(200%)}
        }
        @keyframes fadeIn { from{opacity:0} to{opacity:1} }
        @keyframes fadeInDown {
          from{opacity:0;transform:translateY(-18px)} to{opacity:1;transform:translateY(0)}
        }
        @keyframes fadeInUp {
          from{opacity:0;transform:translateY(18px)} to{opacity:1;transform:translateY(0)}
        }
        @keyframes fadeInLeft {
          from{opacity:0;transform:translateX(-24px)} to{opacity:1;transform:translateX(0)}
        }
        @keyframes fadeInRight {
          from{opacity:0;transform:translateX(24px)} to{opacity:1;transform:translateX(0)}
        }
      `}</style>
    </ModuleLayout>
  );
}
