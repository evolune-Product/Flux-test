import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './Button';
import { cx } from './cx';

/**
 * Dialog. Closes on Escape or a click on the backdrop, moves focus in on
 * open and back to where it was on close. `footer` holds the action buttons.
 */
export function Modal({ open, onClose, title, footer, width = 'max-w-md', children }) {
  const titleId = useId();
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    // Leave focus alone when something inside asked for it (autoFocus).
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-fq-scrim p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx('flex max-h-full w-full flex-col rounded-md border border-fq-line-strong bg-fq-panel font-fq text-[13px] text-fq-text shadow-xl outline-none', width)}
      >
        <div className="flex items-center justify-between gap-3 border-b border-fq-line px-4 py-2.5">
          <h2 id={titleId} className="text-sm font-semibold">{title}</h2>
          <IconButton label="Close" size="sm" onClick={onClose}><X size={15} /></IconButton>
        </div>
        <div className="overflow-y-auto px-4 py-3">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-fq-line px-4 py-2.5">{footer}</div>}
      </div>
    </div>
  );
}
