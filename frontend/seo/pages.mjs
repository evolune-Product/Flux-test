// ---------------------------------------------------------------------------
// Single source of truth for every indexable URL on flasqo.com.
//
// sitemap.xml, llms.txt, llms-full.txt and the <head> block + JSON-LD of every
// static page are generated from this file by build-seo.mjs. Nothing about a
// page's SEO metadata should be edited in the HTML directly — it gets
// overwritten on the next build. Add a page here and it is automatically
// crawlable, listed for AI answer engines and internally linked.
//
// Why this file exists: sitemap.xml and llms.txt were maintained by hand and
// drifted — 9 of 14 guides existed on disk but appeared in neither, so they
// were effectively invisible to search and AI crawlers.
// ---------------------------------------------------------------------------

export const SITE = {
  origin: 'https://flasqo.com',
  name: 'Flasqo',
  legalName: 'EvoluneEdgeTech',
  parentUrl: 'https://www.evolune.in/',
  logo: 'https://flasqo.com/flasqo-logo.png',
  ogImage: 'https://flasqo.com/og-image.png',
  email: 'contact@evolune.in',
  twitter: '@EvoluneEdgeTech',
  sameAs: [
    'https://github.com/EvoluneEdgeTech',
    'https://x.com/EvoluneEdgeTech',
    'https://www.linkedin.com/in/evolune-edgetech-546640389/',
  ],
  // Bumped whenever content is materially refreshed. AI answer engines weight
  // freshness heavily, so this should not be allowed to go stale.
  defaultModified: '2026-08-24',
};

// Auth-gated app routes. These render no public content before login, so they
// are excluded from the sitemap and disallowed in robots.txt.
export const APP_ROUTES = [
  '/functional', '/smoke', '/performance', '/chaos', '/fuzz', '/regression',
  '/contract', '/graphql', '/auto-discovery', '/vibe-testing', '/history',
  '/fullsend', '/flow-builder', '/integration', '/prod-gate', '/request-builder',
  '/suites', '/teams', '/profile', '/account',
];

// User-generated, private-by-link surfaces. Never index.
export const PRIVATE_PREFIXES = ['/report/', '/dashboard/', '/flow/', '/fullsend-report/'];

const g = (slug, data) => ({ url: `/guides/${slug}/`, section: 'guide', ...data });
const c = (slug, data) => ({ url: `/compare/${slug}/`, section: 'compare', ...data });

