import React from 'react';
import { cx } from '../ui';

/**
 * The frame of a page inside the app shell: a slim bar with the page's name,
 * a line of status and its own controls, then the content.
 *
 *   default  content in a centred column (`width`), `className` on that column
 *   bare     the page lays out its own content; `className`/`style` go on the root
 *   fill     bare, and exactly as tall as the shell leaves (canvas-style pages)
 */
export default function Page({ title, subtitle, actions, width = 'max-w-6xl', className, style, bare = false, fill = false, children }) {
  const own = bare || fill;
  return (
    <div
      className={cx(
        'bg-fq-app font-fq text-fq-text',
        fill ? 'flex h-[var(--fq-page-h)] flex-col overflow-hidden' : 'min-h-[var(--fq-page-h)]',
        !own && 'text-[13px]',
        own && className,
      )}
      style={style}
    >
      <div className={cx(
        'flex min-h-[var(--fq-pagebar-h)] flex-shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-fq-line bg-fq-app px-4 py-1',
        !fill && 'sticky top-[calc(var(--fq-header-h)+var(--fq-tabs-h))] z-30',
      )}>
        <div className="flex min-w-0 flex-1 basis-40 items-baseline gap-2.5">
          <h1 className="shrink-0 text-sm font-semibold">{title}</h1>
          {subtitle && <span className="hidden truncate text-xs text-fq-muted md:inline">{subtitle}</span>}
        </div>
        {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {own ? children : <main className={cx('mx-auto px-4 py-4', width, className)}>{children}</main>}
    </div>
  );
}
