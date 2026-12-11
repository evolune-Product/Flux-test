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
      className="fixed inset-0 z-[100] flex items-center justify-center bg-fq-app p-4"
    >
      <div className="w-full max-w-md rounded-md border border-fq-line bg-fq-panel p-4 shadow-2xl">
        <p className="mb-2 font-mono text-xs uppercase tracking-wider text-fq-link">
          One session per account
        </p>
        <h2 id="session-dialog-title" className="text-[13px] font-semibold text-fq-text">
          {title}
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-fq-muted">{message}</p>
        {error && (
          <p className="mt-3 rounded border border-fq-fail-line bg-fq-fail-bg px-3 py-2 text-[13px] text-fq-fail">
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          {secondaryLabel && (
            <button
              type="button"
              onClick={onSecondary}
              disabled={busy}
              className="rounded border border-fq-line px-4 py-2 text-[13px] font-medium text-fq-soft transition-colors duration-200 hover:border-fq-line-strong hover:text-fq-text disabled:opacity-50"
            >
              {secondaryLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onPrimary}
            disabled={busy}
            autoFocus
            className="rounded bg-fq-action px-4 py-2 text-[13px] font-semibold text-fq-on-action transition-colors duration-200 hover:bg-fq-action-hover disabled:opacity-50"
          >
            {busy ? "Please wait…" : primaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
