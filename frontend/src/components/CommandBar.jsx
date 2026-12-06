import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarClock, CheckCircle2, CornerDownLeft, Loader2, Play, Search, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { COMMAND_PLACES, OPEN_COMMAND_BAR_EVENT } from '../lib/commands.js';

/**
 * CommandBar — Ctrl/Cmd+K from anywhere in the app.
 *
 * Typing filters the list of places. Pressing Enter on a sentence that is not
 * a place ("run the checkout suite", "can I ship api.example.com?") asks the
 * server what it means. The server only describes one allowed action; anything
 * that runs or changes something is shown first and needs a second Enter.
 */

function routeWithUrl(route, url) {
  if (!url) return route;
  return `${route}${route.includes('?') ? '&' : '?'}url=${encodeURIComponent(url)}`;
}

function changeSummary(change) {
  if (!change || change.first_run) return 'First recorded run of this suite.';
  const parts = [];
  if (change.newly_failing?.length) parts.push(`${change.newly_failing.length} newly failing`);
  if (change.fixed?.length) parts.push(`${change.fixed.length} fixed`);
  if (change.added?.length) parts.push(`${change.added.length} added`);
  if (change.removed?.length) parts.push(`${change.removed.length} removed`);
  return parts.length ? `Since the previous run: ${parts.join(', ')}.` : 'No change since the previous run.';
}

