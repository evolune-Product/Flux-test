import React from "react";
import { ArrowUpRight } from "lucide-react";

/**
 * NewToolAnnouncement
 * ────────────────────────────────────────────────────────────────────────────
 * Reusable "new tool — check it out" banner.
 * Rendered on BOTH the public landing page and the authenticated tool hub,
 * so it is a single source of truth for the Shield launch announcement.
 *
 * Security / hygiene:
 *  - Opens the target strictly with noopener,noreferrer (prevents reverse
 *    tabnabbing: the opened tab can never reach window.opener).
 *  - Only ever navigates to a same-origin, relative path. We hard-validate
 *    that `href` starts with "/" and is not a protocol-relative "//" URL,
 *    so a bad prop can never turn this into an open-redirect to an external
 *    origin.
 *  - No dangerouslySetInnerHTML; every string is rendered as text.
 *
 * Deliberately flat: one accent colour, no icon tile, no looping animation.
 * Styling is Tailwind-only so the component looks identical wherever it is
 * dropped in, with no dependency on parent CSS.
 *
 * @param {string}  [props.meta]       Small monospace facts line under the tagline.
 *
 * @param {object}   props
 * @param {string}   props.href        Same-origin path to open (e.g. "/shield").
 * @param {string}  [props.eyebrow]    Small label above the title.
 * @param {string}  [props.title]      Headline.
 * @param {string}  [props.tagline]    One-line description.
 * @param {string}  [props.ctaLabel]   Button text.
 * @param {Function}[props.onLaunch]   Optional click hook (analytics, etc.).
 * @param {Function}[props.onActivate] If provided, REPLACES the default new-tab
 *   navigation entirely — the click runs this instead. Used on the public
 *   landing page to open the signup/login modal, since logged-out visitors
 *   cannot reach the auth-gated Shield route and would otherwise dead-end.
 */
export default function NewToolAnnouncement({
  href = "/shield",
  eyebrow = "NEW · CYBER SECURITY",
  title = "Flasqo Shield",
  tagline =
    "AI-driven API security testing that finds the authorization and money-flow bugs scanners miss. Every finding proven.",
  meta = "OWASP API1–API10 · multi-identity · proof-backed findings",
  ctaLabel = "Check it out",
  onLaunch,
  onActivate,
}) {
  // Only allow a safe, same-origin, relative path. Anything else is ignored
  // so this component can never become an open-redirect vector.
  const isSafePath =
    typeof href === "string" && href.startsWith("/") && !href.startsWith("//");

  const open = (e) => {
    if (e) e.preventDefault();
    // A custom activation handler fully overrides navigation (e.g. the public
    // landing page opens the auth modal instead of the Shield route).
    if (typeof onActivate === "function") {
      onActivate();
      return;
    }
    if (typeof onLaunch === "function") {
      try {
        onLaunch();
      } catch {
        /* analytics hook must never break navigation */
      }
    }
    if (!isSafePath) return;
    // New tab, fully isolated from this one.
    window.open(href, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6">
      <button
        type="button"
        onClick={open}
        aria-label={`${title} — ${ctaLabel}`}
        className="group block w-full rounded-2xl border border-white/10 bg-slate-900/60 text-left transition-colors duration-200 hover:border-blue-400/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/70"
      >
        <div className="flex flex-col items-start gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="rounded-md border border-blue-400/30 bg-blue-500/10 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-blue-300">
                {eyebrow}
              </span>
              <h3 className="text-lg font-semibold leading-tight text-white">
                {title}
              </h3>
            </div>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-gray-400">
              {tagline}
            </p>
            {meta && (
              <p className="mt-1.5 font-mono text-[11px] text-slate-500">
                {meta}
              </p>
            )}
          </div>

          {/* CTA — outlined, so it does not compete with the nav's primary button */}
          <span className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 group-hover:border-blue-400/60 group-hover:text-blue-200">
            {ctaLabel}
            <ArrowUpRight size={15} />
          </span>
        </div>
      </button>
    </div>
  );
}
