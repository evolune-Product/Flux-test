import React from "react";
import { Link, useNavigate } from "react-router-dom";
import DocsButton from "./components/DocsButton.jsx";
import LaunchButton from "./components/LaunchButton.jsx";
import ProductHuntBadge from "./components/ProductHuntBadge.jsx";
import NewToolAnnouncement from "./components/NewToolAnnouncement.jsx";
import { LogOut } from "lucide-react";
import useHubScrollRestore from "./hooks/useHubScrollRestore.js";

// Two illustrative lines of each module's output, shown at the top of its card
// in place of an icon: [what it runs, what you get back].
const MODULE_SAMPLES = {
  fullsend: ["scan https://yourapp.com", "5 suites · report ready"],
  functional: ["POST /users · missing email", "→ 422 as expected"],
  smoke: ["GET /health → 200 · 5ms", "12 / 12 critical checks pass"],
  performance: ["500 users · 60s", "p95 212ms · 0.4% errors"],
  chaos: ["inject: 20% timeouts", "resilience score 84%"],
  fuzz: ["payload: ' OR 1=1 --", "→ 400 handled · 0 crashes"],
  regression: ["baseline vs current", "2 fields changed · 1 removed"],
  contract: ["consumer: billing-ui", "provider meets 14 / 14 terms"],
  graphql: ["query { user { orders } }", "N+1 detected · depth 6"],
  "auto-discovery": ["scan api.yourapp.com", "24 endpoints · score 82"],
  "vibe-testing": ["source: screenshot.png", "9 test ideas generated"],
  integration: ["auth → orders → billing", "3 / 3 steps · token passed"],
  "flow-builder": ["login → {{token}}", "→ GET /me → 200"],
  "prod-gate": ["health · security · load", "gate: ready to deploy"],
  "ci-trigger": ["trigger: GitHub Actions", "suite passed · gate open"],
  shield: ["API1 · user B read A's order", "confirmed · proof attached"],
};

