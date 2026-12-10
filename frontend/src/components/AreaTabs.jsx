import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useInShell } from '../shell/ShellContext';

/**
 * AreaTabs — the tab row at the top of a merged testing area.
 *
 * Several former modules now live in one area (for example REST and GraphQL
 * under "API Testing"). Each keeps its own route, so links and bookmarks keep
 * working; this row is what makes them read as one place.
 *
 * tabs: [{ label, to, hint?, match?: [extra paths that also count as this tab] }]
 */
export default function AreaTabs({ tabs, className = '' }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isActive = (tab) => pathname === tab.to || (tab.match || []).includes(pathname);
  // In the app shell the sidebar already lists an area's pages.
  const inShell = useInShell();
  if (inShell) return null;

  return (
    <div role="tablist" aria-label="Area sections"
         className={`inline-flex flex-shrink-0 items-center gap-1 rounded-xl border border-slate-700/60 bg-slate-900/50 p-1 ${className}`}>
      {tabs.map((tab) => {
        const active = isActive(tab);
        return (
          <button
            key={tab.to}
            type="button"
            role="tab"
            aria-selected={active}
            title={tab.hint}
            onClick={() => { if (!active) navigate(tab.to); }}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
              active ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
