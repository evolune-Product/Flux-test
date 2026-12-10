// Remembers where a logged-out visitor was trying to go (e.g. the Shield
// banner on the landing page) so login can land them there instead of on the
// module hub.
//
// sessionStorage, not localStorage: it is per-tab, so it survives the
// same-tab Google/GitHub OAuth round trip but can never leak into another tab
// or a later visit.

const KEY = "post_login_redirect";

// Set by a login that had nowhere particular to go. The "/" route reads it
// once to choose between the Release overview and the hub (see HomeRoute).
const FRESH_KEY = "fresh_login";

export function markFreshLogin(fresh) {
  try {
    if (fresh) sessionStorage.setItem(FRESH_KEY, "1");
    else sessionStorage.removeItem(FRESH_KEY);
  } catch {
    /* storage blocked — login simply lands on the hub */
  }
}

export function isFreshLogin() {
  try {
    return sessionStorage.getItem(FRESH_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearFreshLogin() {
  markFreshLogin(false);
}

// Only same-origin, relative paths — a stored value can never become an
// open redirect to another site.
const isSafePath = (path) =>
  typeof path === "string" && path.startsWith("/") && !path.startsWith("//");

export function setPostLoginRedirect(path) {
  try {
    if (isSafePath(path)) sessionStorage.setItem(KEY, path);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked — login simply lands on the hub */
  }
}

export function clearPostLoginRedirect() {
  try {
    sessionStorage.removeItem(KEY);
    sessionStorage.removeItem(FRESH_KEY);
  } catch {
    /* storage blocked */
  }
}

// Returns the stored path once, then forgets it.
export function consumePostLoginRedirect() {
  try {
    const path = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return isSafePath(path) ? path : null;
  } catch {
    return null;
  }
}
