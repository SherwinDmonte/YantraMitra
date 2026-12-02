import { CircleAlert, Inbox, LoaderCircle, RefreshCw } from 'lucide-react';

import { cn } from '../../lib/cn';
import { Button } from './Button';

export function Spinner({ className, label = 'Loading' }) {
  return (
    <LoaderCircle
      className={cn('size-5 animate-spin text-brand-500', className)}
      role="status"
      aria-label={label}
    />
  );
}

/** Full-area loading state (e.g. while restoring the session). */
export function PageLoader({ message = 'Loading…' }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-steel-500">
      <Spinner className="size-8" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

/** Grey placeholder block shown while content loads. */
export function Skeleton({ className }) {
  return (
    <div className={cn('animate-pulse rounded-md bg-steel-200/70', className)} aria-hidden="true" />
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-dashed border-steel-300 bg-surface px-6 py-12 text-center',
        className,
      )}
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-steel-100 text-steel-500">
        <Icon className="size-6" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-steel-900">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-steel-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message = 'The content could not be loaded.',
  onRetry,
  className,
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-danger-500/30 bg-danger-50 px-6 py-10 text-center',
        className,
      )}
    >
      <CircleAlert className="size-8 text-danger-500" aria-hidden="true" />
      <h3 className="mt-3 text-base font-semibold text-danger-700">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-danger-700/80">{message}</p>
      {onRetry && (
        <Button
          variant="secondary"
          size="sm"
          className="mt-4"
          leftIcon={RefreshCw}
          onClick={onRetry}
        >
          Try again
        </Button>
      )}
    </div>
  );
}

/** Inline banner for form-level errors / notices. */
export function Alert({ tone = 'danger', title, children, className }) {
  const tones = {
    danger: 'border-danger-500/30 bg-danger-50 text-danger-700',
    info: 'border-info-500/30 bg-info-50 text-info-700',
    warning: 'border-warning-500/40 bg-warning-50 text-warning-700',
    success: 'border-success-500/30 bg-success-50 text-success-700',
  };
  return (
    <div
      role="alert"
      className={cn('flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm', tones[tone], className)}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5')}>{children}</div>}
      </div>
    </div>
  );
}