export default function CommandBar() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [cursor, setCursor] = useState(0);
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState(null);   // an action waiting for a second Enter
  const [outcome, setOutcome] = useState(null);     // { ok, message, to?, toLabel? }
  const inputRef = useRef(null);

  const reset = useCallback(() => {
    setText(''); setCursor(0); setBusy(false); setProposal(null); setOutcome(null);
  }, []);
  const close = useCallback(() => { setOpen(false); reset(); }, [reset]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_COMMAND_BAR_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_COMMAND_BAR_EVENT, onOpen);
    };
  }, []);

  useEffect(() => { if (open) inputRef.current?.focus(); else reset(); }, [open, reset]);

  const matches = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return COMMAND_PLACES;
    return COMMAND_PLACES.filter((p) => `${p.label} ${p.hint}`.toLowerCase().includes(q));
  }, [text]);

  const go = (to) => { close(); navigate(to); };

  const carryOut = async (action) => {
    setBusy(true);
    setOutcome(null);
    try {
      if (action.action === 'run_suite') {
        const res = await apiFetch('/schedules/run-suite', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ suite_id: action.suite_id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'The suite could not be run.');
        setOutcome({
          ok: data.status === 'passed',
          message: `“${data.suite_name}”: ${data.passed} of ${data.total} passed. ${changeSummary(data.change)}`,
          to: '/history', toLabel: 'Open Test History',
        });
      } else if (action.action === 'schedule_suite') {
        const res = await apiFetch('/schedules', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ suite_id: action.suite_id, interval: action.interval }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'The schedule could not be saved.');
        setOutcome({ ok: true, message: `“${data.suite_name}” will now run ${data.interval}.`, to: '/schedules', toLabel: 'Open Schedules' });
      }
      setProposal(null);
    } catch (err) {
      setOutcome({ ok: false, message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const interpret = async () => {
    setBusy(true);
    setOutcome(null);
    try {
      const res = await apiFetch('/command/interpret', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(res.status === 429 ? 'Too many commands in a minute. Wait a moment.' : 'That could not be understood.');
      if (data.action === 'navigate') return go(routeWithUrl(data.route, data.url));
      if (data.action === 'release') return go(`/release?host=${encodeURIComponent(data.host)}`);
      if (data.action === 'run_suite' || data.action === 'schedule_suite') { setProposal(data); return undefined; }
      setOutcome({ ok: false, message: data.label || 'That did not match anything.' });
    } catch (err) {
      setOutcome({ ok: false, message: err.message });
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); if (proposal) setProposal(null); else close(); return; }
    if (busy) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, matches.length - 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (proposal) { carryOut(proposal); return; }
    // A sentence goes to the interpreter; a word that filters the list picks from it.
    const isSentence = text.trim().split(/\s+/).length > 1 || /[./:]/.test(text);
    if (matches.length && !isSentence) { go(matches[Math.min(cursor, matches.length - 1)].to); return; }
    if (text.trim()) interpret();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center bg-slate-950/70 backdrop-blur-sm px-4 pt-[14vh]"
         onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-modal="true" aria-label="Command bar" data-testid="command-bar"
           className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-700/60 px-4">
          {busy ? <Loader2 size={18} className="animate-spin text-blue-300" /> : <Search size={18} className="text-slate-500" />}
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => { setText(e.target.value); setCursor(0); setProposal(null); setOutcome(null); }}
            onKeyDown={onKeyDown}
            placeholder="Go somewhere, or say what you want: “run the checkout suite”, “can I ship api.example.com?”"
            aria-label="Command"
            className="w-full bg-transparent py-4 text-sm text-white placeholder-slate-500 outline-none"
          />
          <kbd className="hidden flex-shrink-0 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-500 sm:inline">Esc</kbd>
        </div>

        {proposal && (
          <div className="flex items-center gap-3 border-b border-slate-700/60 bg-blue-500/10 px-4 py-3" data-testid="command-proposal">
            {proposal.action === 'run_suite' ? <Play size={16} className="text-blue-300" /> : <CalendarClock size={16} className="text-blue-300" />}
            <p className="flex-1 text-sm text-slate-100">{proposal.label}</p>
            <button type="button" disabled={busy} onClick={() => carryOut(proposal)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50">
              {busy ? 'Working…' : <>Confirm <CornerDownLeft size={12} /></>}
            </button>
          </div>
        )}

        {outcome && (
          <div className={`flex items-start gap-3 border-b border-slate-700/60 px-4 py-3 ${outcome.ok ? 'bg-emerald-500/10' : 'bg-slate-800/60'}`}
               data-testid="command-outcome">
            {outcome.ok ? <CheckCircle2 size={16} className="mt-0.5 text-emerald-300" /> : <XCircle size={16} className="mt-0.5 text-amber-300" />}
            <p className="flex-1 text-sm text-slate-100">{outcome.message}</p>
            {outcome.to && (
              <button type="button" onClick={() => go(outcome.to)}
                      className="inline-flex flex-shrink-0 items-center gap-1 text-xs font-semibold text-blue-300 hover:text-white">
                {outcome.toLabel} <ArrowRight size={12} />
              </button>
            )}
          </div>
        )}

        {!proposal && !(outcome && matches.length === 0) && (
          <ul className="max-h-[46vh] overflow-y-auto py-2" role="listbox" aria-label="Places">
            {matches.map((p, i) => (
              <li key={p.to} role="option" aria-selected={i === cursor}>
                <button type="button" onMouseEnter={() => setCursor(i)} onClick={() => go(p.to)}
                        className={`flex w-full items-center justify-between gap-4 px-4 py-2 text-left ${i === cursor ? 'bg-white/5' : ''}`}>
                  <span className="text-sm font-medium text-slate-100">{p.label}</span>
                  <span className="truncate text-xs text-slate-500">{p.hint}</span>
                </button>
              </li>
            ))}
            {matches.length === 0 && !outcome && (
              <li className="px-4 py-3 text-sm text-slate-400">
                Press <kbd className="rounded border border-slate-700 px-1 text-[11px]">Enter</kbd> to work out what “{text.trim()}” means.
              </li>
            )}
          </ul>
        )}

        <p className="border-t border-slate-700/60 px-4 py-2 text-[11px] text-slate-500">
          Nothing runs without a second Enter. Sentences are matched by rules first; only unmatched ones go to the AI.
        </p>
      </div>
    </div>
  );
}
