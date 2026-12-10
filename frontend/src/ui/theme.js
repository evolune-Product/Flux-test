import { useSyncExternalStore } from 'react';

// Theme: 'dark' (default) or 'light'. The value lives on <html data-theme>,
// which index.html sets before first paint, and is remembered per browser.
const KEY = 'flasqo_theme';
const EVENT = 'flasqo-theme';

export function getTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function setTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(KEY, next); } catch { /* storage blocked: applies for this visit only */ }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange) {
  // 'storage' keeps other open tabs in step.
  const onStorage = (e) => {
    if (e.key !== KEY) return;
    document.documentElement.dataset.theme = e.newValue === 'light' ? 'light' : 'dark';
    onChange();
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => 'dark');
  return [theme, setTheme];
}
