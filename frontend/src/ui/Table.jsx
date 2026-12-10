import React from 'react';
import { cx } from './cx';

/** Dense data table: 30px rows, hairlines, scrolls sideways in its own box on narrow screens. */
export function Table({ className, children }) {
  return (
    <div className={cx('overflow-x-auto rounded border border-fq-line', className)}>
      <table className="w-full border-collapse font-fq text-xs text-fq-text">{children}</table>
    </div>
  );
}

export function THead({ children }) {
  return <thead className="bg-fq-panel text-fq-muted">{children}</thead>;
}

export function TH({ align = 'left', className, children, ...rest }) {
  return (
    <th scope="col" className={cx('border-b border-fq-line px-3 py-2 font-medium', align === 'right' ? 'text-right' : 'text-left', className)} {...rest}>
      {children}
    </th>
  );
}

/** tone="fail" tints a row that needs attention. */
export function TR({ tone, className, children, ...rest }) {
  return (
    <tr className={cx('border-b border-fq-line last:border-b-0', tone === 'fail' && 'bg-fq-fail-bg', className)} {...rest}>
      {children}
    </tr>
  );
}

export function TD({ align = 'left', mono, muted, className, children, ...rest }) {
  return (
    <td className={cx('px-3 py-[7px]', align === 'right' && 'text-right', mono && 'font-fq-mono', muted && 'text-fq-muted', className)} {...rest}>
      {children}
    </td>
  );
}