export const PAGES = [
  {
    url: '/',
    section: 'home',
    file: 'index.html', // lives at frontend/index.html, not public/
    title: 'Flasqo — AI API Testing Platform | Postman Alternative',
    description:
      'Flasqo auto-generates and runs API tests with AI — functional, smoke, load, regression, contract, GraphQL, fuzz and chaos. Paste a URL, get a full suite.',
    summary:
      'Product overview, the 14 testing modules, comparison table against Postman/Katalon/Insomnia, and FAQ.',
    priority: '1.0',
    changefreq: 'weekly',
    keywords: ['api testing platform', 'ai api testing', 'free postman alternative', 'automated api testing'],
    skipHeadInjection: true, // hand-maintained shell; see build-seo.mjs
  },

  // ---------------------------------------------------------------------
  // Guides — the pillar page plus one page per testing discipline.
  // ---------------------------------------------------------------------
  g('api-testing', {
    title: 'API Testing: The Complete Guide (2026)',
    description:
      'What API testing is, the ten types that matter — functional, smoke, load, regression, contract, security, fuzz and chaos — and how to automate each one.',
    summary:
      'Pillar guide: every type of API testing explained, when to use each, the tooling landscape, and how to automate a full suite.',
    priority: '0.9',
    changefreq: 'monthly',
    isPillar: true,
    keywords: [
      'api testing', 'what is api testing', 'api testing guide', 'types of api testing',
      'api testing tutorial', 'api testing types', 'how to test an api',
    ],
    rewrite: true,
  }),
  g('rest-api-testing', {
    title: 'REST API Testing: How to Test REST Endpoints',
    description:
      'How to test REST endpoints properly: status codes, schema validation, idempotency, pagination and auth — including the cases most suites miss.',
    summary:
      'REST-specific testing guide: verbs, status codes, schema assertions, idempotency, pagination and auth.',
    priority: '0.8',
    changefreq: 'monthly',
    isNew: true,
    keywords: [
      'rest api testing', 'how to test rest api', 'rest api testing tutorial',
      'rest api test cases', 'testing restful services', 'rest assured alternative',
    ],
  }),
  g('api-test-automation', {
    title: 'API Test Automation: A Suite That Runs Itself',
    description:
      'How to automate API testing: what to automate first, the API test pyramid, test data strategy, eliminating flaky tests, and coverage metrics that matter.',
    summary:
      'Automation strategy guide: what to automate, the API test pyramid, flake control, CI wiring and coverage metrics.',
    priority: '0.8',
    changefreq: 'monthly',
    isNew: true,
    keywords: [
      'api test automation', 'automated api testing', 'api automation testing',
      'automate api tests', 'api testing automation tools', 'api test automation framework',
    ],
  }),
  g('api-security-testing', {
    title: 'API Security Testing: The OWASP Top 10 Guide',
    description:
      'A practical API security guide built on the OWASP API Security Top 10, with a concrete probe for each risk — starting with object-level authorization.',
    summary:
      'Security testing guide mapped to the OWASP API Security Top 10, with concrete probes for each risk class.',
    priority: '0.8',
    changefreq: 'monthly',
    isNew: true,
    keywords: [
      'api security testing', 'owasp api security top 10', 'api penetration testing',
      'api vulnerability scanning', 'test api security', 'api security testing tools',
    ],
  }),
  g('ci-cd-api-testing', {
    title: 'API Testing in CI/CD: Gate Every Deploy',
    description:
      'Which API tests belong at which CI/CD stage, how to keep the pipeline under ten minutes, handling secrets, and when a failing test should block a deploy.',
    summary:
      'CI/CD integration guide: stage-by-stage test placement, pipeline budgets, flake policy and deploy gating.',
    priority: '0.8',
    changefreq: 'monthly',
    isNew: true,
    keywords: [
      'ci cd api testing', 'api testing in ci cd pipeline', 'github actions api testing',
      'automated api tests in pipeline', 'continuous integration api testing',
    ],
  }),
  g('openapi-swagger-testing', {
    title: 'OpenAPI & Swagger Testing: Generate Tests From Your Spec',
    description:
      'Turn an OpenAPI or Swagger spec into a running test suite — schema-driven assertions, spec-drift detection, and what to do when there is no spec at all.',
    summary:
      'Spec-driven testing guide: generating cases from OpenAPI/Swagger, drift detection and schema assertions.',
    priority: '0.7',
    changefreq: 'monthly',
    isNew: true,
    keywords: [
      'openapi testing', 'swagger testing', 'test api from openapi spec',
      'openapi test generation', 'swagger test automation', 'spec driven api testing',
    ],
  }),
  g('api-load-testing', {
    title: 'API Load Testing: Load, Stress, Spike & Endurance',
    description:
      'How to load test an API: the four test shapes, choosing concurrency from real traffic, why p95 and p99 beat averages, and how to find the knee point.',
    summary:
      'Performance guide: load vs stress vs spike vs endurance, choosing concurrency, and reading latency percentiles.',
    priority: '0.8',
    changefreq: 'monthly',
    keywords: [
      'api load testing', 'api performance testing', 'stress testing api', 'spike testing',
      'endurance testing', 'load testing tools', 'how to load test an api',
    ],
    rewrite: true,
  }),
  g('api-chaos-testing', {
    title: 'API Chaos Testing: Resilience Testing With Fault Injection',
    description:
      'Chaos engineering for APIs: inject latency, failures and rate limits to prove your timeouts, retries and circuit breakers work before an incident does.',
    summary:
      'Chaos engineering guide: fault-injection types, hypothesis-driven experiments and the resilience patterns they verify.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: [
      'api chaos testing', 'chaos engineering', 'fault injection testing', 'resilience testing',
      'chaos testing tools', 'latency injection', 'circuit breaker testing',
    ],
    rewrite: true,
  }),
  g('api-contract-testing', {
    title: 'API Contract Testing: Stop Breaking Your Consumers',
    description:
      'Contract testing explained: what counts as a breaking change, why integration tests miss schema drift, and how to catch consumer-breaking changes in CI.',
    summary:
      'Contract testing guide: consumer-driven contracts, breaking-change rules and schema-drift detection.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: [
      'api contract testing', 'consumer driven contracts', 'pact testing', 'schema drift',
      'breaking change api', 'contract testing microservices',
    ],
    rewrite: true,
  }),
  g('graphql-api-testing', {
    title: 'GraphQL API Testing: Queries, N+1 & Depth Limits',
    description:
      'How GraphQL testing differs from REST: introspection-driven generation, the N+1 problem, depth and complexity limits, and testing mutations properly.',
    summary:
      'GraphQL guide: introspection-driven test generation, N+1 detection, depth/complexity limits and error-shape assertions.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: [
      'graphql testing', 'graphql api testing', 'test graphql api', 'graphql n+1',
      'graphql query depth limit', 'graphql schema testing',
    ],
    rewrite: true,
  }),
  g('smoke-testing', {
    title: 'API Smoke Testing: Fast Health Checks for Critical Endpoints',
    description:
      'Smoke testing verifies critical API endpoints work before and after deployment. How to choose the endpoints and keep the suite under five minutes.',
    summary: 'Smoke testing guide: choosing critical paths and keeping post-deploy verification under a minute.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: ['api smoke testing', 'smoke test api', 'deployment verification', 'health check endpoint'],
  }),
  g('regression-testing', {
    title: 'API Regression Testing: Prevent Breaking Changes in Production',
    description:
      'Regression testing catches changes that break what used to work. How to use baselines, diff responses, and decide which differences are actually breaking.',
    summary: 'Regression guide: baselines, response diffing and deciding which changes are breaking.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: ['api regression testing', 'regression test suite', 'baseline comparison', 'response diff'],
  }),
  g('fuzzing', {
    title: 'API Fuzz Testing: Break It Before Attackers Do',
    description:
      'Fuzz testing sends malformed and unexpected input to API endpoints to uncover crashes, validation gaps and security flaws. How to automate it.',
    summary: 'Fuzzing guide: mutation strategies, crash triage and the input classes that break validation.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: ['api fuzz testing', 'fuzzing', 'fuzz testing tools', 'malformed input testing'],
  }),
  g('integration-testing', {
    title: 'API Integration Testing: Validate Multi-Endpoint Workflows',
    description:
      'Integration testing validates that multiple API endpoints work together in real workflows. How to test end-to-end user journeys and chain requests.',
    summary: 'Integration guide: chaining requests, passing state between steps and testing real user journeys.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: ['api integration testing', 'end to end api testing', 'multi step api test', 'workflow testing'],
  }),
  g('auto-discovery', {
    title: 'API Auto-Discovery: Endpoint Detection & Scoring',
    description:
      'Auto-discover API endpoints from any URL: detect OpenAPI specs, crawl common paths, infer schemas and score security headers. Zero configuration.',
    summary: 'Auto-discovery: how Flasqo maps an unknown API surface and scores its security headers.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: ['api discovery', 'endpoint detection', 'api surface mapping', 'security header scan'],
  }),
  g('vibe-testing', {
    title: 'Vibe Testing: AI-Powered Test Generation From Real Artifacts',
    description:
      'Generate tests from screenshots, source code, APKs or a crawled web app. Vision models infer the API calls behind an interface and build test scenarios.',
    summary: 'Vibe testing: generating tests from screenshots, source code and crawled apps using vision models.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: ['ai test generation', 'generate tests from screenshot', 'natural language testing', 'vibe testing'],
  }),
  g('flow-builder', {
    title: 'Visual Flow Builder: Drag-and-Drop API Test Workflows',
    description:
      'Build multi-step API test flows on a drag-and-drop canvas: chain requests, extract variables and branch on responses. No code required.',
    summary: 'Flow builder: visually chaining requests, extracting variables and branching on responses.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: ['visual api testing', 'no code api testing', 'api workflow builder', 'chained requests'],
  }),
  g('production-gate', {
    title: 'Production Gate: Pre-Deployment Readiness Testing & Scoring',
    description:
      'A pre-deployment checklist that runs health checks, security probes, load simulation and rate-limit validation, then returns a 0-100 readiness score.',
    summary: 'Deploy gating: the pre-release checklist and how the 0-100 readiness score is computed.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: ['deployment gate', 'production readiness', 'pre deployment testing', 'release gate'],
  }),
  g('full-send', {
    title: 'Full Send: Zero-Config Complete API Scan',
    description:
      'Full Send runs every test type automatically with zero configuration. Paste a URL and get a complete security, performance and functional assessment in minutes.',
    summary: 'Full Send: the one-click scan that runs every module against an API with no configuration.',
    priority: '0.7',
    changefreq: 'monthly',
    keywords: ['api scan', 'one click api test', 'complete api assessment', 'zero config testing'],
  }),

  // ---------------------------------------------------------------------
  // Comparisons — highest commercial intent. "X alternative" and "X vs Y"
  // are the queries buyers run at the moment they are switching tools.
  // ---------------------------------------------------------------------
  c('postman-alternatives', {
    title: '9 Best Postman Alternatives in 2026 (Free & Open-Source)',
    description:
      'Postman’s free tier keeps tightening. An honest roundup of the best alternatives — Insomnia, Bruno, Hoppscotch, Apidog, k6, JMeter and Flasqo.',
    summary:
      'Roundup of the strongest Postman alternatives with the trade-offs of each, including free and open-source options.',
    priority: '0.9',
    changefreq: 'monthly',
    keywords: [
      'postman alternatives', 'best postman alternative', 'free postman alternative',
      'open source postman alternative', 'postman replacement', 'tools like postman',
    ],
  }),
  c('flasqo-vs-postman', {
    title: 'Flasqo vs Postman (2026): AI Tests vs Collections',
    description:
      'Postman is the industry-standard API client; Flasqo generates and runs full test suites with AI. An honest side-by-side on features, cost and workflow.',
    summary: 'Head-to-head: manual collections and scripts versus AI-generated suites.',
    priority: '0.9',
    changefreq: 'monthly',
    keywords: ['flasqo vs postman', 'postman comparison', 'postman vs ai testing', 'better than postman'],
  }),
  c('flasqo-vs-insomnia', {
    title: 'Flasqo vs Insomnia (2026): AI Testing Platform vs API Client',
    description:
      'Insomnia is a polished multi-protocol API client from Kong; Flasqo generates complete test suites and adds load, chaos and contract testing.',
    summary: 'Head-to-head: a polished API client versus an automated testing platform.',
    priority: '0.8',
    changefreq: 'monthly',
    keywords: ['flasqo vs insomnia', 'insomnia alternative', 'insomnia vs postman', 'kong insomnia'],
  }),
  c('flasqo-vs-bruno', {
    title: 'Flasqo vs Bruno (2026): AI Suites vs Git Collections',
    description:
      'Bruno is an open-source, offline, git-native API client. Flasqo is a free AI platform that generates and runs full test suites. Honest 2026 comparison.',
    summary: 'Head-to-head: git-native offline collections versus AI-generated cloud suites.',
    priority: '0.8',
    changefreq: 'monthly',
    keywords: ['flasqo vs bruno', 'bruno api client', 'bruno vs postman', 'git native api client'],
  }),
  c('flasqo-vs-hoppscotch', {
    title: 'Flasqo vs Hoppscotch (2026): Which Do You Need?',
    description:
      'Hoppscotch is a fast open-source web API client; Flasqo generates and runs complete test suites with load and chaos testing. Which fits your job?',
    summary: 'Head-to-head: a lightweight browser client versus a full testing platform.',
    priority: '0.8',
    changefreq: 'monthly',
    keywords: ['flasqo vs hoppscotch', 'hoppscotch alternative', 'open source api client', 'browser api testing'],
  }),
  c('flasqo-vs-katalon', {
    title: 'Flasqo vs Katalon (2026): Which Fits Your Team?',
    description:
      'Katalon is an enterprise QA suite spanning web, mobile and API; Flasqo is a free, AI-first platform focused purely on APIs. Which fits your team?',
    summary: 'Head-to-head: a broad enterprise QA suite versus a focused API testing platform.',
    priority: '0.8',
    changefreq: 'monthly',
    keywords: ['flasqo vs katalon', 'katalon alternative', 'katalon studio', 'enterprise api testing'],
  }),
  c('flasqo-vs-jmeter', {
    title: 'Flasqo vs JMeter (2026): Modern Load Testing Without the XML',
    description:
      'JMeter is the mature open-source load generator; Flasqo runs load, stress, spike and endurance tests from your API with no JMX files to maintain.',
    summary: 'Head-to-head: JMeter’s JMX-driven load testing versus browser-based AI-generated performance runs.',
    priority: '0.8',
    changefreq: 'monthly',
    isNew: true,
    keywords: [
      'flasqo vs jmeter', 'jmeter alternative', 'jmeter vs', 'modern jmeter replacement',
      'load testing tool comparison', 'jmeter alternatives 2026',
    ],
  }),
  c('flasqo-vs-k6', {
    title: 'Flasqo vs k6 (2026): Scripts vs Generated Suites',
    description:
      'k6 is a developer-first load tool scripted in JavaScript; Flasqo generates performance scenarios automatically and covers more than load testing.',
    summary: 'Head-to-head: JavaScript-scripted load tests versus AI-generated multi-discipline suites.',
    priority: '0.8',
    changefreq: 'monthly',
    isNew: true,
    keywords: [
      'flasqo vs k6', 'k6 alternative', 'grafana k6 comparison', 'k6 vs jmeter',
      'javascript load testing', 'k6 alternatives',
    ],
  }),
  c('flasqo-vs-apidog', {
    title: 'Flasqo vs Apidog (2026): Design Suite vs Tests',
    description:
      'Apidog bundles API design, mocking, docs and testing. Flasqo focuses on generating and running deep test suites — load, chaos, fuzz and security.',
    summary: 'Head-to-head: an API design-and-docs suite versus a testing-first AI platform.',
    priority: '0.8',
    changefreq: 'monthly',
    isNew: true,
    keywords: [
      'flasqo vs apidog', 'apidog alternative', 'apidog vs postman', 'api design tool comparison',
    ],
  }),
  c('free-api-testing-tools', {
    title: '11 Best Free API Testing Tools in 2026',
    description:
      'API testing tools that are genuinely free, not 14-day trials. What each gives you at zero cost, where the paywall sits, and which to pick for your job.',
    summary:
      'Roundup of tools that are free in practice, with the exact limit where each one starts charging.',
    priority: '0.8',
    changefreq: 'monthly',
    isNew: true,
    keywords: [
      'free api testing tools', 'best free api testing tool', 'free api test automation',
      'open source api testing tools', 'free load testing tools', 'api testing tools free',
    ],
  }),
];

