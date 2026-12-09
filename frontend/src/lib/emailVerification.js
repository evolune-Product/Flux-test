// Shared by the verification banner, the link handler and Settings.

import { apiFetch } from './api.js';

export const VERIFIED_EVENT = 'flasqo:email-verified';

export async function resendVerification() {
  const res = await apiFetch('/auth/resend-verification', { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'The email could not be sent.');
  if (data.already_verified) {
    window.dispatchEvent(new Event(VERIFIED_EVENT));
    return 'This address is already confirmed.';
  }
  return `Sent to ${data.email}. The link works for 24 hours.`;
}
