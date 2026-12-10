import React, { useId } from 'react';
import { cx } from './cx';

const CONTROL =
  'w-full rounded border bg-fq-app px-2.5 text-[13px] text-fq-text placeholder:text-fq-disabled ' +
  'outline-none transition-shadow focus:border-fq-focus focus:shadow-[0_0_0_2px_var(--fq-ring)] ' +
  'disabled:cursor-not-allowed disabled:bg-fq-panel disabled:text-fq-disabled';

function controlClass({ invalid, mono, className }) {
  return cx(CONTROL, invalid ? 'border-fq-fail' : 'border-fq-line-strong', mono ? 'font-fq-mono' : 'font-fq', className);
}

/** Text input, 32px tall. `mono` for URLs, tokens and other machine text. */
export function Input({ invalid, mono, className, ...rest }) {
  return <input aria-invalid={invalid || undefined} className={controlClass({ invalid, mono, className: cx('h-8', className) })} {...rest} />;
}

export function Select({ invalid, className, children, ...rest }) {
  return (
    <select aria-invalid={invalid || undefined} className={controlClass({ invalid, className: cx('h-8 pr-7', className) })} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ invalid, mono, className, rows = 4, ...rest }) {
  return <textarea rows={rows} aria-invalid={invalid || undefined} className={controlClass({ invalid, mono, className: cx('py-1.5 leading-relaxed', className) })} {...rest} />;
}

/**
 * Label + control + hint or error. Pass one control as the child; the label
 * and the message are tied to it for screen readers.
 */
export function Field({ label, hint, error, className, children }) {
  const id = useId();
  const messageId = `${id}-msg`;
  const child = React.Children.only(children);
  const control = React.cloneElement(child, {
    id: child.props.id || id,
    invalid: child.props.invalid ?? Boolean(error),
    'aria-describedby': hint || error ? messageId : undefined,
  });
  return (
    <div className={cx('flex flex-col gap-1.5 font-fq', className)}>
      <label htmlFor={control.props.id} className="text-xs font-medium text-fq-muted">{label}</label>
      {control}
      {error
        ? <p id={messageId} className="text-[11.5px] text-fq-fail">{error}</p>
        : hint ? <p id={messageId} className="text-[11.5px] text-fq-muted">{hint}</p> : null}
    </div>
  );
}
