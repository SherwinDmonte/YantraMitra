import { m } from 'framer-motion';
import {
  BadgeCheck,
  BrainCircuit,
  Combine,
  FileText,
  ListOrdered,
  MessageSquareText,
  Search,
} from 'lucide-react';

import { stagger } from '../motion/variants';

const NODES = [
  { icon: MessageSquareText, title: 'Your question', detail: 'machine + error code' },
  { icon: Search, title: 'Dense + keyword search', detail: 'BGE + ChromaDB, and BM25' },
  { icon: Combine, title: 'Rank fusion', detail: 'RRF + exact-code boost' },
  { icon: ListOrdered, title: 'Reranker', detail: 'BGE cross-encoder' },
  { icon: BrainCircuit, title: 'Gemini', detail: 'answers only from evidence' },
  { icon: BadgeCheck, title: 'Citation check', detail: 'invented sources removed' },
  { icon: FileText, title: 'Cited report', detail: 'causes, steps, safety' },
];

const node = {
  hidden: { opacity: 0, y: 16, scale: 0.96 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
};

/** The retrieval pipeline as a row of nodes that light up in order, joined by flowing lines. */
export function PipelineFlow() {
  return (
    <m.ol
      className="relative grid gap-3 sm:grid-cols-2 lg:grid-cols-7 lg:gap-0"
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: '-80px' }}
      variants={stagger(0.1, 0.12)}
    >
      {NODES.map(({ icon: Icon, title, detail }, i) => (
        <m.li key={title} variants={node} className="relative flex lg:flex-col lg:items-center">
          {/* connector to the next node (desktop) */}
          {i < NODES.length - 1 && (
            <span
              aria-hidden="true"
              className="flow-line absolute top-7 left-[calc(50%+1.75rem)] hidden h-0.5 w-[calc(100%-3.5rem)] lg:block"
            />
          )}
          <div className="flex items-center gap-3 lg:flex-col lg:gap-0 lg:px-1 lg:text-center">
            <span className="relative flex size-14 shrink-0 items-center justify-center rounded-2xl border border-steel-200 bg-surface text-brand-600 shadow-card">
              <Icon className="size-6" aria-hidden="true" />
              <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-ink-900 font-mono text-[10px] text-brand-300 ring-2 ring-steel-50">
                {i + 1}
              </span>
            </span>
            <div className="lg:mt-3">
              <p className="text-sm font-semibold text-steel-900">{title}</p>
              <p className="text-xs text-steel-500">{detail}</p>
            </div>
          </div>
        </m.li>
      ))}
    </m.ol>
  );
}
