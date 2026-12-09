import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, MailWarning, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { VERIFIED_EVENT, resendVerification } from '../lib/emailVerification.js';

// Email verification, in two self-contained pieces mounted by AppWrapper:
//
//   VerifyEmailLanding  handles the link from the email (/?verify_email=<token>).
//                       Works logged in or out, since the link is often opened
//                       on another device.
//   VerifyEmailBanner   a strip across the top for a logged-in account whose
//                       address is not confirmed yet, with a resend button.

export function VerifyEmailLanding() {
  const [result, setResult] = useState(null);     // { ok, text }
  const handled = useRef(false);                  // StrictMode runs effects twice in development

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('verify_email');
    if (!token || handled.current) return;
    handled.current = true;
    // Take the token out of the address bar straight away.
    params.delete('verify_email');
    const rest = params.toString();
    window.history.replaceState({}, document.title, window.location.pathname + (rest ? `?${rest}` : ''));
    (async () => {
      try {
        const res = await apiFetch('/auth/verify-email', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'This link could not be checked. Try again.');
        window.dispatchEvent(new Event(VERIFIED_EVENT));
        setResult({ ok: true, text: `${data.email} is confirmed. Thank you.` });
      } catch (err) {
        setResult({ ok: false, text: err.message });
      }
    })();
  }, []);

  if (!result) return null;
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div role="dialog" aria-modal="true" aria-label="Email confirmation" data-testid="verify-email-result"
           className="w-full max-w-md rounded-2xl border border-slate-700/70 bg-slate-900 p-6 text-center shadow-2xl">
        {result.ok ? <CheckCircle2 size={36} className="mx-auto text-emerald-400" /> : <XCircle size={36} className="mx-auto text-amber-300" />}
        <h2 className="mt-3 text-lg font-bold text-white">{result.ok ? 'Email confirmed' : 'Email not confirmed'}</h2>
        <p className="mt-2 text-sm text-slate-300">{result.text}</p>
        <button type="button" onClick={() => setResult(null)}
                className="mt-5 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500">OK</button>
      </div>
    </div>
  );
}

export function VerifyEmailBanner() {
  const [me, setMe] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);         // { ok, text }

  useEffect(() => {
    let alive = true;
    const load = () => apiFetch('/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (alive && data) setMe(data); })
      .catch(() => {});
    load();
    window.addEventListener(VERIFIED_EVENT, load);
    return () => { alive = false; window.removeEventListener(VERIFIED_EVENT, load); };
  }, []);

  // Nothing to show when confirmed, or when this server cannot send email
  // (the desktop app, or no mail provider): a banner nobody can act on is noise.
  if (!me || me.email_verified || !me.email_verification_available) return null;

  const resend = async () => {
    setBusy(true); setNote(null);
    try { setNote({ ok: true, text: await resendVerification() }); }
    catch (err) { setNote({ ok: false, text: err.message }); }
    finally { setBusy(false); }
  };

  return (
    <div role="status" data-testid="verify-email-banner"
         className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-100">
      <MailWarning size={15} className="flex-shrink-0 text-amber-300" />
      <span>Confirm your email address: we sent a link to <span className="font-semibold text-white">{me.email}</span>.</span>
      <button type="button" onClick={resend} disabled={busy}
              className="rounded-md border border-amber-400/40 px-2.5 py-0.5 text-xs font-semibold text-amber-100 hover:bg-amber-400/10 disabled:opacity-50">
        {busy ? 'Sending…' : 'Send it again'}
      </button>
      {note && <span className={note.ok ? 'text-emerald-300' : 'text-red-300'}>{note.text}</span>}
    </div>
  );
}
