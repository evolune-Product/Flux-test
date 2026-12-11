import React from "react";

const METHOD_COLORS = {
  GET: "text-fq-pass",
  POST: "text-fq-warn",
  PUT: "text-fq-link",
  PATCH: "text-fq-shield",
  DELETE: "text-fq-fail",
  HEAD: "text-fq-soft",
  OPTIONS: "text-fq-soft",
};

const METHOD_BG = {
  GET: "bg-fq-pass-bg",
  POST: "bg-fq-warn-bg",
  PUT: "bg-fq-info-bg",
  PATCH: "bg-fq-info-bg",
  DELETE: "bg-fq-fail-bg",
  HEAD: "bg-fq-raised",
  OPTIONS: "bg-fq-raised",
};

/**
 * Renders a coloured HTTP method badge.
 *
 * @param {{ method: string, className?: string }} props
 */
export function MethodBadge({ method, className = "" }) {
  const m = (method || "GET").toUpperCase();
  return (
    <span
      className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
        METHOD_BG[m] || "bg-fq-selected"
      } ${METHOD_COLORS[m] || "text-fq-muted"} ${className}`}
    >
      {m}
    </span>
  );
}
