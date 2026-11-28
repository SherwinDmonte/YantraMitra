import { BookOpen, Globe, ShieldCheck } from 'lucide-react';

import { TAGLINE, TAGLINE_HI } from '../../lib/constants';
import { Logo } from './Logo';

const POINTS = [
  { icon: BookOpen, text: 'Answers grounded in your own manuals and maintenance records' },
  { icon: Globe, text: 'Live discovery of manufacturer documentation and error-code references' },
  {
    icon: ShieldCheck,
    text: 'Every finding cited, with safety precautions built into each report',
  },
];

/** Split-screen layout for login / registration. */
export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Brand panel */}
      <div className="bg-blueprint relative hidden flex-col justify-between overflow-hidden bg-steel-950 p-10 text-white lg:flex">
        <div className="hazard-stripe absolute inset-x-0 top-0 h-1.5" aria-hidden="true" />
        <Logo />
        <div className="max-w-md">
          <p className="text-sm font-semibold tracking-wider text-brand-400 uppercase">{TAGLINE}</p>
          <h2 className="mt-3 text-3xl leading-tight font-semibold">
            Diagnose machine faults with evidence, not guesswork.
          </h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex gap-3 text-sm text-steel-300">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-steel-800 text-brand-400">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="pt-1.5">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-steel-500 italic">{TAGLINE_HI}</p>
      </div>

      {/* Form panel */}
      <div className="flex flex-col justify-center px-4 py-10 sm:px-8">
        <div className="mx-auto w-full max-w-sm">
          <Logo tone="dark" className="mb-8 lg:hidden" />
          <h1 className="text-2xl font-semibold tracking-tight text-steel-900">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-steel-500">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-steel-600">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
