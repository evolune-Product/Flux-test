import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from './theme';
import { cx } from './cx';

const OPTIONS = [
  { id: 'dark', label: 'Dark', Icon: Moon },
  { id: 'light', label: 'Light', Icon: Sun },
];

/** Two-way switch between the dark and light theme. */
export function ThemeToggle({ className }) {
  const [theme, setTheme] = useTheme();
  return (
    <div role="group" aria-label="Theme" className={cx('inline-flex rounded border border-fq-line-strong bg-fq-app p-0.5 font-fq text-xs', className)}>
      {OPTIONS.map((option) => {
        const { id, label } = option;
        return (
        <button
          key={id}
          type="button"
          aria-pressed={theme === id}
          onClick={() => setTheme(id)}
          className={cx(
            'inline-flex h-6 items-center gap-1.5 rounded-[3px] px-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-fq-focus',
            theme === id ? 'bg-fq-selected text-fq-text' : 'text-fq-muted hover:text-fq-text',
          )}
        >
          <option.Icon size={13} aria-hidden="true" />
          {label}
        </button>
        );
      })}
    </div>
  );
}
