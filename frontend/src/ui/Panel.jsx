import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { cx } from './cx';

/** A titled block of content: the unit a page is built from. */
export function Panel({ title, description, actions, className, children, ...rest }) {
  return (
    <section className={cx('rounded-md border border-fq-line bg-fq-panel p-4 font-fq text-[13px] text-fq-text', className)} {...rest}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-xs leading-relaxed text-fq-muted">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={title || actions ? 'mt-3' : undefined}>{children}</div>
    </section>
  );
}

/** The outcome of an action, under the form that caused it. state: { ok, text } or null. */
export function Notice({ state, className }) {
  if (!state?.text) return null;
  return (
    <p role={state.ok ? 'status' : 'alert'} className={cx('mt-3 flex items-start gap-1.5 text-xs leading-relaxed', state.ok ? 'text-fq-pass' : 'text-fq-fail', className)}>
      {state.ok && <CheckCircle2 size={14} className="mt-px shrink-0" aria-hidden="true" />}
      <span>{state.text}</span>
    </p>
  );
}
