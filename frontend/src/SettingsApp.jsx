import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Github, KeyRound, Link2, Loader2, Mail, Server, Trash2, User } from 'lucide-react';
import ModuleLayout from './components/ModuleLayout';
import { apiFetch } from './lib/api.js';
import { deleteApiProfile, listApiProfiles } from './lib/apiProfiles.js';
import { resendVerification } from './lib/emailVerification.js';

// Settings: the account itself (name, links, password), the trackers Flasqo is
// connected to (GitHub, Jira) and the saved APIs. Everything here is the
// logged-in user's own; no secret is ever read back from the server.

const TABS = [
  { id: 'profile', label: 'Profile', Icon: User },
  { id: 'email', label: 'Email', Icon: Mail },
  { id: 'security', label: 'Password', Icon: KeyRound },
  { id: 'connections', label: 'Connections', Icon: Link2 },
  { id: 'apis', label: 'Saved APIs', Icon: Server },
];

const inputClass = 'w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 outline-none focus:border-blue-500/60 disabled:opacity-60';
const primaryButton = 'inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white disabled:opacity-40';
const quietButton = 'inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-600/60 text-xs font-semibold text-slate-300 hover:bg-white/5 disabled:opacity-40';

async function readJson(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail
      : res.status === 429 ? 'Too many attempts. Wait a minute and try again.' : `Request failed (HTTP ${res.status}).`);
  }
  return data;
}

const sendJson = (path, method, body) => apiFetch(path, {
  method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
}).then(readJson);

function Card({ title, description, children, testId }) {
  return (
    <section className="rounded-2xl border border-slate-700/60 bg-slate-900/50 p-5" data-testid={testId}>
      <h2 className="text-base font-bold text-white">{title}</h2>
      {description && <p className="mt-1 text-sm text-slate-400">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-slate-400">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

function Notice({ state }) {
  if (!state?.text) return null;
  return (
    <p role={state.ok ? 'status' : 'alert'} className={`mt-3 inline-flex items-center gap-2 text-sm ${state.ok ? 'text-emerald-300' : 'text-red-300'}`}>
      {state.ok && <CheckCircle2 size={14} />} {state.text}
    </p>
  );
}

// One busy flag and one message per card.
function useAction() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  // Stable identity, so effects that call it do not re-run on every render.
  const run = useCallback(async (work, done) => {
    setBusy(true); setNotice(null);
    try { await work(); if (done) setNotice({ ok: true, text: done }); }
    catch (err) { setNotice({ ok: false, text: err.message }); }
    finally { setBusy(false); }
  }, []);
  return { busy, notice, run, setNotice };
}

function ProfileTab({ me, onSaved }) {
  const [form, setForm] = useState({ full_name: me.full_name || '', linkedin_url: me.linkedin_url || '', github_url: me.github_url || '' });
  const { busy, notice, run, setNotice } = useAction();
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const save = (e) => {
    e.preventDefault();
    run(async () => { onSaved((await sendJson('/auth/profile', 'PUT', form)).user); }, 'Saved.');
  };
  const resend = () => run(async () => { setNotice({ ok: true, text: await resendVerification() }); });
  const emailHint = me.email_verified
    ? <span className="text-emerald-300">Confirmed.</span>
    : (
      <>
        <span className="text-amber-300">Not confirmed yet.</span>{' '}
        {me.email_verification_available && (
          <button type="button" onClick={resend} disabled={busy} className="underline hover:text-white disabled:opacity-50">Send the link again</button>
        )}
      </>
    );
  return (
    <Card title="Profile" description="Your name and links. Teammates see the name on shared suites." testId="settings-profile">
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Username" hint="Used to sign in. It cannot be changed."><input className={inputClass} value={me.username} disabled readOnly /></Field>
          <Field label="Email" hint={<>{emailHint} Change it under Email.</>}>
            <input className={inputClass} value={me.email} disabled readOnly />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Full name"><input className={inputClass} value={form.full_name} onChange={set('full_name')} maxLength={100} placeholder="Your name" /></Field>
          <Field label="LinkedIn link"><input className={inputClass} value={form.linkedin_url} onChange={set('linkedin_url')} maxLength={300} placeholder="https://www.linkedin.com/in/…" /></Field>
          <Field label="GitHub link"><input className={inputClass} value={form.github_url} onChange={set('github_url')} maxLength={300} placeholder="https://github.com/…" /></Field>
        </div>
        <button type="submit" disabled={busy} className={primaryButton}>{busy && <Loader2 size={14} className="animate-spin" />} Save profile</button>
      </form>
      <Notice state={notice} />
    </Card>
  );
}

function ChangeEmailCard({ me }) {
  const [form, setForm] = useState({ email: '', password: '' });
  const { busy, notice, run } = useAction();
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  if (!me.has_password) {
    return (
      <Card title="Email address" testId="settings-email">
        <p className="text-sm text-slate-400">
          This account signs in with Google or GitHub, so its email address (<span className="text-slate-200">{me.email}</span>) comes from there and cannot be changed here.
        </p>
      </Card>
    );
  }
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const sent = await sendJson('/auth/change-email', 'POST', { new_email: form.email.trim(), current_password: form.password });
      setForm({ email: '', password: '' });
      return sent;
    }, `We sent a link to ${form.email.trim()}. Your address changes when you open it; until then it stays ${me.email}.`);
  };
  return (
    <Card title="Email address" description={`Currently ${me.email}. A link is sent to the new address, and the change happens only when you open it.`} testId="settings-email">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="New email address"><input type="email" required className={inputClass} value={form.email} onChange={set('email')} maxLength={254} placeholder="you@example.com" autoComplete="email" /></Field>
          <Field label="Current password" hint="To confirm it is you."><input type="password" required className={inputClass} value={form.password} onChange={set('password')} autoComplete="current-password" /></Field>
        </div>
        <button type="submit" disabled={busy || !form.email || !form.password} className={primaryButton}>{busy && <Loader2 size={14} className="animate-spin" />} Send confirmation link</button>
      </form>
      <Notice state={notice} />
    </Card>
  );
}

