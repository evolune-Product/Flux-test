import React from 'react';
import { cx } from './cx';

/**
 * Section tabs with an underline on the active one.
 * tabs: [{ id, label, count? }]. Arrow keys move between tabs.
 */
export function Tabs({ tabs, value, onChange, label, className }) {
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const index = tabs.findIndex((t) => t.id === value);
    const next = tabs[(index + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    onChange(next.id);
    e.currentTarget.querySelector(`[data-tab="${next.id}"]`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={cx('flex gap-0.5 border-b border-fq-line font-fq text-[12.5px]', className)}>
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-tab={tab.id}
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cx(
              '-mb-px border-b-2 px-2.5 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-fq-focus',
              active ? 'border-fq-focus text-fq-text' : 'border-transparent text-fq-muted hover:text-fq-text',
            )}
          >
            {tab.label}
            {tab.count != null && <span className="ml-1">({tab.count})</span>}
          </button>
        );
      })}
    </div>
  );
}
