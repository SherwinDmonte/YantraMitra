import { Monitor, Moon, Sun } from 'lucide-react';

import { useTheme } from '../../hooks/useTheme';
import { cn } from '../../lib/cn';

/** Icon button that switches between light and dark (top bar, landing page). */
export function ThemeToggle({ className, tone = 'auto' }) {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={dark ? 'Light theme' : 'Dark theme'}
      className={cn(
        'relative inline-flex size-9 items-center justify-center overflow-hidden rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none',
        tone === 'onDark'
          ? 'text-ink-200 hover:bg-white/10 hover:text-white'
          : 'text-steel-600 hover:bg-steel-100 hover:text-steel-900',
        className,
      )}
    >
      <Sun
        aria-hidden="true"
        className={cn(
          'absolute size-5 transition-all duration-300',
          dark ? 'scale-100 rotate-0 opacity-100' : 'scale-50 -rotate-90 opacity-0',
        )}
      />
      <Moon
        aria-hidden="true"
        className={cn(
          'absolute size-5 transition-all duration-300',
          dark ? 'scale-50 rotate-90 opacity-0' : 'scale-100 rotate-0 opacity-100',
        )}
      />
    </button>
  );
}

const OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

/** Segmented control for Settings: light, dark or follow the operating system. */
export function ThemeSelect() {
  const { preference, setPreference } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="inline-flex rounded-lg border border-steel-200 bg-steel-100 p-1"
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setPreference(value)}
            className={cn(
              'inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none',
              active
                ? 'bg-surface text-steel-900 shadow-card'
                : 'text-steel-500 hover:text-steel-800',
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