function SecurityTab({ me }) {
  const [form, setForm] = useState({ current: '', next: '', again: '' });
  const { busy, notice, run, setNotice } = useAction();
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  if (!me.has_password) {
    return (
      <Card title="Password" testId="settings-security">
        <p className="text-sm text-slate-300">
          {me.oauth_provider
            ? `This account signs in with ${me.oauth_provider === 'github' ? 'GitHub' : 'Google'}, so it has no Flasqo password. Change your password there.`
            : 'This account has no password (the desktop app signs you in automatically).'}
        </p>
      </Card>
    );
  }

  const save = (e) => {
    e.preventDefault();
    if (form.next.length < 8) return setNotice({ ok: false, text: 'The new password must be at least 8 characters.' });
    if (form.next !== form.again) return setNotice({ ok: false, text: 'The two new passwords do not match.' });
    return run(async () => {
      await sendJson('/auth/change-password', 'POST', { current_password: form.current, new_password: form.next });
      setForm({ current: '', next: '', again: '' });
    }, 'Password changed.');
  };
  // Same emailed link as "Forgot password?" on the sign-in form, without signing out first.
  const forgot = () => run(async () => {
    await sendJson('/auth/forgot-password', 'POST', { identifier: me.username });
  }, `We emailed a reset link to ${me.email}. It works for 60 minutes; using it signs you out everywhere. If you asked a moment ago, use that email.`);

  return (
    <Card title="Password" description="At least 8 characters. You stay signed in here after changing it." testId="settings-security">
      <form onSubmit={save} className="max-w-2xl space-y-4">
        <Field label="Current password"
               hint={me.email_verification_available && (
                 <button type="button" onClick={forgot} disabled={busy} className="underline hover:text-white disabled:opacity-50">
                   Forgot your current password?
                 </button>
               )}>
          <input className={inputClass} type="password" autoComplete="current-password" value={form.current} onChange={set('current')} required />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="New password"><input className={inputClass} type="password" autoComplete="new-password" value={form.next} onChange={set('next')} maxLength={72} required /></Field>
          <Field label="New password again"><input className={inputClass} type="password" autoComplete="new-password" value={form.again} onChange={set('again')} maxLength={72} required /></Field>
        </div>
        <button type="submit" disabled={busy || !form.current || !form.next || !form.again} className={primaryButton}>
          {busy && <Loader2 size={14} className="animate-spin" />} Change password
        </button>
      </form>
      <Notice state={notice} />
    </Card>
  );
}