function TestingTypesLanding({ user, onLogout }) {
  const navigate = useNavigate();
  useHubScrollRestore();
  const testingTypes = [
    {
      id: "fullsend",
      title: "FullSend — URL Scan",
      description:
        "Drop any URL. Get a full app health report in under 60 seconds. Playwright crawls every page, then smoke, AI functional, visual, security, and performance tests run in parallel. AI writes the report. No config.",
      features: [
        "Zero Config — Just a URL",
        "Playwright Headless Crawl",
        "5 Test Suites in Parallel",
        "AI Unified Report",
        "Public Shareable Link",
      ],
      route: "/fullsend",
      launchHref: "/fullsend",
      docsHref: "/help/fullsend",
      color: "violet",
      badge: "NEW",
    },
    {
      id: "functional",
      title: "API Testing",
      description:
        "AI-generated tests for REST and GraphQL APIs in one place: happy path, edge cases, negative, security and fuzz tests, with schema introspection and N+1 detection for GraphQL.",
      features: [
        "REST and GraphQL",
        "AI-Powered Test Generation",
        "Security and Fuzz Tests",
        "Saved APIs and Multiple Auth Methods",
        "Detailed Reports, CI Suites",
      ],
      route: "/functional",
      launchHref: "/functional",
      docsHref: "/help/functional",
      color: "blue",
    },
    {
      id: "performance",
      title: "Load",
      description:
        "See how an API behaves under pressure: response-time percentiles, load, stress, spike and endurance runs, with a throughput and error breakdown.",
      features: [
        "P50 / P95 / P99 Response Times",
        "Load, Stress and Spike Runs",
        "Throughput and Error Breakdown",
        "Endurance Runs",
        "Shareable Reports",
      ],
      route: "/performance",
      launchHref: "/performance",
      docsHref: "/help/performance",
      color: "purple",
    },
    {
      id: "regression",
      title: "Changes",
      description:
        "Catch what changed in an API. Save a baseline of real responses and compare later runs against it, and verify that a provider still honours the contract its consumers depend on.",
      features: [
        "Response Baselines",
        "Field-Level Diffs",
        "Consumer-Driven Contracts",
        "Provider Verification",
        "Breaking-Change Detection",
      ],
      route: "/regression",
      launchHref: "/regression",
      docsHref: "/help/regression",
      color: "cyan",
    },
    {
      id: "auto-discovery",
      title: "Scan",
      description:
        "Point it at an API and see what is there: endpoints are discovered from the OpenAPI spec, well-known paths and crawling, then health-checked for the expected status and response time.",
      features: [
        "Zero-Config Endpoint Discovery",
        "OpenAPI / Swagger Detection",
        "Health Checks Run Server-Side",
        "Critical Endpoint Flags",
        "Hand-off to API Testing",
      ],
      route: "/auto-discovery",
      launchHref: "/auto-discovery",
      docsHref: "/help/auto-discovery",
      color: "emerald",
    },
    {
      id: "flow-builder",
      title: "Flows",
      description:
        "Multi-step API scenarios. Chain requests, extract values from one response and inject them into the next, on a drag-and-drop canvas for one API or as a step list across several services.",
      features: [
        "Drag-and-Drop Canvas",
        "Multi-Service Scenarios",
        "Variable Extraction and {{token}} Injection",
        "Assertions per Step",
        "AI Failure Analysis",
      ],
      route: "/flow-builder",
      launchHref: "/flow-builder",
      docsHref: "/help/flow-builder",
      color: "teal",
    },
    // PROD-GATE: card entry (remove this object to disable the module card)
    {
      id: "prod-gate",
      title: "Release",
      description:
        "Can this API ship? One verdict per API from everything you have run, with the reasons. Run the Production Gate for a deploy decision and wire your test suites into CI/CD.",
      features: [
        "Release Verdict per API",
        "Coverage Across Every Area",
        "Production Gate Deploy Decision",
        "CI/CD Pipeline Trigger",
        "Stale-Result Warnings",
      ],
      route: "/release",
      launchHref: "/release",
      docsHref: "/help/release",
      color: "blue",
      badge: "NEW",
    },
    {
      id: "shield",
      title: "Flasqo Shield — Security",
      description:
        "AI-driven API security testing for fintechs. Finds broken object-level authorization, auth flaws, data exposure and money-flow logic bugs — and proves every finding with the exact request and response. Continuous testing between audits.",
      features: [
        "OWASP API Top 10",
        "Multi-Identity BOLA / IDOR",
        "Fintech Logic Pack",
        "Proof-Backed Findings",
        "Audit-Ready Reports",
      ],
      route: "/shield",
      launchHref: "/shield",
      docsHref: "/help/shield",
      color: "cyan",
      badge: "SECURITY",
      newTab: true,
    },
  ];

  // Other kinds of testing teams do, kept apart from the main modules so the
  // hub leads with the ones most APIs need.
  const exploreTypes = [
    {
      id: "chaos",
      title: "Chaos Testing",
      description:
        "See how an endpoint holds up when part of its traffic fails. Timeouts, server errors, slow responses and network drops are simulated on a share of the requests, and the run is scored for resilience.",
      features: ["Simulated Failures", "Resilience Score", "Failure Breakdown"],
      route: "/chaos",
      launchHref: "/chaos",
      docsHref: "/help/chaos",
      color: "orange",
    },
    {
      id: "vibe-testing",
      title: "Vibe Testing",
      description:
        "AI-powered exploratory testing from real artifacts. Crawl web apps, analyze screenshots, upload source code, or drop an APK to instantly generate test scenarios.",
      features: ["Web App Crawler", "Screenshot UI Analysis", "Source Code Upload"],
      route: "/vibe-testing",
      launchHref: "/vibe-testing",
      docsHref: "/help/vibe-testing",
      color: "fuchsia",
    },
  ];

  const handleNavigate = (route, newTab = false) => {
    if (newTab) {
      window.open(route, "_blank", "noopener,noreferrer");
    } else {
      navigate(route);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900">
      {/* Header — flat app bar, matches the public landing nav */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-slate-950/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <img
              src="/flasqo-logo.png"
              alt="Flasqo"
              className="mix-blend-screen"
              style={{
                height: "56px",
                width: "auto",
                objectFit: "contain",
                transform: "scale(1.5)",
                transformOrigin: "center center",
              }}
            />
            <div className="hidden sm:block">
              <div className="text-[17px] font-bold leading-none text-white">
                Flasqo
              </div>
              <div className="mt-1 text-[10px] font-medium tracking-wide text-gray-500">
                by EvoluneEdgeTech
              </div>
            </div>
          </div>

          {/* Account */}
          {user && (
            <div className="flex items-center gap-3">
              <Link to="/settings" title={`${user.username} — settings`} aria-label="Open settings" className="group flex items-center gap-2.5">
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-sm font-semibold text-white transition-colors group-hover:border-white/30">
                  {user.username?.charAt(0).toUpperCase()}
                </div>
                <span className="hidden md:inline max-w-[14rem] truncate text-sm font-medium text-slate-200 transition-colors group-hover:text-white">
                  {user.username}
                </span>
              </Link>
              <span aria-hidden="true" className="h-5 w-px bg-white/10" />
              <button
                onClick={onLogout}
                aria-label="Log out"
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm font-medium text-slate-300 transition-colors duration-200 hover:border-white/25 hover:text-white"
              >
                <LogOut size={15} />
                <span className="hidden sm:inline">Log out</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {/* Page header — title left, launch badge right, full width */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-blue-300">
              Testing modules · {testingTypes.length} available
            </p>
            <h1 className="mt-2 text-2xl md:text-3xl font-semibold leading-tight text-white">
              Choose a testing module
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-gray-400">
              Select the type of testing that fits your needs. Each module
              reports on your API's performance and reliability.
            </p>
          </div>
          <div className="flex-shrink-0">
            <ProductHuntBadge />
          </div>
        </div>

        {/* New tool announcement — Flasqo Shield */}
        <div className="relative mb-6 -mx-4 sm:-mx-6">
          <NewToolAnnouncement href="/shield" />
        </div>

        {/* Testing modules — each card leads with a sample of the module's
            output instead of an icon */}
        {[{ key: "main", items: testingTypes }, { key: "explore", items: exploreTypes }].map((section) => (
        <React.Fragment key={section.key}>
        {section.key === "explore" && (
          <div className="mb-3 mt-10" data-testid="hub-explore-heading">
            <p className="font-mono text-[11px] uppercase tracking-wider text-blue-300">
              More ways to test
            </p>
            <h2 className="mt-2 text-lg font-semibold leading-tight text-white">
              Explore other kinds of testing
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-gray-400">
              Not part of every release, but worth a look when you want to go further.
            </p>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3" data-testid={`hub-${section.key}-cards`}>
          {section.items.map((testType) => {
            const sample = MODULE_SAMPLES[testType.id];
            return (
              <div
                key={testType.id}
                className="flex h-full cursor-pointer flex-col rounded-xl border border-white/10 bg-slate-900/60 p-4 transition-colors duration-200 hover:border-blue-400/40"
                onClick={() => handleNavigate(testType.route, testType.newTab)}
              >
                {sample && (
                  <div
                    aria-hidden="true"
                    className="mb-3 rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2 font-mono text-[11px] leading-relaxed"
                  >
                    <div className="truncate text-slate-400">{sample[0]}</div>
                    <div className="truncate text-blue-300">{sample[1]}</div>
                  </div>
                )}

                <div className="mb-1.5 flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold leading-tight text-white">
                    {testType.title}
                  </h3>
                  {testType.badge && (
                    <span className="flex-shrink-0 rounded border border-blue-400/30 bg-blue-500/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-blue-300">
                      {testType.badge}
                    </span>
                  )}
                </div>

                <p className="mb-3 flex-1 text-xs leading-relaxed text-gray-400 line-clamp-2">
                  {testType.description.split(".")[0]}.
                </p>

                <div className="mb-3 flex flex-wrap gap-1">
                  {testType.features.slice(0, 3).map((f, fi) => (
                    <span
                      key={fi}
                      className="rounded border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-slate-500"
                    >
                      {f.split(" ").slice(0, 3).join(" ")}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <DocsButton
                    href={testType.docsHref || "https://docs.flasqo.com"}
                    label={testType.docsLabel || "Docs"}
                    className="px-2.5 py-1.5 text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                  />
                  <LaunchButton
                    href={testType.launchHref || testType.route}
                    label={testType.launchLabel || "Launch"}
                    className="px-2.5 py-1.5 text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
              </div>
            );
          })}
        </div>
        </React.Fragment>
        ))}
      </div>

      {/* Footer — single slim row */}
      <footer className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-1.5 text-xs text-gray-500">
          <p>
            © {new Date().getFullYear()} Flasqo by{" "}
            <a
              href="https://www.evolune.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-400 transition-colors hover:text-white"
            >
              EvoluneEdgeTech
            </a>
          </p>
          <p>API testing platform</p>
        </div>
      </footer>
    </div>
  );
}

export default TestingTypesLanding;
