import React from "react";
import { useNavigate } from "react-router-dom";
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
  chaos: ["inject: 2s latency", "retried ok · no data lost"],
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
      docsHref: "/guides/full-send/",
      color: "violet",
      badge: "NEW",
    },
    {
      id: "functional",
      title: "Functional API Testing",
      description:
        "AI-powered test generation for REST APIs with comprehensive test coverage including happy path, edge cases, negative tests, and security testing.",
      features: [
        "AI-Powered Test Generation",
        "Security Test Cases",
        "Custom Test Editor",
        "Multiple Auth Methods",
        "Detailed Reports",
      ],
      route: "/functional",
      launchHref: "/functional",
      docsHref: "/guides/api-testing/",
      color: "blue",
    },
    {
      id: "smoke",
      title: "Smoke Testing",
      description:
        "Quick health checks for critical API endpoints to verify system readiness. Fast execution for deployment gates and CI/CD pipelines.",
      features: [
        "Fast Health Checks (< 5 min)",
        "Critical Endpoint Testing",
        "Go/No-Go Decisions",
        "Quick Presets",
        "Deployment Gates",
      ],
      route: "/smoke",
      launchHref: "/smoke",
      docsHref: "/guides/smoke-testing/",
      color: "green",
    },
    {
      id: "performance",
      title: "Performance Testing",
      description:
        "Load testing, stress testing, and response time analysis to ensure your API can handle real-world traffic and identify bottlenecks.",
      features: [
        "Response Time Analysis",
        "Load Testing (100-1000 users)",
        "Stress Testing",
        "Spike Testing",
        "Endurance Testing",
      ],
      route: "/performance",
      launchHref: "/performance",
      docsHref: "/guides/api-load-testing/",
      color: "purple",
    },
    {
      id: "chaos",
      title: "Chaos Testing",
      description:
        "Test your API resilience by injecting failures, timeouts, and network issues to ensure your system can handle unexpected scenarios.",
      features: [
        "Timeout Injection",
        "Error Simulation (500, 503)",
        "Network Failure Testing",
        "High Latency Testing",
        "Random Error Mix",
      ],
      route: "/chaos",
      launchHref: "/chaos",
      docsHref: "/guides/api-chaos-testing/",
      color: "orange",
    },
    {
      id: "fuzz",
      title: "Fuzz Testing",
      description:
        "Advanced security testing using malformed and random inputs to discover vulnerabilities like buffer overflows, injection attacks, and memory corruption.",
      features: [
        "Buffer Overflow Detection",
        "Injection Attack Testing",
        "Type Confusion Tests",
        "Memory Corruption Detection",
        "30+ Attack Vectors",
      ],
      route: "/fuzz",
      launchHref: "/fuzz",
      docsHref: "/guides/fuzzing/",
      color: "red",
    },
    {
      id: "regression",
      title: "Regression Testing",
      description:
        "Detect API changes and prevent regressions by comparing current responses against saved baselines. Track changes over time and ensure API stability.",
      features: [
        "Baseline Comparison",
        "Change Detection",
        "Response Validation",
        "Historical Tracking",
        "Automated Alerts",
      ],
      route: "/regression",
      launchHref: "/regression",
      docsHref: "/guides/regression-testing/",
      color: "cyan",
    },
    {
      id: "contract",
      title: "Contract Testing",
      description:
        "Consumer-Driven Contract testing to ensure service providers meet consumer expectations. Verify API contracts and prevent breaking changes in microservices.",
      features: [
        "Consumer-Driven Contracts",
        "Provider Verification",
        "Schema Validation",
        "Breaking Change Detection",
        "Contract Versioning",
      ],
      route: "/contract",
      launchHref: "/contract",
      docsHref: "/guides/api-contract-testing/",
      color: "violet",
    },
    {
      id: "graphql",
      title: "GraphQL API Testing",
      description:
        "AI-powered GraphQL testing with automatic schema introspection, query/mutation generation, N+1 detection, and deep nested query testing.",
      features: [
        "Auto Schema Discovery",
        "AI Query Generation",
        "N+1 Detection",
        "Nested Query Testing",
        "Performance Analysis",
      ],
      route: "/graphql",
      launchHref: "/graphql",
      docsHref: "/guides/graphql-api-testing/",
      color: "indigo",
    },
    {
      id: "auto-discovery",
      title: "Auto-Discovery",
      description:
        "Zero-config API discovery. Enter a URL and instantly discover endpoints, get security scores, and generate tests automatically.",
      features: [
        "OpenAPI/Swagger Detection",
        "Common Path Crawling",
        "Auth Pattern Detection",
        "Instant Security Score",
        "Auto Test Generation",
      ],
      route: "/auto-discovery",
      launchHref: "/auto-discovery",
      docsHref: "/guides/auto-discovery/",
      color: "emerald",
    },
    {
      id: "vibe-testing",
      title: "Vibe Testing",
      description:
        "AI-powered exploratory testing from real artifacts. Crawl web apps, analyze screenshots, upload source code, or drop an APK to instantly generate test scenarios.",
      features: [
        "Web App Crawler + AI",
        "Screenshot UI Analysis",
        "ZIP/Source Code Upload",
        "APK Manifest Analysis",
        "Instant Test Scenarios",
      ],
      route: "/vibe-testing",
      launchHref: "/vibe-testing",
      docsHref: "/guides/vibe-testing/",
      color: "fuchsia",
    },
    {
      id: "integration",
      title: "Integration Testing",
      description:
        "Test how multiple services communicate. Define services, build cross-service scenarios, and validate inter-service data flow with variable passing between steps.",
      features: [
        "Multi-Service Registry",
        "Cross-Service Scenarios",
        "Variable Extraction & Injection",
        "Per-Service Breakdown",
        "AI Failure Analysis",
      ],
      route: "/integration",
      launchHref: "/integration",
      docsHref: "/guides/integration-testing/",
      color: "purple",
      badge: "NEW",
    },
    {
      id: "flow-builder",
      title: "Visual Flow Builder",
      description:
        "Drag-and-drop canvas for multi-step API flows. Chain requests, extract response variables, and inject them into subsequent steps.",
      features: [
        "Drag-and-Drop Canvas",
        "Request Chaining",
        "Variable Extraction",
        "{{token}} Injection",
        "Per-node Results",
      ],
      route: "/flow-builder",
      launchHref: "/flow-builder",
      docsHref: "/guides/flow-builder/",
      color: "teal",
      badge: "NEW",
    },
    // PROD-GATE: card entry (remove this object to disable the module card)
    {
      id: "prod-gate",
      title: "Production Gate",
      description:
        "Simulate production conditions before you deploy. Health checks, security probes, load simulation, rate limit validation — all in one gate run.",
      features: [
        "Health & Availability",
        "Security Probe (OWASP)",
        "Load Simulation",
        "Rate Limit Validation",
        "Readiness Score 0–100",
      ],
      route: "/prod-gate",
      launchHref: "/prod-gate",
      docsHref: "/guides/production-gate/",
      color: "blue",
      badge: "NEW",
      newTab: true,
    },
    {
      id: "ci-trigger",
      title: "CI/CD Trigger",
      description:
        "Trigger a saved test suite from your pipeline (or another platform) and get a pass/fail gate — GitHub Actions, GitLab CI, Jenkins, curl, or an API-key connection.",
      features: [
        "API Key Management",
        "Sync + Async Trigger",
        "Poll-Until-Done Run Status",
        "fail_on_error CI Gate",
      ],
      route: "/ci-trigger",
      launchHref: "/ci-trigger",
      docsHref: "/docs#ci-trigger",
      color: "purple",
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
      docsHref: "/guides/shield/",
      color: "cyan",
      badge: "SECURITY",
      newTab: true,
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
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-sm font-semibold text-white">
                  {user.username?.charAt(0).toUpperCase()}
                </div>
                <span className="hidden md:inline max-w-[14rem] truncate text-sm font-medium text-slate-200">
                  {user.username}
                </span>
              </div>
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
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          {testingTypes.map((testType) => {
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
                  <h2 className="text-sm font-semibold leading-tight text-white">
                    {testType.title}
                  </h2>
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
