import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, MailWarning, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { VERIFIED_EVENT, resendVerification } from '../lib/emailVerification.js';

// Email verification, in two self-contained pieces mounted by AppWrapper:
//
//   VerifyEmailLanding  handles the links from the emails (/?verify_email=<token>
//                       for a new account, /?change_email=<token> for a changed address).
//                       Works logged in or out, since the link is often opened
//                       on another device.
//   EmailGate           wraps the signed-in app. An account whose address is not
//                       confirmed sees only a "please verify" screen with a
//                       resend button; the server enforces the same rule.

// The two links that confirm an address: a new account's, and a changed one's.
const LINKS = [
  { param: 'verify_email', path: '/auth/verify-email', done: 'Email confirmed', failed: 'Email not confirmed',
    text: (d) => `${d.email} is confirmed. Thank you.` },
  { param: 'change_email', path: '/auth/confirm-email-change', done: 'Email address changed', failed: 'Email address not changed',
    text: (d) => `Your Flasqo account now uses ${d.email}.` },
];

export function VerifyEmailLanding() {
  const [result, setResult] = useState(null);     // { ok, title, text, reload }
  const handled = useRef(false);                  // StrictMode runs effects twice in development

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const link = LINKS.find((l) => params.get(l.param));
    if (!link || handled.current) return;
    handled.current = true;
    const token = params.get(link.param);
    // Take the token out of the address bar straight away.
    params.delete(link.param);
    const rest = params.toString();
    window.history.replaceState({}, document.title, window.location.pathname + (rest ? `?${rest}` : ''));
    (async () => {
      try {
        const res = await apiFetch(link.path, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'This link could not be checked. Try again.');
        window.dispatchEvent(new Event(VERIFIED_EVENT));
        // A changed address is shown in several places; reload them when signed in.
        setResult({ ok: true, title: link.done, text: link.text(data), reload: link.param === 'change_email' && Boolean(localStorage.getItem('token')) });
      } catch (err) {
        setResult({ ok: false, title: link.failed, text: err.message });
      }
    })();
  }, []);

  if (!result) return null;
  const close = () => { if (result.reload) window.location.assign('/settings'); else setResult(null); };
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div role="dialog" aria-modal="true" aria-label="Email confirmation" data-testid="verify-email-result"
           className="w-full max-w-md rounded-2xl border border-slate-700/70 bg-slate-900 p-6 text-center shadow-2xl">
        {result.ok ? <CheckCircle2 size={36} className="mx-auto text-emerald-400" /> : <XCircle size={36} className="mx-auto text-amber-300" />}
        <h2 className="mt-3 text-lg font-bold text-white">{result.title}</h2>
        <p className="mt-2 text-sm text-slate-300">{result.text}</p>
        <button type="button" onClick={close}
                className="mt-5 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500">OK</button>
      </div>
    </div>
  );
}

export function EmailGate({ onLogout, children }) {
  const [me, setMe] = useState(null);             // null until /auth/me answers
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);         // { ok, text }

  const blocked = Boolean(me && !me.email_verified && me.email_verification_available);

  useEffect(() => {
    let alive = true;
    const load = () => apiFetch('/auth/me')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('unavailable'))))
      .then((data) => { if (alive) setMe(data); })
      .catch(() => { if (alive) setFailed(true); });
    load();
    window.addEventListener(VERIFIED_EVENT, load);
    // The link is often opened on a phone: keep checking so this page unlocks by itself.
    const timer = blocked ? setInterval(load, 5000) : null;
    return () => { alive = false; window.removeEventListener(VERIFIED_EVENT, load); if (timer) clearInterval(timer); };
  }, [blocked]);

  // The server refuses unconfirmed accounts on every feature anyway, so when the
  // profile cannot be read (offline, session ended) the app renders and handles it.
  if (!me) return failed ? children : <div className="min-h-screen bg-slate-950" aria-busy="true" />;
  if (!blocked) return children;

  const resend = async () => {
    setBusy(true); setNote(null);
    try { setNote({ ok: true, text: await resendVerification() }); }
    catch (err) { setNote({ ok: false, text: err.message }); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-4">
      <div role="main" data-testid="verify-email-gate"
           className="w-full max-w-md rounded-2xl border border-slate-700/70 bg-slate-900 p-7 text-center shadow-2xl">
        <MailWarning size={40} className="mx-auto text-amber-300" />
        <h1 className="mt-4 text-xl font-bold text-white">Please verify your email address</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-300">
          We sent a link to <span className="font-semibold text-white">{me.email}</span>.
          Open it to start using Flasqo. This page continues by itself once you do.
        </p>
        <p className="mt-2 text-xs text-slate-400">The link works for 24 hours. Nothing there? Look in spam.</p>
        <button type="button" onClick={resend} disabled={busy}
                className="mt-5 w-full rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">
          {busy ? 'Sending…' : 'Send the link again'}
        </button>
        {note && <p role="status" className={`mt-3 text-sm ${note.ok ? 'text-emerald-300' : 'text-red-300'}`}>{note.text}</p>}
        <p className="mt-5 text-xs text-slate-400">
          Signed in as <span className="text-slate-200">{me.username}</span>. Wrong address?{' '}
          <button type="button" onClick={onLogout} className="underline hover:text-white">Log out</button> and sign up again.
        </p>
      </div>
    </div>
  );
}
