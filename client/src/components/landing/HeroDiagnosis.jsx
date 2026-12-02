import { AnimatePresence, m, useInView, useReducedMotion } from 'framer-motion';
import { Check, FileSearch, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const STAGES = [
  'Reading your manuals',
  'Ranking evidence',
  'Writing with Gemini',
  'Validating citations',
];

// From the bundled fictional sample manual (docs/sample-manuals), so the example is real output
// of the kind the app produces, not invented numbers.
const FINDINGS = [
  {
    text: 'Coolant flow restricted at the spindle jacket',
    tag: 'Confirmed',
    tone: 'text-success-500',
    cite: 'S1 · p.1',
  },
  {
    text: 'Oil-air lubrication pressure outside 0.3–0.5 MPa',
    tag: 'Inferred',
    tone: 'text-warning-500',
    cite: 'S1 · p.1',
  },
  {
    text: 'PT100 sensor reading drifted from actual temperature',
    tag: 'Verify',
    tone: 'text-accent-400',
    cite: 'S2 · p.1',
  },
];

const STAGE_MS = 850;
const HOLD_MS = 5200;

/** Looping "live analysis" card in the hero: stages tick through, then cited findings appear. */
export function HeroDiagnosis() {
  const ref = useRef(null);
  const inView = useInView(ref, { margin: '-80px' });
  const reduce = useReducedMotion();
  const [step, setStep] = useState(reduce ? STAGES.length : 0);

  useEffect(() => {
    if (reduce || !inView) return undefined; // static when motion is reduced; paused off-screen
    const delay = step < STAGES.length ? STAGE_MS : HOLD_MS;
    const id = window.setTimeout(() => setStep((s) => (s >= STAGES.length ? 0 : s + 1)), delay);
    return () => window.clearTimeout(id);
  }, [step, inView, reduce]);

  const done = step >= STAGES.length;
  const progress = Math.min(step / STAGES.length, 1);

  return (
    <div
      ref={ref}
      className="relative rounded-2xl border border-white/10 bg-ink-900/95 p-5 shadow-2xl ring-1 ring-black/20"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-ink-300">Troubleshooting report</p>
          <p className="mt-0.5 font-semibold text-white">Vortex VL-200 · Spindle overheating</p>
        </div>
        <span className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-xs font-medium text-brand-300 ring-1 ring-white/10">
          ALM 2104
        </span>
      </div>

      {/* Progress */}
      <div className="mt-4">
        <div className="flex items-center justify-between text-xs">
          {/* No live region: this loops, and would be announced over and over. */}
          <span className="flex items-center gap-1.5 text-ink-200">
            {done ? (
              <Check className="size-3.5 text-success-500" aria-hidden="true" />
            ) : (
              <Loader2 className="size-3.5 animate-spin text-accent-400" aria-hidden="true" />
            )}
            {done ? 'Report ready' : STAGES[step]}
          </span>
          <span className="font-mono text-ink-300 tabular-nums">{Math.round(progress * 100)}%</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-800">
          <m.div
            className="h-full origin-left rounded-full bg-gradient-to-r from-brand-500 to-accent-400"
            initial={false}
            animate={{ scaleX: progress }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          />
        </div>
      </div>

      {/* Findings */}
      <ul className="mt-4 min-h-[11.5rem] space-y-2.5">
        <AnimatePresence>
          {done &&
            FINDINGS.map((row, i) => (
              <m.li
                key={row.text}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0, transition: { delay: i * 0.18, duration: 0.4 } }}
                exit={{ opacity: 0, transition: { duration: 0.2 } }}
                className="flex items-start justify-between gap-3 rounded-lg bg-ink-800/70 px-3 py-2.5"
              >
                <p className="text-sm text-ink-100">{row.text}</p>
                <div className="shrink-0 text-right">
                  <p className={`text-xs font-semibold ${row.tone}`}>{row.tag}</p>
                  <p className="font-mono text-[11px] text-ink-300">{row.cite}</p>
                </div>
              </m.li>
            ))}
        </AnimatePresence>
      </ul>

      <div className="mt-4 flex items-center justify-between border-t border-ink-800 pt-3 text-xs">
        <span className="flex items-center gap-1.5 text-ink-300">
          <FileSearch className="size-3.5" aria-hidden="true" /> 2 sources · every finding cited
        </span>
        <span className={done ? 'font-semibold text-success-500' : 'text-ink-400'}>
          Confidence: {done ? 'High' : '…'}
        </span>
      </div>
      <p className="mt-3 text-center text-[11px] text-ink-400 italic">
        Illustrative example from the bundled sample manual
      </p>
    </div>
  );
}
