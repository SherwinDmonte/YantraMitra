import { Check, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

import { cn } from '../../lib/cn';
import { ANALYSIS_STAGES } from '../../lib/troubleshooting';
import { Card, CardBody } from '../ui';

/** Live progress of a running analysis (stages reported by the AI service). */
export function AnalysisProgress({ session }) {
  const stages = ANALYSIS_STAGES.filter((s) => !s.webOnly || session.useWebSearch);
  const current = Math.max(
    0,
    stages.findIndex((s) => s.value === session.stage),
  );
  const startedAt = new Date(session.startedAt ?? session.createdAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, Math.round((now - startedAt) / 1000));

  return (
    <Card>
      <CardBody>
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-steel-900">Analysing the problem…</h2>
            <p className="text-sm text-steel-500" aria-live="polite">
              {session.statusMessage}
            </p>
          </div>
          <span className="text-sm text-steel-500 tabular-nums">{elapsed}s</span>
        </div>
        <ol className="space-y-3">
          {stages.map((stage, i) => {
            const done = i < current;
            const active = i === current;
            return (
              <li key={stage.value} className="flex items-center gap-3">
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full text-xs',
                    done && 'bg-success-500 text-white',
                    active && 'bg-brand-solid text-white',
                    !done && !active && 'bg-steel-100 text-steel-500',
                  )}
                >
                  {done ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : active ? (
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    i + 1
                  )}
                </span>
                <span
                  className={cn(
                    'text-sm',
                    active
                      ? 'font-medium text-steel-900'
                      : done
                        ? 'text-steel-600'
                        : 'text-steel-500',
                  )}
                >
                  {stage.label}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-5 text-xs text-steel-500">
          Usually 20–90 seconds. You can leave this page; the report is saved automatically.
        </p>
      </CardBody>
    </Card>
  );
}
