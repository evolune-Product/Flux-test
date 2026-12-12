import React, { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { LogOut, Moon, PanelLeft, Search, Settings, Sun, WifiOff, X } from 'lucide-react';
import { openCommandBar } from '../lib/commands.js';
import { IconButton, cx, useTheme } from '../ui';
import { SECTIONS, sectionFor } from './nav';
import { ShellContext, ShellSidebarContext } from './ShellContext';
import { useOpenTabs } from './useOpenTabs';

/**
 * AppShell — the frame every signed-in page sits in.
 *
 *   header      logo · search · theme · account
 *   rail        the sections (Home, Testing, Shield, Release, History)
 *   sidebar     the pages of the current section
 *   tab strip   the pages you have open
 *   status bar  sidebar switch and shortcuts
 *
 * The frame is fixed and the document scrolls, so pages keep their own
 * scrolling and sticky parts. Sizes come from the --fq-*-h variables in
 * index.css; pages use --fq-page-h for "the height left for me".
 */

const SIDEBAR_KEY = 'flasqo_sidebar';

function readSidebarOpen() {
  try { return localStorage.getItem(SIDEBAR_KEY) !== 'closed'; } catch { return true; }
}

function Header({ user, onLogout }) {
  const [theme, setTheme] = useTheme();
  const initial = user?.username?.charAt(0).toUpperCase() || '';
  return (
    <header className="fixed inset-x-0 top-0 z-[60] flex h-[var(--fq-header-h)] items-center gap-3 border-b border-fq-line bg-fq-app px-3">
      <Link to="/" aria-label="Flasqo home" className="flex w-[52px] shrink-0 items-center justify-center overflow-hidden">
        <img src="/flasqo-logo.png" alt="Flasqo" className="fq-logo h-9 w-auto scale-150 object-contain" />
      </Link>
      <span className="hidden text-sm font-semibold tracking-wide sm:inline">Flasqo</span>

      <button
        type="button"
        onClick={openCommandBar}
        className="mx-auto flex h-[30px] w-full max-w-md items-center gap-2 rounded border border-fq-line-strong bg-fq-panel px-2.5 text-left text-fq-muted transition-colors hover:border-fq-focus focus-visible:outline-2 focus-visible:outline-fq-focus"
      >
        <Search size={14} aria-hidden="true" />
        <span className="flex-1 truncate">Search or run a command</span>
        <kbd className="rounded-[3px] border border-fq-line-strong px-1.5 font-fq-mono text-[11px]">Ctrl K</kbd>
      </button>

      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </IconButton>
        <Link
          to="/settings"
          title="Settings"
          className="flex h-8 items-center gap-2 rounded px-1.5 text-fq-text transition-colors hover:bg-fq-raised focus-visible:outline-2 focus-visible:outline-fq-focus"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-fq-selected text-xs font-semibold">{initial}</span>
          <span className="hidden max-w-[10rem] truncate md:inline">{user?.username}</span>
        </Link>
        {onLogout && <IconButton label="Log out" onClick={onLogout}><LogOut size={16} /></IconButton>}
      </div>
    </header>
  );
}

function Rail({ activeSection }) {
  return (
    <nav
      aria-label="Sections"
      className="fixed bottom-[var(--fq-status-h)] left-0 top-[var(--fq-header-h)] z-50 flex w-[var(--fq-rail-w)] flex-col gap-0.5 overflow-y-auto border-r border-fq-line bg-fq-app px-1 py-2"
    >
      {SECTIONS.map((section) => {
        const active = section.id === activeSection;
        return (
          <Link
            key={section.id}
            to={section.to}
            aria-current={active ? 'true' : undefined}
            className={cx(
              'flex flex-col items-center gap-1 rounded py-2 text-[10.5px] transition-colors focus-visible:outline-2 focus-visible:outline-fq-focus',
              active ? 'bg-fq-raised text-fq-text' : 'text-fq-muted hover:bg-fq-raised hover:text-fq-text',
            )}
          >
            <section.Icon size={18} strokeWidth={1.6} aria-hidden="true" />
            {section.label}
          </Link>
        );
      })}
      <Link
        to="/settings"
        className="mt-auto flex flex-col items-center gap-1 rounded py-2 text-[10.5px] text-fq-muted transition-colors hover:bg-fq-raised hover:text-fq-text focus-visible:outline-2 focus-visible:outline-fq-focus"
      >
        <Settings size={18} strokeWidth={1.6} aria-hidden="true" />
        Settings
      </Link>
    </nav>
  );
}

function Sidebar({ section, custom, slotRef }) {
  // A page that claimed the sidebar fills this element through a portal.
  if (custom) {
    return (
      <aside
        ref={slotRef}
        aria-label="Workspace"
        className="fixed bottom-[var(--fq-status-h)] left-[var(--fq-rail-w)] top-[var(--fq-header-h)] z-50 hidden w-[var(--fq-sidebar-w)] flex-col overflow-hidden border-r border-fq-line bg-fq-panel lg:flex"
      />
    );
  }
  return (
    <aside
      aria-label={`${section.label} pages`}
      className="fixed bottom-[var(--fq-status-h)] left-[var(--fq-rail-w)] top-[var(--fq-header-h)] z-50 hidden w-[var(--fq-sidebar-w)] flex-col overflow-y-auto border-r border-fq-line bg-fq-panel lg:flex"
    >
      <div className="border-b border-fq-line px-3 py-2.5 text-xs font-semibold">{section.label}</div>
      <div className="flex flex-col gap-3 px-1.5 py-2.5">
        {section.groups.map((group) => (
          <div key={group.label}>
            <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-fq-muted">{group.label}</div>
            {group.pages.map((page) => (
              <NavLink
                key={page.to}
                to={page.to}
                className={({ isActive }) => cx(
                  'flex h-7 items-center rounded px-2 text-[12.5px] transition-colors focus-visible:outline-2 focus-visible:outline-fq-focus',
                  isActive ? 'bg-fq-selected text-fq-text' : 'text-fq-soft hover:bg-fq-raised hover:text-fq-text',
                )}
              >
                {page.label}
              </NavLink>
            ))}
          </div>
        ))}
      </div>
    </aside>
  );
}

function TabStrip({ tabs, activeTo, onClose, onHome }) {
  return (
    <div className="sticky top-[var(--fq-header-h)] z-40 flex h-[var(--fq-tabs-h)] items-stretch overflow-x-auto border-b border-fq-line bg-fq-app">
      <Link
        to="/"
        aria-current={onHome ? 'page' : undefined}
        className={cx(
          'flex shrink-0 items-center border-r border-fq-line px-3 text-[12.5px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fq-focus',
          onHome ? 'bg-fq-panel text-fq-text shadow-[inset_0_2px_0_var(--fq-focus)]' : 'text-fq-muted hover:text-fq-text',
        )}
      >
        Home
      </Link>
      {tabs.map((tab) => {
        const active = tab.to === activeTo;
        return (
          <div
            key={tab.to}
            className={cx(
              'group flex shrink-0 items-center border-r border-fq-line text-[12.5px]',
              active ? 'bg-fq-panel text-fq-text shadow-[inset_0_2px_0_var(--fq-focus)]' : 'text-fq-muted hover:text-fq-text',
            )}
          >
            <Link to={tab.to} aria-current={active ? 'page' : undefined} className="flex h-full items-center pl-3 pr-1.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fq-focus">
              {tab.tab}
            </Link>
            <button
              type="button"
              aria-label={`Close ${tab.tab}`}
              onClick={() => onClose(tab.to)}
              className={cx(
                'mr-1.5 flex h-5 w-5 items-center justify-center rounded text-fq-muted hover:bg-fq-raised hover:text-fq-text focus-visible:outline-2 focus-visible:outline-fq-focus',
                active ? 'opacity-100' : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100',
              )}
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function subscribeOnline(notify) {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
}

function StatusBar({ canToggleSidebar, sidebarOpen, onToggleSidebar }) {
  const link = 'rounded px-1 hover:text-fq-text focus-visible:outline-2 focus-visible:outline-fq-focus';
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  return (
    <footer className="fixed inset-x-0 bottom-0 z-[60] flex h-[var(--fq-status-h)] items-center justify-between gap-3 border-t border-fq-line bg-fq-app px-2 text-[11.5px] text-fq-muted">
      <div className="flex items-center gap-3">
        {canToggleSidebar && (
          <button type="button" onClick={onToggleSidebar} aria-pressed={sidebarOpen} className={cx(link, 'hidden items-center gap-1.5 lg:inline-flex')}>
            <PanelLeft size={13} aria-hidden="true" />
            {sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          </button>
        )}
        <Link to="/history" className={link}>Recent runs</Link>
        <Link to="/schedules" className={link}>Schedules</Link>
        {!online && (
          <span role="status" className="inline-flex items-center gap-1.5 text-fq-warn">
            <WifiOff size={13} aria-hidden="true" />
            Offline — runs and saved data need a connection
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <Link to="/ci-trigger" className={link}>CI/CD</Link>
        <Link to="/help/account" className={link}>Help</Link>
      </div>
    </footer>
  );
}

export default function AppShell({ user, onLogout, children }) {
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(readSidebarOpen);
  const { tabs, activeTo, close } = useOpenTabs();

  const activeSection = sectionFor(pathname);
  const section = SECTIONS.find((item) => item.id === activeSection);
  const [sidebarEl, setSidebarEl] = useState(null);
  const [claimed, setClaimed] = useState(false);
  const claim = useCallback(() => {
    setClaimed(true);
    return () => setClaimed(false);
  }, []);
  const sidebarSlot = useMemo(() => ({ element: sidebarEl, claim }), [sidebarEl, claim]);

  const hasSidebar = claimed || Boolean(section && section.groups.length > 0);
  const showSidebar = hasSidebar && sidebarOpen;

  const toggleSidebar = () => {
    setSidebarOpen((open) => {
      try { localStorage.setItem(SIDEBAR_KEY, open ? 'closed' : 'open'); } catch { /* storage blocked */ }
      return !open;
    });
  };

  return (
    <ShellContext.Provider value={true}>
    <ShellSidebarContext.Provider value={sidebarSlot}>
      <div className="fq-shell min-h-screen bg-fq-app font-fq text-[13px] text-fq-text">
        <Header user={user} onLogout={onLogout} />
        <Rail activeSection={activeSection} />
        {showSidebar && <Sidebar section={section} custom={claimed} slotRef={setSidebarEl} />}
        <div
          className={cx(
            'min-w-0 pb-[var(--fq-status-h)] pl-[var(--fq-rail-w)] pt-[var(--fq-header-h)]',
            showSidebar && 'lg:pl-[calc(var(--fq-rail-w)+var(--fq-sidebar-w))]',
          )}
        >
          <TabStrip tabs={tabs} activeTo={activeTo} onClose={close} onHome={pathname === '/'} />
          {children}
        </div>
        <StatusBar canToggleSidebar={hasSidebar} sidebarOpen={sidebarOpen} onToggleSidebar={toggleSidebar} />
      </div>
    </ShellSidebarContext.Provider>
    </ShellContext.Provider>
  );
}
