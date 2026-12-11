import React, { useEffect, useRef, useState } from "react";
import {
  Zap,
  Shield,
  Activity,
  TrendingUp,
  Users,
  CheckCircle,
  Star,
  Globe,
  Code,
  Cpu,
  Rocket,
  BarChart3,
  Lock,
  GitBranch,
  Terminal,
  Sparkles,
  ArrowRight,
  Github,
  Twitter,
  Linkedin,
  Mail,
  FileCheck,
  AlertTriangle,
  Clock,
  Bug,
  GitCompare,
  FileText,
  Database,
  Target,
  Layers,
  Brain,
  X,
  MessageSquare,
  Copy,
  Search,
  Play,
  Settings,
  Eye,
} from "lucide-react";
import {
  METHOD_STYLES,
  REQUEST_POOL,
  MATRIX_GROUPS,
  REVIEW_CARDS,
  PIPELINE_STAGES,
  FAQ_ITEMS,
} from "./content";

export const FlasqoTrafficVisualizer = () => {
  const [liveLog, setLiveLog] = useState([]);
  const [processed, setProcessed] = useState(0);
  const [phase, setPhase] = useState(null);
  const [currentReq, setCurrentReq] = useState(null);
  const [packetLeft, setPacketLeft] = useState(false);
  const [packetRight, setPacketRight] = useState(false);
  const [procSteps, setProcSteps] = useState([]);
  const idxRef = useRef(0);
  const timerRef = useRef(null);

  useEffect(() => {
    const PROC_LABELS = [
      "Schema Check",
      "Auth Validate",
      "Assertions",
      "AI Review",
    ];

    const runCycle = () => {
      const req = {
        ...REQUEST_POOL[idxRef.current % REQUEST_POOL.length],
        uid: Date.now(),
      };
      idxRef.current += 1;
      setCurrentReq(req);
      setPhase("sending");
      setProcSteps([]);

      timerRef.current = setTimeout(() => {
        setPacketLeft(true);
        setTimeout(() => setPacketLeft(false), 680);

        timerRef.current = setTimeout(() => {
          setPhase("intercepting");
          PROC_LABELS.forEach((_, i) => {
            timerRef.current = setTimeout(() => {
              setProcSteps((prev) => [...prev, i]);
            }, i * 270);
          });

          timerRef.current = setTimeout(() => {
            setPacketRight(true);
            setTimeout(() => setPacketRight(false), 680);

            timerRef.current = setTimeout(() => {
              setPhase("result");
              setProcessed((n) => n + 1);
              setLiveLog((prev) =>
                [
                  {
                    ...req,
                    ts: new Date().toLocaleTimeString("en-US", {
                      hour12: false,
                    }),
                  },
                  ...prev,
                ].slice(0, 5),
              );

              timerRef.current = setTimeout(() => {
                setPhase(null);
                setCurrentReq(null);
                timerRef.current = setTimeout(runCycle, 400);
              }, 1600);
            }, 680);
          }, 1200);
        }, 680);
      }, 500);
    };

    timerRef.current = setTimeout(runCycle, 700);
    return () => clearTimeout(timerRef.current);
  }, []);

  const passCount = liveLog.filter((log) => log.passed).length;
  const failCount = liveLog.filter((log) => !log.passed).length;

  const getAssertions = (req) => {
    if (!req) return [];
    return [
      { label: `status ${req.status}`, pass: req.passed },
      { label: "response schema valid", pass: req.passed },
      { label: `${req.ms}ms latency`, pass: req.ms < 300 },
      ...(["POST", "PUT", "PATCH"].includes(req.method)
        ? [{ label: "request body accepted", pass: true }]
        : [{ label: "idempotent contract OK", pass: req.passed }]),
    ];
  };

  const getBody = (method) => {
    const map = {
      POST: '  "email": "dev@test.co",\n  "role": "developer"',
      PUT: '  "theme": "dark",\n  "notify": true',
      PATCH: '  "status": "active"',
    };
    return map[method] || null;
  };

  const assertions = getAssertions(currentReq);
  const showingResult = phase === "result";

  return (
    <section className="relative z-10 max-w-7xl mx-auto px-4 py-4">
      <div className="text-center mb-12">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-fq-pass bg-fq-pass-bg mb-5">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-fq-pass opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-fq-pass" />
          </span>
          <span className="text-[13px] text-fq-pass font-semibold tracking-wide">
            Live Intercept Engine
          </span>
        </div>
        <h2 className="text-4xl md:text-5xl font-semibold mb-4 leading-tight">
          <span className="text-fq-text">
            Every Request, Intercepted.
          </span>
          <br />
          <span className="text-fq-text">
            Analyzed. Validated.
          </span>
        </h2>
        <p className="text-fq-muted text-[13px] max-w-xl mx-auto">
          Flasqo sits as an intelligent middleware layer — capturing, analyzing,
          and validating every HTTP call in real time.
        </p>
      </div>

      <div
        className="relative grid items-stretch gap-0"
        style={{
          gridTemplateColumns: "1fr 56px 220px 56px 1fr",
          height: "390px",
        }}
      >
        <div
          className="flex flex-col bg-fq-app border border-fq-line rounded overflow-hidden"
          style={{ fontFamily: "'JetBrains Mono','Fira Code',monospace" }}
        >
          <div className="flex items-center gap-1.5 px-3.5 py-2.5 border-b border-fq-line bg-fq-raised flex-shrink-0">
            <div className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
            <span className="ml-3 text-[12px] text-fq-muted tracking-wider">
              ~/dev • curl
            </span>
            <div className="ml-auto flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-fq-warn animate-pulse" />
              <span className="text-[11px] text-fq-warn font-mono">
                OUTBOUND
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden px-4 py-3 text-[13px]">
            {currentReq ? (
              <div
                key={currentReq.uid}
                style={{ animation: "ftv-slideIn 0.22s ease-out" }}
              >
                <div className="text-fq-text mb-1 font-mono">
                  $ curl -X{" "}
                  <span
                    className={`font-semibold ${METHOD_STYLES[currentReq.method]?.badge?.match(/text-fq-[a-z-]+/)?.[0] ?? "text-fq-shield"}`}
                  >
                    {currentReq.method}
                  </span>{" "}
                  \
                </div>
                <div className="flex items-center gap-2 mb-2 pl-2">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[12px] font-semibold border font-mono ${METHOD_STYLES[currentReq.method]?.badge}`}
                  >
                    {currentReq.method}
                  </span>
                  <span className="text-fq-link font-mono truncate">
                    {currentReq.path}
                  </span>
                </div>
                <div className="pl-2 text-fq-text font-mono text-[12px] mb-0.5">
                  -H{" "}
                  <span className="text-fq-pass">
                    'Content-Type: application/json'
                  </span>{" "}
                  \
                </div>
                <div className="pl-2 text-fq-text font-mono text-[12px] mb-2">
                  -H{" "}
                  <span className="text-fq-pass">
                    'Authorization: Bearer{" "}
                    <span className="text-fq-muted">••••••</span>'
                  </span>{" "}
                  \
                </div>
                {getBody(currentReq.method) ? (
                  <div className="pl-2 font-mono text-[12px]">
                    <span className="text-fq-text">-d </span>
                    <span className="text-fq-muted">{"{"}</span>
                    {getBody(currentReq.method)
                      .split("\n")
                      .map((line, i) => (
                        <div key={i} className="pl-4 text-fq-pass">
                          {line}
                        </div>
                      ))}
                    <span className="text-fq-muted">{"}"}</span>
                  </div>
                ) : (
                  <div className="pl-2 text-fq-text font-mono text-[12px]">
                    --no-body
                  </div>
                )}
                <div className="mt-3 flex items-center gap-1.5 text-[12px] font-mono">
                  <span
                    className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${phase === "sending" ? "bg-fq-warn animate-pulse" : "bg-fq-action"}`}
                  />
                  <span
                    className={
                      phase === "sending"
                        ? "text-fq-warn"
                        : "text-fq-link"
                    }
                  >
                    {phase === "sending"
                      ? "Sending request..."
                      : "Request dispatched"}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-fq-text pt-2 font-mono text-[13px]">
                <span className="inline-block w-[7px] h-[13px] bg-fq-selected animate-pulse rounded-sm" />
                <span>Waiting for outbound calls...</span>
              </div>
            )}
          </div>

          <div className="flex-shrink-0 px-3.5 py-1.5 border-t border-fq-line flex items-center gap-2 bg-fq-raised">
            <Code size={9} className="text-fq-text" />
            <span className="text-[11px] text-fq-text font-mono">
              dev environment
            </span>
            <span className="ml-auto text-[11px] text-fq-text font-mono tabular-nums">
              {processed} fired
            </span>
          </div>
        </div>

        <div
          className="relative flex items-center justify-center"
          style={{ overflow: "visible" }}
        >
          <div
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px"
            style={{
              background:
                "var(--fq-action)",
            }}
          />
          <div
            className="absolute right-0 top-1/2 -translate-y-1/2 w-0 h-0"
            style={{
              borderTop: "3px solid transparent",
              borderBottom: "3px solid transparent",
              borderLeft: "5px solid var(--fq-focus)",
            }}
          />
          {packetLeft && currentReq && (
            <div
              className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full ${METHOD_STYLES[currentReq.method]?.dot}`}
              style={{
                left: "0%",
                animation: "ftv-packetFly 0.66s ease-in-out forwards",
                willChange: "left, opacity",
              }}
            />
          )}
        </div>

        <div
          className="flex flex-col items-center justify-between bg-fq-app border border-fq-focus rounded px-4 py-4 relative overflow-hidden"
          style={{
            boxShadow:
              "none",
          }}
        >
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "transparent",
            }}
          />
          <div className="flex flex-col items-center gap-1 flex-shrink-0">
            <img
              src="/flasqo-logo.png"
              alt="Flasqo"
              className="fq-logo"
              style={{ height: "60px", width: "auto", objectFit: "contain" }}
            />
            <span className="text-[12px] font-semibold text-fq-text">Flasqo</span>
            <span className="text-[10px] text-fq-link font-mono tracking-[0.2em]">
              MIDDLEWARE
            </span>
          </div>
          <div className="w-full flex-shrink-0" style={{ minHeight: "44px" }}>
            {currentReq ? (
              <div
                key={currentReq.uid + "-badge"}
                className={`w-full rounded px-2 py-2 text-center border ${METHOD_STYLES[currentReq.method]?.badge}`}
                style={{
                  background: "var(--fq-raised)",
                  animation: "ftv-slideIn 0.18s ease-out",
                }}
              >
                <div className="text-[13px] font-semibold font-mono">
                  {currentReq.method}
                </div>
                <div className="text-[11px] text-fq-muted font-mono truncate">
                  {currentReq.path}
                </div>
              </div>
            ) : (
              <div className="w-full rounded px-2 py-2 text-center border border-fq-line bg-fq-raised">
                <div className="text-[12px] text-fq-text font-mono">Idle</div>
              </div>
            )}
          </div>
          <div className="w-full space-y-1.5 flex-shrink-0">
            {["Schema", "Auth", "Assert", "AI"].map((step, i) => {
              const done = procSteps.includes(i);
              return (
                <div key={step} className="flex items-center gap-2">
                  <span
                    className={`w-1.5 h-1.5 rounded-full flex-shrink-0 transition-colors duration-150 ${done ? "bg-fq-pass" : "bg-fq-selected"}`}
                  />
                  <span
                    className={`text-[11px] font-mono transition-colors duration-150 ${done ? "text-fq-pass" : "text-fq-text"}`}
                  >
                    {step}
                  </span>
                  {done && (
                    <span className="ml-auto text-[10px] text-fq-pass font-mono">
                      ✓
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="w-full grid grid-cols-2 gap-1.5 flex-shrink-0">
            <div className="text-center rounded bg-fq-raised border border-fq-line py-1.5">
              <div className="text-[14px] font-semibold text-fq-text tabular-nums">
                {processed}
              </div>
              <div className="text-[10px] text-fq-text uppercase tracking-wider font-mono">
                Seen
              </div>
            </div>
            <div className="text-center rounded bg-fq-pass-bg border border-fq-pass py-1.5">
              <div className="text-[14px] font-semibold text-fq-pass tabular-nums">
                {passCount}
              </div>
              <div className="text-[10px] text-fq-text uppercase tracking-wider font-mono">
                Pass
              </div>
            </div>
          </div>
        </div>

        <div
          className="relative flex items-center justify-center"
          style={{ overflow: "visible" }}
        >
          <div
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px"
            style={{
              background:
                "var(--fq-action)",
            }}
          />
          <div
            className="absolute right-0 top-1/2 -translate-y-1/2 w-0 h-0"
            style={{
              borderTop: "3px solid transparent",
              borderBottom: "3px solid transparent",
              borderLeft: "5px solid var(--fq-pass)",
            }}
          />
          {packetRight && currentReq && (
            <div
              className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full ${METHOD_STYLES[currentReq.method]?.dot}`}
              style={{
                left: "0%",
                animation: "ftv-packetFly 0.66s ease-in-out forwards",
                willChange: "left, opacity",
              }}
            />
          )}
        </div>

        <div
          className="flex flex-col bg-fq-app border border-fq-line rounded overflow-hidden"
          style={{ fontFamily: "'JetBrains Mono','Fira Code',monospace" }}
        >
          <div className="flex items-center gap-1.5 px-3.5 py-2.5 border-b border-fq-line bg-fq-raised flex-shrink-0">
            <div className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
            <span className="ml-3 text-[12px] text-fq-muted tracking-wider">
              flasqo/test-suite
            </span>
            <div className="ml-auto flex items-center gap-1.5">
              <span className="relative flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-fq-pass opacity-75" />
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-fq-pass" />
              </span>
              <span className="text-[11px] text-fq-pass font-mono">
                RUNNING
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden px-4 py-3 text-[13px]">
            {currentReq && (phase === "intercepting" || phase === "result") ? (
              <div
                key={currentReq.uid + "-result"}
                style={{ animation: "ftv-slideIn 0.22s ease-out" }}
              >
                <div className="flex items-center gap-2 mb-2.5 font-mono text-[12px]">
                  <span
                    className={`font-semibold ${phase === "result" ? (currentReq.passed ? "text-fq-pass" : "text-fq-fail") : "text-fq-warn"}`}
                  >
                    {phase === "result"
                      ? currentReq.passed
                        ? "PASS"
                        : "FAIL"
                      : "RUN "}
                  </span>
                  <span className="text-fq-muted">
                    flasqo/{currentReq.label.toLowerCase().replace(/ /g, "-")}
                  </span>
                </div>
                <div className="space-y-1 mb-3">
                  {assertions.map((a, i) => {
                    const revealed =
                      procSteps.includes(i) || phase === "result";
                    return (
                      <div
                        key={i}
                        className="flex items-center gap-2 font-mono text-[12px]"
                        style={{
                          opacity: revealed ? 1 : 0,
                          transition: "opacity 0.18s ease",
                        }}
                      >
                        <span
                          className={`font-semibold flex-shrink-0 ${a.pass ? "text-fq-pass" : "text-fq-fail"}`}
                        >
                          {a.pass ? "✓" : "✗"}
                        </span>
                        <span
                          className={
                            a.pass ? "text-fq-muted" : "text-fq-fail"
                          }
                        >
                          {a.label}
                        </span>
                        {i === 0 && (
                          <span className="ml-auto text-fq-text text-[11px]">
                            {currentReq.ms}ms
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                {phase === "result" && (
                  <div
                    className={`font-mono text-[12px] font-semibold pt-2 border-t border-fq-line ${currentReq.passed ? "text-fq-pass" : "text-fq-fail"}`}
                    style={{ animation: "ftv-slideIn 0.14s ease-out" }}
                  >
                    {assertions.filter((a) => a.pass).length} passed
                    {assertions.filter((a) => !a.pass).length > 0 && (
                      <span className="text-fq-fail">
                        , {assertions.filter((a) => !a.pass).length} failed
                      </span>
                    )}
                    <span className="text-fq-text font-normal ml-2 text-[11px]">
                      {currentReq.ms}ms
                    </span>
                  </div>
                )}
              </div>
            ) : liveLog.length > 0 ? (
              <div className="space-y-0.5">
                {liveLog.map((log, i) => (
                  <div
                    key={log.uid}
                    className="flex items-center gap-2 text-[12px] py-1 border-b border-fq-line last:border-0 font-mono"
                    style={{
                      opacity: i === 0 ? 1 : Math.max(0.25, 1 - i * 0.18),
                      ...(i === 0
                        ? { animation: "ftv-slideIn 0.22s ease-out" }
                        : {}),
                    }}
                  >
                    <span
                      className={`font-semibold flex-shrink-0 ${log.passed ? "text-fq-pass" : "text-fq-fail"}`}
                    >
                      {log.passed ? "✓" : "✗"}
                    </span>
                    <span
                      className={`text-[11px] font-semibold border px-1 py-0.5 rounded flex-shrink-0 ${METHOD_STYLES[log.method]?.badge}`}
                    >
                      {log.method}
                    </span>
                    <span className="text-fq-muted truncate flex-1">
                      {log.label}
                    </span>
                    <span
                      className={`font-semibold flex-shrink-0 ${log.passed ? "text-fq-pass" : "text-fq-fail"}`}
                    >
                      {log.status}
                    </span>
                    <span className="text-fq-text flex-shrink-0">
                      {log.ms}ms
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-fq-text pt-2 font-mono text-[13px]">
                <span className="inline-block w-[7px] h-[13px] bg-fq-selected animate-pulse rounded-sm" />
                <span>Awaiting first intercept...</span>
              </div>
            )}
          </div>

          <div className="flex-shrink-0 px-3.5 py-1.5 border-t border-fq-line flex items-center gap-2 bg-fq-raised">
            <CheckCircle size={9} className="text-fq-text" />
            <span className="text-[11px] text-fq-text font-mono">
              validated by flasqo
            </span>
            <span className="ml-auto font-mono text-[11px]">
              <span className="text-fq-pass">{passCount}↑</span>{" "}
              <span className="text-fq-fail">{failCount}↓</span>
            </span>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-4 gap-3">
        {[
          {
            label: "Avg Latency",
            value: "~118ms",
            icon: Clock,
            color: "text-fq-link",
            border: "border-fq-focus",
            bg: "bg-fq-info-bg",
          },
          {
            label: "Pass Rate",
            value:
              processed > 0
                ? `${Math.round((passCount / Math.max(processed, 1)) * 100)}%`
                : "—",
            icon: TrendingUp,
            color: "text-fq-pass",
            border: "border-fq-pass",
            bg: "bg-fq-pass-bg",
          },
          {
            label: "AI Assertions",
            value: `${processed * 4}`,
            icon: Brain,
            color: "text-fq-shield",
            border: "border-fq-focus",
            bg: "bg-fq-info-bg",
          },
          {
            label: "Intercepted",
            value: `${processed}`,
            icon: Activity,
            color: "text-fq-link",
            border: "border-fq-focus",
            bg: "bg-fq-info-bg",
          },
        ].map(({ label, value, icon: Icon, color, border, bg }) => (
          <div
            key={label}
            className={`flex items-center gap-3 rounded px-4 py-3 border ${border} ${bg}`}
          >
            <Icon size={15} className={color} />
            <div>
              <div
                className={`text-[13px] font-semibold tabular-nums font-mono ${color}`}
              >
                {value}
              </div>
              <div className="text-[12px] text-fq-muted uppercase tracking-wider">
                {label}
              </div>
            </div>
          </div>
        ))}
      </div>

      <style>{`
        @keyframes ftv-slideIn {
          from { opacity: 0; transform: translateY(4px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes ftv-packetFly {
          0%   { left: 3%;  opacity: 0; }
          10%  { opacity: 1; }
          88%  { opacity: 1; }
          100% { left: 97%; opacity: 0; }
        }
      `}</style>
    </section>
  );
};

export const MatrixCell = ({ v }) => {
  if (v === "check")
    return (
      <span className="text-fq-pass text-[13px] font-semibold leading-none">✓</span>
    );
  if (v === "dash")
    return <span className="text-fq-muted text-[13px] font-mono">—</span>;
  if (v === "partial")
    return (
      <span className="px-2 py-0.5 rounded text-[12px] font-mono font-semibold bg-fq-warn-bg text-fq-warn border border-fq-warn whitespace-nowrap">
        Partial
      </span>
    );
  if (v === "paid")
    return (
      <span className="px-2 py-0.5 rounded text-[12px] font-mono font-semibold bg-fq-selected text-fq-muted border border-fq-line-strong whitespace-nowrap">
        Paid
      </span>
    );
  if (v === "addon")
    return (
      <span className="px-2 py-0.5 rounded text-[12px] font-mono font-semibold bg-fq-selected text-fq-muted border border-fq-line-strong whitespace-nowrap">
        Add-on
      </span>
    );
  return null;
};

export const ComparisonMatrix = () => {
  const [activeTab, setActiveTab] = useState(0);
  const [fading, setFading] = useState(false);
  const pendingTab = useRef(null);

  const switchTab = (i) => {
    if (i === activeTab || fading) return;
    pendingTab.current = i;
    setFading(true);
    setTimeout(() => {
      setActiveTab(pendingTab.current);
      setFading(false);
    }, 160);
  };

  const { rows, label: groupLabel } = MATRIX_GROUPS[activeTab];

  return (
    <section
      id="compare"
      className="relative z-10 max-w-4xl mx-auto px-4 py-12"
    >
      <div className="text-center mb-7">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-fq-focus bg-fq-info-bg mb-4">
          <GitCompare size={12} className="text-fq-link" />
          <span className="text-xs text-fq-link font-semibold tracking-wide">
            How We Stack Up
          </span>
        </div>
        <h2 className="text-3xl md:text-4xl font-semibold mb-2 leading-tight">
          <span className="text-fq-text">
            Flasqo{" "}
          </span>
          <span className="text-fq-text">
            vs The Rest
          </span>
        </h2>
        <p className="text-fq-muted text-[13px]">
          13-module AI engine vs legacy API testing tools.
        </p>
        <div className="flex items-center justify-center gap-2 mt-3">
          {[
            {
              label: "Testing",
              count: 8,
              color: "var(--fq-link)",
              bg: "var(--fq-info-bg)",
              border: "var(--fq-focus)",
            },
            {
              label: "AI Features",
              count: 4,
              color: "var(--fq-shield)",
              bg: "var(--fq-info-bg)",
              border: "var(--fq-line-strong)",
            },
            {
              label: "Dev Experience",
              count: 5,
              color: "var(--fq-link)",
              bg: "var(--fq-info-bg)",
              border: "var(--fq-focus)",
            },
          ].map((c, i) => (
            <span
              key={c.label}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[13px] font-mono font-semibold"
              style={{
                color: c.color,
                background: c.bg,
                border: `1px solid ${c.border}`,
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                style={{ background: c.color }}
              />
              {c.label}
              <span className="opacity-60">{c.count}</span>
            </span>
          ))}
          <span className="text-[13px] text-fq-muted font-mono ml-1">
            ← click to switch
          </span>
        </div>
      </div>

      <div
        className="rounded border border-fq-line overflow-hidden"
        style={{ background: "var(--fq-app)" }}
      >
        <div
          className="grid border-b border-fq-line"
          style={{ gridTemplateColumns: "1fr 120px 108px 108px 108px" }}
        >
          {(() => {
            const TAB_COLORS = [
              {
                text: "var(--fq-link)",
                dimText: "var(--fq-link)",
                bg: "var(--fq-info-bg)",
                activeBg: "var(--fq-info-bg)",
                border: "var(--fq-focus)",
                dimBorder: "var(--fq-info-bg)",
                dot: "var(--fq-link)",
              },
              {
                text: "var(--fq-link)",
                dimText: "var(--fq-shield)",
                bg: "var(--fq-info-bg)",
                activeBg: "var(--fq-info-bg)",
                border: "var(--fq-line-strong)",
                dimBorder: "var(--fq-info-bg)",
                dot: "var(--fq-shield)",
              },
              {
                text: "var(--fq-link)",
                dimText: "var(--fq-link)",
                bg: "var(--fq-info-bg)",
                activeBg: "var(--fq-info-bg)",
                border: "var(--fq-focus)",
                dimBorder: "var(--fq-info-bg)",
                dot: "var(--fq-link)",
              },
            ];
            return (
              <div className="flex items-center gap-2 px-4 py-3">
                {MATRIX_GROUPS.map((g, i) => {
                  const c = TAB_COLORS[i];
                  const isActive = activeTab === i;
                  return (
                    <button
                      key={g.tab}
                      onClick={() => switchTab(i)}
                      className="relative flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] font-mono font-semibold uppercase tracking-wider transition-all duration-200 cursor-pointer"
                      style={{
                        color: isActive ? c.text : c.dimText,
                        background: isActive ? c.activeBg : c.bg,
                        border: `1px solid ${isActive ? c.border : c.dimBorder}`,
                        boxShadow: "none",
                        animation: isActive
                          ? "none"
                          : `matrixTabPulse 2.8s ease-in-out ${i * 0.9}s infinite`,
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                        style={{ background: isActive ? c.dot : `color-mix(in srgb, ${c.dot} 38%, transparent)` }}
                      />
                      {g.tab}
                      <span
                        className="text-[11px] px-1 py-px rounded font-mono leading-none"
                        style={{
                          background: isActive ? `color-mix(in srgb, ${c.dot} 15%, transparent)` : `color-mix(in srgb, ${c.dot} 7%, transparent)`,
                          color: isActive ? c.text : c.dimText,
                        }}
                      >
                        {g.rows.length}
                      </span>
                    </button>
                  );
                })}
                <span className="ml-1 text-[11px] text-fq-muted font-mono hidden sm:flex items-center gap-1">
                  <span
                    style={{
                      animation: "matrixArrowBounce 1.4s ease-in-out infinite",
                    }}
                  >
                    ↔
                  </span>{" "}
                  explore
                </span>
              </div>
            );
          })()}
          <style>{`
            @keyframes matrixTabPulse {
              0%, 100% { opacity: 0.65; }
              50%       { opacity: 1; box-shadow: 0 0 8px currentColor; }
            }
            @keyframes matrixArrowBounce {
              0%, 100% { transform: translateX(0); }
              50%       { transform: translateX(3px); }
            }
          `}</style>

          <div
            className="flex flex-col items-center justify-center py-3.5 gap-1.5"
            style={{
              background: "var(--fq-info-bg)",
              borderLeft: "1px solid var(--fq-focus)",
              borderRight: "1px solid var(--fq-focus)",
            }}
          >
            <Shield size={13} className="text-fq-link" />
            <span className="text-[12px] font-semibold text-fq-text font-mono tracking-widest">
              FLASQO
            </span>
          </div>
          {["POSTMAN", "KATALON", "INSOMNIA"].map((name) => (
            <div
              key={name}
              className="flex items-center justify-center py-3.5 border-l border-fq-line"
            >
              <span className="text-[12px] font-mono font-semibold text-fq-muted uppercase tracking-widest">
                {name}
              </span>
            </div>
          ))}
        </div>

        <div
          style={{ opacity: fading ? 0 : 1, transition: "opacity 0.16s ease" }}
        >
          {rows.map(({ label, vals }, ri) => (
            <div
              key={label}
              className="grid border-b border-fq-line last:border-0 group hover:bg-fq-raised transition-colors"
              style={{ gridTemplateColumns: "1fr 120px 108px 108px 108px" }}
            >
              <div className="px-5 py-3 flex items-center">
                <span className="text-[13px] text-fq-muted group-hover:text-fq-soft transition-colors">
                  {label}
                </span>
              </div>
              <div
                className="py-3 flex items-center justify-center"
                style={{
                  background: "var(--fq-info-bg)",
                  borderLeft: "1px solid var(--fq-focus)",
                  borderRight: "1px solid var(--fq-focus)",
                }}
              >
                <span className="text-fq-pass text-[13px] font-semibold leading-none">
                  ✓
                </span>
              </div>
              {vals.slice(1).map((v, ci) => (
                <div
                  key={ci}
                  className="py-3 flex items-center justify-center border-l border-fq-line"
                >
                  <MatrixCell v={v} />
                </div>
              ))}
            </div>
          ))}
        </div>

        <div
          className="px-5 py-2.5 border-t border-fq-line flex flex-wrap items-center gap-3 text-xs font-mono"
          style={{ background: "var(--fq-app)" }}
        >
          <span className="flex items-center gap-1 text-fq-muted">
            <span className="text-fq-pass font-semibold">✓</span> Full
          </span>
          <span className="flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-fq-warn-bg text-fq-warn border border-fq-warn">
              Partial
            </span>
            <span className="text-fq-muted">Limited</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-fq-selected text-fq-muted border border-fq-line-strong">
              Paid
            </span>
            <span className="text-fq-muted">Paid plan</span>
          </span>
          <span className="flex items-center gap-1 text-fq-muted">
            <span className="text-fq-muted">—</span> Not available
          </span>
          <span className="ml-auto text-fq-muted">Public docs · 2025</span>
        </div>
      </div>
    </section>
  );
};

export const ReviewCard = ({ r }) => (
  <div
    className="flex-shrink-0 w-[252px] rounded p-4 mx-2.5"
    style={{
      background: "var(--fq-app)",
      border: `1px solid ${r.kind === "pro" ? "var(--fq-line)" : r.border}`,
    }}
  >
    {r.kind === "pro" ? (
      <>
        <div className="flex gap-0.5 mb-2.5">
          {[...Array(r.stars)].map((_, i) => (
            <Star
              key={i}
              size={10}
              className="text-fq-warn fill-yellow-400"
            />
          ))}
        </div>
        <p className="text-fq-muted text-[13px] leading-relaxed mb-3 line-clamp-3">
          &ldquo;{r.text}&rdquo;
        </p>
        <div className="flex items-center gap-2 pt-2.5 border-t border-fq-line">
          <div
            className={`w-7 h-7 rounded-full bg-fq-action flex items-center justify-center text-fq-on-action text-[11px] font-semibold flex-shrink-0`}
          >
            {r.init}
          </div>
          <div>
            <div className="text-[13px] font-semibold text-fq-text leading-tight">
              {r.name}
            </div>
            <div className="text-[11px] text-fq-muted">{r.role}</div>
          </div>
        </div>
      </>
    ) : (
      <>
        <div
          className="text-[12px] font-semibold font-mono mb-2.5 tracking-wide"
          style={{ color: r.accent }}
        >
          {r.title}
        </div>
        <p className="text-fq-muted text-[13px] leading-relaxed line-clamp-4">
          &ldquo;{r.text}&rdquo;
        </p>
      </>
    )}
  </div>
);

export const ReviewsMarquee = () => {
  const row1 = [...REVIEW_CARDS, ...REVIEW_CARDS];

  return (
    <section id="testimonials" className="relative z-10 py-12">
      <div className="max-w-4xl mx-auto px-4 text-center mb-9">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-fq-warn bg-fq-warn-bg mb-4">
          <Star size={11} className="text-fq-warn fill-yellow-400" />
          <span className="text-xs text-fq-warn font-semibold tracking-wide">
            Loved by Users
          </span>
        </div>
        <h2 className="text-3xl md:text-4xl font-semibold mb-2 leading-tight">
          <span className="text-fq-text">What People </span>
          <span className="text-fq-text">
            Are Saying
          </span>
        </h2>
        <p className="text-fq-muted text-[13px]">
          Professionals and students building with Flasqo.
        </p>
      </div>

      <div
        style={{
          WebkitMaskImage:
            "linear-gradient(90deg,transparent 0%,black 8%,black 92%,transparent 100%)",
          maskImage:
            "linear-gradient(90deg,transparent 0%,black 8%,black 92%,transparent 100%)",
        }}
      >
        <div className="mrq-track overflow-hidden">
          <div
            className="mrq-inner flex"
            style={{
              animation: "mrq-left 34s linear infinite",
              width: "max-content",
            }}
          >
            {row1.map((r, i) => (
              <ReviewCard key={`r1-${i}`} r={r} />
            ))}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes mrq-left { from{transform:translateX(0)} to{transform:translateX(-50%)} }
        .mrq-track:hover .mrq-inner { animation-play-state: paused; }
      `}</style>
    </section>
  );
};

export const PipelineDiagram = () => (
  <section id="features" className="relative z-10 max-w-7xl mx-auto px-4 py-4">
    <div className="text-center mb-12">
      <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-fq-focus bg-fq-info-bg mb-4">
        <Cpu size={12} className="text-fq-link" />
        <span className="text-xs text-fq-link font-semibold tracking-wide">
          4-Stage Pipeline · 13 Test Modules
        </span>
      </div>
      <h2 className="text-4xl md:text-5xl font-semibold mb-3 leading-tight">
        <span className="text-fq-text">
          How Flasqo Works
        </span>
      </h2>
      <p className="text-fq-muted text-[13px] max-w-lg mx-auto">
        One URL in — every test module fires automatically, AI analyzes, results
        delivered.
      </p>
    </div>

    <div className="flex items-start gap-0">
      {PIPELINE_STAGES.map((stage, si) => (
        <React.Fragment key={stage.id}>
          <div
            className="flex-1 min-w-0 rounded overflow-hidden"
            style={{
              background: "var(--fq-app)",
              border: `1px solid color-mix(in srgb, ${stage.color} 15%, transparent)`,
            }}
          >
            <div
              className="flex items-center gap-2.5 px-4 py-3.5"
              style={{
                background: stage.dim,
                borderBottom: `1px solid color-mix(in srgb, ${stage.color} 13%, transparent)`,
              }}
            >
              <span
                className="text-[13px] font-semibold font-mono tracking-[0.25em] flex-shrink-0"
                style={{ color: stage.color }}
              >
                {stage.id}
              </span>
              <span className="text-[13px] font-semibold font-mono text-fq-text tracking-widest uppercase truncate">
                {stage.label}
              </span>
              <span
                className="ml-auto w-2 h-2 rounded-full flex-shrink-0"
                style={{
                  background: stage.color,
                  boxShadow: `0 0 6px ${stage.color}`,
                }}
              />
            </div>
            <div className="p-4">
              {stage.items && (
                <div className="space-y-3.5">
                  {stage.items.map((item, ii) => (
                    <div key={ii}>
                      <div className="flex items-center gap-2 mb-0.5">
                        <span
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ background: stage.color }}
                        />
                        <span className="text-[13px] font-mono font-semibold text-fq-soft leading-tight">
                          {item.text}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-fq-muted pl-[17px]">
                        {item.sub}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {stage.modules && (
                <div className="grid grid-cols-2 gap-1.5">
                  {stage.modules.map((mod, mi) => (
                    <div
                      key={mi}
                      className="rounded px-2 py-1.5 text-center"
                      style={{
                        background: `color-mix(in srgb, ${mod.c} 6%, transparent)`,
                        border: `1px solid color-mix(in srgb, ${mod.c} 16%, transparent)`,
                      }}
                    >
                      <span
                        className="text-[13px] font-mono font-semibold leading-tight"
                        style={{ color: mod.c }}
                      >
                        {mod.name}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          {si < PIPELINE_STAGES.length - 1 && (
            <div
              className="flex-shrink-0 relative"
              style={{ width: "64px", height: "56px", alignSelf: "flex-start" }}
            >
              <div
                className="absolute top-1/2 left-0 right-0 h-px -translate-y-1/2"
                style={{
                  background: "var(--fq-line-strong)",
                }}
              />
              <div
                className="absolute top-1/2 right-0 -translate-y-1/2"
                style={{
                  width: 0,
                  height: 0,
                  borderTop: "5px solid transparent",
                  borderBottom: "5px solid transparent",
                  borderLeft: `8px solid color-mix(in srgb, ${PIPELINE_STAGES[si + 1].color} 33%, transparent)`,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full"
                style={{
                  background: stage.color,
                  boxShadow: `0 0 6px ${stage.color}`,
                  animation: `pdot 2.2s linear ${si * 0.7}s infinite`,
                  willChange: "transform, opacity",
                }}
              />
            </div>
          )}
        </React.Fragment>
      ))}
    </div>

    <div className="mt-6 flex items-center justify-center gap-2 flex-wrap">
      {[
        "Your API URL",
        "Auto-Scan",
        "12 Tests Fire",
        "AI Analysis",
        "Report Ready",
      ].map((label, i) => (
        <React.Fragment key={i}>
          <span
            className="px-3.5 py-1.5 rounded-md text-xs font-mono font-semibold"
            style={{
              background: "var(--fq-app)",
              border: "1px solid var(--fq-line)",
              color: ["var(--fq-link)", "var(--fq-shield)", "var(--fq-shield)", "var(--fq-link)", "var(--fq-pass)"][i],
            }}
          >
            {label}
          </span>
          {i < 4 && <span className="text-fq-text text-xs font-mono">→</span>}
        </React.Fragment>
      ))}
    </div>

    <style>{`
      @keyframes pdot {
        0%   { transform: translateY(-50%) translateX(0px);   opacity: 0; }
        8%   { opacity: 1; }
        90%  { opacity: 1; }
        100% { transform: translateY(-50%) translateX(54px);  opacity: 0; }
      }
    `}</style>
  </section>
);

export const FaqSection = () => (
  <section id="faq" className="relative z-10 max-w-5xl mx-auto px-4 py-4">
    <div className="text-center mb-5">
      <h2 className="text-3xl md:text-4xl font-semibold mb-1 leading-tight">
        <span className="text-fq-text">
          Frequently Asked{" "}
        </span>
        <span className="text-fq-text">
          Questions
        </span>
      </h2>
      <p className="text-fq-muted text-[13px]">
        Everything developers ask before their first test run
      </p>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
      {FAQ_ITEMS.map((item) => (
        <details
          key={item.q}
          className="group rounded border border-fq-line bg-fq-panel px-4 py-3 open:border-fq-focus transition-colors"
        >
          <summary className="cursor-pointer list-none flex items-center justify-between gap-3 text-fq-soft font-semibold text-[13px]">
            {item.q}
            <span className="flex-shrink-0 text-fq-link group-open:rotate-45 transition-transform text-[13px] leading-none">
              +
            </span>
          </summary>
          <p className="mt-3 text-[13px] text-fq-muted leading-relaxed">
            {item.a}
            {item.link && (
              <>
                {" "}
                <a
                  href={item.link.href}
                  className="text-fq-link hover:text-fq-link transition-colors"
                >
                  {item.link.label}
                </a>
              </>
            )}
          </p>
        </details>
      ))}
    </div>
  </section>
);
