import React from "react";
import ModuleHeader from "./ModuleHeader";
import { useInShell } from "../shell/ShellContext";

/**
 * ModuleLayout
 * ────────────────────────────────────────────────────────────────────────────
 * The single page shell for every testing-module page. It owns the things that
 * must be identical across all modules:
 *
 *   - the page background (the same navy gradient as the module hub),
 *   - the header (logo, Back button, module name, account controls).
 *
 * A module page renders only its own content as children; nothing about the
 * background, header or Back button is decided per page.
 *
 * Header props (`title`, `subtitle`, `user`, `onLogout`, `fluid`, `compact`,
 * `onAvatarClick`) are passed straight to ModuleHeader. `headerControls` is an
 * optional slot for page-specific header controls (a stepper, a Docs link…).
 *
 * `className` / `style` are for layout needs of the page root only (e.g. a
 * full-height flex column, a font family) — never for a background.
 */

// Keep in sync with the hub (TestingTypesLanding) root background.
export const MODULE_BACKGROUND =
  "bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900";

export default function ModuleLayout({
  title,
  subtitle,
  user,
  onLogout,
  fluid,
  compact,
  onAvatarClick,
  headerControls,
  className = "",
  style,
  children,
}) {
  // Inside the app shell the page gets the height the frame leaves, not the
  // whole window.
  const inShell = useInShell();
  const minHeight = inShell ? "min-h-[var(--fq-page-h)]" : "min-h-screen";
  const pageClass = inShell ? className.replace("h-screen", "h-[var(--fq-page-h)]") : className;
  return (
    <div
      className={`${minHeight} ${MODULE_BACKGROUND} ${pageClass}`}
      style={style}
    >
      <ModuleHeader
        title={title}
        subtitle={subtitle}
        user={user}
        onLogout={onLogout}
        fluid={fluid}
        compact={compact}
        onAvatarClick={onAvatarClick}
        pinned={!className.includes("h-screen")}
      >
        {headerControls}
      </ModuleHeader>
      {children}
    </div>
  );
}
