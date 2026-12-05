import { useEffect, useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const STORAGE_KEY = "flasqo:hubScrollY";

// How the document itself was loaded: "navigate" | "reload" | "back_forward".
function documentNavigationType() {
  try {
    return performance.getEntriesByType("navigation")[0]?.type || "navigate";
  } catch {
    return "navigate";
  }
}

function readSavedScroll() {
  try {
    const y = Number(sessionStorage.getItem(STORAGE_KEY));
    return Number.isFinite(y) && y > 0 ? y : 0;
  } catch {
    return 0;
  }
}

/** Forget the saved hub position (e.g. on logout). */
export function clearHubScroll() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}

/**
 * useHubScrollRestore
 * ────────────────────────────────────────────────────────────────────────────
 * Keeps the module hub's scroll position across a round trip into a module.
 *
 * The position is recorded while the hub is on screen — on every scroll and
 * again on any click — so every way of leaving it is covered (card click,
 * Launch button, browser navigation).
 * It is put back only when the user is *returning*:
 *   - the module header's Back link  (location.state.restoreScroll)
 *   - the browser's Back/Forward     (POP navigation inside the app)
 *   - a reload / bfcache return of the hub itself
 * Any other arrival (after login, typing the URL, clicking the logo) starts at
 * the top.
 */
export default function useHubScrollRestore() {
  const location = useLocation();
  const navigationType = useNavigationType();

  // Runs before paint, so the hub never flashes at the top first.
  useLayoutEffect(() => {
    const isInitialEntry = location.key === "default";
    const returning =
      Boolean(location.state?.restoreScroll) ||
      (navigationType === "POP" &&
        (!isInitialEntry || documentNavigationType() !== "navigate"));

    window.scrollTo(0, returning ? readSavedScroll() : 0);
    // Only on arrival at the hub — not on later re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  useEffect(() => {
    const hubPath = window.location.pathname;
    // Browsers already deliver scroll events at most once per frame, so the
    // position is written straight away — deferring it could lose a scroll that
    // is immediately followed by a click.
    const save = () => {
      // Once the URL has moved on, the hub is being torn down (or hidden behind
      // the Suspense fallback while the module chunk loads). The page shrinks
      // and the browser clamps the scroll — that is not a position to remember.
      if (window.location.pathname !== hubPath) return;
      try {
        sessionStorage.setItem(STORAGE_KEY, String(Math.round(window.scrollY)));
      } catch {
        /* storage unavailable — restoring is simply skipped */
      }
    };
    window.addEventListener("scroll", save, { passive: true });
    // Capture phase: runs before the card's own handler navigates away, so the
    // position is exact even if the last scroll event has not been delivered yet.
    window.addEventListener("click", save, true);
    return () => {
      window.removeEventListener("scroll", save);
      window.removeEventListener("click", save, true);
    };
  }, []);
}
