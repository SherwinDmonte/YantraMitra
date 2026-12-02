import { ChevronDown } from 'lucide-react';
import { useId } from 'react';

import { cn } from '../../lib/cn';

const controlBase =
  'block w-full rounded-lg border bg-surface text-sm text-steel-900 shadow-sm transition-colors ' +
  'placeholder:text-steel-400 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-steel-100 disabled:text-steel-500';

const controlState = (error) =>
  error
    ? 'border-danger-500 focus:border-danger-500 focus:ring-danger-500/20'
    : 'border-steel-300 focus:border-brand-500 focus:ring-brand-500/20';

/** Label + control + hint/error wrapper shared by Input, Select and Textarea. */
function Field({ id, label, hint, error, required, className, children }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-steel-700">
          {label}
          {required && (
            <span className="ml-0.5 text-danger-500" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-medium text-danger-500" role="alert">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-xs text-steel-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

const describedBy = (id, error, hint) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

export function Input({
  label,
  hint,
  error,
  required,
  className,
  leftIcon: LeftIcon,
  rightElement,
  id: idProp,
  ...props
}) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      <div className="relative">
        {LeftIcon && (
          <LeftIcon
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-steel-500"
            aria-hidden="true"
          />
        )}
        <input
          id={id}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={cn(
            controlBase,
            controlState(error),
            'h-10 px-3',
            LeftIcon && 'pl-9',
            rightElement && 'pr-10',
          )}
          {...props}
        />
        {rightElement && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-1">{rightElement}</div>
        )}
      </div>
    </Field>
  );
}

export function Select({
  label,
  hint,
  error,
  required,
  className,
  options = [],
  placeholder,
  id: idProp,
  ...props
}) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      <div className="relative">
        <select
          id={id}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={cn(controlBase, controlState(error), 'h-10 appearance-none pr-9 pl-3')}
          {...props}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-steel-500"
          aria-hidden="true"
        />
      </div>
    </Field>
  );
}

export function Textarea({
  label,
  hint,
  error,
  required,
  className,
  rows = 4,
  id: idProp,
  ...props
}) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      <textarea
        id={id}
        rows={rows}
        required={required}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={cn(controlBase, controlState(error), 'px-3 py-2')}
        {...props}
      />
    </Field>
  );
}
