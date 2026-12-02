import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  BrainCircuit,
  FileSearch,
  FileText,
  Globe,
  Layers,
  ListChecks,
  MessageSquareText,
  ScanSearch,
  ShieldCheck,
  Upload,
} from 'lucide-react';

import { Logo } from '../components/layout/Logo';
import { Button, CodeTag } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { MACHINE_CATEGORIES, TAGLINE, TAGLINE_HI } from '../lib/constants';
import { PATHS } from '../routes/paths';

const FEATURES = [
  {
    icon: BookOpen,
    title: 'Knowledge Base RAG',
    text: 'Upload manuals, maintenance reports and troubleshooting guides. YantraMitra indexes them so answers come from your own documentation.',
  },
  {
    icon: Globe,
    title: 'Live Web Discovery',
    text: 'Searches manufacturer sites and trusted technical sources for manuals and error-code references, and labels official and third-party sources.',
  },
  {
    icon: Layers,
    title: 'Hybrid Retrieval',
    text: 'Semantic search finds relevant passages even when the wording differs, while BM25 keyword search makes exact error codes and model numbers count.',
  },
  {
    icon: ShieldCheck,
    title: 'Evidence-Based Reports',
    text: 'Every cause and step is cited and labelled as confirmed, inferred or requiring verification, with safety precautions included.',
  },
  {
    icon: MessageSquareText,
    title: 'Follow-up Conversations',
    text: 'Ask follow-up questions within a session. Machine context and earlier findings carry through the conversation.',
  },
  {
    icon: FileText,
    title: 'Reports & History',
    text: 'Save, revisit and download troubleshooting reports as PDFs, and track every machine and error code you have analysed.',
  },
];

const STEPS = [
  {
    icon: ListChecks,
    title: 'Describe the problem',
    text: 'Machine, model, error code and symptoms.',
  },
  {
    icon: ScanSearch,
    title: 'Retrieve evidence',
    text: 'Knowledge base and live web, searched together.',
  },
  {
    icon: BrainCircuit,
    title: 'Analyse with AI',
    text: 'Gemini reasons only over the retrieved evidence.',
  },
  {
    icon: BadgeCheck,
    title: 'Act with confidence',
    text: 'Cited causes, diagnostic steps and safety notes.',
  },
];