function ConnectionsTab({ justConnected }) {
  const [settings, setSettings] = useState(null);
  const [repo, setRepo] = useState('');
  const [jira, setJira] = useState({ site_url: '', email: '', api_token: '', project_key: '', issue_type: 'Bug' });
  const github = useAction();
  const jiraAction = useAction();

  const load = useCallback(async () => {
    const s = await apiFetch('/tickets/settings').then(readJson);
    setSettings(s); setRepo(s.github.repo || '');
  }, []);
  const { run: runGithub } = github;
  useEffect(() => { runGithub(load, justConnected ? 'GitHub connected.' : undefined); }, [load, runGithub, justConnected]);

  const connect = () => github.run(async () => {
    const data = await apiFetch('/github/connect?redirect_path=%2Fsettings').then(readJson);
    window.location.href = data.auth_url;
  });
  const disconnect = () => {
    if (!window.confirm('Disconnect GitHub? Flasqo will no longer be able to open issues or save results to your repositories.')) return;
    github.run(async () => { await sendJson('/github/disconnect', 'DELETE'); await load(); }, 'GitHub disconnected.');
  };
  const saveRepo = () => github.run(async () => { setSettings(await sendJson('/tickets/settings/github', 'PUT', { repo: repo.trim() })); }, 'Repository saved.');
  const saveJira = () => jiraAction.run(async () => {
    setSettings(await sendJson('/tickets/settings/jira', 'PUT', jira));
    setJira((j) => ({ ...j, api_token: '' }));
  }, 'Jira connected.');
  const removeJira = () => {
    if (!window.confirm('Disconnect Jira? The saved API token is deleted.')) return;
    jiraAction.run(async () => { setSettings(await sendJson('/tickets/settings/jira', 'DELETE')); }, 'Jira disconnected.');
  };
  const setJ = (key) => (e) => setJira((j) => ({ ...j, [key]: e.target.value }));

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
      <Card title="GitHub" description="Lets Flasqo open issues from failing runs and save results to a repository you choose." testId="settings-github">
        {!settings ? (github.notice ? null : <p className="text-sm text-slate-400">Loading…</p>) : settings.github.connected ? (
          <div className="space-y-4">
            <p className="inline-flex items-center gap-2 text-sm text-slate-200">
              <Github size={16} /> Connected as <span className="font-semibold text-white">{settings.github.username}</span>
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[16rem] flex-1">
                <Field label="Repository for tickets" hint="Issues created from failing runs go here.">
                  <input className={inputClass} value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name" aria-label="Repository for tickets" />
                </Field>
              </div>
              <button type="button" onClick={saveRepo} disabled={github.busy || !repo.trim() || repo.trim() === (settings.github.repo || '')} className={`${primaryButton} mb-5`}>Save</button>
            </div>
            <button type="button" onClick={disconnect} disabled={github.busy} className={quietButton}>Disconnect GitHub</button>
          </div>
        ) : (
          <button type="button" onClick={connect} disabled={github.busy} className={primaryButton}><Github size={15} /> Connect GitHub</button>
        )}
        <Notice state={github.notice} />
      </Card>

      <Card title="Jira" description="Lets Flasqo create Jira issues from failing runs. The API token is encrypted and never shown again." testId="settings-jira">
        {!settings ? null : settings.jira.configured ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-200">
              Issues go to project <span className="font-semibold text-white">{settings.jira.project_key}</span> on{' '}
              <span className="font-semibold text-white">{settings.jira.site_url}</span> as {settings.jira.issue_type}, using {settings.jira.email}.
            </p>
            <button type="button" onClick={removeJira} disabled={jiraAction.busy} className={quietButton}>Disconnect Jira</button>
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="Jira site"><input className={inputClass} value={jira.site_url} onChange={setJ('site_url')} placeholder="https://yourteam.atlassian.net" /></Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Account email"><input className={inputClass} value={jira.email} onChange={setJ('email')} autoComplete="off" /></Field>
              <Field label="API token" hint="Create one in your Atlassian account under Security → API tokens.">
                <input className={inputClass} type="password" value={jira.api_token} onChange={setJ('api_token')} autoComplete="off" />
              </Field>
              <Field label="Project key"><input className={inputClass} value={jira.project_key} onChange={setJ('project_key')} placeholder="API" /></Field>
              <Field label="Issue type"><input className={inputClass} value={jira.issue_type} onChange={setJ('issue_type')} /></Field>
            </div>
            <button type="button" onClick={saveJira} disabled={jiraAction.busy || !jira.site_url || !jira.email || !jira.api_token || !jira.project_key} className={primaryButton}>
              {jiraAction.busy && <Loader2 size={14} className="animate-spin" />} Connect Jira
            </button>
          </div>
        )}
        <Notice state={jiraAction.notice} />
      </Card>
    </div>
  );
}

