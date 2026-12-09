import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Loader, X } from 'lucide-react';
import { API_BASE_URL } from '../lib/api.js';

// Forgot password, in two self-contained pieces:
//
//   ForgotPasswordDialog   opened from "Forgot password?" on the sign-in form;
//                          asks for an email address or username and sends the link.
//   ResetPasswordLanding   mounted by AppWrapper; handles the emailed link
//                          (/?reset_password=<token>) and sets the new password.
//
// Both use plain fetch: neither request belongs to a signed-in session.

async function post(path, body) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail
      : res.status === 429 ? 'Too many attempts. Wait a minute and try again.'
      : 'Something went wrong. Try again.');
  }
  return data;
}

const inputClass = 'w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-blue-500';
const primaryClass = 'flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50';

function Shell({ label, testId, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div role="dialog" aria-modal="true" aria-label={label} data-testid={testId}
           className="relative w-full max-w-md rounded-2xl border border-slate-700/70 bg-slate-900 p-6 text-left shadow-2xl">
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close"
                  className="absolute right-4 top-4 text-slate-400 hover:text-white"><X size={18} /></button>
        )}
        {children}
      </div>
    </div>
  );
}

export function ForgotPasswordDialog({ initialValue = '', onClose }) {
  const [identifier, setIdentifier] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!identifier.trim()) { setError('Enter your email address or username.'); return; }
    setBusy(true); setError('');
    try { setSent((await post('/auth/forgot-password', { identifier: identifier.trim() })).message); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <Shell label="Forgot password" testId="forgot-password-dialog" onClose={onClose}>
      {sent ? (
        <div className="text-center">
          <CheckCircle2 size={36} className="mx-auto text-emerald-400" />
          <h2 className="mt-3 text-lg font-bold text-white">Check your email</h2>
          <p className="mt-2 text-sm text-slate-300">{sent}</p>
          <p className="mt-2 text-xs text-slate-400">Nothing after a few minutes? Look in spam, or check the address is the one you signed up with.</p>
          <button type="button" onClick={onClose} className={`${primaryClass} mt-5`}>OK</button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <h2 className="flex items-center gap-2 text-lg font-bold text-white"><KeyRound size={18} className="text-blue-400" />Forgot your password?</h2>
          <p className="mt-2 text-sm text-slate-300">Enter your email address or username and we will email you a link to choose a new one.</p>
          <input type="text" autoFocus value={identifier} onChange={(e) => { setIdentifier(e.target.value); setError(''); }}
                 placeholder="you@example.com or username" aria-label="Email address or username"
                 disabled={busy} className={`${inputClass} mt-4`} />
          {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
          <button type="submit" disabled={busy} className={`${primaryClass} mt-4`}>
            {busy && <Loader size={16} className="animate-spin" />}{busy ? 'Sending…' : 'Email me a reset link'}
          </button>
        </form>
      )}
    </Shell>
  );
}

export function ResetPasswordLanding() {
  // Read once, on first render; the effect below then takes it out of the address bar.
  const [token, setToken] = useState(() => new URLSearchParams(window.location.search).get('reset_password'));
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);         // { message, username }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('reset_password')) return;
    params.delete('reset_password');
    const rest = params.toString();
    window.history.replaceState({}, document.title, window.location.pathname + (rest ? `?${rest}` : ''));
  }, []);

  if (!token) return null;

  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 8) { setError('The new password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true); setError('');
    try { setDone(await post('/auth/reset-password', { token, new_password: password })); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const close = () => {
    // Resetting signs the account out everywhere, this browser included.
    if (done && localStorage.getItem('token')) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.assign('/');
      return;
    }
    setToken(null);
  };

  return (
    <Shell label="Choose a new password" testId="reset-password-dialog" onClose={done ? null : close}>
      {done ? (
        <div className="text-center">
          <CheckCircle2 size={36} className="mx-auto text-emerald-400" />
          <h2 className="mt-3 text-lg font-bold text-white">Password changed</h2>
          <p className="mt-2 text-sm text-slate-300">
            Sign in as <span className="font-semibold text-white">{done.username}</span> with your new password.
            Any other device that was signed in has been signed out.
          </p>
          <button type="button" onClick={close} className={`${primaryClass} mt-5`}>OK</button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <h2 className="flex items-center gap-2 text-lg font-bold text-white"><KeyRound size={18} className="text-blue-400" />Choose a new password</h2>
          <p className="mt-2 text-sm text-slate-300">At least 8 characters.</p>
          <input type="password" autoFocus autoComplete="new-password" value={password}
                 onChange={(e) => { setPassword(e.target.value); setError(''); }}
                 placeholder="New password" aria-label="New password" disabled={busy} className={`${inputClass} mt-4`} />
          <input type="password" autoComplete="new-password" value={confirm}
                 onChange={(e) => { setConfirm(e.target.value); setError(''); }}
                 placeholder="Type it again" aria-label="Confirm new password" disabled={busy} className={`${inputClass} mt-3`} />
          {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
          <button type="submit" disabled={busy} className={`${primaryClass} mt-4`}>
            {busy && <Loader size={16} className="animate-spin" />}{busy ? 'Saving…' : 'Save new password'}
          </button>
        </form>
      )}
    </Shell>
  );
}
