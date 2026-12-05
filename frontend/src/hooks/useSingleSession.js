import { useEffect, useRef } from "react";
import { API_BASE_URL } from "../lib/api.js";

/**
 * useSingleSession
 * ────────────────────────────────────────────────────────────────────────────
 * Client side of "one active session per account".
 *
 * The backend allows an account one session at a time. This hook keeps a
 * window honest about it:
 *
 *   - While logged in it asks GET /auth/session every 20 s, when the window
 *     regains focus, and right after any API call answers 401. If the session
 *     was replaced by a login elsewhere, or logged out elsewhere, `onEnded`
 *     is called with the message to show. The same request is the session's
 *     heartbeat: a session that stops checking in no longer blocks a login.
 *
 *   - Tabs of one browser share one token, so they are one session. A logout
 *     or login in one tab reaches the others through the `storage` event:
 *     `onExternalLogout` / `onExternalLogin`.
 *
 * Network errors and non-200 answers are ignored, so an unreachable backend
 * never signs anyone out.
 *
 * @param {object}   args
 * @param {object}   args.user              The logged-in user, or null.
 * @param {Function} args.onEnded           (message) => void
 * @param {Function} args.onExternalLogout  () => void
 * @param {Function} args.onExternalLogin   (user) => void
 */
const CHECK_INTERVAL_MS = 20_000;

export default function useSingleSession({ user, onEnded, onExternalLogout, onExternalLogin }) {
  const handlers = useRef({});
  handlers.current = { onEnded, onExternalLogout, onExternalLogin };
  const loggedIn = Boolean(user);

  // Same-browser tabs: follow logout / login done in another tab.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== null && e.key !== "token" && e.key !== "user") return;
      const token = localStorage.getItem("token");
      const savedUser = localStorage.getItem("user");
      if (!token) {
        if (loggedIn) handlers.current.onExternalLogout?.();
        return;
      }
      if (savedUser && e.key === "user") {
        try {
          handlers.current.onExternalLogin?.(JSON.parse(savedUser));
        } catch { /* half-written value — the next event will carry it */ }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [loggedIn]);

  // Any window: is this still the account's active session?
  useEffect(() => {
    if (!loggedIn) return undefined;
    let stopped = false;
    let inFlight = false;

    const check = async () => {
      const token = localStorage.getItem("token");
      if (!token || inFlight || stopped) return;
      inFlight = true;
      try {
        const res = await nativeFetch(`${API_BASE_URL}/auth/session`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (stopped || data.active !== false) return;
        // A newer login in this browser may have replaced the token meanwhile.
        if (localStorage.getItem("token") !== token) return;
        handlers.current.onEnded?.(data.message);
      } catch {
        /* backend unreachable — try again on the next tick */
      } finally {
        inFlight = false;
      }
    };

    // A 401 from our API usually means the session just ended: check now
    // instead of waiting for the next tick.
    const nativeFetch = window.fetch;
    const watchedFetch = async (...args) => {
      const res = await nativeFetch(...args);
      if (res.status === 401) {
        const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
        if (url.startsWith(API_BASE_URL)) check();
      }
      return res;
    };
    window.fetch = watchedFetch;

    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    check();
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", onVisible);
      if (window.fetch === watchedFetch) window.fetch = nativeFetch;
    };
  }, [loggedIn]);
}
