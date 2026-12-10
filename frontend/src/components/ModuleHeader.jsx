import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, LogOut, Search } from "lucide-react";
import { openCommandBar } from "../lib/commands.js";
import { useInShell } from "../shell/ShellContext";

/**
 * ModuleHeader
 * ────────────────────────────────────────────────────────────────────────────
 * The one header every testing-module page uses, so branding, the way back to
 * the hub, and the account controls are identical everywhere.
 *
 *   [logo] [← Back] | <title>  <subtitle>      <children>      (D) user | Log out
 *
 * The Back button is in the same place on every page and returns to the module
 * hub ("/") at the scroll position the user left it (see useHubScrollRestore);
 * the logo also goes to the hub, but at the top.
 * Fixed 60px tall and sticky: pages with their own sticky sub-bars can offset
 * them by `top-[60px]`.
 *
 * @param {object}   props
 * @param {string}   props.title       Module name.
 * @param {React.ReactNode} [props.subtitle]  Short status or tagline (hidden on small screens).
 * @param {object}  [props.user]       Logged-in user ({ username }).
 * @param {Function}[props.onLogout]   Shows "Log out" when provided.
 * @param {boolean} [props.fluid]      Full-width bar for app-shell pages; default is the 7xl column.
 * @param {boolean} [props.compact]    For pages with wide header controls: Log out becomes
 *                                     icon-only and the username text is hidden.
 * @param {Function}[props.onAvatarClick]  Overrides what the avatar does. By default the avatar
 *                                     and username open Settings.
 * @param {React.ReactNode} [props.children]  Page-specific controls, placed before the account cluster.
 */
export default function ModuleHeader({
  title,
  subtitle,
  user,
  onLogout,
  fluid = false,
  compact = false,
  onAvatarClick,
  pinned = true,
  children,
}) {
  // Inside the app shell the logo, Back, search and account controls belong to
  // the shell. What is left is the page's own bar: its name, status and controls.
  const inShell = useInShell();
  if (inShell) {
    return (
      <div className={`${pinned ? "sticky top-[calc(var(--fq-header-h)+var(--fq-tabs-h))] z-30" : ""} flex min-h-[var(--fq-pagebar-h)] flex-shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-white/10 bg-slate-950/80 px-4 py-1 backdrop-blur-xl`}>
        <div className="flex min-w-0 items-baseline gap-2.5">
          <span className="flex-shrink-0 text-sm font-semibold text-white">{title}</span>
          {subtitle && <span className="hidden truncate text-xs text-slate-400 md:inline">{subtitle}</span>}
        </div>
        {children && <div className="flex min-w-0 items-center gap-3">{children}</div>}
      </div>
    );
  }

  const hasUser = Boolean(user?.username);
  const avatarClass =
    "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-sm font-semibold text-white";
  const initial = hasUser ? user.username.charAt(0).toUpperCase() : "";

  return (
    <header className="sticky top-0 z-50 h-[60px] flex-shrink-0 border-b border-white/10 bg-slate-950/80 backdrop-blur-xl">
      <div
        className={`flex h-full items-center justify-between gap-4 px-4 sm:px-6 ${
          fluid ? "" : "mx-auto max-w-7xl"
        }`}
      >
        {/* Brand, Back, module name */}
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/"
            aria-label="Flasqo — all modules"
            className="flex-shrink-0"
          >
            <img
              src="/flasqo-logo.png"
              alt="Flasqo"
              className="mix-blend-screen"
              style={{
                height: "40px",
                width: "auto",
                objectFit: "contain",
                transform: "scale(1.5)",
                transformOrigin: "center center",
              }}
            />
          </Link>
          <Link
            to="/"
            state={{ restoreScroll: true }}
            aria-label="Back to all modules"
            title="Back to all modules"
            className="ml-2 inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm font-medium text-slate-300 transition-colors duration-200 hover:border-white/25 hover:text-white"
          >
            <ArrowLeft size={15} />
            <span className="hidden sm:inline">Back</span>
          </Link>
          <span aria-hidden="true" className="h-5 w-px flex-shrink-0 bg-white/10" />
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="truncate text-sm font-semibold text-white">{title}</span>
            {subtitle && (
              <span className="hidden truncate text-xs text-slate-500 lg:inline">
                {subtitle}
              </span>
            )}
          </div>
        </div>

        {/* Page controls + account */}
        <div className="flex flex-1 items-center justify-end gap-3">
          {children}
          {hasUser && (
            <button
              type="button"
              onClick={openCommandBar}
              aria-label="Open the command bar"
              title="Go anywhere or type a command (Ctrl+K)"
              className="inline-flex flex-shrink-0 items-center gap-2 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-slate-400 transition-colors duration-200 hover:border-white/25 hover:text-white"
            >
              <Search size={14} />
              <kbd className="hidden font-sans text-[10px] text-slate-500 2xl:inline">Ctrl K</kbd>
            </button>
          )}
          {hasUser && (
            <div className="flex flex-shrink-0 items-center gap-2.5">
              {onAvatarClick ? (
                <button
                  type="button"
                  onClick={onAvatarClick}
                  title={`${user.username} — view profile`}
                  className={`${avatarClass} transition-colors duration-200 hover:border-white/30`}
                >
                  {initial}
                </button>
              ) : (
                <Link
                  to="/settings"
                  title={`${user.username} — settings`}
                  aria-label="Open settings"
                  className="group flex items-center gap-2.5"
                >
                  <span className={`${avatarClass} transition-colors duration-200 group-hover:border-white/30`}>{initial}</span>
                  {!compact && (
                    <span className="hidden max-w-[12rem] truncate text-sm font-medium text-slate-200 transition-colors group-hover:text-white md:inline">
                      {user.username}
                    </span>
                  )}
                </Link>
              )}
              {!compact && onAvatarClick && (
                <span className="hidden max-w-[12rem] truncate text-sm font-medium text-slate-200 md:inline">
                  {user.username}
                </span>
              )}
            </div>
          )}
          {hasUser && onLogout && (
            <span aria-hidden="true" className="h-5 w-px flex-shrink-0 bg-white/10" />
          )}
          {onLogout && (
            <button
              onClick={onLogout}
              aria-label="Log out"
              title="Log out"
              className="inline-flex flex-shrink-0 items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm font-medium text-slate-300 transition-colors duration-200 hover:border-white/25 hover:text-white"
            >
              <LogOut size={15} />
              {!compact && <span className="hidden sm:inline">Log out</span>}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
