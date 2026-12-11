import React from "react";
import { Loader } from "lucide-react";

/**
 * Loading spinner + status message box. Renders nothing when both
 * loading is false and message is falsy.
 *
 * @param {{
 *   loading: boolean,
 *   message: string,
 *   className?: string
 * }} props
 */
export function StatusMessage({ loading, message, className = "" }) {
  if (!loading && !message) return null;

  return (
    <div
      className={`flex items-center gap-3 p-4 bg-fq-raised border border-fq-line rounded ${className}`}
    >
      {loading && (
        <Loader size={16} className="text-fq-soft animate-spin flex-shrink-0" />
      )}
      {message && (
        <span className="text-[13px] text-fq-soft">{message}</span>
      )}
    </div>
  );
}
