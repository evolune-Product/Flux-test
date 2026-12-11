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
  critical: { label: "Critical", text: "text-fq-fail", cls: "border-fq-fail-line bg-fq-fail-bg text-fq-fail" },
  high:     { label: "High",     text: "text-fq-fail", cls: "border-fq-fail-line bg-fq-fail-bg text-fq-fail" },
  medium:   { label: "Medium",   text: "text-fq-warn", cls: "border-fq-warn bg-fq-warn-bg text-fq-warn" },
  low:      { label: "Low",      text: "text-fq-info", cls: "border-fq-line-strong bg-fq-info-bg text-fq-info" },
  info:     { label: "Info",     text: "text-fq-muted", cls: "border-fq-line-strong bg-fq-raised text-fq-muted" },
};
const SEVERITY_ORDER = ["critical", "high", "medium", "low", "info"];

const CARD = "rounded-md border border-fq-line bg-fq-panel";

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
      className={`inline-flex flex-shrink-0 items-center rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide border ${s.cls}`}
    >
      {s.label}
    </span>
  );
}

function Section({ id, title, note, children }) {
  return (
    <section id={id} className="mt-10 scroll-mt-20">
      <h2 className="text-[13px] font-semibold text-fq-text">{title}</h2>
      {note && <p className="mt-1 text-[13px] text-fq-muted">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Tile({ label, children, sub }) {
  return (
    <div className={`${CARD} px-5 py-4`}>
      <p className="font-fq-mono text-[11px] uppercase tracking-wider text-fq-muted">{label}</p>
      <div className="mt-1.5 text-[13px] font-semibold text-fq-text">{children}</div>
      {sub && <p className="mt-0.5 text-xs text-fq-muted">{sub}</p>}
    </div>
  );
}

const TH = "px-4 py-2.5 text-left font-fq-mono text-[11px] font-medium uppercase tracking-wider text-fq-muted";
const TD = "px-4 py-3 align-top text-[13px] text-fq-soft";

export default function ShieldReportView({ report }) {
  const { risk, totals } = report;
  const riskColor = risk.worst ? SEVERITY[risk.worst].text : "text-fq-pass";
  const untested = 10 - totals.categories_tested;
  const environments = (report.environments || []).join(", ");

  return (
    <article>
      {/* Title */}
      <header>
        <p className="font-fq-mono text-xs uppercase tracking-wider text-fq-link">
          Flasqo Shield · API security assessment
        </p>
        <h1 className="mt-2 break-words text-[13px] font-semibold text-fq-text sm:text-base">
          {report.title}
        </h1>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-fq-muted">
          <span>Target <span className="font-fq-mono text-fq-soft">{report.host}</span></span>
          <span>Generated {formatDate(report.generated_at)}</span>
          {environments && <span>Environment: {environments}</span>}
          <span className="font-fq-mono text-fq-muted">{report.report_id}</span>
        </p>
      </header>

      {/* Summary */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Risk level" sub={risk.worst ? "Highest severity found" : "In the tested scope"}>
          <span className={riskColor}>{risk.level}</span>
        </Tile>
        <Tile label="Security score" sub={`Grade ${risk.grade}`}>
          {risk.score}<span className="text-[13px] font-normal text-fq-muted"> / 100</span>
        </Tile>
        <Tile label="Categories tested" sub="OWASP API Security Top 10">
          {totals.categories_tested}<span className="text-[13px] font-normal text-fq-muted"> of 10</span>
        </Tile>
        <Tile label="Checks passed" sub={`${totals.actionable} issue${totals.actionable === 1 ? "" : "s"} found`}>
          {totals.checks_passed}<span className="text-[13px] font-normal text-fq-muted"> of {totals.checks_total}</span>
        </Tile>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {SEVERITY_ORDER.map((sev) => (
          <span
            key={sev}
            className={`rounded-md px-2.5 py-1 text-xs font-medium border ${totals[sev] ? SEVERITY[sev].cls : "border-fq-line text-fq-muted"}`}
          >
            {totals[sev]} {SEVERITY[sev].label}
          </span>
        ))}
      </div>

      {/* Executive summary */}
      <Section id="summary" title="Executive summary">
        <div className={`${CARD} px-5 py-4 text-[13px] leading-relaxed text-fq-soft`}>
          {totals.actionable > 0 ? (
            <p>
              Testing of <span className="font-fq-mono text-fq-text">{report.host}</span> covered{" "}
              {totals.categories_tested} of the 10 OWASP API Security Top 10 categories and found{" "}
              <span className="font-semibold text-fq-text">{totals.actionable} issue{totals.actionable === 1 ? "" : "s"}</span>{" "}
              across {totals.categories_failed} of them. The highest severity is{" "}
              <span className={`font-semibold ${riskColor}`}>{risk.worst}</span>.
            </p>
          ) : (
            <p>
              Testing of <span className="font-fq-mono text-fq-text">{report.host}</span> covered{" "}
              {totals.categories_tested} of the 10 OWASP API Security Top 10 categories and found no
              issues in the tested scope.
            </p>
          )}
          {untested > 0 && (
            <p className="mt-2 text-fq-muted">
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
                  <span className="font-fq-mono text-xs text-fq-muted">{p.owasp_id}</span>
                  <span className="ml-auto text-xs text-fq-muted">
                    {p.count} finding{p.count === 1 ? "" : "s"}
                  </span>
                </div>
                <h3 className="mt-2 text-[13px] font-semibold text-fq-text">{p.name}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-fq-muted">{p.impact}</p>
                {p.endpoints.length > 0 && (
                  <ul className="mt-3 space-y-1">
                    {p.endpoints.map((e) => (
                      <li key={e} className="break-all font-fq-mono text-xs text-fq-soft">{e}</li>
                    ))}
                    {p.more_endpoints > 0 && (
                      <li className="text-xs text-fq-muted">+{p.more_endpoints} more</li>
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
              <tr className="border-b border-fq-line">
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
                <tr key={c.id} className="border-b border-fq-line last:border-0">
                  <td className={`${TD} font-fq-mono font-semibold text-fq-soft`}>{c.id}</td>
                  <td className={TD}>
                    <span className={c.tested ? "text-fq-text" : "text-fq-muted"}>{c.name}</span>
                    <span className="ml-2 font-fq-mono text-xs text-fq-muted">{c.cwe}</span>
                  </td>
                  <td className={TD}>
                    {c.status === "pass" && <span className="font-medium text-fq-pass">Pass</span>}
                    {c.status === "fail" && <span className="font-medium text-fq-fail">Issues found</span>}
                    {c.status === "not_tested" && <span className="text-fq-muted">Not tested</span>}
                  </td>
                  <td className={TD}>{c.tested ? c.findings : "–"}</td>
                  <td className={TD}>{c.worst ? <SeverityPill severity={c.worst} /> : "–"}</td>
                  <td className={`${TD} font-fq-mono`}>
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
                  <h3 className="text-[13px] font-semibold text-fq-text">{bucket.priority}</h3>
                  <p className="text-xs text-fq-muted">{bucket.when}</p>
                </div>
                <ol className="mt-3 space-y-2.5">
                  {bucket.items.map((item, i) => (
                    <li key={i} className="flex gap-3 text-[13px]">
                      <span className="w-12 flex-shrink-0 font-fq-mono text-xs leading-6 text-fq-muted">
                        {item.owasp_id}
                      </span>
                      <span className="min-w-0 flex-1 leading-relaxed text-fq-soft">{item.action}</span>
                      <span className="hidden w-32 flex-shrink-0 text-right font-fq-mono text-xs leading-6 text-fq-muted sm:block">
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
          <div className={`${CARD} px-5 py-4 text-[13px] text-fq-muted`}>
            No findings were recorded in the tested scope.
          </div>
        ) : (
          <div className="space-y-3">
            {report.findings.map((f) => (
              <div key={f.ref} id={f.ref} className={`${CARD} scroll-mt-20 px-5 py-4`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-fq-mono text-xs text-fq-muted">{f.ref}</span>
                  <SeverityPill severity={f.severity} />
                  <span className="text-xs text-fq-muted">
                    {f.owasp_id} {f.owasp} · {f.cwe}
                  </span>
                </div>
                <h3 className="mt-2 text-[13px] font-semibold text-fq-text">{f.title}</h3>
                {f.endpoint && (
                  <p className="mt-1 break-all font-fq-mono text-xs text-fq-muted">{f.endpoint}</p>
                )}
                <dl className="mt-3 grid gap-x-6 gap-y-3 text-[13px] md:grid-cols-[9rem_1fr]">
                  {f.description && (
                    <>
                      <dt className="font-medium text-fq-muted">What was found</dt>
                      <dd className="leading-relaxed text-fq-soft">{f.description}</dd>
                    </>
                  )}
                  <dt className="font-medium text-fq-muted">Business impact</dt>
                  <dd className="leading-relaxed text-fq-soft">{f.impact}</dd>
                  {f.remediation && (
                    <>
                      <dt className="font-medium text-fq-muted">How to fix</dt>
                      <dd className="leading-relaxed text-fq-soft">{f.remediation}</dd>
                    </>
                  )}
                  {f.proof?.length > 0 && (
                    <>
                      <dt className="font-medium text-fq-muted">Proof</dt>
                      <dd className="rounded border border-fq-line bg-fq-app px-3 py-2 font-fq-mono text-xs leading-relaxed">
                        {f.proof.map((p) => (
                          <div key={p.label} className="break-all">
                            <span className="text-fq-muted">{p.label}: </span>
                            <span className="text-fq-soft">{p.value}</span>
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
              <tr className="border-b border-fq-line">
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
                <tr key={i} className="border-b border-fq-line last:border-0">
                  <td className={`${TD} text-fq-text`}>{s.label}</td>
                  <td className={`${TD} font-fq-mono`}>{s.owasp_id}</td>
                  <td className={TD}>{s.environment || "–"}</td>
                  <td className={TD}>{formatDate(s.ran_at)}</td>
                  <td className={`${TD} font-fq-mono`}>{s.checks_passed} / {s.checks_total}</td>
                  <td className={TD}>{s.findings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="methodology" title="Methodology">
        <ul className={`${CARD} space-y-2.5 px-5 py-4 text-[13px] leading-relaxed text-fq-muted`}>
          {report.methodology.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      </Section>

      <Section id="limitations" title="Limitations">
        <ul className={`${CARD} space-y-2.5 px-5 py-4 text-[13px] leading-relaxed text-fq-muted`}>
          {report.limitations.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      </Section>
    </article>
  );
}
