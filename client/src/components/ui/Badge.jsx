import { cn } from '../../lib/cn';

const TONES = {
  neutral: 'bg-steel-100 text-steel-700 ring-steel-200',
  brand: 'bg-brand-50 text-brand-700 ring-brand-200',
  success: 'bg-success-50 text-success-700 ring-success-500/25',
  warning: 'bg-warning-50 text-warning-700 ring-warning-500/30',
  danger: 'bg-danger-50 text-danger-700 ring-danger-500/25',
  info: 'bg-info-50 text-info-700 ring-info-500/25',
};

export function Badge({ tone = 'neutral', icon: Icon, dot = false, className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        TONES[tone],
        className,
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {Icon && <Icon className="size-3.5" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Monospace chip for error codes, model numbers and other identifiers. */
export function CodeTag({ children, className }) {
  return (
    <code
      className={cn(
        'rounded bg-steel-900 px-1.5 py-0.5 font-mono text-xs font-medium text-brand-300',
        className,
      )}
    >
      {children}
    </code>
  );
}
