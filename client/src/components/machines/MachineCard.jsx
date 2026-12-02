import { MapPin, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';

import { timeAgo } from '../../lib/format';
import { machineCategoryText, machineTitle } from '../../lib/machine';
import { PATHS } from '../../routes/paths';
import { Badge, CodeTag } from '../ui';
import { CategoryIcon } from './CategoryIcon';

export function MachineCard({ machine }) {
  const title = machineTitle(machine);

  return (
    <Link
      to={PATHS.machineDetails(machine.id)}
      className="group flex flex-col rounded-card border border-steel-200 bg-surface p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-steel-300 hover:shadow-md"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-ink-900 text-brand-400 ring-1 ring-white/10">
          <CategoryIcon category={machine.category} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold text-steel-900 group-hover:text-brand-700">
            {title}
          </h3>
          <p className="truncate text-sm text-steel-500">
            {machine.name
              ? `${machine.manufacturer} · ${machine.model}`
              : machineCategoryText(machine)}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {machine.name && <Badge>{machineCategoryText(machine)}</Badge>}
        {machine.serialNumber && <CodeTag>{machine.serialNumber}</CodeTag>}
        {machine.ageYears != null && <Badge>{machine.ageYears} yrs</Badge>}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-steel-100 pt-3 text-xs text-steel-500">
        <span className="flex items-center gap-1.5">
          <Wrench className="size-3.5" aria-hidden="true" />
          {machine.sessionCount
            ? `${machine.sessionCount} session${machine.sessionCount === 1 ? '' : 's'} · ${timeAgo(machine.lastTroubleshootedAt)}`
            : 'Not troubleshot yet'}
        </span>
        {machine.location && (
          <span className="flex max-w-[45%] items-center gap-1 truncate">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{machine.location}</span>
          </span>
        )}
      </div>
    </Link>
  );
}
