// ---------------------------------------------------------------------------
// Question/answer sets, keyed by URL.
//
// build-seo.mjs renders these as a visible <details> FAQ section AND as
// FAQPage JSON-LD, so the markup can never drift from what a human sees —
// Google requires structured data to match visible page content.
//
// Pages that already ship a hand-written visible FAQ (fuzzing, smoke-testing,
// regression-testing and the original comparison pages) are not listed here;
// the generator extracts their existing questions instead.
//
// Answers are written to be directly quotable by an answer engine: lead with
// the answer, then the specifics. Concrete numbers are preferred over
// adjectives — fact density is one of the few empirically supported drivers of
// AI citation (Aggarwal et al., "GEO: Generative Engine Optimization", KDD 2024).
// ---------------------------------------------------------------------------

export const FAQS = {
  '/guides/api-testing/': [
    {
      q: 'What is API testing?',
      a: 'API testing verifies that an application programming interface returns the right data, status codes and errors under both normal and abnormal conditions. Unlike UI testing it talks straight to the endpoint over HTTP, so it runs in milliseconds rather than seconds and does not break when a button moves.',
    },
    {
      q: 'What are the main types of API testing?',
      a: 'Ten types cover almost every real requirement: functional, smoke, integration, regression, load and performance, stress, security, fuzz, contract and chaos testing. Most teams start with functional and smoke, then add regression and load once the API is in production.',
    },
    {
      q: 'What is the difference between API testing and unit testing?',
      a: 'Unit tests exercise a single function in isolation with everything else mocked. API tests call the deployed endpoint over the network and exercise routing, serialisation, authentication, middleware and the database together. A service can have 100% unit coverage and still return 500s on every request.',
    },
    {
      q: 'How many test cases does an API endpoint need?',
      a: 'A useful baseline is one happy path, two to four edge cases, two to three negative cases and one or two security probes per endpoint — roughly 6 to 10 cases. Flasqo generates 10 to 100 per endpoint depending on how many parameters and response branches it detects.',
    },
    {
      q: 'Can API testing be fully automated?',
      a: 'Yes. API tests are deterministic, headless and fast, which makes them the easiest layer of the test pyramid to automate. The historical bottleneck was writing the cases by hand; AI generation removes most of that work by deriving cases from the endpoint shape and schema.',
    },
  ],

  '/guides/rest-api-testing/': [
    {
      q: 'How do you test a REST API?',
      a: 'Send a request to the endpoint and assert on four things: the HTTP status code, the response body against a schema, the response headers, and the latency. Then repeat with invalid inputs to confirm the API rejects them with a 4xx rather than a 500 or a silent success.',
    },
    {
      q: 'Which HTTP status codes should REST tests assert?',
      a: 'At minimum: 200 or 201 for success, 400 for malformed input, 401 for missing credentials, 403 for valid credentials without permission, 404 for a missing resource, 409 for conflicts and 422 for semantically invalid input. Treat any unexpected 500 as a test failure, never as a pass.',
    },
    {
      q: 'What is idempotency and how do you test it?',
      a: 'An idempotent method produces the same result no matter how many times it is called. GET, PUT and DELETE must be idempotent; POST usually is not. Test it by issuing the same request two or three times and asserting the resource state and status code are stable after the first call.',
    },
    {
      q: 'How do you test paginated REST endpoints?',
      a: 'Check that page size is respected, that the total count is accurate, that the last page returns fewer items without erroring, that an out-of-range page returns an empty list rather than a 500, and that no record appears on two pages or is skipped between them.',
    },
  ],

  '/guides/api-test-automation/': [
    {
      q: 'What should you automate first in API testing?',
      a: 'Automate the endpoints where a failure costs the most: authentication, payment, and the core create/read paths of your primary resource. These are also the endpoints most likely to be touched by unrelated changes, so they repay the automation effort fastest.',
    },
    {
      q: 'What does the test pyramid look like for APIs?',
      a: 'A broad base of fast functional tests per endpoint, a smaller middle layer of integration tests that chain several endpoints into a workflow, and a thin top layer of end-to-end journeys. Load, chaos and security suites sit alongside the pyramid and run on a schedule rather than on every commit.',
    },
    {
      q: 'How do you stop API tests from being flaky?',
      a: 'The three usual causes are shared mutable test data, hard-coded waits and dependence on third-party services. Fix them by creating fresh data per run, polling with a timeout instead of sleeping, and stubbing external dependencies. Quarantine any test that fails intermittently rather than letting it erode trust in the suite.',
    },
    {
      q: 'What coverage metric matters for API tests?',
      a: 'Endpoint-and-status coverage is more useful than line coverage: the percentage of documented endpoints that have at least one passing test, and the percentage of documented response codes that are actually exercised. Most suites cover happy paths well and error branches badly.',
    },
  ],

  '/guides/api-security-testing/': [
    {
      q: 'What is API security testing?',
      a: 'API security testing probes an API for weaknesses an attacker could exploit — broken authorization, weak authentication, injection, excessive data exposure and missing rate limits. It differs from functional testing in that it asserts on what the API must refuse to do, not what it should do.',
    },
    {
      q: 'What is the OWASP API Security Top 10?',
      a: 'It is the industry reference list of the most critical API risks, maintained by the Open Worldwide Application Security Project. Broken Object Level Authorization — where changing an ID in the URL returns another user\'s data — has ranked first in every edition, and it is the single most common real-world API flaw.',
    },
    {
      q: 'How do you test for broken object level authorization?',
      a: 'Authenticate as user A, note the ID of a resource they own, then request that same ID while authenticated as user B. A correct API returns 403 or 404. If it returns 200 with user A\'s data, the endpoint is vulnerable. Repeat for every endpoint that accepts an identifier.',
    },
    {
      q: 'Does automated scanning replace a penetration test?',
      a: 'No. Automated probes reliably catch the mechanical classes — missing auth, injection reflections, absent rate limits, verbose error messages, missing security headers. Business-logic flaws that require understanding intent still need a human. Automation reduces what a pentest has to spend its time on.',
    },
  ],

  '/guides/ci-cd-api-testing/': [
    {
      q: 'Which API tests belong in a CI pipeline?',
      a: 'On every pull request run functional and contract tests, targeting under five minutes. On merge to the main branch add regression and integration suites. Post-deploy run smoke tests against the real environment. Load, chaos and fuzz suites run nightly or on a schedule, because they are too slow to gate a commit.',
    },
    {
      q: 'How long should an API test pipeline take?',
      a: 'Keep the pull-request stage under ten minutes; beyond that, developers start context-switching and reviewing code before results land. Achieve it by running tests in parallel, sharding by endpoint, and moving slow performance suites off the commit path.',
    },
    {
      q: 'Should a failing API test block a deploy?',
      a: 'Yes for functional, contract and smoke failures — those indicate real breakage. Performance results are better expressed as a budget with a threshold, for example failing the build only when p95 latency regresses more than 20% against the previous baseline, so ordinary noise does not halt delivery.',
    },
    {
      q: 'How do you test APIs that need secrets in CI?',
      a: 'Inject credentials as masked CI secrets and never commit them. Use a dedicated test account with least privilege, rotate its token on a schedule, and point tests at a staging environment. If tests must run against production, restrict them to read-only smoke checks.',
    },
  ],

  '/guides/openapi-swagger-testing/': [
    {
      q: 'Can you generate API tests from an OpenAPI spec?',
      a: 'Yes. A spec declares every path, method, parameter, required field, response code and schema — which is most of what a test case needs. Tooling can derive a happy-path request from the declared examples, and negative cases by omitting required fields or violating declared types.',
    },
    {
      q: 'What is spec drift?',
      a: 'Spec drift is when the documented OpenAPI contract and the running implementation diverge — a field is renamed, a response code is added, or a parameter becomes required without the spec being updated. It is a leading cause of broken client integrations because consumers code against the document, not the service.',
    },
    {
      q: 'What is the difference between Swagger and OpenAPI?',
      a: 'OpenAPI is the specification; Swagger is the family of tooling built around it. Swagger 2.0 was renamed OpenAPI 3.0 when the specification moved to the OpenAPI Initiative, so "Swagger file" and "OpenAPI document" are used interchangeably in practice.',
    },
    {
      q: 'What if the API has no OpenAPI spec?',
      a: 'Discovery still works without one. Flasqo probes common specification paths, then crawls conventional endpoint patterns and infers the schema from live responses, so an undocumented API can still be mapped and tested.',
    },
  ],

  '/guides/api-load-testing/': [
    {
      q: 'What is the difference between load, stress, spike and endurance testing?',
      a: 'Load testing holds expected traffic steady to confirm the system meets its targets. Stress testing pushes past that point to find where it breaks. Spike testing jumps from low to very high traffic instantly to test elasticity. Endurance testing holds moderate load for hours to expose memory leaks and connection-pool exhaustion.',
    },
    {
      q: 'Why use p95 and p99 latency instead of the average?',
      a: 'Averages hide the failures users actually notice. If 95 requests return in 50ms and 5 take 4 seconds, the average is a healthy-looking 250ms while one user in twenty waits four seconds. The p99 is the number that corresponds to your worst customer experience, and it is where queueing and garbage collection show up first.',
    },
    {
      q: 'How many concurrent users should I test with?',
      a: 'Start from real traffic rather than a round number: take peak requests per second from your logs, then test at 1x, 2x and 5x that figure. The useful output is not a pass mark but the knee point — the concurrency where latency starts rising faster than throughput.',
    },
    {
      q: 'What is the knee point in a load test?',
      a: 'The knee point is where added concurrency stops increasing throughput and starts only increasing latency, because a resource has saturated. Below it the system scales; above it queues grow without bound and errors follow. Capacity planning targets a comfortable margin below the knee.',
    },
  ],

  '/guides/api-chaos-testing/': [
    {
      q: 'What is chaos testing for APIs?',
      a: 'Chaos testing deliberately injects failure — latency, dropped connections, 5xx responses, rate-limit rejections — into a running system to verify it degrades gracefully. The premise is that these conditions will occur in production anyway, so it is better to trigger them on a Tuesday afternoon than at 3am.',
    },
    {
      q: 'How is chaos testing different from load testing?',
      a: 'Load testing asks whether the system survives volume. Chaos testing asks whether it survives faults. A service can handle ten thousand requests per second and still fall over completely when one downstream dependency starts responding in 30 seconds instead of 30 milliseconds.',
    },
    {
      q: 'What should a chaos experiment prove?',
      a: 'A good experiment starts from a written hypothesis such as "if the payments service adds two seconds of latency, checkout still completes because the circuit breaker opens after five failures". You then inject exactly that fault and check the hypothesis. An experiment with no prior hypothesis produces noise rather than evidence.',
    },
    {
      q: 'Is it safe to run chaos tests in production?',
      a: 'Only with a controlled blast radius, a defined abort condition and someone watching. Start in staging, keep the fault scoped to a small percentage of traffic, and make sure you can stop the experiment in one action. Most of the value is available in staging for a fraction of the risk.',
    },
  ],

  '/guides/api-contract-testing/': [
    {
      q: 'What is contract testing?',
      a: 'Contract testing verifies that the shape of an API response still matches what its consumers expect — field names, types, nullability and required properties. It catches breaking changes at build time instead of at the moment a client application fails in production.',
    },
    {
      q: 'What counts as a breaking change in an API?',
      a: 'Removing a field, renaming a field, narrowing a type, making an optional request parameter required, or removing a previously valid enum value all break existing consumers. Adding an optional response field or a new endpoint generally does not, which is why additive change is the safe default.',
    },
    {
      q: 'Why do integration tests miss schema drift?',
      a: 'Integration tests usually assert on the handful of fields the test itself uses. If a response gains, loses or retypes a field the test never reads, it still passes — while a consumer that does read that field breaks. Contract tests assert on the whole schema, not a sample of it.',
    },
    {
      q: 'What is consumer-driven contract testing?',
      a: 'Each consumer publishes the subset of the response it actually depends on, and the provider verifies it satisfies every published expectation before shipping. It prevents the provider from guessing which fields are safe to change and makes the blast radius of a change explicit.',
    },
  ],

  '/guides/graphql-api-testing/': [
    {
      q: 'How is testing GraphQL different from REST?',
      a: 'GraphQL exposes one endpoint and almost always returns HTTP 200, including for errors — failures arrive in an "errors" array inside the body. Status-code assertions are therefore nearly useless, and tests must assert on the response payload, the errors array and the resolved data shape instead.',
    },
    {
      q: 'What is the N+1 problem in GraphQL?',
      a: 'A nested query that resolves a list of N items and then fetches a related field for each one triggers 1 query for the list plus N queries for the children. A request for 100 records can silently become 101 database round-trips. Detecting it needs query-count observation during the test, not just response assertions.',
    },
    {
      q: 'Why limit GraphQL query depth?',
      a: 'Because a client can nest recursive relationships arbitrarily deep and force an exponential resolution cost from a single small request — an easy denial-of-service vector. Production schemas should enforce a maximum depth and a complexity budget, and tests should confirm the limits actually reject an over-deep query.',
    },
    {
      q: 'How do you test GraphQL mutations?',
      a: 'Assert three things: that the mutation returns the expected payload, that the underlying state actually changed when queried afterwards, and that invalid input is rejected in the errors array rather than partially applied. Mutations that succeed in the response but do not persist are a common defect.',
    },
  ],

  '/guides/integration-testing/': [
    {
      q: 'What is API integration testing?',
      a: 'Integration testing chains several endpoints into a realistic workflow — register, log in, create an order, pay, fetch the receipt — and verifies the sequence works with state carried between steps. It catches defects that only appear when endpoints interact, which single-endpoint tests cannot see.',
    },
    {
      q: 'How do you pass data between test steps?',
      a: 'Extract values from each response and inject them into the next request: capture the token from the login response, the resource ID from the create response, and so on. Hard-coding IDs makes the test dependent on a fixed database state and is the most common source of flakiness.',
    },
    {
      q: 'How long should an integration test chain be?',
      a: 'Long enough to represent one real user goal, usually three to eight steps. Longer chains take more time to diagnose when they fail because any of a dozen steps could be responsible, and they tend to duplicate coverage that single-endpoint tests already provide.',
    },
  ],

  '/guides/auto-discovery/': [
    {
      q: 'How does API auto-discovery work?',
      a: 'Flasqo first looks for a machine-readable specification at conventional paths such as /openapi.json, /swagger.json and /v3/api-docs. If none exists it crawls common endpoint patterns, observes live responses to infer schemas, and inspects response headers to score the security posture.',
    },
    {
      q: 'Can it discover endpoints behind authentication?',
      a: 'Yes, provided you supply credentials. Configure a Bearer token, API key or Basic auth and discovery runs as an authenticated caller, which usually reveals substantially more of the API surface than anonymous probing.',
    },
    {
      q: 'What does the security score measure?',
      a: 'It checks the response headers and transport configuration that are cheap to get right and commonly missed — HSTS, content-type options, frame options, referrer policy, CORS permissiveness and whether errors leak stack traces or framework versions.',
    },
  ],

  '/guides/vibe-testing/': [
    {
      q: 'What is vibe testing?',
      a: 'Vibe testing generates test cases from artefacts rather than from written specifications — a screenshot of a screen, a source file, a mobile app package or a crawled web app. A vision-capable model reads the artefact, infers the API calls behind it and produces matching test scenarios.',
    },
    {
      q: 'What can you upload?',
      a: 'Screenshots and UI mockups, source code, Android APK packages, or a URL for Flasqo to crawl. Each gives the model a different signal: screenshots reveal user-facing flows, source reveals request construction, and crawling reveals the network calls the app actually makes.',
    },
    {
      q: 'How accurate are the generated tests?',
      a: 'Treat them as a strong first draft rather than a finished suite. Generation reliably produces the right endpoints, methods and obvious edge cases; business rules specific to your domain still need review. Every generated case is editable before it runs.',
    },
  ],

  '/guides/flow-builder/': [
    {
      q: 'What is the visual flow builder?',
      a: 'A drag-and-drop canvas for building multi-step API tests without code. Each node is a request; edges define order; variables extracted from one response are injected into later ones. It covers the same ground as a hand-written integration script with a visible execution graph.',
    },
    {
      q: 'Can flows branch on a response?',
      a: 'Yes. A flow can take different paths depending on a status code or a value in the response body, which is what makes it possible to model realistic scenarios such as retrying after a 429 or following a redirect to a different resource.',
    },
    {
      q: 'Do I need to write code to use it?',
      a: 'No. Variable extraction, injection and assertions are configured through the interface. Teams that prefer code can still export results and wire the flow into a pipeline.',
    },
  ],

  '/guides/production-gate/': [
    {
      q: 'What is a production gate?',
      a: 'A production gate is an automated pre-deployment check that runs a fixed battery of tests — health, security probes, load simulation and rate-limit validation — and returns a single readiness score. It converts "we think this is fine" into a number the team agreed on in advance.',
    },
    {
      q: 'How is the readiness score calculated?',
      a: 'Each category contributes a weighted component to a 0-100 total: endpoint health, security header and auth checks, latency under simulated load, and error-rate behaviour. Teams set the minimum score that a release must clear before it is allowed to proceed.',
    },
    {
      q: 'Should the gate block the deploy automatically?',
      a: 'Blocking on hard failures — endpoints down, authentication broken, error rate above threshold — is worth doing automatically. Marginal score drops are usually better surfaced as a warning that a human acknowledges, otherwise the gate gets bypassed and stops meaning anything.',
    },
  ],

  '/guides/full-send/': [
    {
      q: 'What does Full Send do?',
      a: 'Full Send runs every applicable testing module against an API from a single URL with no configuration: discovery, functional, smoke, performance, security, fuzz, contract and chaos. It is designed for the first five minutes with an unfamiliar API.',
    },
    {
      q: 'How long does a Full Send scan take?',
      a: 'Typically a few minutes, depending on how many endpoints discovery finds and whether performance modules are included. Functional and smoke results stream back first, with the slower load and chaos phases completing afterwards.',
    },
    {
      q: 'Is it safe to run against production?',
      a: 'Run it against staging first. Full Send includes write-path and load modules, so pointing it at production can create real records and generate real traffic. Where you must scan production, restrict it to read-only endpoints.',
    },
  ],

  '/compare/flasqo-vs-jmeter/': [
    {
      q: 'Is Flasqo a replacement for JMeter?',
      a: 'For most API load testing, yes. Flasqo covers load, stress, spike and endurance testing in the browser with no JMX files to maintain. JMeter remains stronger for protocol breadth beyond HTTP — JDBC, JMS, FTP and LDAP — and for very large distributed test rigs you control yourself.',
    },
    {
      q: 'Why do teams look for a JMeter alternative?',
      a: 'The usual reasons are the XML-based JMX format being painful to review in version control, the desktop GUI being awkward for scripting, the JVM tuning required for high load, and the learning curve for engineers who only need HTTP performance testing.',
    },
    {
      q: 'Is JMeter still free?',
      a: 'Yes. Apache JMeter is open source under the Apache 2.0 licence and free for any use, including commercial. Cost usually shows up as engineering time and the infrastructure to run distributed load, not licence fees.',
    },
  ],

  '/compare/flasqo-vs-k6/': [
    {
      q: 'How does Flasqo compare to k6?',
      a: 'k6 is script-first: you write load scenarios in JavaScript and run them from the CLI, which suits engineers who want tests in version control. Flasqo generates scenarios automatically from your API and bundles functional, contract, security and chaos testing in the same platform rather than performance alone.',
    },
    {
      q: 'Is k6 free?',
      a: 'The k6 open-source binary is free under the AGPL-3.0 licence. Grafana Cloud k6 is the commercial hosted product with paid tiers for distributed load, longer retention and team features.',
    },
    {
      q: 'Which should I choose for load testing?',
      a: 'Choose k6 if your team is comfortable writing JavaScript and wants performance tests reviewed as code. Choose Flasqo if you want load testing without writing scripts, or you also need functional, contract and chaos coverage without adopting several tools.',
    },
  ],

  '/compare/flasqo-vs-apidog/': [
    {
      q: 'What is the difference between Flasqo and Apidog?',
      a: 'Apidog is an all-in-one API design platform — specification editing, mock servers, documentation and testing in one workspace. Flasqo is testing-first: it does not author your API design, it generates and runs the test suite, including load, chaos and fuzz testing that design suites generally do not cover.',
    },
    {
      q: 'Which is better for a team that already has an OpenAPI spec?',
      a: 'Both consume a spec. Apidog is the better fit if you want the spec, mocks and docs maintained in one place. Flasqo is the better fit if the spec already lives in your repository and what you are missing is comprehensive automated test coverage on top of it.',
    },
    {
      q: 'Is Apidog free?',
      a: 'Apidog offers a free tier with paid plans for larger teams and advanced features. Check their current pricing page for the exact limits, as vendor tiers change frequently.',
    },
  ],

  '/compare/free-api-testing-tools/': [
    {
      q: 'What is the best free API testing tool?',
      a: 'It depends which job you need done. For a free request client, Hoppscotch and Bruno are the strongest. For free load testing, JMeter and open-source k6. For a free suite that generates its own tests across functional, load, security and chaos, Flasqo. None of these require a credit card.',
    },
    {
      q: 'Which API testing tools are free but not really free?',
      a: 'Watch for three patterns: time-limited trials presented as free plans, free tiers capped at a single user so no team can actually use them, and monthly run limits low enough that ordinary CI use exhausts them within days. The limit that matters is usually seats or runs, not features.',
    },
    {
      q: 'Are open-source API testing tools good enough for production?',
      a: 'Yes for most teams. JMeter, k6, Bruno and Hoppscotch are all used in production at scale. The real cost is time: open-source tools generally require you to write and maintain the test cases yourself, which is the largest single expense in API testing.',
    },
    {
      q: 'Is Postman still free?',
      a: 'Postman retains a free tier, but it has tightened over time and now constrains seats and monthly runs in ways that push active teams toward a paid plan. Check their pricing page for current limits before committing a team to it.',
    },
  ],
};

export default FAQS;
