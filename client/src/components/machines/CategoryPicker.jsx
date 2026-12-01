import { cn } from '../../lib/cn';
import { MACHINE_CATEGORIES } from '../../lib/constants';

/**
 * Grid of the 12 machine categories, operated as an accessible radio group.
 * `preferred` categories (Settings) are listed first, in the usual order.
 */
export function CategoryPicker({ value, onChange, error, preferred = [] }) {
  const ordered = preferred?.length
    ? [
        ...MACHINE_CATEGORIES.filter((c) => preferred.includes(c.value)),
        ...MACHINE_CATEGORIES.filter((c) => !preferred.includes(c.value)),
      ]
    : MACHINE_CATEGORIES;
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium text-steel-700">
        Machine category
        <span className="ml-0.5 text-danger-500" aria-hidden="true">
          *
        </span>
      </legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup">
        {ordered.map(({ value: v, label, icon: Icon }) => {
          const selected = value === v;
          return (
            <label
              key={v}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-500',
                selected
                  ? 'border-brand-500 bg-brand-50 font-medium text-steel-900'
                  : 'border-steel-200 text-steel-600 hover:border-steel-300 hover:bg-steel-50',
              )}
            >
              <input
                type="radio"
                name="category"
                value={v}
                checked={selected}
                onChange={() => onChange(v)}
                className="sr-only"
              />
              <Icon
                className={cn('size-4 shrink-0', selected ? 'text-brand-600' : 'text-steel-500')}
                aria-hidden="true"
              />
              <span className="truncate">{label}</span>
            </label>
          );
        })}
      </div>
      {error && (
        <p className="mt-1.5 text-xs font-medium text-danger-500" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
