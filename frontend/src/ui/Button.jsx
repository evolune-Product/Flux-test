import React from 'react';
import { cx } from './cx';

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded border font-fq whitespace-nowrap ' +
  'transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fq-focus ' +
  'disabled:cursor-not-allowed disabled:border-fq-line disabled:bg-fq-panel disabled:text-fq-disabled';

const VARIANTS = {
  primary: 'border-transparent bg-fq-action font-semibold text-fq-on-action hover:bg-fq-action-hover',
  secondary: 'border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected',
  outline: 'border-fq-line-strong bg-transparent text-fq-text hover:bg-fq-raised',
  ghost: 'border-transparent bg-transparent text-fq-link hover:bg-fq-raised',
  danger: 'border-fq-fail-line bg-fq-fail-bg text-fq-fail hover:border-fq-fail',
};

const SIZES = {
  md: 'h-8 px-3 text-[13px]',
  sm: 'h-[26px] px-2.5 text-xs',
};

/** The one button. variant: primary | secondary | outline | ghost | danger. size: md | sm. */
export function Button({ variant = 'secondary', size = 'md', type = 'button', className, children, ...rest }) {
  return (
    <button type={type} className={cx(BASE, VARIANTS[variant], SIZES[size], className)} {...rest}>
      {children}
    </button>
  );
}

/** Square icon-only button. `label` is required: it is what a screen reader and the tooltip say. */
export function IconButton({ label, size = 'md', className, children, ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded border border-transparent text-fq-muted transition-colors',
        'hover:bg-fq-raised hover:text-fq-text focus-visible:outline-2 focus-visible:outline-fq-focus',
        'disabled:cursor-not-allowed disabled:text-fq-disabled',
        size === 'sm' ? 'h-[26px] w-[26px]' : 'h-8 w-8',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
