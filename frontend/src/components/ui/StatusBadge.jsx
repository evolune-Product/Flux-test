import React from "react";

/**
 * Renders a PASS / FAIL (or any status) badge with appropriate colouring.
 * Also exports the helper getStatusColors() for use outside JSX.
 *
 * @param {{ status: string, className?: string }} props
 */
export function StatusBadge({ status, className = "" }) {
  const { badge } = getStatusColors(status);
  return (
    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${badge} ${className}`}>
      {status}
    </span>
  );
}

/**
 * Returns Tailwind class strings for PASS/FAIL (or ERROR/SKIP) status values.
 * @param {string} status
 * @returns {{ badge: string, border: string, bg: string }}
 */
export function getStatusColors(status) {
  const s = (status || "").toUpperCase();
  if (s === "PASS" || s === "PASSED" || s === "SUCCESS") {
    return {
      badge: "bg-fq-pass-bg text-fq-pass",
      border: "border-fq-pass",
      bg: "bg-fq-pass-bg",
    };
  }
  if (s === "FAIL" || s === "FAILED" || s === "ERROR") {
    return {
      badge: "bg-fq-fail-bg text-fq-fail",
      border: "border-fq-fail-line",
      bg: "bg-fq-fail-bg",
    };
  }
  if (s === "SKIP" || s === "SKIPPED" || s === "WARNING") {
    return {
      badge: "bg-fq-warn-bg text-fq-warn",
      border: "border-fq-warn",
      bg: "bg-fq-warn-bg",
    };
  }
  return {
    badge: "bg-fq-selected text-fq-muted",
    border: "border-fq-line-strong",
    bg: "bg-fq-selected",
  };
}
