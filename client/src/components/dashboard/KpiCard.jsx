import { m } from 'framer-motion';
import { useId } from 'react';

import { cn } from '../../lib/cn';
import { CountUp } from '../motion/Motion';
import { fadeUp } from '../motion/variants';

const TONES = {
  brand: 'from-brand-400 to-brand-600 text-ink-950',
  accent: 'from-accent-300 to-accent-600 text-ink-950',
  ink: 'from-ink-600 to-ink-900 text-white',
};

/** Small trend line (decorative; the numbers are in the sessions chart and its table). */
function Sparkline({ values }) {
  const id = `spark-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  if (!values?.length || values.every((v) => v === 0)) return null;
  const w = 120;
  const h = 36;
  const max = Math.max(...values, 1);
  const step = w / Math.max(values.length - 1, 1);
  const points = values.map((v, i) => [i * step, h - 3 - (v / max) * (h - 6)]);
  const line = points
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join('');
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-9 w-28"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--color-brand-500)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--color-brand-500)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${w},${h}L0,${h}Z`} fill={`url(#${id})`} />
      <path
        d={line}
        fill="none"
        stroke="var(--color-chart-mark)"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Dashboard KPI: counts up on first view, lifts and glows on hover. */
export function KpiCard({ label, value, icon: Icon, hint, tone = 'brand', trend }) {
  return (
    <m.div
      variants={fadeUp}
      className="glow-card group rounded-card border border-steel-200 bg-surface p-5 shadow-card transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lift"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-steel-500">{label}</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-steel-900 tabular-nums">
            <CountUp value={value} duration={1.1} />
          </p>
        </div>
        <span
          className={cn(
            'flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br shadow-card transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6',
            TONES[tone],
          )}
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        {hint && <p className="text-xs text-steel-500">{hint}</p>}
        <Sparkline values={trend} />
      </div>
    </m.div>
  );
}
