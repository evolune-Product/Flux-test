import React from 'react';
import { cx } from '../ui';

/**
 * The frame of a page inside the app shell: a slim bar with the page's name,
 * a line of status and its own controls, then the content in a centred column.
 * Pages built on it follow the theme; ModuleLayout is its predecessor for
 * pages not yet moved over.
 */
export default function Page({ title, subtitle, actions, width = 'max-w-6xl', className, children }) {
  return (
    <div className="min-h-[var(--fq-page-h)] bg-fq-app font-fq text-[13px] text-fq-text">
      <div className="sticky top-[calc(var(--fq-header-h)+var(--fq-tabs-h))] z-30 flex min-h-[var(--fq-pagebar-h)] flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-fq-line bg-fq-app px-4 py-1">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="shrink-0 text-sm font-semibold">{title}</h1>
          {subtitle && <span className="hidden truncate text-xs text-fq-muted md:inline">{subtitle}</span>}
        </div>
        {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <main className={cx('mx-auto px-4 py-4', width, className)}>{children}</main>
    </div>
  );
}
