import { Check, Circle } from 'lucide-react';

import { cn } from '../../lib/cn';
import { PASSWORD_RULES } from '../../lib/constants';

/** Live checklist of the password rules (same rules as the server). */
export function PasswordChecklist({ password }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Password requirements">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(password);
        const Icon = ok ? Check : Circle;
        return (
          <li
            key={rule.id}
            className={cn(
              'flex items-center gap-1.5 text-xs',
              ok ? 'text-success-700' : 'text-steel-500',
            )}
          >
            <Icon className={cn('size-3.5', !ok && 'size-2.5')} aria-hidden="true" />
            {rule.label}
            <span className="sr-only">{ok ? '(met)' : '(not met)'}</span>
          </li>
        );
      })}
    </ul>
  );
}
