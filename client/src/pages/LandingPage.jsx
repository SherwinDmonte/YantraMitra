import { m } from 'framer-motion';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  FileText,
  Globe,
  Layers,
  ListChecks,
  MessageSquareText,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import logoFullUrl from '../assets/logo-full.webp';
import { ExampleExplorer } from '../components/landing/ExampleExplorer';
import { HeroDiagnosis } from '../components/landing/HeroDiagnosis';
import { PipelineFlow } from '../components/landing/PipelineFlow';
import { Logo, LogoMark } from '../components/layout/Logo';
import { CountUp, MotionRoot, Reveal } from '../components/motion/Motion';
import { fadeUp, stagger } from '../components/motion/variants';
import { Button, ThemeToggle } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { cn } from '../lib/cn';
import { MACHINE_CATEGORIES, TAGLINE_HI } from '../lib/constants';
import { PATHS } from '../routes/paths';

const FEATURES = [
  {
    icon: BookOpen,
    title: 'Knowledge Base RAG',
    text: 'Upload manuals, maintenance reports and troubleshooting guides. Answers come from your own documentation, page by page.',
  },
  {
    icon: Globe,
    title: 'Live Web Discovery',
    text: 'Finds official manuals and error-code references for the exact model, respects robots.txt, and labels official and third-party sources.',
  },
  {
    icon: Layers,
    title: 'Hybrid Retrieval',
    text: 'Semantic search catches different wording; BM25 keyword search makes exact error codes and part numbers count. A reranker orders the best.',
  },
  {
    icon: ShieldCheck,
    title: 'Evidence-Based Reports',
    text: 'Every cause and step is cited and labelled confirmed, inferred or requires verification, with safety precautions in every report.',
  },
  {
    icon: MessageSquareText,
    title: 'Follow-up Conversations',
    text: '"How do I check it?" works: the assistant keeps the session’s machine and findings, and cites fresh evidence for every answer.',
  },
  {
    icon: FileText,
    title: 'Reports & History',
    text: 'Search every session by machine, category or error code, and download any report as a PDF.',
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
    text: 'Your manuals and the live web, searched together.',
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

// From the project's evaluation (README, "Evaluation"): 22 questions on five public manuals.
const STATS = [
  { value: 100, suffix: '%', label: 'of answers cite a source' },
  { value: 100, suffix: '%', label: 'right manual page in the top 3' },
  { value: 0, suffix: '', label: 'invented citations' },
  { value: 5.1, suffix: ' s', decimals: 1, label: 'median answer time' },
];

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#example', label: 'Example' },
  { href: '#features', label: 'Features' },
  { href: '#results', label: 'Results' },
];

function useScrolled(threshold = 24) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > threshold);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);
  return scrolled;
}

function SectionHeading({ eyebrow, title, text }) {
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-semibold tracking-wider text-brand-700 uppercase">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight text-steel-900 sm:text-4xl">
        {title}
      </h2>
      {text && <p className="mt-3 text-steel-500">{text}</p>}
    </Reveal>
  );
}

