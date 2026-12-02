import { ChevronDown, FileText } from 'lucide-react';
import { useState } from 'react';

import { categoryLabel } from '../../lib/constants';
import { PATHS } from '../../routes/paths';
import { CategoryIcon } from '../machines/CategoryIcon';
import { Button, CodeTag, ConfidenceMeter } from '../ui';

/**
 * The machine and problem this conversation is about. Pinned above the thread so the
 * technician always sees which machine the answers refer to (it is also sent to the
 * AI with every question).
 */
export function MachineContextPanel({ session }) {
  const [open, setOpen] = useState(false);
  const machine = session.machineSnapshot;
  const category = machine.customCategory || categoryLabel(machine.category);
  const details = [
    ['Category', category],
    ['Serial number', machine.serialNumber],
    ['Age', machine.ageYears != null ? `${machine.ageYears} years` : null],
    ['Operating conditions', machine.operatingConditions],
  ].filter(([, v]) => v);

  return (
    <section
      aria-label="Machine context"
      className="rounded-card border border-ink-800 bg-ink-900 text-ink-100 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-500/15 text-brand-400">
            <CategoryIcon category={machine.category} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wider text-brand-400 uppercase">
              {category}
            </p>
            <h2 className="truncate text-base font-semibold text-white" data-testid="chat-machine">
              {machine.manufacturer} {machine.model}
            </h2>
          </div>
        </div>
        {session.errorCode && (
          <div className="flex items-center gap-2 text-xs text-ink-200">
            Error code
            <CodeTag className="!bg-ink-800 !text-brand-300 ring-ink-700">
              {session.errorCode}
            </CodeTag>
          </div>
        )}
        {session.report && (
          <div className="rounded-md bg-ink-800 px-2.5 py-1 ring-1 ring-white/10">
            <ConfidenceMeter
              level={session.report.confidence}
              label="Report confidence"
              tone="onDark"
            />
          </div>
        )}
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={FileText}
            to={PATHS.troubleshootingResult(session.id)}
          >
            Report
          </Button>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-ink-200 hover:bg-ink-800 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
          >
            Details
            <ChevronDown
              className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
      {open && (
        <div className="grid gap-4 border-t border-ink-800 px-5 py-4 text-sm md:grid-cols-2">
          <div>
            <p className="text-xs font-semibold text-ink-300 uppercase">Reported problem</p>
            <p className="mt-1 text-ink-100">{session.problemDescription}</p>
            {session.symptoms?.length > 0 && (
              <p className="mt-2 text-xs text-ink-300">Symptoms: {session.symptoms.join(', ')}</p>
            )}
          </div>
          <div>
            {session.report?.problemSummary && (
              <>
                <p className="text-xs font-semibold text-ink-300 uppercase">Report summary</p>
                <p className="mt-1 text-ink-100">
                  {session.report.problemSummary.replace(
                    /\s*\[S\d{1,3}(?:\s*,\s*S\d{1,3})*\]/g,
                    '',
                  )}
                </p>
              </>
            )}
            {details.length > 0 && (
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                {details.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-ink-300">{k}</dt>
                    <dd className="text-ink-100">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
