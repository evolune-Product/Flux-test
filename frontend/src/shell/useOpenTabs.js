import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { pageFor } from './nav';

// The tab strip: one tab per page opened in this browser tab, in the order
// they were opened. Kept in sessionStorage so a reload keeps them.
const KEY = 'flasqo_open_tabs';
const MAX_TABS = 8;

function load() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((to) => pageFor(to)) : [];
  } catch {
    return [];
  }
}

export function useOpenTabs() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(load);
  const current = pageFor(pathname);

  useEffect(() => {
    if (!current) return;
    setOpen((list) => {
      if (list.includes(current.to)) return list;
      // Over the limit: the oldest tab makes room.
      return [...list, current.to].slice(-MAX_TABS);
    });
  }, [current]);

  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify(open)); } catch { /* storage blocked */ }
  }, [open]);

  const close = useCallback((to) => {
    const index = open.indexOf(to);
    const next = open.filter((item) => item !== to);
    setOpen(next);
    // Closing the page you are on moves to its neighbour, or the hub.
    if (current?.to === to) navigate(next[Math.min(index, next.length - 1)] || '/');
  }, [open, current, navigate]);

  return {
    tabs: open.map((to) => pageFor(to)).filter(Boolean),
    activeTo: current?.to || null,
    close,
  };
}
