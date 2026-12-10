import React, { useCallback, useEffect, useState } from 'react';
import { Lock, Save, Trash2, X } from 'lucide-react';
import {
  AUTH_TYPE_LABELS, createApiProfile, deleteApiProfile, isProfileAuth,
  listApiProfiles, onApiProfilesChanged, profileRef,
} from '../lib/apiProfiles.js';

/**
 * "Saved APIs" — the same control in every testing module.
 *
 * Pick a saved API to fill in the module's URL and authentication, or save what
 * is currently typed so it never has to be typed again. Credentials of a saved
 * API stay encrypted on the server; the module only holds a reference.
 *
 * Props
 *   baseUrl   the module's current target URL
 *   auth      the module's current auth config (any module's shape, or a profile reference)
 *   onUse     ({ baseUrl, auth }) => void — a saved API was chosen (auth is the reference)
 *   onClear   () => void — stop using the saved API; the module goes back to manual auth
 *   urlLabel  what the module calls its URL field, for the hint text (default "URL")
 *   compact   stack the controls vertically, for narrow side panels
 *   saveable  false on pages with no authentication fields of their own (they take
 *             headers), where there would be nothing but a URL to save
 */
export default function ApiProfileBar({ baseUrl, auth, onUse, onClear, urlLabel = 'URL', compact = false, saveable = true, className = '' }) {
  const [profiles, setProfiles] = useState([]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    listApiProfiles().then(setProfiles).catch(() => setProfiles([]));
  }, []);

  useEffect(() => {
    load();
    return onApiProfilesChanged(load);
  }, [load]);

  const active = isProfileAuth(auth) ? auth : null;
  const activeProfile = active ? profiles.find((p) => p.profile_id === active.profile_id) : null;
  const canSave = !active && !!(baseUrl || '').trim();

  const choose = (profileId) => {
    setError('');
    const p = profiles.find((x) => x.profile_id === profileId);
    if (p) onUse({ baseUrl: p.base_url, auth: profileRef(p) });
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError('');
    try {
      const p = await createApiProfile({ name: trimmed, baseUrl: (baseUrl || '').trim(), auth });
      setNaming(false);
      setName('');
      onUse({ baseUrl: p.base_url, auth: profileRef(p) });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!active) return;
    if (!window.confirm(`Delete the saved API "${active.profile_name}"? Flows, suites and scenarios that use it will need new credentials.`)) return;
    setBusy(true);
    setError('');
    try {
      await deleteApiProfile(active.profile_id);
      onClear();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const row = compact ? 'flex flex-col items-stretch gap-2' : 'flex flex-wrap items-center gap-2';
  const grow = compact ? 'w-full min-w-0' : 'flex-1 min-w-[10rem]';
  const field = 'px-3 py-2 bg-slate-900/60 border border-slate-700/70 rounded-lg text-sm text-white placeholder-slate-500 outline-none focus:border-blue-500/60';
  const ghost = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-600/60 text-slate-300 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className={`rounded-xl border border-slate-700/60 bg-slate-800/40 ${compact ? 'p-2' : 'p-3'} ${className}`} data-testid="api-profile-bar">
      {active ? (
        <div className={row}>
          <p className={`text-slate-200 min-w-0 flex-1 ${compact ? 'text-xs leading-relaxed' : 'text-sm'}`}>
            <Lock size={compact ? 12 : 14} className="inline-block text-emerald-400 mr-1.5 -mt-0.5" />
            Using saved API <span className="font-semibold text-white break-words">{active.profile_name || 'saved API'}</span>
            <span className="text-slate-400">
              {' '}· {AUTH_TYPE_LABELS[(activeProfile || active).auth_type] || 'credentials'} · credentials stay encrypted on the server
            </span>
          </p>
          <button type="button" className={ghost} onClick={onClear} disabled={busy}>
            <X size={12} /> {compact ? 'Enter manually' : 'Enter credentials manually'}
          </button>
          <button type="button" className={ghost} onClick={remove} disabled={busy} title="Delete this saved API">
            <Trash2 size={12} /> Delete
          </button>
        </div>
      ) : naming ? (
        <div className={row}>
          <input
            autoFocus
            className={`${field} ${grow}`}
            placeholder="Name this API, e.g. Orders API (staging)"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setNaming(false); }}
          />
          <button type="button" className={ghost} onClick={save} disabled={busy || !name.trim()}>
            <Save size={12} /> {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className={ghost} onClick={() => { setNaming(false); setError(''); }} disabled={busy}>
            Cancel
          </button>
        </div>
      ) : (
        <div className={row}>
          <select
            className={`${field} ${grow}`}
            value=""
            onChange={(e) => choose(e.target.value)}
            aria-label="Saved APIs"
          >
            <option value="">
              {!profiles.length ? 'No saved APIs yet'
                : compact ? `Saved APIs (${profiles.length})`
                : `Saved APIs (${profiles.length}) — pick one to fill in the ${urlLabel} and authentication`}
            </option>
            {profiles.map((p) => (
              <option key={p.profile_id} value={p.profile_id}>
                {p.name}{p.base_url ? ` — ${p.base_url}` : ''} ({AUTH_TYPE_LABELS[p.auth_type] || p.auth_type})
              </option>
            ))}
          </select>
          {saveable && (
            <button
              type="button" className={ghost} disabled={!canSave}
              onClick={() => { setNaming(true); setError(''); }}
              title={canSave ? 'Save this URL and authentication for every module' : `Enter the ${urlLabel} first`}
            >
              <Save size={12} /> Save this API
            </button>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
    </div>
  );
}
