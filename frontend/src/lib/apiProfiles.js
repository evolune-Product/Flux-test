// Saved API profiles: "the API I am testing", saved once and used in every module.
//
// The server keeps a profile's credentials encrypted and never sends them back.
// A module that uses a profile holds only a reference to it:
//     { type: 'profile', profile_id, profile_name, auth_type }
// and sends that reference as its auth config; the server swaps in the real
// credentials at the moment it makes the request.

import { apiFetch } from './api.js';

const CHANGED = 'flasqo:api-profiles-changed';

async function readError(res, fallback) {
  const data = await res.json().catch(() => null);
  return (data && typeof data.detail === 'string' && data.detail) || fallback;
}

export async function listApiProfiles() {
  const res = await apiFetch('/api-profiles');
  if (!res.ok) throw new Error(await readError(res, 'Saved APIs could not be loaded.'));
  const data = await res.json();
  return data.profiles || [];
}

export async function createApiProfile({ name, baseUrl, auth }) {
  const res = await apiFetch('/api-profiles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, base_url: baseUrl || '', auth_config: auth || { type: 'none' } }),
  });
  if (!res.ok) throw new Error(await readError(res, 'The API could not be saved.'));
  const profile = await res.json();
  window.dispatchEvent(new Event(CHANGED));
  return profile;
}

export async function deleteApiProfile(profileId) {
  const res = await apiFetch(`/api-profiles/${profileId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(await readError(res, 'The saved API could not be deleted.'));
  window.dispatchEvent(new Event(CHANGED));
}

/** Call fn whenever any module saves or deletes a profile. Returns an unsubscribe. */
export function onApiProfilesChanged(fn) {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
}

/** The auth config a module holds while it is using a saved profile. */
export function profileRef(profile) {
  return {
    type: 'profile',
    profile_id: profile.profile_id,
    profile_name: profile.name,
    auth_type: profile.auth_type,
  };
}

export const isProfileAuth = (auth) => !!auth && auth.type === 'profile';

export const AUTH_TYPE_LABELS = {
  none: 'No auth', bearer: 'Bearer token', api_key: 'API key', basic: 'Basic auth',
};

// ── Keeping secrets out of localStorage ──────────────────────────────────────
// Modules remember their form between visits in localStorage, which any script
// on the page can read. These helpers drop the secret parts before saving.

const SECRET_AUTH_KEYS = ['token', 'api_key', 'key', 'password'];
const SECRET_HEADER = /authorization|cookie|token|secret|api[-_]?key|password|^x-.*-key$/i;

/** Auth config with the secrets removed (a profile reference has none). */
export function redactAuth(auth) {
  if (!auth || typeof auth !== 'object') return auth;
  const copy = { ...auth };
  SECRET_AUTH_KEYS.forEach((k) => { delete copy[k]; });
  return copy;
}

/** A JSON headers string with credential-bearing headers removed. */
export function redactHeadersText(text) {
  if (!text || typeof text !== 'string') return text;
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return text;
    const kept = Object.fromEntries(Object.entries(parsed).filter(([name]) => !SECRET_HEADER.test(name)));
    if (Object.keys(kept).length === Object.keys(parsed).length) return text;
    return Object.keys(kept).length ? JSON.stringify(kept, null, 2) : '';
  } catch {
    // Not valid JSON (half-typed). Keep it only if it clearly holds no credential.
    return SECRET_HEADER.test(text) || /bearer|basic\s/i.test(text) ? '' : text;
  }
}
