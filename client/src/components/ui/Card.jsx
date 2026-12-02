import { cn } from '../../lib/cn';

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn('rounded-card border border-steel-200 bg-surface shadow-card', className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, description, icon: Icon, action, className }) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-4 border-b border-steel-100 px-5 py-4',
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <Icon className="size-5" aria-hidden="true" />
          </div>
        )}
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-steel-900">{title}</h3>
          {description && <p className="mt-0.5 text-sm text-steel-500">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0 whitespace-nowrap">{action}</div>}
    </div>
  );
}

export function CardBody({ className, children }) {
  return <div className={cn('px-5 py-4', className)}>{children}</div>;
}

/** Compact KPI card for dashboards. */
export function StatCard({ label, value, icon: Icon, hint, className }) {
  return (
    <Card className={cn('p-5', className)}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-steel-500">{label}</p>
        {Icon && <Icon className="size-5 text-steel-500" aria-hidden="true" />}
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-steel-900 tabular-nums">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-steel-500">{hint}</p>}
    </Card>
  );
}
