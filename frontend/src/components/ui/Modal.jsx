import React, { useEffect } from "react";
import { X } from "lucide-react";

/**
 * Generic modal overlay. Closes on backdrop click or Escape key.
 *
 * @param {{
 *   open: boolean,
 *   onClose: () => void,
 *   children: React.ReactNode,
 *   title?: string,
 *   maxWidth?: string,
 *   className?: string
 * }} props
 */
export function Modal({
  open,
  onClose,
  children,
  title,
  maxWidth = "max-w-lg",
  className = "",
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-fq-scrim p-4"
      onClick={onClose}
    >
      <div
        className={`bg-fq-panel border border-fq-line rounded-md shadow-2xl w-full ${maxWidth} max-h-[90vh] overflow-y-auto ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || onClose) && (
          <div className="flex items-center justify-between p-4 border-b border-fq-line">
            {title && (
              <h3 className="text-[13px] font-semibold text-fq-text">{title}</h3>
            )}
            <button
              onClick={onClose}
              className="ml-auto text-fq-muted hover:text-fq-text transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        )}
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}
