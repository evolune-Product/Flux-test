import React from "react";

/**
 * ShieldReportView
 * ────────────────────────────────────────────────────────────────────────────
 * Renders a Flasqo Shield consolidated report document (built by the backend,
 * see backend/shield_report.py). Pure presentation: the same component is used
 * on the owner's report page and on the public share link, so both readers see
 * exactly the same report.
 *
 * Sections, in reading order for someone who was not at the keyboard:
 * summary → executive summary → pain points → OWASP coverage → remediation
 * roadmap → detailed findings → scope, methodology, limitations.
 *
 * @param {object} props
 * @param {object} props.report  The report document.
 */

const SEVERITY = {
  critical: { label: "Critical", color: "#f87171", bg: "rgba(248,113,113,0.12)", border: "rgba(248,113,113,0.35)" },
  high:     { label: "High",     color: "#fb923c", bg: "rgba(251,146,60,0.12)",  border: "rgba(251,146,60,0.35)" },
  medium:   { label: "Medium",   color: "#fbbf24", bg: "rgba(251,191,36,0.12)",  border: "rgba(251,191,36,0.3)" },
  low:      { label: "Low",      color: "#60a5fa", bg: "rgba(96,165,250,0.12)",  border: "rgba(96,165,250,0.3)" },
  info:     { label: "Info",     color: "#94a3b8", bg: "rgba(148,163,184,0.1)",  border: "rgba(148,163,184,0.25)" },
};
const SEVERITY_ORDER = ["critical", "high", "medium", "low", "info"];
const CLEAR = "#34d399";

const CARD = "rounded-2xl border border-white/10 bg-slate-900/60";

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function SeverityPill({ severity }) {
  const s = SEVERITY[severity] || SEVERITY.info;
  return (
    <span
      className="inline-flex flex-shrink-0 items-center rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
      style={{ color: s.color, background: s.bg, border: `1px solid ${s.border}` }}
    >
      {s.label}
    </span>
  );
}

