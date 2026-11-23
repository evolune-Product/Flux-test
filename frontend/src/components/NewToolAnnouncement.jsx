import React from "react";
import { ShieldCheck, ArrowUpRight, Sparkles } from "lucide-react";

/**
 * NewToolAnnouncement
 * ────────────────────────────────────────────────────────────────────────────
 * Reusable animated "new tool — check it out" banner.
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
 * All animation is self-contained (scoped <style>) so the component looks
 * identical wherever it is dropped in, with no dependency on parent CSS.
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
    "AI-driven API security testing that finds the authorization and money-flow bugs scanners miss — every finding proven.",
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
        className="group relative block w-full overflow-hidden rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
        style={{
          border: "1px solid rgba(45,212,191,0.28)",
          background:
            "linear-gradient(110deg, rgba(8,15,25,0.95) 0%, rgba(7,20,22,0.92) 45%, rgba(10,12,24,0.95) 100%)",
          boxShadow: "0 10px 40px rgba(0,0,0,0.45)",
        }}
      >
        {/* Animated sweep */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              "linear-gradient(90deg, transparent, rgba(34,211,238,0.10), transparent)",
            backgroundSize: "200% 100%",
            animation: "shieldSweep 3.2s linear infinite",
          }}
        />
        {/* Scanline grid */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(45,212,191,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(45,212,191,0.5) 1px, transparent 1px)",
            backgroundSize: "34px 34px",
          }}
        />
        {/* Top accent */}
        <span
          aria-hidden="true"
          className="absolute left-0 right-0 top-0 h-[2px]"
          style={{
            background:
              "linear-gradient(90deg,#06b6d4,#22d3ee,#10b981,#06b6d4)",
            backgroundSize: "300% 100%",
            animation: "shieldAccent 3s linear infinite",
          }}
        />

        <div className="relative flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-4">
            {/* Pulsing shield mark */}
            <div className="relative flex-shrink-0">
              <span
                aria-hidden="true"
                className="absolute -inset-2 rounded-xl blur-md"
                style={{
                  background:
                    "linear-gradient(135deg, rgba(6,182,212,0.6), rgba(16,185,129,0.4))",
                  animation: "shieldPulse 2.6s ease-in-out infinite",
                }}
              />
              <div
                className="relative flex h-12 w-12 items-center justify-center rounded-xl"
                style={{
                  background:
                    "linear-gradient(135deg,#0e7490,#0f766e)",
                  border: "1px solid rgba(45,212,191,0.4)",
                }}
              >
                <ShieldCheck size={24} className="text-cyan-200" />
              </div>
            </div>

            <div className="min-w-0">
              <div className="mb-1 flex items-center gap-2">
                <Sparkles size={12} className="text-cyan-300" />
                <span className="text-[11px] font-black uppercase tracking-[0.18em] text-cyan-300">
                  {eyebrow}
                </span>
              </div>
              <h3 className="text-lg font-bold leading-tight text-white sm:text-xl">
                {title}
              </h3>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-300/90">
                {tagline}
              </p>
            </div>
          </div>

          {/* CTA */}
          <div className="flex-shrink-0">
            <span
              className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-slate-950 transition-transform duration-200 group-hover:scale-[1.03]"
              style={{
                background: "linear-gradient(90deg,#22d3ee,#2dd4bf)",
                boxShadow: "0 0 20px rgba(34,211,238,0.35)",
              }}
            >
              {ctaLabel}
              <ArrowUpRight
                size={16}
                className="transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              />
            </span>
          </div>
        </div>

        <style>{`
          @keyframes shieldSweep {
            0%   { background-position: 200% 0; }
            100% { background-position: -200% 0; }
          }
          @keyframes shieldAccent {
            0%   { background-position: 0% 50%; }
            100% { background-position: 300% 50%; }
          }
          @keyframes shieldPulse {
            0%, 100% { opacity: 0.45; transform: scale(1); }
            50%      { opacity: 0.8;  transform: scale(1.08); }
          }
        `}</style>
      </button>
    </div>
  );
}
