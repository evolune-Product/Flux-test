import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../lib/api.js';
import { clearFreshLogin, isFreshLogin } from '../lib/postLoginRedirect.js';

// The "/" route. Straight after logging in, someone who has already run tests
// is taken to the Release overview ("can this ship?"); a new account, with
// nothing to show there yet, gets the module hub. Any later visit to "/" is the
// hub, so it stays one click away.

const DECIDE_TIMEOUT_MS = 3000;

export default function HomeRoute({ fallback = null, children }) {
  const navigate = useNavigate();
  const [deciding, setDeciding] = useState(isFreshLogin);

  useEffect(() => {
    if (!deciding) return undefined;
    clearFreshLogin();
    let alive = true;
    const settle = (toRelease) => {
      if (!alive) return;
      alive = false;
      if (toRelease) navigate('/release', { replace: true });
      else setDeciding(false);
    };
    const timer = setTimeout(() => settle(false), DECIDE_TIMEOUT_MS);   // never hold the hub back for long
    apiFetch('/release/overview')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => settle(Boolean(data?.targets?.length)))
      .catch(() => settle(false));
    return () => { alive = false; clearTimeout(timer); };
    // Runs once, for the login that mounted this route.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return deciding ? fallback : children;
}