function Section({ id, title, note, children }) {
  return (
    <section id={id} className="mt-10 scroll-mt-20">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      {note && <p className="mt-1 text-sm text-slate-400">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Tile({ label, children, sub }) {
  return (
    <div className={`${CARD} px-5 py-4`}>
      <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
      <div className="mt-1.5 text-2xl font-semibold text-white">{children}</div>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

const TH = "px-4 py-2.5 text-left font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500";
const TD = "px-4 py-3 align-top text-sm text-slate-300";

export default function ShieldReportView({ report }) {
  const { risk, totals } = report;
  const riskColor = risk.worst ? SEVERITY[risk.worst].color : CLEAR;
  const untested = 10 - totals.categories_tested;
  const environments = (report.environments || []).join(", ");

  return (
    <article>
      {/* Title */}
      <header>
        <p className="font-mono text-xs uppercase tracking-wider text-blue-400">
          Flasqo Shield · API security assessment
        </p>
        <h1 className="mt-2 break-words text-2xl font-semibold text-white sm:text-3xl">
          {report.title}
        </h1>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-400">
          <span>Target <span className="font-mono text-slate-200">{report.host}</span></span>
          <span>Generated {formatDate(report.generated_at)}</span>
          {environments && <span>Environment: {environments}</span>}
          <span className="font-mono text-slate-500">{report.report_id}</span>
        </p>
      </header>

      {/* Summary */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Risk level" sub={risk.worst ? "Highest severity found" : "In the tested scope"}>
          <span style={{ color: riskColor }}>{risk.level}</span>
        </Tile>
        <Tile label="Security score" sub={`Grade ${risk.grade}`}>
          {risk.score}<span className="text-base font-normal text-slate-500"> / 100</span>
        </Tile>
        <Tile label="Categories tested" sub="OWASP API Security Top 10">
          {totals.categories_tested}<span className="text-base font-normal text-slate-500"> of 10</span>
        </Tile>
        <Tile label="Checks passed" sub={`${totals.actionable} issue${totals.actionable === 1 ? "" : "s"} found`}>
          {totals.checks_passed}<span className="text-base font-normal text-slate-500"> of {totals.checks_total}</span>
        </Tile>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {SEVERITY_ORDER.map((sev) => (
          <span
            key={sev}
            className="rounded-md px-2.5 py-1 text-xs font-medium"
            style={{
              color: totals[sev] ? SEVERITY[sev].color : "#64748b",
              background: totals[sev] ? SEVERITY[sev].bg : "transparent",
              border: `1px solid ${totals[sev] ? SEVERITY[sev].border : "rgba(255,255,255,0.08)"}`,
            }}
          >
            {totals[sev]} {SEVERITY[sev].label}
          </span>
        ))}
      </div>

      {/* Executive summary */}
      <Section id="summary" title="Executive summary">
        <div className={`${CARD} px-5 py-4 text-sm leading-relaxed text-slate-300`}>
          {totals.actionable > 0 ? (
            <p>
              Testing of <span className="font-mono text-slate-100">{report.host}</span> covered{" "}
              {totals.categories_tested} of the 10 OWASP API Security Top 10 categories and found{" "}
              <span className="font-semibold text-white">{totals.actionable} issue{totals.actionable === 1 ? "" : "s"}</span>{" "}
              across {totals.categories_failed} of them. The highest severity is{" "}
              <span style={{ color: riskColor }} className="font-semibold">{risk.worst}</span>.
            </p>
          ) : (
            <p>
              Testing of <span className="font-mono text-slate-100">{report.host}</span> covered{" "}
              {totals.categories_tested} of the 10 OWASP API Security Top 10 categories and found no
              issues in the tested scope.
            </p>
          )}
          {untested > 0 && (
            <p className="mt-2 text-slate-400">
              {untested} categor{untested === 1 ? "y was" : "ies were"} not tested. The risk level and
              score describe the tested categories only; a category that was not tested is not a pass.
            </p>
          )}
        </div>
      </Section>

      {/* Pain points */}
      {report.pain_points.length > 0 && (
        <Section
          id="pain-points"
          title="Key security pain points"
          note="What the findings mean for the business, most serious first."
        >
          <div className="grid gap-3 md:grid-cols-2">
            {report.pain_points.map((p) => (
              <div key={p.owasp_id} className={`${CARD} px-5 py-4`}>
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityPill severity={p.worst} />
                  <span className="font-mono text-xs text-slate-500">{p.owasp_id}</span>
                  <span className="ml-auto text-xs text-slate-500">
                    {p.count} finding{p.count === 1 ? "" : "s"}
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-white">{p.name}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{p.impact}</p>
                {p.endpoints.length > 0 && (
                  <ul className="mt-3 space-y-1">
                    {p.endpoints.map((e) => (
                      <li key={e} className="break-all font-mono text-xs text-slate-300">{e}</li>
                    ))}
                    {p.more_endpoints > 0 && (
                      <li className="text-xs text-slate-500">+{p.more_endpoints} more</li>
                    )}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Coverage */}
      <Section id="coverage" title="OWASP API Security Top 10 coverage">
        <div className={`${CARD} overflow-x-auto`}>
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr className="border-b border-white/10">
                <th className={TH}>ID</th>
                <th className={TH}>Category</th>
                <th className={TH}>Result</th>
                <th className={TH}>Findings</th>
                <th className={TH}>Highest</th>
                <th className={TH}>Checks passed</th>
              </tr>
            </thead>
            <tbody>
              {report.coverage.map((c) => (
                <tr key={c.id} className="border-b border-white/5 last:border-0">
                  <td className={`${TD} font-mono font-semibold text-slate-200`}>{c.id}</td>
                  <td className={TD}>
                    <span className={c.tested ? "text-slate-100" : "text-slate-400"}>{c.name}</span>
                    <span className="ml-2 font-mono text-xs text-slate-600">{c.cwe}</span>
                  </td>
                  <td className={TD}>
                    {c.status === "pass" && <span className="font-medium" style={{ color: CLEAR }}>Pass</span>}
                    {c.status === "fail" && <span className="font-medium text-red-400">Issues found</span>}
                    {c.status === "not_tested" && <span className="text-slate-500">Not tested</span>}
                  </td>
                  <td className={TD}>{c.tested ? c.findings : "–"}</td>
                  <td className={TD}>{c.worst ? <SeverityPill severity={c.worst} /> : "–"}</td>
                  <td className={`${TD} font-mono`}>
                    {c.tested ? `${c.checks_passed} / ${c.checks_total}` : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* Roadmap */}
      {report.roadmap.length > 0 && (
        <Section id="roadmap" title="Remediation roadmap" note="What to fix, in the order to fix it.">
          <div className="space-y-3">
            {report.roadmap.map((bucket) => (
              <div key={bucket.priority} className={`${CARD} px-5 py-4`}>
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <h3 className="text-sm font-semibold text-white">{bucket.priority}</h3>
                  <p className="text-xs text-slate-500">{bucket.when}</p>
                </div>
                <ol className="mt-3 space-y-2.5">
                  {bucket.items.map((item, i) => (
                    <li key={i} className="flex gap-3 text-sm">
                      <span className="w-12 flex-shrink-0 font-mono text-xs leading-6 text-slate-500">
                        {item.owasp_id}
                      </span>
                      <span className="min-w-0 flex-1 leading-relaxed text-slate-300">{item.action}</span>
                      <span className="hidden w-32 flex-shrink-0 text-right font-mono text-xs leading-6 text-slate-500 sm:block">
                        {item.refs.length > 3
                          ? `${item.refs.slice(0, 3).join(", ")} +${item.refs.length - 3}`
                          : item.refs.join(", ")}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Findings */}
      <Section
        id="findings"
        title="Detailed findings"
        note={
          report.findings.length
            ? "Each finding is backed by the request that proves it."
            : undefined
        }
      >
        {report.findings.length === 0 ? (
          <div className={`${CARD} px-5 py-4 text-sm text-slate-400`}>
            No findings were recorded in the tested scope.
          </div>
        ) : (
          <div className="space-y-3">
            {report.findings.map((f) => (
              <div key={f.ref} id={f.ref} className={`${CARD} scroll-mt-20 px-5 py-4`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-500">{f.ref}</span>
                  <SeverityPill severity={f.severity} />
                  <span className="text-xs text-slate-500">
                    {f.owasp_id} {f.owasp} · {f.cwe}
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-white">{f.title}</h3>
                {f.endpoint && (
                  <p className="mt-1 break-all font-mono text-xs text-slate-400">{f.endpoint}</p>
                )}
                <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm md:grid-cols-[9rem_1fr]">
                  {f.description && (
                    <>
                      <dt className="font-medium text-slate-400">What was found</dt>
                      <dd className="leading-relaxed text-slate-300">{f.description}</dd>
                    </>
                  )}
                  <dt className="font-medium text-slate-400">Business impact</dt>
                  <dd className="leading-relaxed text-slate-300">{f.impact}</dd>
                  {f.remediation && (
                    <>
                      <dt className="font-medium text-slate-400">How to fix</dt>
                      <dd className="leading-relaxed text-slate-300">{f.remediation}</dd>
                    </>
                  )}
                  {f.proof?.length > 0 && (
                    <>
                      <dt className="font-medium text-slate-400">Proof</dt>
                      <dd className="rounded-lg border border-white/5 bg-slate-950/60 px-3 py-2 font-mono text-xs leading-relaxed">
                        {f.proof.map((p) => (
                          <div key={p.label} className="break-all">
                            <span className="text-slate-500">{p.label}: </span>
                            <span className="text-slate-200">{p.value}</span>
                          </div>
                        ))}
                      </dd>
                    </>
                  )}
                </dl>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* Scope */}
      <Section id="scope" title="Scope of testing">
        <div className={`${CARD} overflow-x-auto`}>
          <table className="w-full min-w-[560px] border-collapse">
            <thead>
              <tr className="border-b border-white/10">
                <th className={TH}>Scan</th>
                <th className={TH}>OWASP</th>
                <th className={TH}>Environment</th>
                <th className={TH}>Run at</th>
                <th className={TH}>Checks passed</th>
                <th className={TH}>Findings</th>
              </tr>
            </thead>
            <tbody>
              {report.scans.map((s, i) => (
                <tr key={i} className="border-b border-white/5 last:border-0">
                  <td className={`${TD} text-slate-100`}>{s.label}</td>
                  <td className={`${TD} font-mono`}>{s.owasp_id}</td>
                  <td className={TD}>{s.environment || "–"}</td>
                  <td className={TD}>{formatDate(s.ran_at)}</td>
                  <td className={`${TD} font-mono`}>{s.checks_passed} / {s.checks_total}</td>
                  <td className={TD}>{s.findings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="methodology" title="Methodology">
        <ul className={`${CARD} space-y-2.5 px-5 py-4 text-sm leading-relaxed text-slate-400`}>
          {report.methodology.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      </Section>

      <Section id="limitations" title="Limitations">
        <ul className={`${CARD} space-y-2.5 px-5 py-4 text-sm leading-relaxed text-slate-400`}>
          {report.limitations.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      </Section>
    </article>
  );
}
