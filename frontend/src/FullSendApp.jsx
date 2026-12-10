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
    color: "#10b981",
    glow: "#10b98140",
    desc: "All routes responding",
  },
  {
    key: "functional",
    icon: FlaskConical,
    label: "Functional",
    color: "#6366f1",
    glow: "#6366f140",
    desc: "AI test cases",
  },
  {
    key: "visual",
    icon: Camera,
    label: "Visual",
    color: "#f59e0b",
    glow: "#f59e0b40",
    desc: "Full-page screenshots",
  },
  {
    key: "security",
    icon: ShieldCheck,
    label: "Security",
    color: "#ef4444",
    glow: "#ef444440",
    desc: "Headers & fuzz probes",
  },
  {
    key: "performance",
    icon: Activity,
    label: "Performance",
    color: "#06b6d4",
    glow: "#06b6d440",
    desc: "Response time baseline",
  },
];

const ALL_CARDS = [
  ...PHASES,
  {
    key: "ai",
    icon: Sparkles,
    label: "AI Report",
    color: "#a855f7",
    glow: "#a855f740",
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
            className="relative flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl border transition-all duration-500"
            style={{
              borderColor: isDone
                ? `${phase.color}35`
                : isActive
                  ? `${phase.color}55`
                  : "rgba(255,255,255,0.06)",
              background: isDone
                ? `${phase.color}08`
                : isActive
                  ? `${phase.color}12`
                  : "rgba(255,255,255,0.02)",
              boxShadow: isActive
                ? `0 0 20px ${phase.glow}, 0 4px 16px rgba(0,0,0,0.2)`
                : isDone
                  ? `0 0 10px ${phase.glow}`
                  : "none",
            }}
          >
            {isActive && (
              <div
                className="absolute inset-0 rounded-2xl opacity-15 blur-md"
                style={{
                  background: phase.color,
                  animation: "glowPulse 1.5s ease-in-out infinite",
                }}
              />
            )}
            <div
              className="relative w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{
                background:
                  isDone || isActive
                    ? `${phase.color}20`
                    : "rgba(255,255,255,0.04)",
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
                <Icon size={13} style={{ color: "rgba(255,255,255,0.2)" }} />
              )}
            </div>
            <span
              className="text-[11px] font-semibold"
              style={{
                color:
                  isDone || isActive ? phase.color : "rgba(255,255,255,0.22)",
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
            border: "1px solid rgba(139,92,246,0.12)",
            animation: "spinSlow 22s linear infinite",
          }}
        />
        <div
          className="absolute inset-4 rounded-full"
          style={{
            border: "1px solid rgba(236,72,153,0.1)",
            animation: "spinSlow 16s linear infinite reverse",
          }}
        />
        <div
          className="absolute inset-8 rounded-full"
          style={{
            border: "1px solid rgba(6,182,212,0.09)",
            animation: "spinSlow 11s linear infinite",
          }}
        />

        {/* Active arcs */}
        <div
          className="absolute inset-0 rounded-full border-2 border-transparent"
          style={{
            borderTopColor: "#8b5cf6",
            borderRightColor: "#ec4899",
            animation: "spin 1s linear infinite",
            filter: "drop-shadow(0 0 8px #8b5cf6)",
          }}
        />
        <div
          className="absolute inset-5 rounded-full border-2 border-transparent"
          style={{
            borderBottomColor: "#06b6d4",
            borderLeftColor: "#8b5cf6",
            animation: "spin 1.7s linear infinite reverse",
            filter: "drop-shadow(0 0 6px #06b6d4)",
          }}
        />

        {/* Core */}
        <div className="relative w-28 h-28">
          <div
            className="absolute inset-0 rounded-full opacity-35 blur-2xl"
            style={{
              background: "linear-gradient(135deg,#7c3aed,#db2777)",
              animation: "glowPulse 1.5s ease-in-out infinite",
            }}
          />
          <div
            className="relative w-full h-full rounded-full flex items-center justify-center"
            style={{
              background:
                "linear-gradient(135deg, rgba(124,58,237,0.25), rgba(219,39,119,0.18))",
              border: "1px solid rgba(255,255,255,0.1)",
              backdropFilter: "blur(12px)",
            }}
          >
            <Zap
              size={36}
              className="text-white"
              style={{
                filter: "drop-shadow(0 0 10px rgba(255,255,255,0.6))",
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
            style={{ background: "#8b5cf6", boxShadow: "0 0 10px #8b5cf6" }}
          />
        </div>
        <div
          className="absolute inset-2"
          style={{ animation: "spin 4.5s linear infinite reverse" }}
        >
          <div
            className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full"
            style={{ background: "#ec4899", boxShadow: "0 0 8px #ec4899" }}
          />
        </div>
        <div
          className="absolute inset-7"
          style={{ animation: "spin 2.5s linear infinite" }}
        >
          <div
            className="absolute top-0 right-0 w-2 h-2 rounded-full"
            style={{ background: "#06b6d4", boxShadow: "0 0 7px #06b6d4" }}
          />
        </div>
      </div>

      {/* Status */}
      <p
        className="text-white font-bold text-xl mb-1.5 text-center"
        style={{ textShadow: "0 0 24px rgba(139,92,246,0.5)" }}
      >
        {phase || "Initializing scan…"}
      </p>
      <p className="text-white/35 text-sm font-mono mb-5">
        {progress}% complete
      </p>

      {/* Progress track */}
      <div
        className="w-72 h-[3px] rounded-full overflow-hidden"
        style={{ background: "rgba(255,255,255,0.06)" }}
      >
        <div
          className="h-full rounded-full transition-all duration-700 relative overflow-hidden"
          style={{
            width: `${progress}%`,
            background: "linear-gradient(90deg,#7c3aed,#ec4899,#06b6d4)",
          }}
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, transparent, rgba(255,255,255,0.5), transparent)",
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
      className="text-white"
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
            color: "rgba(255,255,255,0.16)",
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
            background: "rgba(139,92,246,0.45)",
          }}
        />
      </div>

      {/* ── Scanning state ── */}
      {scanning && (
        <div
          className="relative flex flex-col items-center justify-center min-h-[calc(var(--fq-page-h)_-_var(--fq-pagebar-h))] px-6 pt-8"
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
          className="relative px-6 pt-8 pb-24 min-h-[calc(var(--fq-page-h)_-_var(--fq-pagebar-h))]"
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
                      background: "#10b981",
                      animation: "glowPulse 2s ease-in-out infinite",
                    }}
                  />
                  <div
                    className="relative w-full h-full rounded-full flex items-center justify-center"
                    style={{
                      background: "rgba(16,185,129,0.1)",
                      border: "2px solid rgba(16,185,129,0.4)",
                    }}
                  >
                    <CheckCircle2
                      size={26}
                      style={{
                        color: "#10b981",
                        filter: "drop-shadow(0 0 8px #10b981)",
                      }}
                    />
                  </div>
                </div>
                <div>
                  <h2 className="text-3xl font-black text-white leading-tight">
                    Report is live!
                  </h2>
                  <p className="text-white/35 text-sm mt-1">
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
                      ? "#10b981"
                      : score >= 70
                        ? "#f59e0b"
                        : score >= 50
                          ? "#f97316"
                          : "#ef4444";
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
                            stroke="rgba(255,255,255,0.06)"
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
                            className="text-2xl font-black"
                            style={{ color }}
                          >
                            {score}
                          </span>
                        </div>
                      </div>
                      <span className="text-white/30 text-[10px] font-semibold tracking-widest uppercase">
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
                    className="rounded-2xl p-5 border"
                    style={{
                      background: "rgba(139,92,246,0.05)",
                      borderColor: "rgba(139,92,246,0.15)",
                    }}
                  >
                    <div className="flex items-center gap-2 mb-3">
                      <Sparkles size={12} style={{ color: "#a78bfa" }} />
                      <span className="text-[11px] font-semibold text-white/40 tracking-widest uppercase">
                        AI Summary
                      </span>
                    </div>
                    <p className="text-white/70 text-sm leading-relaxed">
                      {reportData.executive_summary}
                    </p>
                  </div>
                )}

                {/* Key metrics */}
                <div
                  className="rounded-2xl p-5 border"
                  style={{
                    background: "rgba(255,255,255,0.025)",
                    borderColor: "rgba(255,255,255,0.07)",
                  }}
                >
                  <div className="flex items-center gap-2 mb-4">
                    <Activity size={12} style={{ color: "#06b6d4" }} />
                    <span className="text-[11px] font-semibold text-white/40 tracking-widest uppercase">
                      Scan Results
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    {[
                      {
                        label: "Pages crawled",
                        val: reportData.pages_discovered ?? "—",
                        color: "#818cf8",
                      },
                      {
                        label: "Smoke tests",
                        val: `${reportData.smoke?.passed ?? 0}/${reportData.smoke?.total ?? 0}`,
                        color: "#10b981",
                      },
                      {
                        label: "Security issues",
                        val:
                          (reportData.security?.critical ?? 0) +
                          (reportData.security?.high ?? 0) +
                          (reportData.security?.medium ?? 0),
                        color: "#f87171",
                      },
                      {
                        label: "Avg response",
                        val: reportData.performance?.avg_ms
                          ? `${reportData.performance.avg_ms}ms`
                          : "—",
                        color: "#06b6d4",
                      },
                    ].map((s, i) => (
                      <div key={i}>
                        <p
                          className="text-2xl font-black leading-none mb-1"
                          style={{ color: s.color }}
                        >
                          {s.val}
                        </p>
                        <p className="text-white/30 text-[11px]">{s.label}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Priority actions */}
                {reportData.priority_actions?.length > 0 && (
                  <div
                    className="rounded-2xl p-5 border md:col-span-2"
                    style={{
                      background: "rgba(239,68,68,0.04)",
                      borderColor: "rgba(239,68,68,0.12)",
                    }}
                  >
                    <div className="flex items-center gap-2 mb-3">
                      <ShieldCheck size={12} style={{ color: "#f87171" }} />
                      <span className="text-[11px] font-semibold text-white/40 tracking-widest uppercase">
                        Top Priority Actions
                      </span>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      {reportData.priority_actions
                        .slice(0, 3)
                        .map((action, i) => (
                          <div key={i} className="flex items-start gap-3">
                            <span
                              className="flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold mt-0.5"
                              style={{
                                background: "rgba(239,68,68,0.15)",
                                color: "#f87171",
                              }}
                            >
                              {i + 1}
                            </span>
                            <span className="text-white/60 text-sm leading-snug">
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
              className="rounded-3xl border overflow-hidden mb-5"
              style={{
                borderColor: "rgba(16,185,129,0.18)",
                background: "rgba(16,185,129,0.04)",
                backdropFilter: "blur(16px)",
              }}
            >
              <div
                className="px-5 py-3.5 border-b text-xs font-mono text-white/22 truncate"
                style={{ borderColor: "rgba(255,255,255,0.05)" }}
              >
                {reportPageUrl}
              </div>
              <div className="p-4 flex gap-3">
                <button
                  onClick={() => window.open(reportPageUrl, "_blank")}
                  className="flex-1 flex items-center justify-center gap-2.5 py-3.5 rounded-2xl font-bold text-sm transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
                  style={{
                    background: "linear-gradient(135deg,#7c3aed,#db2777)",
                    boxShadow:
                      "0 0 28px rgba(124,58,237,0.4), 0 4px 20px rgba(0,0,0,0.3)",
                  }}
                >
                  <ExternalLink size={15} />
                  View Full Report
                </button>
                <button
                  onClick={copyLink}
                  className="flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl font-medium text-sm border transition-all duration-200"
                  style={{
                    borderColor: copied
                      ? "rgba(16,185,129,0.45)"
                      : "rgba(255,255,255,0.1)",
                    background: copied
                      ? "rgba(16,185,129,0.1)"
                      : "rgba(255,255,255,0.04)",
                    color: copied ? "#34d399" : "rgba(255,255,255,0.6)",
                  }}
                >
                  <Copy size={14} />
                  {copied ? "Copied!" : "Copy"}
                </button>
                <button
                  onClick={copyLink}
                  className="flex items-center justify-center px-4 py-3.5 rounded-2xl border border-white/10 transition-all duration-200 hover:border-white/20"
                  style={{
                    background: "rgba(255,255,255,0.04)",
                    color: "rgba(255,255,255,0.5)",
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
                className="group inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium transition-all duration-200 hover:scale-[1.03]"
                style={{
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.14)",
                  color: "rgba(255,255,255,0.65)",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "rgba(255,255,255,0.1)";
                  e.currentTarget.style.color = "rgba(255,255,255,0.9)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "rgba(255,255,255,0.06)";
                  e.currentTarget.style.color = "rgba(255,255,255,0.65)";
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
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold mb-[3vh] border"
                style={{
                  background: "rgba(124,58,237,0.07)",
                  borderColor: "rgba(124,58,237,0.22)",
                  color: "#c4b5fd",
                }}
              >
                <Sparkles size={11} style={{ color: "#a78bfa" }} />
                Zero Config · 5 Parallel Suites · AI Report
              </div>

              {/* Title — sized from the viewport height so the page fills the
                  screen on any display without scrolling */}
              <h1
                className="font-black leading-[0.9] tracking-tight mb-[3vh]"
                style={{ fontSize: "clamp(56px, 16.5vh, 170px)" }}
              >
                <span
                  className="block"
                  style={{
                    background:
                      "linear-gradient(135deg, #e879f9, #c084fc, #818cf8)",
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
                      "linear-gradient(135deg, #f9a8d4, #c084fc, #67e8f9)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                  }}
                >
                  Send
                </span>
              </h1>

              <p className="text-white/60 text-xl lg:text-2xl font-medium mb-2 leading-snug">
                Drop a URL. We test{" "}
                <em className="not-italic text-white/80">everything.</em>
              </p>
              <p className="text-white/40 text-base leading-relaxed mb-[3.5vh] max-w-md">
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
                      className="text-4xl font-black leading-none mb-1.5"
                      style={{
                        background: "linear-gradient(135deg,#c084fc,#f0abfc)",
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                      }}
                    >
                      {s.val}
                    </p>
                    <p className="text-white/40 text-sm font-medium">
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
                        "linear-gradient(90deg, transparent, rgba(255,255,255,0.07))",
                    }}
                  />
                  <span className="text-white/40 text-xs font-semibold tracking-[0.15em] uppercase">
                    5 suites run in parallel
                  </span>
                  <div
                    className="flex-1 h-px"
                    style={{
                      background:
                        "linear-gradient(90deg, rgba(255,255,255,0.07), transparent)",
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {ALL_CARDS.map((card, i) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.key}
                        className="group relative flex flex-col justify-center rounded-2xl px-4 py-[1.4vh] border overflow-hidden cursor-default transition-colors duration-200 hover:border-white/20"
                        style={{
                          minHeight: "clamp(84px, 19.5vh, 220px)",
                          borderColor: "rgba(255,255,255,0.07)",
                          background: "rgba(255,255,255,0.025)",
                          animationDelay: `${0.35 + i * 0.06}s`,
                        }}
                      >
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center mb-[1.3vh]"
                          style={{
                            background: `${card.color}14`,
                            border: `1px solid ${card.color}20`,
                          }}
                        >
                          <Icon size={18} style={{ color: card.color }} />
                        </div>
                        <p className="text-sm font-bold text-white/85 mb-0.5">
                          {card.label}
                        </p>
                        <p className="text-xs text-white/45 leading-snug">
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
