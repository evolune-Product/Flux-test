// Remembers where a logged-out visitor was trying to go (e.g. the Shield
// banner on the landing page) so login can land them there instead of on the
// module hub.
//
// sessionStorage, not localStorage: it is per-tab, so it survives the
// same-tab Google/GitHub OAuth round trip but can never leak into another tab
// or a later visit.

const KEY = "post_login_redirect";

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
