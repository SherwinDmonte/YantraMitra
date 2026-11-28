import { Link } from 'react-router-dom';

import { cn } from '../../lib/cn';

/** Gear-and-spark mark: a machine (yantra) with an intelligent core. */
export function LogoMark({ className }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-brand-500" />
      <path
        d="M16 6.5l1.6 2.6 3-.6.6 3 2.6 1.6-1.4 2.9 1.4 2.9-2.6 1.6-.6 3-3-.6L16 25.5l-1.6-2.6-3 .6-.6-3-2.6-1.6 1.4-2.9-1.4-2.9 2.6-1.6.6-3 3 .6z"
        className="fill-steel-950"
      />
      <circle cx="16" cy="16" r="4.2" className="fill-brand-400" />
      <circle cx="16" cy="16" r="1.6" className="fill-steel-950" />
    </svg>
  );
}

export function Logo({ to = '/', collapsed = false, tone = 'light', className }) {
  return (
    <Link
      to={to}
      className={cn('flex items-center gap-2.5', className)}
      aria-label="YantraMitra home"
    >
      <LogoMark />
      {!collapsed && (
        <span
          className={cn(
            'text-lg font-bold tracking-tight',
            tone === 'light' ? 'text-white' : 'text-steel-900',
          )}
        >
          Yantra<span className="text-brand-500">Mitra</span>
        </span>
      )}
    </Link>
  );
}