/** Illustrative mock of a report card — shows what the product produces. */
function ReportPreview() {
  return (
    <div className="relative rounded-card border border-steel-700 bg-steel-900/80 p-5 shadow-2xl backdrop-blur">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-steel-500">Troubleshooting report</p>
          <p className="mt-0.5 font-semibold text-white">CNC Lathe · Spindle overheating</p>
        </div>
        <CodeTag>ALM 2104</CodeTag>
      </div>
      <div className="mt-4 space-y-2.5">
        {[
          {
            label: 'Coolant flow restricted at spindle jacket',
            tag: 'Confirmed',
            tone: 'text-success-500',
            cite: 'S1 p.112',
          },
          {
            label: 'Spindle bearing preload out of tolerance',
            tag: 'Inferred',
            tone: 'text-warning-500',
            cite: 'S2 p.48',
          },
          {
            label: 'Thermal sensor calibration drift',
            tag: 'Verify',
            tone: 'text-info-500',
            cite: 'S3',
          },
        ].map((row) => (
          <div
            key={row.label}
            className="flex items-start justify-between gap-3 rounded-lg bg-steel-800/70 px-3 py-2.5"
          >
            <p className="text-sm text-steel-200">{row.label}</p>
            <div className="shrink-0 text-right">
              <p className={`text-xs font-semibold ${row.tone}`}>{row.tag}</p>
              <p className="font-mono text-[11px] text-steel-500">{row.cite}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-steel-800 pt-3 text-xs">
        <span className="flex items-center gap-1.5 text-steel-500">
          <FileSearch className="size-3.5" /> 3 sources · 2 official
        </span>
        <span className="font-semibold text-success-500">Confidence: High</span>
      </div>
      <p className="mt-3 text-center text-[11px] text-steel-500 italic">Illustrative example</p>
    </div>
  );
}

export default function LandingPage() {
  useDocumentTitle();
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="absolute inset-x-0 top-0 z-10">
        <div className="hazard-stripe h-1" aria-hidden="true" />
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo />
          <nav className="flex items-center gap-2">
            {isAuthenticated ? (
              <Button to={PATHS.dashboard} rightIcon={ArrowRight}>
                Open dashboard
              </Button>
            ) : (
              <>
                <Button
                  to={PATHS.login}
                  variant="ghost"
                  className="!text-steel-200 hover:!bg-steel-800"
                >
                  Sign in
                </Button>
                <Button to={PATHS.register}>Get started</Button>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="bg-blueprint relative overflow-hidden bg-steel-950 pt-32 pb-20 text-white sm:pb-28">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-brand-500/30 bg-brand-500/10 px-3 py-1 text-xs font-semibold tracking-wide text-brand-300 uppercase">
              AI-powered industrial troubleshooting
            </p>
            <h1 className="mt-5 text-4xl leading-[1.1] font-bold tracking-tight sm:text-5xl">
              {TAGLINE.split(' ').slice(0, 2).join(' ')}{' '}
              <span className="text-brand-400">{TAGLINE.split(' ').slice(2).join(' ')}</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-steel-300">
              Describe a machine fault and get a cited diagnostic report built from your manuals and
              trusted technical sources.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button
                to={isAuthenticated ? PATHS.newTroubleshooting : PATHS.register}
                size="lg"
                rightIcon={ArrowRight}
              >
                Start troubleshooting
              </Button>
              {!isAuthenticated && (
                <Button
                  to={PATHS.login}
                  size="lg"
                  variant="secondary"
                  className="!border-steel-700 !bg-steel-900 !text-white hover:!bg-steel-800"
                >
                  Sign in
                </Button>
              )}
            </div>
            <p className="mt-6 text-sm text-steel-500 italic">{TAGLINE_HI}</p>
          </div>
          <ReportPreview />
        </div>
      </section>

      {/* Machine categories */}
      <section className="border-b border-steel-200 bg-steel-50 py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-center text-xs font-semibold tracking-wider text-steel-500 uppercase">
            Built for every machine on the shop floor, not tied to one manufacturer
          </p>
          <ul className="mt-6 flex flex-wrap justify-center gap-2">
            {MACHINE_CATEGORIES.map(({ value, label, icon: Icon }) => (
              <li
                key={value}
                className="flex items-center gap-2 rounded-full border border-steel-200 bg-white px-3.5 py-1.5 text-sm text-steel-700"
              >
                <Icon className="size-4 text-brand-600" aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold tracking-wider text-brand-700 uppercase">
              How it works
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-steel-900">
              From error code to action plan
            </h2>
          </div>
          <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li
                key={title}
                className="relative rounded-card border border-steel-200 bg-white p-6 shadow-card"
              >
                <span className="absolute top-5 right-5 font-mono text-xs text-steel-500">
                  0{i + 1}
                </span>
                <div className="flex size-10 items-center justify-center rounded-lg bg-steel-900 text-brand-400">
                  <Icon className="size-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 font-semibold text-steel-900">{title}</h3>
                <p className="mt-1 text-sm text-steel-500">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Features */}
      <section className="bg-steel-50 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold tracking-wider text-brand-700 uppercase">
              Capabilities
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-steel-900">
              Grounded answers, not guesses
            </h2>
            <p className="mt-3 text-steel-500">
              A Hybrid Retrieval-Augmented Generation pipeline keeps every recommendation tied to
              real documentation.
            </p>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-card border border-steel-200 bg-white p-6">
                <div className="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Icon className="size-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 font-semibold text-steel-900">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-steel-500">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="bg-blueprint relative overflow-hidden rounded-2xl bg-steel-950 px-8 py-12 text-center text-white">
            <div className="hazard-stripe absolute inset-x-0 top-0 h-1" aria-hidden="true" />
            <Upload className="mx-auto size-8 text-brand-400" aria-hidden="true" />
            <h2 className="mt-4 text-2xl font-semibold sm:text-3xl">
              Bring your manuals. Get answers.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-steel-500">
              Create an account, upload your equipment documentation and run your first diagnosis.
            </p>
            <Button
              to={isAuthenticated ? PATHS.dashboard : PATHS.register}
              size="lg"
              className="mt-8"
              rightIcon={ArrowRight}
            >
              {isAuthenticated ? 'Go to dashboard' : 'Create a free account'}
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-steel-200 py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 text-sm text-steel-500 sm:flex-row sm:px-6 lg:px-8">
          <Logo tone="dark" />
          <p className="text-center">
            AI suggestions must be verified by qualified personnel. Always follow lockout/tagout and
            manufacturer safety procedures.
          </p>
        </div>
      </footer>
    </div>
  );
}
