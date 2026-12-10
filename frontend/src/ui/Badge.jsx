import React from 'react';
import { cx } from './cx';

const TONES = {
  pass: 'bg-fq-pass-bg text-fq-pass',
  fail: 'bg-fq-fail-bg text-fq-fail',
  warn: 'bg-fq-warn-bg text-fq-warn',
  info: 'bg-fq-info-bg text-fq-info',
  neutral: 'bg-fq-raised text-fq-muted',
};

// A mark as well as a colour, so the meaning never rests on colour alone.
const MARKS = { pass: '✓', fail: '✕', warn: '!', info: '●', neutral: '' };

/** Status chip. tone: pass | fail | warn | info | neutral. */
export function Badge({ tone = 'neutral', className, children }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-[3px] px-2 py-0.5 font-fq text-xs font-semibold', TONES[tone], className)}>
      {MARKS[tone] && <span aria-hidden="true">{MARKS[tone]}</span>}
      {children}
    </span>
  );
}

const METHODS = {
  GET: 'text-fq-pass',
  POST: 'text-fq-warn',
  PUT: 'text-fq-put',
  PATCH: 'text-fq-shield',
  DELETE: 'text-fq-fail',
  DEL: 'text-fq-fail',
};

/** HTTP method in its colour, monospace. */
export function MethodTag({ method, className }) {
  const name = String(method || '').toUpperCase();
  return <span className={cx('font-fq-mono text-[11px] font-medium', METHODS[name] || 'text-fq-muted', className)}>{name}</span>;
}
