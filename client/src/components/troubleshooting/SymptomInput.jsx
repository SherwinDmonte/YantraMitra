import { X } from 'lucide-react';
import { useId, useState } from 'react';

import { cn } from '../../lib/cn';

const MAX_SYMPTOMS = 30;
const MAX_LENGTH = 300;

/**
 * Tag input for symptoms: type and press Enter (or comma) to add; Backspace on an
 * empty field removes the last tag. Pasting a list split by commas / new lines works too.
 */
export function SymptomInput({ value, onChange, error, hint }) {
  const id = useId();
  const [draft, setDraft] = useState('');

  const add = (raw) => {
    const items = raw
      .split(/[,\n]/)
      .map((s) => s.trim().slice(0, MAX_LENGTH))
      .filter(Boolean);
    if (!items.length) return;
    const next = [...value];
    for (const item of items) {
      if (next.length >= MAX_SYMPTOMS) break;
      if (!next.some((s) => s.toLowerCase() === item.toLowerCase())) next.push(item);
    }
    onChange(next);
    setDraft('');
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(draft);
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  const full = value.length >= MAX_SYMPTOMS;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-steel-700">
        Symptoms
      </label>
      <div
        className={cn(
          'flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border bg-surface px-2 py-1.5 focus-within:ring-2',
          error
            ? 'border-danger-500 focus-within:ring-danger-500/20'
            : 'border-steel-300 focus-within:border-brand-500 focus-within:ring-brand-500/20',
        )}
      >
        {value.map((symptom, i) => (
          <span
            key={symptom}
            className="inline-flex max-w-full items-center gap-1 rounded-md bg-brand-50 py-1 pr-1 pl-2 text-sm text-brand-800 ring-1 ring-brand-200"
          >
            <span className="truncate">{symptom}</span>
            <button
              type="button"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
              className="rounded p-0.5 text-brand-600 hover:bg-brand-100"
              aria-label={`Remove symptom: ${symptom}`}
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          disabled={full}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => add(draft)}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text');
            if (/[,\n]/.test(text)) {
              e.preventDefault();
              add(text);
            }
          }}
          placeholder={
            full
              ? 'Maximum reached'
              : value.length
                ? 'Add another…'
                : 'e.g. burning smell, unusual noise'
          }
          className="min-w-40 flex-1 border-0 bg-transparent px-1 py-1 text-sm text-steel-900 placeholder:text-steel-400 focus:ring-0 focus:outline-none"
          aria-describedby={`${id}-hint`}
        />
      </div>
      <p
        id={`${id}-hint`}
        className={cn('mt-1.5 text-xs', error ? 'text-danger-600' : 'text-steel-500')}
      >
        {error ??
          hint ??
          `Press Enter or comma after each symptom (${value.length}/${MAX_SYMPTOMS}).`}
      </p>
    </div>
  );
}
