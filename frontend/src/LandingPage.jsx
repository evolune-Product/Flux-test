import React, { useState, useEffect, useRef } from "react";
import { setPageMeta, HOME_META } from "./seo.js";
import {
  Zap,
  Shield,
  Users,
  CheckCircle,
  Globe,
  ArrowRight,
  Github,
  Twitter,
  Linkedin,
  Mail,
} from "lucide-react";
import AuthModal from "./AuthModal";
import NewToolAnnouncement from "./components/NewToolAnnouncement.jsx";
import ProductHuntBadge from "./components/ProductHuntBadge.jsx";
import Toast from "./Toast";
import UrlScannerInput from "./components/UrlScannerInput";

import {
  FlasqoTrafficVisualizer,
  ComparisonMatrix,
  ReviewsMarquee,
  PipelineDiagram,
  FaqSection,
} from "./landing/LandingSections";
import { WhyFlasqo } from "./landing/WhyFlasqo";
import { setPostLoginRedirect } from "./lib/postLoginRedirect";

const LandingPage = ({ onLoginSuccess, authError }) => {
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState("login"); // 'login' or 'signup'
  const [terminalKey, setTerminalKey] = useState(0);
  const [toast, setToast] = useState(null);
  const [landingUrl, setLandingUrl] = useState("");
  const [landingError, setLandingError] = useState("");
  const [landingScanning, setLandingScanning] = useState(false);
  const [landingReportUrl, setLandingReportUrl] = useState("");
  const [landingProgress, setLandingProgress] = useState({ value: 0, phase: "" });
  const [landingReport, setLandingReport] = useState(null);
  const landingInputRef = useRef(null);
  const landingPollRef = useRef(null);

  // The landing page renders for logged-out visitors on any path, so keep the
  // homepage title/description/canonical authoritative for all of them.
  useEffect(() => {
    setPageMeta(HOME_META);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setTerminalKey(k => k + 1), 5500);
    return () => clearInterval(id);
  }, []);

  // Show error toast if OAuth failed
  useEffect(() => {
    if (authError) {
      setToast({
        message: authError,
        type: "error",
      });
    }
  }, [authError]);
  const [stats, setStats] = useState({
    users: 0,
    testsRun: 0,
    apisSecured: 0,
    uptime: 0,
  });

  // Animate stats counting up
  useEffect(() => {
    const targetStats = {
      users: 15,
      testsRun: 1000,
      apisSecured: 10,
      uptime: 99.9,
    };

    const duration = 2000; // 2 seconds
    const steps = 60;
    const interval = duration / steps;

    let currentStep = 0;
    const timer = setInterval(() => {
      currentStep++;
      const progress = currentStep / steps;

      setStats({
        users: Math.floor(targetStats.users * progress),
        testsRun: Math.floor(targetStats.testsRun * progress),
        apisSecured: Math.floor(targetStats.apisSecured * progress),
        uptime: (targetStats.uptime * progress).toFixed(1),
      });

      if (currentStep >= steps) {
        clearInterval(timer);
        setStats(targetStats);
      }
    }, interval);

    return () => clearInterval(timer);
  }, []);


  // `redirectTo` is where login should land (e.g. "/shield" from the Shield
  // banner). Every call resets it, so a generic "Get Started" click after a
  // dismissed Shield prompt goes to the hub as usual.
  const handleGetStarted = (mode = "signup", redirectTo = null) => {
    setPostLoginRedirect(redirectTo);
    setAuthMode(mode);
    setShowAuthModal(true);
  };

  const handleLoginSuccess = (userData) => {
    setShowAuthModal(false);
    onLoginSuccess(userData);
  };

  const handleLandingScan = async (event) => {
    if (event && event.preventDefault) event.preventDefault();
    const nextUrl = landingUrl.trim();
    if (!nextUrl) { setLandingError("Please enter a URL to scan."); return; }

    if (landingPollRef.current) clearInterval(landingPollRef.current);
    setLandingError("");
    setLandingScanning(true);
    setLandingReportUrl("");
    setLandingReport(null);
    setLandingProgress({ value: 5, phase: "Starting scan..." });

    const API = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

    try {
      const res = await fetch(`${API}/fullsend/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: nextUrl }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.detail || "Failed to start scan"); }
      const { scan_id, report_token } = await res.json();

      landingPollRef.current = setInterval(async () => {
        try {
          const statusRes = await fetch(`${API}/fullsend/status/${scan_id}`);
          const status = await statusRes.json();
          setLandingProgress({ value: status.progress || 0, phase: status.phase || "Running..." });

          if (status.status === "complete") {
            clearInterval(landingPollRef.current);
            const reportRes = await fetch(`${API}/fullsend/report/${report_token}`);
            const report = await reportRes.json();
            setLandingReport(report);
            setLandingReportUrl(`${window.location.origin}/report/fullsend/${report_token}`);
            setLandingProgress({ value: 100, phase: `Done in ${report.elapsed_seconds}s` });
            setLandingScanning(false);
          } else if (status.status === "error") {
            clearInterval(landingPollRef.current);
            setLandingError(status.error || "Scan failed.");
            setLandingScanning(false);
          }
        } catch (pollErr) {
          clearInterval(landingPollRef.current);
          setLandingError(pollErr.message || "Scan failed.");
          setLandingScanning(false);
        }
      }, 1500);
    } catch (err) {
      setLandingError(err.message || "Unable to start scan.");
      setLandingScanning(false);
    }
  };

  const handleDownloadClick = () => {
    // Extract report token from landingReportUrl
    const token = landingReportUrl?.split('/').pop();

    if (!token) {
      console.error('[download] No report token found');
      return;
    }

    // Save pending action
    const pendingAction = {
      type: 'fullsend_download',
      report_token: token,
      timestamp: Date.now(),
      scan_url: landingUrl,
    };

    try {
      localStorage.setItem('pending_action', JSON.stringify(pendingAction));
      console.log('[download] Saved pending action:', pendingAction);
    } catch (err) {
      console.error('[download] Failed to save:', err);
    }

    setShowAuthModal(true);
  };

  return (
    <div
      className="min-h-screen bg-fq-app font-fq text-fq-text overflow-hidden"
    >
      {/* ── Navigation — flat bar, single accent ── */}
      <nav className="fixed top-0 left-0 right-0 z-50 w-full bg-fq-app border-b border-fq-line px-4 sm:px-6 py-3 flex justify-center">
        <div className="w-full max-w-7xl flex items-center justify-between gap-4">
          {/* Logo */}
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <img
              src="/flasqo-logo.png"
              alt="Flasqo"
              className="fq-logo"
              style={{
                height: "56px",
                width: "auto",
                objectFit: "contain",
                transform: "scale(1.5)",
                transformOrigin: "center center",
              }}
            />
            {/* The logo already spells the name; drop the wordmark on phones so the buttons fit */}
            <div className="hidden sm:block">
              <div className="text-[17px] font-semibold leading-none text-fq-text">
                Flasqo
              </div>
              <div className="mt-1 text-[10px] font-medium tracking-wide text-fq-muted">
                by EvoluneEdgeTech
              </div>
            </div>
          </div>

          {/* Links */}
          <div className="hidden md:flex items-center gap-7 flex-shrink-0">
            {[
              { href: "#features", label: "Features" },
              { href: "#why-us", label: "Why Us" },
              { href: "#testimonials", label: "Testimonials" },
              { href: "#pricing", label: "Pricing" },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-[13px] font-medium text-fq-muted whitespace-nowrap transition-colors duration-200 hover:text-fq-text"
              >
                {item.label}
              </a>
            ))}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => handleGetStarted("login")}
              className="whitespace-nowrap px-4 py-2 rounded text-[13px] font-semibold text-fq-soft transition-colors duration-200 hover:text-fq-text"
            >
              Login
            </button>
            <button
              onClick={() => handleGetStarted("signup")}
              className="whitespace-nowrap inline-flex items-center gap-1.5 px-4 py-2 rounded bg-fq-action text-[13px] font-semibold text-fq-on-action transition-colors duration-200 hover:bg-fq-action-hover"
            >
              Get Started
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </nav>

      {/* New tool announcement — Flasqo Shield (above the hero).
          Logged-out visitors can't reach the auth-gated /shield route, so the
          CTA opens the signup modal, and login then lands them on /shield. */}
      <section className="relative z-20 pt-24 pb-0">
        <NewToolAnnouncement
          href="/shield"
          ctaLabel="Get started"
          onActivate={() => handleGetStarted("signup", "/shield")}
        />
      </section>

      {/* Hero Section - Creative Design */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 pt-6 pb-6 overflow-hidden">
        

        <div className="relative text-center pt-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 mb-6 rounded-full border border-fq-line bg-fq-panel">
            <span className="h-1.5 w-1.5 rounded-full bg-fq-pass" />
            <span className="text-[12px] font-medium text-fq-soft">
              The All-in-One API Testing for Modern Engineering Teams
            </span>
          </div>

          <h1 className="text-4xl md:text-6xl font-semibold tracking-tight mb-5 leading-tight text-fq-text">
            {/* Screen-reader/heading context — same phrase as the visible badge above */}
            <span className="sr-only">
              Flasqo — AI-Powered API Testing Platform:{" "}
            </span>
            Test Smarter, Ship Faster
          </h1>
          <p className="text-[15px] text-fq-muted mb-2">
            Stop shipping guesses — deploy with certainty
          </p>

          <div
            className="mx-auto my-10 px-4 w-full md:mt-10 max-w-4xl"
            style={{ animation: "fadeInUp 0.8s ease-out 0.7s both" }}
          >
            {/* Browser Window Mockup */}
            <div
              className="rounded-md overflow-hidden border border-fq-line bg-fq-panel"
            >
              {/* Browser Chrome — URL bar is the real input */}
              <div
                className="flex items-center gap-3 px-4 py-3 border-b border-fq-line"
                style={{ background: "var(--fq-raised)" }}
              >
                <div className="hidden sm:flex items-center gap-1.5 flex-shrink-0">
                  <div className="w-3 h-3 rounded-full bg-[#ff5f57]" />
                  <div className="w-3 h-3 rounded-full bg-[#febc2e]" />
                  <div className="w-3 h-3 rounded-full bg-[#28c840]" />
                </div>
                <form
                  onSubmit={handleLandingScan}
                  className="flex-1 min-w-0 flex items-center gap-2 bg-fq-app rounded px-3 py-1.5 border border-fq-line"
                >
                  <Globe size={12} className="text-fq-muted flex-shrink-0" />
                  <input
                    ref={landingInputRef}
                    value={landingUrl}
                    onChange={(e) => { setLandingUrl(e.target.value); if (landingError) setLandingError(""); }}
                    placeholder="https://yourapp.com"
                    className="flex-1 min-w-0 bg-transparent text-[13px] text-fq-soft placeholder:text-fq-disabled outline-none font-mono"
                  />
                  {landingUrl && (
                    <button type="button" onClick={() => setLandingUrl("")} className="text-fq-muted hover:text-fq-muted text-xs">✕</button>
                  )}
                </form>
                <button
                  onClick={handleLandingScan}
                  disabled={landingScanning || !landingUrl.trim()}
                  className="flex-shrink-0 flex items-center gap-1.5 px-4 py-1.5 rounded text-[13px] font-semibold bg-fq-action text-fq-on-action hover:bg-fq-action-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  {landingScanning ? (
                    <>
                      <span className="w-3 h-3 border-2 border-fq-on-action/40 border-t-fq-on-action rounded-full animate-spin" />
                      Scanning...
                    </>
                  ) : (
                    <><Zap size={13} /> Run Scan</>
                  )}
                </button>
              </div>

              {/* Browser Content — full-width report panel */}
              <div className="p-4" style={{ minHeight: "230px" }}>
                {!landingScanning && !landingReport ? (
                  /* Idle state */
                  <div className="flex flex-col items-center justify-center h-full py-4 gap-3">
                    <div className="w-12 h-12 rounded-full bg-fq-info-bg border border-fq-focus flex items-center justify-center">
                      <Globe size={22} className="text-fq-link" />
                    </div>
                    <p className="text-fq-muted text-[13px]">Paste a URL above and click <span className="text-fq-link">Run Scan</span> to analyse your site</p>
                  </div>
                ) : landingScanning ? (
                  /* Scanning — live progress */
                  <div className="flex flex-col gap-4 py-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-fq-text">Flasqo AI Report</span>
                      <span className="flex items-center gap-1.5 text-[11px] text-fq-warn">
                        <span className="w-1.5 h-1.5 rounded-full bg-fq-warn animate-pulse" />
                        Scanning...
                      </span>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-fq-muted mb-1.5">
                        <span className="font-mono">{landingProgress.phase}</span>
                        <span>{landingProgress.value}%</span>
                      </div>
                      <div className="h-1.5 bg-fq-raised rounded-full overflow-hidden">
                        <div
                          className="h-full bg-fq-action rounded-full transition-all duration-700"
                          style={{ width: `${landingProgress.value}%` }}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      {["APIs Discovered", "Tests Generated", "Security Issues"].map((l) => (
                        <div key={l} className="text-center rounded bg-fq-raised border border-fq-line py-3">
                          <div className="text-[15px] font-semibold text-fq-muted animate-pulse">—</div>
                          <div className="text-[10px] text-fq-muted mt-0.5">{l}</div>
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="text-xs text-fq-muted mb-1.5">Performance Score</div>
                      <div className="h-1.5 bg-fq-raised rounded-full overflow-hidden">
                        <div className="h-full w-1/3 bg-fq-selected rounded-full animate-pulse" />
                      </div>
                    </div>
                  </div>
                ) : (() => {
                  const r = landingReport;
                  const score = r.app_health_score ?? 0;
                  const scoreColor = score >= 75 ? "var(--fq-pass)" : score >= 50 ? "var(--fq-warn)" : "var(--fq-fail)";
                  const secIssues = (r.security?.critical ?? 0) + (r.security?.high ?? 0) + (r.security?.medium ?? 0) + (r.security?.low ?? 0);
                  const suites = [
                    {
                      label: "Smoke",
                      icon: "🟢",
                      passed: r.smoke?.passed ?? 0,
                      failed: r.smoke?.failed ?? 0,
                      total: r.smoke?.total ?? 0,
                      detail: `${r.smoke?.passed ?? 0}/${r.smoke?.total ?? 0} routes healthy`,
                      status: (r.smoke?.failed ?? 0) === 0 ? "pass" : "fail",
                    },
                    {
                      label: "Functional",
                      icon: "⚙️",
                      passed: r.functional?.passed ?? 0,
                      failed: r.functional?.failed ?? 0,
                      total: r.functional?.total ?? 0,
                      detail: `${r.functional?.passed ?? 0}/${r.functional?.total ?? 0} tests passed`,
                      status: (r.functional?.failed ?? 0) === 0 ? "pass" : "warn",
                    },
                    {
                      label: "Security",
                      icon: "🔒",
                      passed: 0,
                      failed: secIssues,
                      total: secIssues,
                      detail: `${r.security?.critical ?? 0} critical · ${r.security?.high ?? 0} high · ${r.security?.medium ?? 0} medium`,
                      status: (r.security?.critical ?? 0) > 0 ? "fail" : secIssues > 0 ? "warn" : "pass",
                    },
                    {
                      label: "Performance",
                      icon: "⚡",
                      passed: 0,
                      failed: 0,
                      total: 0,
                      detail: r.performance?.avg_ms ? `avg ${Math.round(r.performance.avg_ms)}ms · ${r.performance?.slow_routes?.length ?? 0} slow routes` : "No data",
                      status: (r.performance?.avg_ms ?? 0) < 400 ? "pass" : (r.performance?.avg_ms ?? 0) < 1200 ? "warn" : "fail",
                    },
                    {
                      label: "Visual",
                      icon: "👁",
                      passed: 0,
                      failed: 0,
                      total: 0,
                      detail: `${r.visual?.screenshots_captured ?? 0} screenshots · ${r.visual?.issues_found ?? 0} issues`,
                      status: (r.visual?.issues_found ?? 0) === 0 ? "pass" : "warn",
                    },
                  ];
                  const statusStyle = { pass: { dot: "var(--fq-pass)", text: "text-fq-pass" }, warn: { dot: "var(--fq-warn)", text: "text-fq-warn" }, fail: { dot: "var(--fq-fail)", text: "text-fq-fail" } };
                  return (
                    <div className="flex flex-col gap-3">
                      {/* Header row */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span className="text-[13px] font-semibold text-fq-text">Flasqo AI Report</span>
                          <span className="text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full border" style={{ color: scoreColor, borderColor: `color-mix(in srgb, ${scoreColor} 25%, transparent)`, background: `color-mix(in srgb, ${scoreColor} 7%, transparent)` }}>
                            {score}/100
                          </span>
                        </div>
                        <span className="text-[11px] text-fq-pass bg-fq-pass-bg px-2 py-0.5 rounded-full border border-fq-pass">
                          ✓ {r.elapsed_seconds}s
                        </span>
                      </div>

                      {/* Top stats */}
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { val: r.api_calls_found ?? 0, label: "APIs Found", color: "var(--fq-link)" },
                          { val: (r.smoke?.total ?? 0) + (r.functional?.total ?? 0), label: "Tests Run", color: "var(--fq-pass)" },
                          { val: secIssues, label: "Security Issues", color: secIssues > 0 ? "var(--fq-fail)" : "var(--fq-pass)" },
                        ].map((s) => (
                          <div key={s.label} className="text-center rounded bg-fq-raised border border-fq-line py-2">
                            <div className="text-[15px] font-semibold tabular-nums" style={{ color: s.color }}>{s.val}</div>
                            <div className="text-[10px] text-fq-muted mt-0.5">{s.label}</div>
                          </div>
                        ))}
                      </div>

                      {/* Suite table */}
                      <div className="rounded border border-fq-line overflow-hidden">
                        <div className="grid grid-cols-3 px-3 py-1.5 bg-fq-raised border-b border-fq-line">
                          <span className="text-[10px] font-semibold text-fq-muted uppercase tracking-wider">Suite</span>
                          <span className="text-[10px] font-semibold text-fq-muted uppercase tracking-wider text-center">Result</span>
                          <span className="text-[10px] font-semibold text-fq-muted uppercase tracking-wider text-right">Detail</span>
                        </div>
                        {suites.map((s) => {
                          const st = statusStyle[s.status];
                          return (
                            <div key={s.label} className="grid grid-cols-3 px-3 py-2 border-b border-fq-line last:border-0 hover:bg-fq-raised transition-colors">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs">{s.icon}</span>
                                <span className="text-xs text-fq-soft font-medium">{s.label}</span>
                              </div>
                              <div className="flex items-center justify-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: st.dot }} />
                                <span className={`text-[10px] font-semibold ${st.text}`}>
                                  {s.status === "pass" ? "PASS" : s.status === "warn" ? "WARN" : "FAIL"}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="text-[10px] text-fq-muted font-mono">{s.detail}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Top priority */}
                      {r.priority_actions?.length > 0 && (
                        <div className="rounded bg-fq-warn-bg border border-fq-warn px-3 py-2">
                          <div className="text-[10px] font-semibold text-fq-warn uppercase tracking-wider mb-1">Top Priority</div>
                          <p className="text-xs text-fq-soft leading-relaxed">{r.priority_actions[0]}</p>
                        </div>
                      )}

                      {/* CTA */}
                      <button
                        onClick={handleDownloadClick}
                        className="flex items-center justify-center gap-2 py-2.5 rounded bg-fq-action text-fq-on-action text-[13px] font-semibold transition-colors hover:bg-fq-action-hover"
                      >
                        ⬇ Download Full Report — Sign in free
                      </button>
                    </div>
                  );
                })()}
              </div>

              {/* Error bar */}
              {landingError && (
                <div className="px-4 py-2 text-[13px] text-fq-fail border-t border-fq-fail-line bg-fq-fail-bg">
                  {landingError}
                </div>
              )}
            </div>
          </div>
          

          


          {/* Trust badges — terminal row */}
          <div
            className="inline-flex items-center font-mono text-xs mb-8 rounded border border-fq-line bg-fq-panel overflow-hidden divide-x divide-fq-line"
            style={{ animation: "fadeInUp 0.8s ease-out 0.8s both" }}
          >
            <div className="flex items-center gap-1.5 px-4 py-2">
              <span className="text-fq-muted select-none">$</span>
              <Shield size={11} className="text-fq-pass flex-shrink-0" />
              <span className="text-fq-pass">enterprise.security</span>
              <span className="text-fq-muted">=</span>
              <span className="text-fq-link">true</span>
            </div>
            <div className="flex items-center gap-1.5 px-4 py-2">
              <span className="text-fq-muted select-none">$</span>
              <Zap size={11} className="text-fq-warn flex-shrink-0" />
              <span className="text-fq-warn">ai.engine</span>
              <span className="text-fq-muted">=</span>
              <span className="text-fq-link">"active"</span>
            </div>
            <div className="flex items-center gap-1.5 px-4 py-2">
              <span className="text-fq-muted select-none">$</span>
              <CheckCircle size={11} className="text-fq-link flex-shrink-0" />
              <span className="text-fq-link">plan.free</span>
              <span className="text-fq-muted">=</span>
              <span className="text-fq-link">forever</span>
            </div>
          </div>

          {/* Product Hunt launch badge */}
          <div
            className="flex justify-center mb-8"
            style={{ animation: "fadeInUp 0.8s ease-out 0.9s both" }}
          >
            <ProductHuntBadge />
          </div>
        </div>

        <style>{`
          @keyframes fadeInUp {
            from { opacity: 0; transform: translateY(12px); }
            to { opacity: 1; transform: translateY(0); }
          }
        `}</style>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 max-w-4xl mx-auto rounded-md border border-fq-line bg-fq-panel divide-x divide-fq-line overflow-hidden">
          {[
            { value: stats.users.toLocaleString(), suffix: "+", label: "Active Users" },
            { value: stats.testsRun.toLocaleString(), suffix: "+", label: "Tests Run" },
            { value: stats.apisSecured.toLocaleString(), suffix: "+", label: "APIs Secured" },
            { value: stats.uptime, suffix: "%", label: "Uptime" },
          ].map((stat, index) => (
            <div
              key={stat.label}
              className={`px-5 py-4 text-left ${index > 1 ? "border-t border-fq-line md:border-t-0" : ""}`}
            >
              <div className="text-2xl font-semibold text-fq-text font-fq-mono tabular-nums">
                {stat.value}
                {stat.suffix}
              </div>
              <div className="mt-1 text-[11px] text-fq-muted font-fq-mono tracking-wide uppercase">
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Live Traffic Visualizer */}
      <FlasqoTrafficVisualizer />

      {/* Features Section */}
      <div id="features">
        <PipelineDiagram />
      </div>

      {/* Why Choose Us - bento grid with product previews */}
      <WhyFlasqo />

      {/* ── Comparison Matrix ── */}
      <ComparisonMatrix />

      {/* Reviews Marquee */}
      <div id="testimonials">
        <ReviewsMarquee />
      </div>

      {/* FAQ */}
      <FaqSection />

      {/* CTA Section - Creative Design */}
      <section className="relative z-10 max-w-5xl mx-auto px-4 py-12">
        <div className="relative overflow-hidden rounded-md border border-fq-line bg-fq-panel">

          <div className="relative px-4 md:px-12 py-10">
            {/* Top code badge */}
            <div className="flex justify-center mb-8">
              <div
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-mono text-[11px]"
                style={{
                  background: "var(--fq-info-bg)",
                  border: "1px solid var(--fq-focus)",
                }}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-fq-pass" />
                <span className="text-fq-muted">// </span>
                <span className="text-fq-link">deploy</span>
                <span className="text-fq-muted">.</span>
                <span className="text-fq-link">ready</span>
                <span className="text-fq-muted"> = </span>
                <span className="text-fq-pass">true</span>
              </div>
            </div>

            {/* Two-column layout */}
            <div className="grid md:grid-cols-2 gap-10 items-center">
              {/* ── LEFT: headline + quote + CTAs ── */}
              <div>
                <h2 className="text-4xl md:text-5xl font-semibold leading-tight mb-5">
                  <span className="text-fq-text">
                    Ship clean code.
                  </span>
                  <br />
                  <span className="text-fq-text">
                    Every deployment.
                  </span>
                </h2>

                {/* Italic quote with left border */}
                <p
                  className="text-fq-muted text-[13px] leading-relaxed mb-8 pl-4 italic"
                  style={{ borderLeft: "2px solid var(--fq-focus)" }}
                >
                  "APIs don't fail on demo day.
                  <br />
                  They fail the night before."
                </p>

                {/* CTAs */}
                <div className="flex flex-wrap gap-3 mb-5">
                  <button
                    onClick={() => handleGetStarted("signup")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-fq-action text-fq-on-action text-[13px] font-semibold transition-colors hover:bg-fq-action-hover"
                  >
                    <Zap size={15} />
                    Start Free Trial
                    <ArrowRight size={14} />
                  </button>
                  <button
                    onClick={() => handleGetStarted("login")}
                    className="px-5 py-2.5 rounded border border-fq-line-strong text-[13px] font-semibold text-fq-soft transition-colors hover:bg-fq-raised hover:text-fq-text"
                  >
                    Login to Continue
                  </button>
                </div>

                {/* Trust micro-line */}
                <div className="flex items-center gap-4 text-[11px] text-fq-muted font-mono">
                  <span>
                    <span className="text-fq-pass">✓</span> No credit card
                  </span>
                  <span>
                    <span className="text-fq-pass">✓</span> Free forever
                  </span>
                  <span>
                    <span className="text-fq-pass">✓</span> Cancel anytime
                  </span>
                </div>
              </div>

              {/* ── RIGHT: pre-deploy check terminal ── */}
              <div>
                <div
                  key={terminalKey}
                  className="rounded overflow-hidden font-mono text-[11px]"
                  style={{
                    background: "var(--fq-app)",
                    border: "1px solid var(--fq-line)",
                  }}
                >
                  {/* Title bar */}
                  <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-fq-line bg-fq-raised">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
                    <div className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
                    <div className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
                    <span className="ml-3 text-fq-muted text-[10px] tracking-wider">
                      flasqo / pre-deploy-check
                    </span>
                    <span className="ml-auto flex items-center gap-1.5"
                      style={{ opacity: 0, animation: "termFadeUp 0.4s ease forwards", animationDelay: "2.8s" }}>
                      <span className="w-1.5 h-1.5 rounded-full bg-fq-pass animate-pulse" />
                      <span className="text-[9px] text-fq-pass">ALL PASSING</span>
                    </span>
                  </div>

                  {/* Check rows */}
                  <div className="px-4 py-4 space-y-2.5">
                    {[
                      { label: "functional tests",  result: "24 / 24 passed", color: "var(--fq-pass)" },
                      { label: "schema validation",  result: "no drift",       color: "var(--fq-pass)" },
                      { label: "performance gates",  result: "p95 < 200ms",    color: "var(--fq-link)" },
                      { label: "chaos simulation",   result: "0 cascades",     color: "var(--fq-shield)" },
                      { label: "auth contracts",     result: "all verified",   color: "var(--fq-link)" },
                    ].map((row, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between"
                        style={{ opacity: 0, animation: "termFadeUp 0.35s ease forwards", animationDelay: `${i * 0.45 + 0.2}s` }}
                      >
                        <span className="text-fq-muted">
                          <span className="text-fq-text">✓ </span>
                          {row.label}
                        </span>
                        <span
                          style={{ color: row.color, opacity: 0, animation: "termSlideRight 0.35s ease forwards", animationDelay: `${i * 0.45 + 0.45}s` }}
                        >
                          {row.result}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Footer */}
                  <div
                    className="px-4 py-2.5 border-t flex items-center justify-between"
                    style={{
                      borderColor: "var(--fq-pass)",
                      background: "var(--fq-pass-bg)",
                      opacity: 0,
                      animation: "termFadeUp 0.5s ease forwards",
                      animationDelay: "3.0s",
                    }}
                  >
                    <span className="font-semibold text-fq-pass">
                      ● ALL CHECKS PASSED
                    </span>
                    <span className="text-fq-muted text-[10px]">
                      deploy unblocked ↗
                    </span>
                  </div>
                </div>

                <style>{`
                  @keyframes termFadeUp {
                    from { opacity: 0; transform: translateY(6px); }
                    to   { opacity: 1; transform: translateY(0); }
                  }
                  @keyframes termSlideRight {
                    from { opacity: 0; transform: translateX(10px); }
                    to   { opacity: 1; transform: translateX(0); }
                  }
                `}</style>

                {/* Stat strip */}
                <div className="grid grid-cols-3 gap-2.5 mt-3">
                  {[
                    { val: "94%", sub: "avg coverage", color: "var(--fq-link)" },
                    { val: "< 2s", sub: "time to results", color: "var(--fq-link)" },
                    { val: "∞", sub: "free tests", color: "var(--fq-shield)" },
                  ].map((s) => (
                    <div
                      key={s.sub}
                      className="text-center rounded py-2.5"
                      style={{
                        background: "var(--fq-panel)",
                        border: "1px solid var(--fq-line)",
                      }}
                    >
                      <div
                        className="text-[13px] font-semibold font-mono tabular-nums"
                        style={{ color: s.color }}
                      >
                        {s.val}
                      </div>
                      <div className="text-[9px] text-fq-muted uppercase tracking-wider mt-0.5 font-mono">
                        {s.sub}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

      </section>

      {/* Footer - Creative Compact Design */}
      <footer className="relative z-10 mt-4">
        {/* Top aurora border */}
        <div className="h-px bg-fq-line" />

        <div className="max-w-6xl mx-auto px-4 py-5">
          {/* Top row: logo left, social icons centered */}
          <div className="relative flex items-center justify-center">
            {/* Logo & Brand — pinned left */}
            <div className="absolute left-0 flex flex-col">
              <img
                src="/flasqo-logo.png"
                alt="Flasqo"
                className="fq-logo"
                style={{ height: "68px", width: "auto", objectFit: "contain" }}
              />
              <a
                href="https://www.evolune.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[10px] text-fq-link hover:text-fq-link transition-colors"
              >
                by EvoluneEdgeTech
              </a>
            </div>

            {/* Social Icons — truly centered */}
            <div className="flex items-center gap-2">
              {[
                { icon: Github,   href: "https://github.com/EvoluneEdgeTech" },
                { icon: Twitter,  href: "https://x.com/EvoluneEdgeTech" },
                { icon: Linkedin, href: "https://www.linkedin.com/in/evolune-edgetech-546640389/" },
                { icon: Mail,     href: "mailto:contact@evolune.in" },
              ].map((social, i) => (
                <a
                  key={i}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative w-12 h-12 rounded-full flex items-center justify-center overflow-hidden"
                >
                  <div className="absolute inset-0 bg-fq-raised group-hover:bg-fq-selected transition-colors" />
                  <social.icon size={22} className="relative z-10 text-fq-muted group-hover:text-fq-text transition-colors" />
                </a>
              ))}
            </div>
          </div>

          {/* Resource links — crawlable paths into the comparison & guide pages */}
          <div className="mt-4 pt-4 border-t border-fq-line grid grid-cols-2 md:grid-cols-3 gap-5 text-[13px]">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-widest text-fq-muted mb-2">
                Compare
              </h3>
              <ul className="space-y-1.5 text-fq-muted">
                <li>
                  <a
                    href="/compare/flasqo-vs-postman/"
                    className="hover:text-fq-text transition-colors"
                  >
                    Flasqo vs Postman
                  </a>
                </li>
                <li>
                  <a
                    href="/compare/flasqo-vs-insomnia/"
                    className="hover:text-fq-text transition-colors"
                  >
                    Flasqo vs Insomnia
                  </a>
                </li>
                <li>
                  <a
                    href="/compare/flasqo-vs-katalon/"
                    className="hover:text-fq-text transition-colors"
                  >
                    Flasqo vs Katalon
                  </a>
                </li>
                <li>
                  <a
                    href="/compare/flasqo-vs-bruno/"
                    className="hover:text-fq-text transition-colors"
                  >
                    Flasqo vs Bruno
                  </a>
                </li>
                <li>
                  <a
                    href="/compare/flasqo-vs-hoppscotch/"
                    className="hover:text-fq-text transition-colors"
                  >
                    Flasqo vs Hoppscotch
                  </a>
                </li>
                <li>
                  <a
                    href="/compare/postman-alternatives/"
                    className="hover:text-fq-text transition-colors"
                  >
                    Best Postman alternatives
                  </a>
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-widest text-fq-muted mb-2">
                Guides
              </h3>
              <ul className="space-y-1.5 text-fq-muted">
                <li>
                  <a
                    href="/guides/api-testing/"
                    className="hover:text-fq-text transition-colors"
                  >
                    What is API testing?
                  </a>
                </li>
                <li>
                  <a
                    href="/guides/api-load-testing/"
                    className="hover:text-fq-text transition-colors"
                  >
                    API load testing
                  </a>
                </li>
                <li>
                  <a
                    href="/guides/api-chaos-testing/"
                    className="hover:text-fq-text transition-colors"
                  >
                    API chaos testing
                  </a>
                </li>
                <li>
                  <a
                    href="/guides/api-contract-testing/"
                    className="hover:text-fq-text transition-colors"
                  >
                    API contract testing
                  </a>
                </li>
                <li>
                  <a
                    href="/guides/graphql-api-testing/"
                    className="hover:text-fq-text transition-colors"
                  >
                    GraphQL API testing
                  </a>
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-widest text-fq-muted mb-2">
                Product
              </h3>
              <ul className="space-y-1.5 text-fq-muted">
                <li>
                  <a
                    href="#features"
                    className="hover:text-fq-text transition-colors"
                  >
                    Features
                  </a>
                </li>
                <li>
                  <a
                    href="#compare"
                    className="hover:text-fq-text transition-colors"
                  >
                    How we stack up
                  </a>
                </li>
                <li>
                  <a href="#faq" className="hover:text-fq-text transition-colors">
                    FAQ
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.evolune.in/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-fq-text transition-colors"
                  >
                    EvoluneEdgeTech
                  </a>
                </li>
              </ul>
            </div>
          </div>

          {/* Copyright */}
          <div className="mt-4 pt-3 border-t border-fq-line text-center">
            <p className="text-xs text-fq-muted">
              © 2026 Flasqo. All rights reserved. Built for developers.
            </p>
          </div>
        </div>

      </footer>

      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
          duration={3000}
        />
      )}

      {/* Auth Modal */}
      {showAuthModal && (
        <AuthModal
          mode={authMode}
          onClose={() => setShowAuthModal(false)}
          onLoginSuccess={handleLoginSuccess}
          onSwitchMode={(mode) => setAuthMode(mode)}
        />
      )}
    </div>
  );
};

export default LandingPage;
