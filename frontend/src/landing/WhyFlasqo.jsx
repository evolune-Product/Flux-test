import React from "react";
import { DIFFERENTIATORS } from "./content";

// Each card shows a small, static fragment of the product instead of an icon.
// The fragments are illustrative, so they are hidden from assistive tech; the
// title and description carry the meaning.

const Panel = ({ label, meta, children }) => (
  <div
    aria-hidden="true"
    className="w-full rounded-xl border border-white/[0.06] bg-black/30 font-mono text-[12px] leading-relaxed overflow-hidden"
  >
    {label && (
      <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-white/[0.06] text-[11px] text-slate-500">
        <span className="truncate">{label}</span>
        {meta && <span className="flex-shrink-0">{meta}</span>}
      </div>
    )}
    <div className="px-3.5 py-3">{children}</div>
  </div>
);

const DiscoveryPreview = () => (
  <Panel>
    <div className="flex items-center gap-2 mb-3">
      <div className="flex-1 min-w-0 truncate rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-slate-300">
        https://api.yourapp.com
      </div>
      <div className="flex-shrink-0 rounded-md bg-blue-500 px-3 py-1.5 font-sans text-[12px] font-semibold text-white">
        Scan
      </div>
    </div>
    <ul className="space-y-1">
      {[
        ["GET", "/users"],
        ["POST", "/users"],
        ["GET", "/users/{id}"],
        ["DELETE", "/users/{id}"],
        ["POST", "/auth/login"],
      ].map(([method, path]) => (
        <li key={method + path} className="flex gap-3">
          <span className="w-12 flex-shrink-0 text-slate-500">{method}</span>
          <span className="text-slate-300 truncate">{path}</span>
        </li>
      ))}
    </ul>
    <div className="mt-3 pt-2.5 border-t border-white/[0.06] text-[11px] text-blue-300">
      12 endpoints found · Bearer auth detected · 48 tests generated
    </div>
  </Panel>
);

const VERDICT = {
  confirmed: "text-red-400",
  flagged: "text-amber-400",
  passed: "text-emerald-400",
};

const ShieldPreview = () => (
  <Panel label="shield scan · staging.yourapp.com" meta="2 identities">
    <ul className="space-y-1.5">
      {[
        ["API1", "User B read user A's order", "confirmed"],
        ["API6", "Double-spend on /wallet/transfer", "confirmed"],
        ["API8", "CORS allows any origin", "flagged"],
        ["API2", "Forged JWT (alg:none) rejected", "passed"],
        ["API7", "No outbound callback received", "passed"],
      ].map(([code, text, verdict]) => (
        <li key={code} className="flex items-baseline gap-3">
          <span className="w-10 flex-shrink-0 text-slate-500">{code}</span>
          <span className="flex-1 min-w-0 truncate text-slate-300">{text}</span>
          <span className={`flex-shrink-0 ${VERDICT[verdict]}`}>{verdict}</span>
        </li>
      ))}
    </ul>
    <div className="mt-3 pt-2.5 border-t border-white/[0.06] text-[11px] text-blue-300">
      2 confirmed with proof · 1 flagged · 7 passed
    </div>
  </Panel>
);

const AiPreview = () => (
  <Panel label="POST /users" meta="generated">
    <ul className="space-y-1 text-slate-300">
      <li className="truncate">valid body → 201</li>
      <li className="truncate">missing email → 422</li>
      <li className="truncate">duplicate email → 409</li>
      <li className="truncate">no token → 401</li>
    </ul>
  </Panel>
);

