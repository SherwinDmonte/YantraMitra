import { m } from 'framer-motion';
import { BookOpen, MessageSquareText, Upload, Wrench } from 'lucide-react';

import { PATHS } from '../../routes/paths';
import { LogoMark } from '../layout/Logo';
import { Button } from '../ui';

function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Dark "command centre" header of the dashboard: greeting and quick actions. */
export function CommandBanner({ firstName }) {
  const today = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  return (
    <m.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-2xl bg-ink-950 p-6 text-white shadow-lift ring-1 ring-white/10 sm:p-8"
      aria-label="Overview"
    >
      <div className="bg-blueprint absolute inset-0" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-24 -right-16 size-72 animate-float rounded-full bg-accent-500/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-32 left-1/3 size-72 animate-float rounded-full bg-brand-500/20 blur-3xl [animation-delay:-3s]"
        aria-hidden="true"
      />
      <div className="hazard-stripe absolute inset-x-0 top-0 h-1" aria-hidden="true" />

      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <LogoMark className="hidden size-16 rounded-2xl shadow-2xl sm:block" />
          <div>
            <p className="text-xs font-semibold tracking-wider text-brand-300 uppercase">{today}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {greeting()}, <span className="text-gradient">{firstName}</span>
            </h1>
            <p className="mt-1 text-sm text-ink-200">Your troubleshooting activity at a glance.</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 lg:max-w-sm lg:justify-end">
          <Button to={PATHS.newTroubleshooting} leftIcon={Wrench}>
            New troubleshooting
          </Button>
          <Button
            to={PATHS.knowledgeBase}
            variant="secondary"
            leftIcon={Upload}
            className="!border-white/15 !bg-white/5 !text-white hover:!bg-white/10"
          >
            Upload manual
          </Button>
          <Button
            to={PATHS.assistant}
            variant="secondary"
            leftIcon={MessageSquareText}
            className="!border-white/15 !bg-white/5 !text-white hover:!bg-white/10"
          >
            Assistant
          </Button>
          <Button
            to={PATHS.documents}
            variant="ghost"
            leftIcon={BookOpen}
            className="!text-ink-100 hover:!bg-white/10"
          >
            Documents
          </Button>
        </div>
      </div>
    </m.section>
  );
}
