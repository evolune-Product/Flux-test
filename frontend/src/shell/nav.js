import { FlaskConical, History, Home, Rocket, Send, ShieldCheck } from 'lucide-react';

// The app's navigation, in one place. The rail shows the sections; the sidebar
// shows the groups and pages of the section you are in; the tab strip names
// each open page with its `tab` label. A page keeps the route it always had.
export const SECTIONS = [
  { id: 'home', label: 'Home', Icon: Home, to: '/', groups: [] },
  {
    // The workbench fills the sidebar itself, with collections and history.
    id: 'requests', label: 'Requests', Icon: Send, to: '/workbench',
    groups: [],
    pages: [{ label: 'Requests', tab: 'Requests', to: '/workbench' }],
  },
  {
    id: 'testing', label: 'Testing', Icon: FlaskConical, to: '/functional',
    groups: [
      { label: 'API testing', pages: [
        { label: 'REST', tab: 'REST testing', to: '/functional' },
        { label: 'GraphQL', tab: 'GraphQL', to: '/graphql' },
      ] },
      { label: 'Scan', pages: [
        { label: 'Discover', tab: 'Discover', to: '/auto-discovery' },
        { label: 'Health checks', tab: 'Health checks', to: '/smoke' },
      ] },
      { label: 'Changes', pages: [
        { label: 'Baselines', tab: 'Baselines', to: '/regression' },
        { label: 'Contracts', tab: 'Contracts', to: '/contract' },
      ] },
      { label: 'Flows', pages: [
        { label: 'Canvas', tab: 'Flow canvas', to: '/flow-builder' },
        { label: 'Multi-service', tab: 'Multi-service flows', to: '/integration' },
      ] },
      { label: 'Load', pages: [
        { label: 'Load test', tab: 'Load', to: '/performance' },
      ] },
      { label: 'Whole site', pages: [
        { label: 'URL scan', tab: 'URL scan', to: '/fullsend' },
      ] },
      { label: 'Explore', pages: [
        { label: 'Chaos', tab: 'Chaos', to: '/chaos' },
        { label: 'Vibe', tab: 'Vibe', to: '/vibe-testing' },
      ] },
    ],
  },
  {
    id: 'shield', label: 'Shield', Icon: ShieldCheck, to: '/shield',
    groups: [],
    pages: [{ label: 'Shield', tab: 'Shield', to: '/shield' }],
  },
  {
    id: 'release', label: 'Release', Icon: Rocket, to: '/release',
    groups: [
      { label: 'Release', pages: [
        { label: 'Overview', tab: 'Release overview', to: '/release' },
        { label: 'Production Gate', tab: 'Production Gate', to: '/prod-gate' },
        { label: 'Schedules', tab: 'Schedules', to: '/schedules' },
        { label: 'CI/CD', tab: 'CI/CD', to: '/ci-trigger' },
      ] },
    ],
  },
  {
    id: 'history', label: 'History', Icon: History, to: '/history',
    groups: [],
    pages: [{ label: 'History', tab: 'History', to: '/history' }],
  },
];

// Pages reached from the header, not the rail.
const OTHER_PAGES = [{ label: 'Settings', tab: 'Settings', to: '/settings' }];

const PAGES = [
  ...SECTIONS.flatMap((section) => [
    ...(section.pages || []),
    ...section.groups.flatMap((group) => group.pages),
  ].map((page) => ({ ...page, section: section.id }))),
  ...OTHER_PAGES.map((page) => ({ ...page, section: null })),
];

/** The page a path belongs to ("/shield/report/7" belongs to "/shield"), or null. */
export function pageFor(pathname) {
  return PAGES.find((page) => pathname === page.to || pathname.startsWith(`${page.to}/`)) || null;
}

/** The section a path belongs to; the hub is "home". */
export function sectionFor(pathname) {
  if (pathname === '/') return 'home';
  return pageFor(pathname)?.section || null;
}
