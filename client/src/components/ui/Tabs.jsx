import { cn } from '../../lib/cn';

/**
 * Controlled tab bar.
 *   <Tabs tabs={[{ value: 'a', label: 'A', count: 3 }]} value={tab} onChange={setTab} />
 */
export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div role="tablist" className={cn('flex gap-1 border-b border-steel-200', className)}>
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.value)}
            className={cn(
              '-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
              active
                ? 'border-brand-500 text-steel-900'
                : 'border-transparent text-steel-500 hover:border-steel-300 hover:text-steel-700',
            )}
          >
            {tab.icon && <tab.icon className="size-4" aria-hidden="true" />}
            {tab.label}
            {tab.count != null && (
              <span
                className={cn(
                  'rounded-full px-1.5 text-xs tabular-nums',
                  active ? 'bg-brand-100 text-brand-700' : 'bg-steel-100 text-steel-600',
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