// Convenience lookups used by the generator.
export const GUIDES = PAGES.filter((p) => p.section === 'guide');
export const COMPARES = PAGES.filter((p) => p.section === 'compare');
export const byUrl = (url) => PAGES.find((p) => p.url === url);

export default PAGES;

// ---------------------------------------------------------------------------
// On-page copy for the pages rendered from seo/content/ fragments.
//
// Kept separate from the SEO metadata above because it serves a different
// reader: `title` is written for a search result, `h1` and `tldr` are written
// for a human who already clicked. Merged into PAGES by reference below.
// ---------------------------------------------------------------------------
const COPY = {
  '/guides/api-testing/': {
    h1: 'API testing: the complete guide',
    breadcrumb: 'API testing',
    tldr: 'API testing verifies that an interface returns the right data, status codes and errors under both expected and unexpected conditions. This guide covers the ten types that matter, how to test an endpoint properly, what to assert on, and the tooling landscape.',
    ctaTitle: 'Generate a full API test suite in minutes',
  },
  '/guides/rest-api-testing/': {
    h1: 'REST API testing: how to test REST endpoints properly',
    breadcrumb: 'REST API testing',
    tldr: 'Test every REST endpoint on four layers — status code, body schema, headers and latency — then attack the happy path systematically. This guide covers status codes, idempotency, pagination and authentication.',
  },
  '/guides/api-test-automation/': {
    h1: 'API test automation: building a suite that runs itself',
    breadcrumb: 'API test automation',
    tldr: 'Automate in order of the cost of failure, keep the pyramid wide at the endpoint level, and eliminate the three causes of flakiness. This guide covers sequencing, test data strategy and the coverage metrics worth tracking.',
  },
  '/guides/api-security-testing/': {
    h1: 'API security testing: find the flaws before attackers do',
    breadcrumb: 'API security testing',
    tldr: 'Security testing asserts on what an API must refuse to do. This guide walks the OWASP API Security Top 10 with a concrete probe for each risk — starting with the object-level authorization flaw that tops every edition of the list.',
    ctaTitle: 'Run security and fuzz probes against your API',
  },
  '/guides/ci-cd-api-testing/': {
    h1: 'API testing in CI/CD: gate every deploy',
    breadcrumb: 'API testing in CI/CD',
    tldr: 'Place tests by speed and blast radius: functional and contract on every pull request, regression on merge, smoke after deploy, performance on a schedule. Keep the pull-request stage under ten minutes.',
  },
  '/guides/openapi-swagger-testing/': {
    h1: 'OpenAPI & Swagger testing: generate tests from your spec',
    breadcrumb: 'OpenAPI & Swagger testing',
    tldr: 'An OpenAPI document declares almost everything a test case needs. This guide covers generating suites from a spec, detecting drift between document and implementation, and what to do when there is no spec at all.',
  },
  '/guides/api-load-testing/': {
    h1: 'API load testing: load, stress, spike and endurance',
    breadcrumb: 'API load testing',
    tldr: 'Four test shapes answer four different questions. Report p95 and p99 rather than averages, derive concurrency from real traffic, and read the result as a knee point rather than a pass mark.',
    ctaTitle: 'Load test your API without writing a script',
  },
  '/guides/api-chaos-testing/': {
    h1: 'API chaos testing: fault injection and resilience',
    breadcrumb: 'API chaos testing',
    tldr: 'Chaos testing injects deliberate failure — latency, dropped connections, forced 5xx, rate limits — to verify a system degrades gracefully. Every experiment starts from a written hypothesis and a defined blast radius.',
  },
  '/guides/api-contract-testing/': {
    h1: 'API contract testing: stop breaking your consumers',
    breadcrumb: 'API contract testing',
    tldr: 'Contract tests assert on the shape of a response, not a sample of it — which is exactly why integration tests miss schema drift. This guide covers what counts as a breaking change and how to catch one in CI.',
  },
  '/guides/graphql-api-testing/': {
    h1: 'GraphQL API testing: queries, mutations and query cost',
    breadcrumb: 'GraphQL API testing',
    tldr: 'GraphQL returns HTTP 200 for almost everything, so status-code assertions are nearly useless. This guide covers introspection-driven generation, the N+1 problem, depth limits and testing mutations properly.',
  },
  '/compare/flasqo-vs-jmeter/': {
    h1: 'Flasqo vs JMeter: modern load testing without the XML',
    breadcrumb: 'Flasqo vs JMeter',
    tldr: 'JMeter is the mature open-source load generator with unmatched protocol breadth. Flasqo generates HTTP performance scenarios from your API and adds functional, contract, security and chaos testing. An honest comparison of where each wins.',
  },
  '/compare/flasqo-vs-k6/': {
    h1: 'Flasqo vs k6: scripted load tests vs generated suites',
    breadcrumb: 'Flasqo vs k6',
    tldr: 'k6 makes load tests readable JavaScript that lives in your repository. Flasqo derives scenarios from your API automatically and covers more than performance. Which fits depends on whether you want to own the scripts.',
  },
  '/compare/flasqo-vs-apidog/': {
    h1: 'Flasqo vs Apidog: design suite vs testing platform',
    breadcrumb: 'Flasqo vs Apidog',
    tldr: 'Apidog helps you decide what the API should be — spec, mocks and docs in one workspace. Flasqo tells you how thoroughly the API you built actually works. They solve adjacent problems and work well together.',
  },
  '/compare/free-api-testing-tools/': {
    h1: 'The best free API testing tools in 2026',
    breadcrumb: 'Free API testing tools',
    tldr: '"Free" means three different things, and the limit that bites is almost never features — it is seats and monthly runs. Here is what each tool genuinely gives you at zero cost, and where the paywall actually sits.',
  },
};

// Merge by reference so GUIDES/COMPARES (which hold the same objects) see it.
for (const page of PAGES) {
  if (COPY[page.url]) Object.assign(page, COPY[page.url]);
  // Pages authored as fragments in this pass carry today's publish date;
  // pre-existing pages keep their original one so freshness isn't faked.
  if (page.isNew && !page.published) page.published = SITE.defaultModified;
}
