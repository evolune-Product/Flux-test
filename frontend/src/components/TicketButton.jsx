import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Ticket, X } from 'lucide-react';
import { apiFetch } from '../lib/api.js';

/**
 * TicketButton — turn a failing run from Test History into a GitHub or Jira issue.
 *
 * Shows the ticket link when one already exists (pass `tickets`, the user's
 * tickets for this run). Otherwise opens a dialog with the exact text that will
 * be sent, which the server builds from the run: counts, the names of the
 * failing checks and a short reason each, never response bodies or credentials.
 */

async function readJson(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : `Request failed (HTTP ${res.status}).`);
  return data;
}

const inputClass = 'w-full px-3 py-2 bg-fq-app border border-fq-line rounded text-[13px] text-fq-text placeholder:text-fq-disabled outline-none focus:border-fq-focus';

function TicketDialog({ sessionId, onClose, onCreated }) {
  const [settings, setSettings] = useState(null);
  const [preview, setPreview] = useState(null);
  const [provider, setProvider] = useState('github');
  const [title, setTitle] = useState('');
  const [repo, setRepo] = useState('');
  const [jira, setJira] = useState({ site_url: '', email: '', api_token: '', project_key: '', issue_type: 'Bug' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [s, p] = await Promise.all([
          apiFetch('/tickets/settings').then(readJson),
          apiFetch(`/tickets/preview?session_id=${encodeURIComponent(sessionId)}`).then(readJson),
        ]);
        if (!alive) return;
        setSettings(s); setPreview(p); setTitle(p.title); setRepo(s.github.repo || '');
        if (!s.github.connected && s.jira.configured) setProvider('jira');
      } catch (err) {
        if (alive) setError(err.message);
      }
    })();
    return () => { alive = false; };
  }, [sessionId]);

  const run = async (work) => {
    setBusy(true); setError('');
    try { await work(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const connectGithub = () => run(async () => {
    const data = await apiFetch(`/github/connect?redirect_path=${encodeURIComponent(window.location.pathname)}`).then(readJson);
    window.location.href = data.auth_url;
  });

  const saveJira = () => run(async () => {
    const s = await apiFetch('/tickets/settings/jira', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(jira),
    }).then(readJson);
    setSettings(s);
    setJira((j) => ({ ...j, api_token: '' }));
  });

  const disconnectJira = () => run(async () => {
    setSettings(await apiFetch('/tickets/settings/jira', { method: 'DELETE' }).then(readJson));
  });

  const create = () => run(async () => {
    if (provider === 'github' && repo.trim() !== (settings.github.repo || '')) {
      setSettings(await apiFetch('/tickets/settings/github', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ repo: repo.trim() }),
      }).then(readJson));
    }
    const ticket = await apiFetch('/tickets', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId, provider, title }),
    }).then(readJson);
    onCreated(ticket);
  });

  const githubReady = settings?.github.connected;
  const jiraReady = settings?.jira.configured;
  const canCreate = preview && title.trim() && (provider === 'github' ? githubReady && repo.trim() : jiraReady);

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-fq-scrim p-4 font-fq"
         onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Create ticket" data-testid="ticket-dialog"
           className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-md border border-fq-line bg-fq-panel p-4 text-left shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-fq-text">Create a ticket</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-fq-muted hover:text-fq-text"><X size={18} /></button>
        </div>

        {!settings && !error && <p className="mt-6 text-[13px] text-fq-muted flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}

        {settings && (
          <div className="mt-4 space-y-4">
            <div role="tablist" className="inline-flex gap-1 rounded border border-fq-line bg-fq-app p-1">
              {['github', 'jira'].map((p) => (
                <button key={p} type="button" role="tab" aria-selected={provider === p} onClick={() => { setProvider(p); setError(''); }}
                        className={`px-4 py-1.5 rounded text-[13px] font-semibold ${provider === p ? 'bg-fq-action text-fq-on-action' : 'text-fq-muted hover:text-fq-text'}`}>
                  {p === 'github' ? 'GitHub' : 'Jira'}
                </button>
              ))}
            </div>

            {provider === 'github' && (githubReady ? (
              <label className="block text-xs font-semibold text-fq-muted">
                Repository ({settings.github.username}’s GitHub is connected)
                <input className={`${inputClass} mt-1`} value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name" aria-label="Repository" />
              </label>
            ) : (
              <div className="rounded border border-fq-line bg-fq-app p-4">
                <p className="text-[13px] text-fq-soft">GitHub is not connected. Connecting lets Flasqo open issues in repositories you choose.</p>
                <button type="button" onClick={connectGithub} disabled={busy}
                        className="mt-3 px-3 py-1.5 rounded border border-fq-line-strong bg-fq-raised hover:bg-fq-selected text-xs font-semibold text-fq-text disabled:opacity-50">Connect GitHub</button>
              </div>
            ))}

            {provider === 'jira' && (jiraReady ? (
              <p className="text-[13px] text-fq-soft">
                Issues go to project <span className="font-semibold text-fq-text">{settings.jira.project_key}</span> on{' '}
                <span className="font-semibold text-fq-text">{settings.jira.site_url}</span> as {settings.jira.issue_type}.{' '}
                <button type="button" onClick={disconnectJira} disabled={busy} className="text-xs text-fq-muted underline hover:text-fq-text">Disconnect</button>
              </p>
            ) : (
              <div className="rounded border border-fq-line bg-fq-app p-4 space-y-2">
                <p className="text-[13px] text-fq-soft">Connect Jira once. The API token is encrypted and never shown again.</p>
                <input className={inputClass} placeholder="https://yourteam.atlassian.net" aria-label="Jira site" value={jira.site_url} onChange={(e) => setJira({ ...jira, site_url: e.target.value })} />
                <div className="grid grid-cols-2 gap-2">
                  <input className={inputClass} placeholder="Account email" aria-label="Jira email" value={jira.email} onChange={(e) => setJira({ ...jira, email: e.target.value })} />
                  <input className={inputClass} placeholder="API token" aria-label="Jira API token" type="password" autoComplete="off" value={jira.api_token} onChange={(e) => setJira({ ...jira, api_token: e.target.value })} />
                  <input className={inputClass} placeholder="Project key, e.g. API" aria-label="Jira project key" value={jira.project_key} onChange={(e) => setJira({ ...jira, project_key: e.target.value })} />
                  <input className={inputClass} placeholder="Issue type" aria-label="Jira issue type" value={jira.issue_type} onChange={(e) => setJira({ ...jira, issue_type: e.target.value })} />
                </div>
                <button type="button" onClick={saveJira} disabled={busy || !jira.site_url || !jira.email || !jira.api_token || !jira.project_key}
                        className="px-3 py-1.5 rounded border border-fq-line-strong bg-fq-raised hover:bg-fq-selected text-xs font-semibold text-fq-text disabled:opacity-50">Connect Jira</button>
              </div>
            ))}

            {preview && (
              <>
                <label className="block text-xs font-semibold text-fq-muted">
                  Title
                  <input className={`${inputClass} mt-1`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={250} aria-label="Ticket title" />
                </label>
                <div>
                  <p className="text-xs font-semibold text-fq-muted">What will be sent</p>
                  <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap rounded border border-fq-line bg-fq-app p-3 text-xs text-fq-soft" data-testid="ticket-preview">{preview.body}</pre>
                  <p className="mt-1 text-[11px] text-fq-muted">Check names, a short reason each, and counts. No response bodies, no credentials.</p>
                </div>
              </>
            )}
          </div>
        )}

        {error && <p className="mt-4 text-[13px] text-fq-fail" role="alert">{error}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded border border-fq-line-strong text-[13px] text-fq-text hover:bg-fq-raised">Cancel</button>
          <button type="button" onClick={create} disabled={busy || !canCreate}
                  className="inline-flex h-8 items-center gap-2 px-3 rounded bg-fq-action hover:bg-fq-action-hover text-[13px] font-semibold text-fq-on-action disabled:opacity-40">
            {busy && <Loader2 size={14} className="animate-spin" />} Create {provider === 'github' ? 'GitHub issue' : 'Jira issue'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TicketButton({ sessionId, tickets = [], onCreated, className = '' }) {
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState([]);
  const all = [...tickets, ...mine.filter((m) => !tickets.some((t) => t.ticket_id === m.ticket_id))];

  return (
    <span className={`inline-flex items-center gap-2 flex-shrink-0 ${className}`}>
      {all.map((t) => (
        <a key={t.ticket_id} href={t.url} target="_blank" rel="noopener noreferrer" title={t.title}
           className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium border border-fq-focus bg-fq-info-bg text-fq-link hover:text-fq-text">
          {t.key} <ExternalLink size={11} />
        </a>
      ))}
      {all.length < 2 && (
        <button type="button" onClick={() => setOpen(true)} title="Create a GitHub or Jira issue from this run"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border border-fq-line-strong text-fq-muted hover:text-fq-text hover:bg-fq-raised">
          <Ticket size={12} /> Ticket
        </button>
      )}
      {open && (
        <TicketDialog
          sessionId={sessionId}
          onClose={() => setOpen(false)}
          onCreated={(ticket) => { setMine((m) => [...m, ticket]); setOpen(false); onCreated?.(ticket); }}
        />
      )}
    </span>
  );
}
