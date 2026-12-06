// The merged testing areas and the pages (tabs) inside each.
// Every page of an area renders <AreaTabs tabs={...} /> with its area's list,
// so the tabs are identical on all of them. Each tab keeps its own route, which
// is why old links and bookmarks still work.

export const TEST_AREA_TABS = [
  { label: 'REST', to: '/functional', hint: 'Functional, security and fuzz tests for REST APIs' },
  { label: 'GraphQL', to: '/graphql', hint: 'Schema introspection, query generation and N+1 detection' },
];

// Find what is there, then keep checking that it is up.
export const SCAN_AREA_TABS = [
  { label: 'Discover', to: '/auto-discovery', hint: 'Find the endpoints of an API from its spec, well-known paths or by crawling' },
  { label: 'Health checks', to: '/smoke', hint: 'Check that each endpoint answers with the expected status, in time' },
];

// Both compare today's API with something saved earlier.
export const CHANGES_AREA_TABS = [
  { label: 'Baselines', to: '/regression', hint: 'Compare live responses with a saved baseline to catch unintended changes' },
  { label: 'Contracts', to: '/contract', hint: 'Verify a provider still honours the contract its consumers rely on' },
];

// How the API behaves under pressure. Both currently send their requests from
// the browser; the Resilience tab simulates failures on the client side and does
// not inject anything into the target.
export const LOAD_AREA_TABS = [
  { label: 'Performance', to: '/performance', hint: 'Response time, load, stress, spike and endurance runs' },
  { label: 'Resilience (simulated)', to: '/chaos', hint: 'Simulated latency, errors and timeouts to see how a client copes' },
];

// Two views of the same engine: an ordered chain of requests passing variables forward.
export const FLOW_AREA_TABS = [
  { label: 'Canvas', to: '/flow-builder', hint: 'Draw a flow against one API by connecting request nodes' },
  { label: 'Multi-service', to: '/integration', hint: 'List the steps of a scenario that crosses several services' },
];

// "Can I ship?" — the verdict, the gate that produces a deploy decision, and the pipeline hook.
export const RELEASE_AREA_TABS = [
  { label: 'Overview', to: '/release', hint: 'Release verdict for an API from everything already run' },
  { label: 'Production Gate', to: '/prod-gate', hint: 'Run the pre-deployment suites and get a deploy decision' },
  { label: 'Schedules', to: '/schedules', hint: 'Re-run saved suites on a timer and see what changed' },
  { label: 'CI/CD', to: '/ci-trigger', hint: 'API keys, pipeline snippets and run history' },
];
