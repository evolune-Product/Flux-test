import React from 'react';
import { Trash2 } from 'lucide-react';
import { IconButton } from '../ui';
import { emptyKV } from './requestModel';

const CELL =
  'h-[30px] w-full min-w-0 bg-transparent px-2.5 font-fq-mono text-[12.5px] text-fq-text outline-none ' +
  'placeholder:text-fq-disabled focus:bg-fq-raised';

/**
 * Editable rows of on/off, key and value (query parameters, headers, form
 * fields, environment variables). A fresh empty row appears as soon as the
 * last one is used, so there is never an "add row" step.
 */
export default function KeyValueTable({ rows, onChange, keyLabel = 'Key', valueLabel = 'Value', label }) {
  const update = (index, field, value) => {
    const next = rows.map((row, i) => (i === index ? { ...row, [field]: value } : row));
    const last = next[next.length - 1];
    if (last.key || last.value) next.push(emptyKV());
    onChange(next);
  };
  const remove = (index) => {
    const next = rows.filter((_, i) => i !== index);
    onChange(next.length ? next : [emptyKV()]);
  };

  return (
    <div role="group" aria-label={label} className="overflow-hidden rounded border border-fq-line">
      <div className="grid grid-cols-[36px_minmax(0,2fr)_minmax(0,3fr)_34px] border-b border-fq-line bg-fq-panel text-xs font-medium text-fq-muted">
        <span className="px-2.5 py-1.5">On</span>
        <span className="border-l border-fq-line px-2.5 py-1.5">{keyLabel}</span>
        <span className="border-l border-fq-line px-2.5 py-1.5">{valueLabel}</span>
        <span />
      </div>
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-[36px_minmax(0,2fr)_minmax(0,3fr)_34px] items-center border-b border-fq-line last:border-b-0">
          <span className="flex justify-center">
            <input
              type="checkbox"
              checked={row.enabled}
              onChange={(e) => update(i, 'enabled', e.target.checked)}
              aria-label={`Use row ${i + 1}`}
              className="h-3.5 w-3.5 accent-[var(--fq-action)]"
            />
          </span>
          <input value={row.key} onChange={(e) => update(i, 'key', e.target.value)} placeholder={keyLabel} aria-label={`${keyLabel} ${i + 1}`} className={`${CELL} border-l border-fq-line`} />
          <input value={row.value} onChange={(e) => update(i, 'value', e.target.value)} placeholder={valueLabel} aria-label={`${valueLabel} ${i + 1}`} className={`${CELL} border-l border-fq-line`} />
          <IconButton label={`Remove row ${i + 1}`} size="sm" onClick={() => remove(i)} className="mx-auto">
            <Trash2 size={13} />
          </IconButton>
        </div>
      ))}
    </div>
  );
}