export default function LandingPage() {
  useDocumentTitle();
  const { isAuthenticated } = useAuth();
  const scrolled = useScrolled();
  const heroRef = useRef(null);

  // Mouse-following spotlight: CSS variables set directly (React never re-renders on move), at
  // most once per animation frame.
  const frame = useRef(0);
  const onHeroMove = (e) => {
    const { clientX, clientY } = e;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = heroRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--spot-x', `${clientX - r.left}px`);
      el.style.setProperty('--spot-y', `${clientY - r.top}px`);
    });
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return (
    <MotionRoot>
      <div className="min-h-screen bg-steel-50">
        {/* Header */}
        <header
          className={cn(
            'fixed inset-x-0 top-0 z-30 transition-all duration-300',
            scrolled
              ? 'border-b border-white/10 bg-ink-950/80 shadow-lg backdrop-blur-md'
              : 'bg-transparent',
          )}
        >
          <div className="hazard-stripe h-1" aria-hidden="true" />
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <Logo />
            <nav className="hidden items-center gap-1 md:flex" aria-label="Page sections">
              {NAV.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="rounded-md px-3 py-2 text-sm text-ink-200 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="flex items-center gap-2">
              <ThemeToggle tone="onDark" />
              {isAuthenticated ? (
                <Button to={PATHS.dashboard} rightIcon={ArrowRight}>
                  Open dashboard
                </Button>
              ) : (
                <>
                  <span className="hidden sm:block">
                    <Button
                      to={PATHS.login}
                      variant="ghost"
                      className="!text-ink-100 hover:!bg-white/10"
                    >
                      Sign in
                    </Button>
                  </span>
                  <Button to={PATHS.register}>Get started</Button>
                </>
              )}
            </div>
          </div>
        </header>

        <main>
          {/* Hero */}
          <section
            ref={heroRef}
            onMouseMove={onHeroMove}
            className="relative overflow-hidden bg-ink-950 pt-32 pb-20 text-white sm:pb-28"
          >
            {/* Background: grid, drifting glows, mouse spotlight */}
            <div
              className="bg-blueprint absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,#000_30%,transparent_75%)]"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute -top-40 -left-32 size-[34rem] animate-float rounded-full bg-brand-500/20 blur-3xl"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute -right-40 bottom-[-12rem] size-[36rem] animate-float rounded-full bg-accent-500/20 blur-3xl [animation-delay:-3s]"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-0 hidden bg-[radial-gradient(500px_circle_at_var(--spot-x,50%)_var(--spot-y,30%),rgb(34_211_238/0.10),transparent_60%)] md:block"
              aria-hidden="true"
            />

            <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
              <m.div initial="hidden" animate="show" variants={stagger(0.05, 0.1)}>
                <m.p
                  variants={fadeUp}
                  className="inline-flex items-center gap-2 rounded-full border border-brand-500/30 bg-brand-500/10 px-3 py-1 text-xs font-semibold tracking-wide text-brand-300 uppercase"
                >
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  AI-powered industrial troubleshooting
                </m.p>
                <m.h1
                  variants={fadeUp}
                  className="mt-5 text-4xl leading-[1.08] font-bold tracking-tight sm:text-5xl lg:text-6xl"
                >
                  Diagnose machine faults with <span className="text-gradient">evidence</span>, not
                  guesswork.
                </m.h1>
                <m.p variants={fadeUp} className="mt-6 max-w-xl text-lg text-ink-200">
                  Describe a fault and an error code. YantraMitra searches your manuals and official
                  documentation and writes a cited diagnosis: causes, checks, fixes and safety
                  precautions.
                </m.p>
                <m.div variants={fadeUp} className="mt-8 flex flex-wrap gap-3">
                  <Button
                    to={isAuthenticated ? PATHS.newTroubleshooting : PATHS.register}
                    size="lg"
                    rightIcon={ArrowRight}
                  >
                    Start troubleshooting
                  </Button>
                  <Button
                    href="#example"
                    size="lg"
                    variant="secondary"
                    className="!border-white/15 !bg-white/5 !text-white hover:!bg-white/10"
                  >
                    See an example
                  </Button>
                </m.div>
                <m.ul
                  variants={fadeUp}
                  className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-200"
                >
                  {['Every finding cited', 'Self-hosted', 'Free and open source'].map((t) => (
                    <li key={t} className="flex items-center gap-1.5">
                      <CheckCircle2 className="size-4 text-accent-400" aria-hidden="true" />
                      {t}
                    </li>
                  ))}
                </m.ul>
                <m.p variants={fadeUp} className="mt-6 text-sm text-ink-300 italic">
                  {TAGLINE_HI}
                </m.p>
              </m.div>

              <m.div
                className="relative mt-10 lg:mt-0 lg:pl-8"
                initial={{ opacity: 0, y: 30, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.7, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                {/* Floating logo with an orbit ring */}
                <div
                  className="absolute -top-[5.5rem] left-4 z-10 hidden animate-float sm:block lg:left-10"
                  aria-hidden="true"
                >
                  <span className="absolute -inset-3 animate-[spin_14s_linear_infinite] rounded-[1.6rem] border border-dashed border-accent-400/40" />
                  <span className="absolute -inset-1 rounded-3xl bg-accent-400/20 blur-xl" />
                  <LogoMark className="relative size-20 rounded-2xl shadow-2xl ring-white/15" />
                </div>
                <HeroDiagnosis />
              </m.div>
            </div>
          </section>

          {/* Machine categories (endless strip) */}
          <section className="border-b border-steel-200 bg-surface py-8" aria-label="Machine types">
            <p className="text-center text-xs font-semibold tracking-wider text-steel-500 uppercase">
              Built for every machine on the shop floor, not tied to one manufacturer
            </p>
            <div className="marquee mt-5 overflow-hidden">
              <ul className="marquee-track flex w-max gap-3">
                {[...MACHINE_CATEGORIES, ...MACHINE_CATEGORIES].map(
                  ({ value, label, icon: Icon }, i) => (
                    <li
                      key={`${value}-${i}`}
                      aria-hidden={i >= MACHINE_CATEGORIES.length ? 'true' : undefined}
                      className="flex items-center gap-2 rounded-full border border-steel-200 bg-steel-50 px-4 py-2 text-sm whitespace-nowrap text-steel-700"
                    >
                      <Icon className="size-4 text-brand-600" aria-hidden="true" />
                      {label}
                    </li>
                  ),
                )}
              </ul>
            </div>
          </section>

          {/* How it works */}
          <section id="how" className="scroll-mt-20 py-20 sm:py-24">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <SectionHeading eyebrow="How it works" title="From error code to action plan" />
              <m.ol
                className="relative mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, margin: '-80px' }}
                variants={stagger(0, 0.12)}
              >
                {/* progress line behind the steps (desktop) */}
                <m.span
                  aria-hidden="true"
                  className="absolute top-11 right-[12%] left-[12%] hidden h-0.5 origin-left bg-gradient-to-r from-brand-500 via-brand-400 to-accent-400 lg:block"
                  variants={{
                    hidden: { scaleX: 0 },
                    show: { scaleX: 1, transition: { duration: 1.2, ease: 'easeInOut' } },
                  }}
                />
                {STEPS.map(({ icon: Icon, title, text }, i) => (
                  <m.li
                    key={title}
                    variants={fadeUp}
                    className="glow-card relative rounded-card border border-steel-200 bg-surface p-6 shadow-card transition-transform duration-300 hover:-translate-y-1"
                  >
                    <span className="absolute top-5 right-5 font-mono text-xs text-steel-500">
                      0{i + 1}
                    </span>
                    <div className="relative flex size-11 items-center justify-center rounded-xl bg-ink-900 text-brand-400 ring-1 ring-white/10">
                      <Icon className="size-5" aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 font-semibold text-steel-900">{title}</h3>
                    <p className="mt-1 text-sm text-steel-500">{text}</p>
                  </m.li>
                ))}
              </m.ol>
            </div>
          </section>

          {/* Interactive example */}
          <section
            id="example"
            className="scroll-mt-20 border-y border-steel-200 bg-surface py-20 sm:py-24"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                eyebrow="Try it"
                title="See what a cited answer looks like"
                text="Pick a fault. Every line points to the manual passage it comes from."
              />
              <Reveal className="mt-12">
                <ExampleExplorer />
              </Reveal>
            </div>
          </section>

          {/* Features */}
          <section id="features" className="scroll-mt-20 py-20 sm:py-24">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                eyebrow="Capabilities"
                title="Grounded answers, not guesses"
                text="A hybrid retrieval-augmented generation pipeline keeps every recommendation tied to real documentation."
              />
              <m.div
                className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3"
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, margin: '-80px' }}
                variants={stagger(0, 0.08)}
              >
                {FEATURES.map(({ icon: Icon, title, text }) => (
                  <m.div
                    key={title}
                    variants={fadeUp}
                    className="glow-card group rounded-card border border-steel-200 bg-surface p-6 shadow-card transition-transform duration-300 hover:-translate-y-1"
                  >
                    <div className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
                      <Icon className="size-5" aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 font-semibold text-steel-900">{title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-steel-500">{text}</p>
                  </m.div>
                ))}
              </m.div>
            </div>
          </section>

          {/* Under the hood */}
          <section className="border-y border-steel-200 bg-surface py-20 sm:py-24">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                eyebrow="Under the hood"
                title="Hybrid RAG, step by step"
                text="Two searches, fused and reranked, then a model that may only use what was found, and a check that removes anything it cannot back up."
              />
              <div className="mt-14">
                <PipelineFlow />
              </div>
            </div>
          </section>

          {/* Results */}
          <section id="results" className="scroll-mt-20 py-20 sm:py-24">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                eyebrow="Measured, not claimed"
                title="Evaluation results"
                text="22 questions with known answer pages, over five public manufacturer manuals."
              />
              <m.dl
                className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, margin: '-80px' }}
                variants={stagger(0, 0.1)}
              >
                {STATS.map((s) => (
                  <m.div
                    key={s.label}
                    variants={fadeUp}
                    className="glow-card rounded-card border border-steel-200 bg-surface p-6 text-center shadow-card"
                  >
                    <dt className="sr-only">{s.label}</dt>
                    <dd className="text-4xl font-bold tracking-tight text-steel-900 tabular-nums">
                      <CountUp value={s.value} suffix={s.suffix} decimals={s.decimals ?? 0} />
                    </dd>
                    <dd className="mt-1 text-sm text-steel-500" aria-hidden="true">
                      {s.label}
                    </dd>
                  </m.div>
                ))}
              </m.dl>
            </div>
          </section>

          {/* CTA */}
          <section className="pb-20 sm:pb-24">
            <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
              <Reveal className="relative overflow-hidden rounded-3xl bg-ink-950 px-6 py-12 text-white ring-1 ring-white/10 sm:px-12">
                <div className="bg-blueprint absolute inset-0" aria-hidden="true" />
                <div
                  className="absolute -top-24 -right-24 size-72 rounded-full bg-brand-500/25 blur-3xl"
                  aria-hidden="true"
                />
                <div
                  className="absolute -bottom-24 -left-24 size-72 rounded-full bg-accent-500/20 blur-3xl"
                  aria-hidden="true"
                />
                <div className="hazard-stripe absolute inset-x-0 top-0 h-1" aria-hidden="true" />
                <div className="relative grid items-center gap-8 md:grid-cols-[1fr_auto]">
                  <div>
                    <h2 className="text-2xl font-semibold sm:text-3xl">
                      Bring your manuals. Get answers you can check.
                    </h2>
                    <p className="mt-3 max-w-xl text-ink-200">
                      Create an account, upload your equipment documentation and run your first
                      diagnosis in minutes.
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
                  <img
                    src={logoFullUrl}
                    alt="YantraMitra logo"
                    width="208"
                    height="180"
                    loading="lazy"
                    decoding="async"
                    className="mx-auto w-52 rounded-2xl shadow-2xl ring-1 ring-white/10 transition-transform duration-500 hover:scale-105 hover:rotate-1"
                  />
                </div>
              </Reveal>
            </div>
          </section>
        </main>

        {/* Footer */}
        <footer className="border-t border-steel-200 bg-surface py-8">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-sm text-steel-500 sm:flex-row sm:px-6 lg:px-8">
            <Logo tone="dark" />
            <p className="max-w-xl text-center">
              AI suggestions must be verified by qualified personnel. Always follow lockout/tagout
              and manufacturer safety procedures.
            </p>
            <ThemeToggle />
          </div>
        </footer>
      </div>
    </MotionRoot>
  );
}
