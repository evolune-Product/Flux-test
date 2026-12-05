import React from "react";

/**
 * SessionDialog
 * ────────────────────────────────────────────────────────────────────────────
 * Blocking dialog for the "one active session per account" moments:
 *
 *   - "Already signed in elsewhere — Use here / Cancel" when logging in, and
 *   - "You were signed out" when this window's session was ended elsewhere.
 *
 * @param {object}   props
 * @param {string}   props.title
 * @param {React.ReactNode} props.message
 * @param {string}   props.primaryLabel
 * @param {Function} props.onPrimary
 * @param {string}  [props.secondaryLabel]  Omit for a single-button notice.
 * @param {Function}[props.onSecondary]
 * @param {boolean} [props.busy]            Disables the buttons while the primary action runs.
 * @param {string}  [props.error]
 */
export default function SessionDialog({
  title,
  message,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  busy = false,
  error = "",
}) {
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="session-dialog-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
        <p className="mb-2 font-mono text-xs uppercase tracking-wider text-blue-400">
          One session per account
        </p>
        <h2 id="session-dialog-title" className="text-lg font-semibold text-white">
          {title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">{message}</p>
        {error && (
          <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          {secondaryLabel && (
            <button
              type="button"
              onClick={onSecondary}
              disabled={busy}
              className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition-colors duration-200 hover:border-white/25 hover:text-white disabled:opacity-50"
            >
              {secondaryLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onPrimary}
            disabled={busy}
            autoFocus
            className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-blue-400 disabled:opacity-50"
          >
            {busy ? "Please wait…" : primaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