const LivePreview = () => (
  <Panel label="run in progress" meta="14 / 48">
    <ul className="space-y-1">
      {[
        ["GET /orders", "200", "84ms", true],
        ["POST /orders", "201", "132ms", true],
        ["GET /orders/991", "500", "61ms", false],
      ].map(([req, status, ms, ok]) => (
        <li key={req} className="flex gap-2">
          <span className="flex-1 min-w-0 truncate text-slate-300">{req}</span>
          <span className={ok ? "text-emerald-400" : "text-red-400"}>
            {status}
          </span>
          <span className="w-12 text-right text-slate-500">{ms}</span>
        </li>
      ))}
      <li className="flex items-center gap-2 text-slate-500">
        <span className="truncate">DELETE /orders/991</span>
        <span className="inline-block w-1.5 h-3 bg-blue-400 animate-pulse" />
      </li>
    </ul>
  </Panel>
);

const TeamsPreview = () => (
  <Panel label="Payments API suite" meta="shared">
    <ul className="space-y-1.5">
      {[
        ["AK", "Owner"],
        ["RS", "Member"],
        ["MT", "Member"],
      ].map(([initials, role]) => (
        <li key={initials} className="flex items-center gap-2.5">
          <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-white/10 text-[9px] font-semibold text-slate-200">
            {initials}
          </span>
          <span className="flex-1 text-slate-300">{role}</span>
        </li>
      ))}
      <li className="text-blue-300">+ Invite member</li>
    </ul>
  </Panel>
);

const ReportsPreview = () => (
  <Panel label="test-report.pdf" meta="48 tests">
    <div className="flex h-2 overflow-hidden rounded-full bg-white/5">
      <div className="bg-emerald-400" style={{ width: "90%" }} />
      <div className="bg-red-400" style={{ width: "10%" }} />
    </div>
    <div className="mt-2 flex justify-between text-[11px]">
      <span className="text-emerald-400">43 passed</span>
      <span className="text-red-400">5 failed</span>
    </div>
    <div className="mt-3 flex items-end gap-1 h-8">
      {[35, 50, 30, 70, 45, 100, 40, 55, 30, 60, 38, 48].map((h, i) => (
        <div
          key={i}
          className="flex-1 rounded-sm bg-blue-400/50"
          style={{ height: `${h}%` }}
        />
      ))}
    </div>
    <div className="mt-1.5 text-[11px] text-slate-500">
      response time per endpoint
    </div>
  </Panel>
);

const PREVIEWS = {
  discovery: DiscoveryPreview,
  shield: ShieldPreview,
  ai: AiPreview,
  live: LivePreview,
  teams: TeamsPreview,
  reports: ReportsPreview,
};

export const WhyFlasqo = () => (
  <section id="why-us" className="relative z-10 max-w-6xl mx-auto px-6 py-10">
    <div className="text-center mb-8">
      <h2 className="text-4xl md:text-5xl font-bold mb-3">
        <span className="text-white">Why Choose </span>
        <span className="bg-gradient-to-r from-green-400 via-cyan-400 to-blue-400 bg-clip-text text-transparent">
          Flasqo?
        </span>
      </h2>
      <p className="text-gray-400 max-w-xl mx-auto text-sm">
        What you get that other API testing tools leave to you
      </p>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
      {DIFFERENTIATORS.map((item) => {
        const Preview = PREVIEWS[item.id];
        const large = item.size === "large";
        return (
          <article
            key={item.id}
            className={`flex flex-col rounded-2xl border border-white/10 bg-slate-900/60 transition-colors duration-200 hover:border-blue-400/40 ${
              large ? "sm:col-span-2 lg:col-span-6 p-6" : "lg:col-span-3 p-5"
            }`}
          >
            {/* Fixed minimum height keeps the titles on one baseline per row */}
            <div
              className={`flex ${large ? "lg:min-h-[228px]" : "lg:min-h-[176px]"}`}
            >
              {Preview && <Preview />}
            </div>
            <h3
              className={`mt-5 font-semibold text-white ${
                large ? "text-xl" : "text-base"
              }`}
            >
              {item.title}
            </h3>
            <p
              className={`mt-1.5 leading-relaxed text-gray-400 ${
                large ? "text-sm" : "text-[13px]"
              }`}
            >
              {item.description}
            </p>
          </article>
        );
      })}
    </div>
  </section>
);

export default WhyFlasqo;
