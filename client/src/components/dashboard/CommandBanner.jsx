import { m } from 'framer-motion';
import { BookOpen, MessageSquareText, Upload, Wrench } from 'lucide-react';

import { useApi } from '../../hooks/useApi';
import { cn } from '../../lib/cn';
import { PATHS } from '../../routes/paths';
import { systemService } from '../../services/system.service';
import { LogoMark } from '../layout/Logo';
import { Button } from '../ui';

function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function StatusLight({ label, state }) {
  const tone = {
    ok: 'bg-success-500',
    warn: 'bg-warning-500',
    down: 'bg-danger-500',
    unknown: 'bg-ink-500',
  }[state];
  const text = { ok: 'ready', warn: 'not configured', down: 'offline', unknown: 'checking…' }[
    state
  ];
  return (
    <li className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-ink-100">
      <span className="relative flex size-2">
        {state === 'ok' && (
          <span
            className="absolute inline-flex size-full animate-ping rounded-full bg-success-500 opacity-60"
            aria-hidden="true"
          />
        )}
        <span className={cn('relative inline-flex size-2 rounded-full', tone)} />
      </span>
      {label}: {text}
    </li>
  );
}

/** Dark "command centre" header of the dashboard: greeting, service status and quick actions. */
export function CommandBanner({ firstName }) {
  const { data, error, loading } = useApi((signal) => systemService.aiStatus({ signal }), []);

  const state = (ok, configured = true) => {
    if (loading && !data) return 'unknown';
    if (error || !data) return 'down';
    if (!configured) return 'warn';
    return ok ? 'ok' : 'down';
  };
  const lights = [
    { label: 'AI service', state: state(data?.aiService?.reachable) },
    {
      label: 'Gemini',
      state: state(
        data?.gemini?.reachable && data?.gemini?.primary?.available,
        data?.gemini?.configured,
      ),
    },
    { label: 'Web search', state: state(true, data?.tavily?.configured) },
  ];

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
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Service status">
              {lights.map((l) => (
                <StatusLight key={l.label} {...l} />
              ))}
            </ul>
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
