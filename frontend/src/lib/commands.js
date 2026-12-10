// Shared by the command bar and the things that open it.

export const OPEN_COMMAND_BAR_EVENT = 'flasqo:open-command-bar';

export function openCommandBar() {
  window.dispatchEvent(new Event(OPEN_COMMAND_BAR_EVENT));
}

// The places the command bar lists before anything is typed.
export const COMMAND_PLACES = [
  { label: 'Requests', to: '/workbench', hint: 'Build, send and save requests; collections and environments' },
  { label: 'Release overview', to: '/release', hint: 'Can this API ship?' },
  { label: 'Scan', to: '/auto-discovery', hint: 'Discover endpoints, check health' },
  { label: 'API Testing', to: '/functional', hint: 'REST, fuzz and GraphQL tests' },
  { label: 'Flows', to: '/flow-builder', hint: 'Multi-step scenarios' },
  { label: 'Changes', to: '/regression', hint: 'Baselines and contracts' },
  { label: 'Load', to: '/performance', hint: 'Behaviour under pressure' },
  { label: 'Shield', to: '/shield', hint: 'OWASP API Top 10 security scans' },
  { label: 'Production Gate', to: '/prod-gate', hint: 'Pre-deployment suites and a deploy decision' },
  { label: 'Schedules', to: '/schedules', hint: 'Suites that re-run on a timer' },
  { label: 'CI/CD', to: '/ci-trigger', hint: 'API keys and pipeline snippets' },
  { label: 'Test History', to: '/history', hint: 'Every past run, and tickets' },
  { label: 'Chaos Testing', to: '/chaos', hint: 'Simulated failures and a resilience score' },
  { label: 'Vibe Testing', to: '/vibe-testing', hint: 'Exploratory test ideas from a site, screenshot or code' },
  { label: 'Settings', to: '/settings', hint: 'Profile, password, GitHub and Jira, saved APIs' },
  { label: 'All modules', to: '/', hint: 'The hub' },
];
