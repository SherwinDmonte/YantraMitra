import { AnimatePresence, m } from 'framer-motion';
import { BookOpen, HardHat, Quote } from 'lucide-react';
import { useState } from 'react';

import { cn } from '../../lib/cn';

/*
 * Interactive example on the landing page. Every answer line and quote comes from the fictional
 * sample manuals in docs/sample-manuals, so the citations shown are genuine.
 */
const EXAMPLES = [
  {
    id: 'alm2104',
    code: 'ALM 2104',
    machine: 'Vortex VL-200 CNC lathe',
    question: 'Spindle overtemperature alarm after long machining cycles',
    answer: [
      {
        text: 'Check coolant flow at the spindle jacket outlet: a restricted jacket is the most common cause.',
        cite: 'S1',
      },
      { text: 'Verify oil-air lubrication pressure is between 0.3 and 0.5 MPa.', cite: 'S2' },
      {
        text: 'Compare the PT100 reading with an external thermometer to rule out a faulty sensor.',
        cite: 'S2',
      },
    ],
    safety: 'Lock out and tag out before removing spindle covers.',
    sources: {
      S1: {
        doc: 'VL-200 Operator Manual',
        page: 1,
        quote:
          'A restricted coolant jacket is the most common cause of rising spindle temperature during long machining cycles.',
      },
      S2: {
        doc: 'VL-200 Operator Manual',
        page: 1,
        quote:
          'Check coolant flow at the jacket outlet, verify lubrication pressure (0.3 to 0.5 MPa), and compare the PT100 reading with an external thermometer.',
      },
    },
  },
  {
    id: 'f03',
    code: 'F03',
    machine: 'AquaFlow CP-50 centrifugal pump',
    question: 'Pump stops with a dry-run fault shortly after starting',
    answer: [
      { text: 'Check the suction tank level and open the suction valve fully.', cite: 'S1' },
      { text: 'Vent air from the pump casing before restarting.', cite: 'S1' },
      { text: 'Never run the pump dry, especially after a seal replacement.', cite: 'S2' },
    ],
    safety: 'Isolate the pump electrically and hydraulically before opening it.',
    sources: {
      S1: {
        doc: 'CP-50 Service Guide',
        page: 1,
        quote:
          'Check suction tank level, open the suction valve fully and vent air from the casing before restarting.',
      },
      S2: {
        doc: 'CP-50 Service Guide',
        page: 1,
        quote:
          'Replace the seal faces as a matched set and never run the pump dry after seal replacement.',
      },
    },
  },
  {
    id: 'e07',
    code: 'E-07',
    machine: 'Vortex VL-200 CNC lathe',
    question: 'Servo amplifier overcurrent on the X axis',
    answer: [
      { text: 'Disconnect power and wait five minutes for the DC bus to discharge.', cite: 'S1' },
      { text: 'Then inspect the motor cable for damage.', cite: 'S1' },
      { text: 'Servo drive work is for qualified maintenance personnel only.', cite: 'S2' },
    ],
    safety: 'Stored DC-bus energy: always wait the full discharge time.',
    sources: {
      S1: {
        doc: 'VL-200 Operator Manual',
        page: 1,
        quote:
          'Disconnect power, wait five minutes for the DC bus to discharge, then inspect the motor cable for damage.',
      },
      S2: {
        doc: 'VL-200 Operator Manual',
        page: 1,
        quote: 'Only qualified maintenance personnel may work on the servo drives.',
      },
    },
  },
];

export function ExampleExplorer() {
  const [active, setActive] = useState(EXAMPLES[0].id);
  const [source, setSource] = useState('S1');
  const example = EXAMPLES.find((e) => e.id === active);
  const selected = example.sources[source];

  const choose = (id) => {
    setActive(id);
    setSource('S1');
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
      {/* Fault picker */}
      <div
        role="group"
        aria-label="Example faults"
        className="flex gap-2 overflow-x-auto lg:flex-col"
      >
        {EXAMPLES.map((e) => {
          const on = e.id === active;
          return (
            <button
              key={e.id}
              type="button"
              aria-pressed={on}
              aria-controls="example-panel"
              onClick={() => choose(e.id)}
              className={cn(
                'relative min-w-[15rem] rounded-xl border p-4 text-left transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none lg:min-w-0',
                on
                  ? 'border-brand-500 bg-surface shadow-glow'
                  : 'border-steel-200 bg-surface/60 hover:-translate-y-0.5 hover:border-steel-300 hover:shadow-card',
              )}
            >
              <span className="rounded bg-ink-900 px-1.5 py-0.5 font-mono text-xs font-medium text-brand-300">
                {e.code}
              </span>
              <p className="mt-2 text-sm font-semibold text-steel-900">{e.question}</p>
              <p className="mt-0.5 text-xs text-steel-500">{e.machine}</p>
            </button>
          );
        })}
      </div>

      {/* Answer */}
      <div
        id="example-panel"
        className="relative overflow-hidden rounded-2xl border border-steel-200 bg-surface p-5 shadow-card sm:p-6"
      >
        <AnimatePresence mode="wait">
          <m.div
            key={example.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.3 }}
          >
            <p className="text-xs font-semibold tracking-wider text-brand-700 uppercase">
              Cited answer
            </p>
            <ol className="mt-3 space-y-3">
              {example.answer.map((line, i) => (
                <li key={line.text} className="flex gap-3 text-sm leading-relaxed text-steel-800">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-steel-100 font-mono text-xs text-steel-600">
                    {i + 1}
                  </span>
                  <span>
                    {line.text}{' '}
                    <button
                      type="button"
                      onClick={() => setSource(line.cite)}
                      onMouseEnter={() => setSource(line.cite)}
                      onFocus={() => setSource(line.cite)}
                      aria-label={`Show source ${line.cite}`}
                      className={cn(
                        'rounded px-1 font-mono text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none',
                        source === line.cite
                          ? 'bg-brand-500 text-ink-950'
                          : 'bg-brand-50 text-brand-700 hover:bg-brand-100',
                      )}
                    >
                      [{line.cite}]
                    </button>
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-4 flex items-start gap-2 rounded-lg border border-warning-500/40 bg-warning-50 px-3 py-2 text-xs text-warning-700">
              <HardHat className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {example.safety}
            </p>

            {/* Source preview */}
            <AnimatePresence mode="wait">
              <m.figure
                key={`${example.id}-${source}`}
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="mt-4 rounded-xl border border-steel-200 bg-steel-50 p-4"
              >
                <figcaption className="flex items-center gap-2 text-xs text-steel-500">
                  <BookOpen className="size-3.5 text-brand-600" aria-hidden="true" />
                  <span className="font-semibold text-steel-700">{source}</span>
                  {selected.doc} · page {selected.page}
                </figcaption>
                <blockquote className="mt-2 flex gap-2 text-sm text-steel-700 italic">
                  <Quote className="size-4 shrink-0 text-steel-400" aria-hidden="true" />
                  {selected.quote}
                </blockquote>
              </m.figure>
            </AnimatePresence>
          </m.div>
        </AnimatePresence>
        <p className="mt-4 text-[11px] text-steel-500">
          Example built from the fictional sample manuals included with the project. Hover over or
          select a citation to see the passage it comes from.
        </p>
      </div>
    </div>
  );
}