const AUTH_LABEL = { none: 'No authentication', bearer: 'Bearer token', api_key: 'API key', basic: 'Basic auth' };

function ApisTab() {
  const [profiles, setProfiles] = useState(null);
  const { busy, notice, run } = useAction();
  const load = useCallback(async () => { setProfiles(await listApiProfiles()); }, []);
  useEffect(() => { run(load); }, [run, load]);

  const remove = (p) => {
    if (!window.confirm(`Delete the saved API “${p.name}”? Suites, flows and schedules that use it will stop authenticating.`)) return;
    run(async () => { await deleteApiProfile(p.profile_id); await load(); }, `Deleted “${p.name}”.`);
  };

  return (
    <Card title="Saved APIs" description="APIs you saved from a testing page. Credentials are encrypted and cannot be viewed, only replaced by saving the API again." testId="settings-apis">
      {profiles && profiles.length === 0 && (
        <p className="text-sm text-slate-400">Nothing saved yet. Use “Save this API” on any testing page.</p>
      )}
      {profiles && profiles.length > 0 && (
        <ul className="max-h-[calc(100vh-17rem)] min-h-[6rem] divide-y divide-slate-700/50 overflow-y-auto pr-1">
          {profiles.map((p) => (
            <li key={p.profile_id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{p.name}</p>
                <p className="truncate text-xs text-slate-500">{p.base_url || 'No URL'} · {AUTH_LABEL[p.auth_type] || p.auth_type}</p>
              </div>
              <button type="button" onClick={() => remove(p)} disabled={busy} aria-label={`Delete ${p.name}`} title="Delete"
                      className="flex-shrink-0 rounded-lg border border-slate-600/60 p-2 text-slate-400 hover:text-red-300 disabled:opacity-40"><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <Notice state={notice} />
    </Card>
  );
}

export default function SettingsApp({ user, onLogout, onUserChange }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  // GitHub sends the browser back here with ?github_connected=true|false.
  const github = params.get('github_connected');
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : (github ? 'connections' : 'profile');

  useEffect(() => {
    apiFetch('/auth/me').then(readJson).then(setMe).catch((err) => setError(err.message));
  }, []);

  const saved = (updated) => {
    setMe((m) => ({ ...m, ...updated }));
    onUserChange?.(updated);
  };

  return (
    <ModuleLayout title="Settings" subtitle="Your account and connections" user={user} onLogout={onLogout} className="text-white">
      <main className="mx-auto max-w-6xl px-6 py-4">
        <div className="flex flex-col gap-6 md:flex-row">
          <nav role="tablist" aria-label="Settings sections" className="flex flex-shrink-0 gap-1 md:w-48 md:flex-col">
            {TABS.map((t) => { const { id, label } = t; return (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setParams({ tab: id }, { replace: true })}
                      className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                        tab === id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white'}`}>
                <t.Icon size={15} /> {label}
              </button>
            ); })}
          </nav>

          <div className="min-w-0 flex-1">
            {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
            {github === 'false' && tab === 'connections' && (
              <p className="mb-4 text-sm text-red-300" role="alert">GitHub was not connected. Try again.</p>
            )}
            {!me && !error && <p className="text-sm text-slate-400">Loading…</p>}
            {me && tab === 'profile' && <ProfileTab me={me} onSaved={saved} />}
            {me && tab === 'email' && <ChangeEmailCard me={me} />}
            {me && tab === 'security' && <SecurityTab me={me} />}
            {me && tab === 'connections' && <ConnectionsTab justConnected={github === 'true'} />}
            {me && tab === 'apis' && <ApisTab />}
            {me && tab === 'apis' && (
              <button type="button" onClick={() => navigate('/functional')} className="mt-3 text-xs font-semibold text-blue-300 hover:text-white">
                Go to API Testing to save one
              </button>
            )}
          </div>
        </div>
      </main>
    </ModuleLayout>
  );
}
