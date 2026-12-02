import { AlertTriangle, BookOpen, HardHat, RotateCcw, User, Wrench } from 'lucide-react';
import { useEffect, useState } from 'react';

import { cn } from '../../lib/cn';
import { timeAgo } from '../../lib/format';
import { pagesText, sourceKind } from '../../lib/troubleshooting';
import { FeedbackWidget } from '../feedback/FeedbackWidget';
import { CitedText } from '../troubleshooting/Citations';
import { Badge, Button } from '../ui';

function Avatar({ role }) {
  const Icon = role === 'user' ? User : Wrench;
  return (
    <span
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-full',
        role === 'user' ? 'bg-steel-200 text-steel-700' : 'bg-brand-500 text-ink-950',
      )}
      aria-hidden="true"
    >
      <Icon className="size-4" />
    </span>
  );
}

/** Answer text: one paragraph per line, inline [S1] markers as chips. */
function AnswerText({ text, sourceIds, onSelect }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed text-steel-800">
      {text
        .split(/\n+/)
        .filter((line) => line.trim())
        .map((line, i) => (
          <p key={i}>
            <CitedText text={line} sourceIds={sourceIds} onSelect={onSelect} />
          </p>
        ))}
    </div>
  );
}

function SourceStrip({ citations, onSelect }) {
  if (!citations.length) return null;
  return (
    <div className="mt-3 border-t border-steel-100 pt-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-steel-500">
        <BookOpen className="size-3.5" aria-hidden="true" /> Sources for this answer
      </p>
      <ul className="flex flex-wrap gap-2">
        {citations.map((c) => {
          const kind = sourceKind(c);
          return (
            <li key={c.sourceId} className="max-w-full min-w-0">
              <button
                type="button"
                onClick={() => onSelect(c.sourceId)}
                className="flex max-w-full items-center sm:max-w-[18rem] gap-2 rounded-md border border-steel-200 bg-surface px-2 py-1 text-left text-xs hover:border-brand-300 hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
              >
                {/* The accessible name is the visible text plus a hidden verb, with real
                    spaces between the parts (WCAG 2.5.3 label in name). */}
                <span className="sr-only">Preview source</span>{' '}
                <span className="font-semibold text-brand-800">{c.sourceId}</span>{' '}
                <span className="truncate text-steel-700">{c.title}</span>{' '}
                {pagesText(c) && (
                  <>
                    <span className="shrink-0 text-steel-500">{pagesText(c)}</span>{' '}
                  </>
                )}
                <Badge tone={kind.tone} className="shrink-0">
                  {kind.label}
                </Badge>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ChatMessageItem({ message, onPreview, feedback }) {
  if (message.role === 'user') {
    return (
      <li className="flex justify-end gap-3" data-role="user">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-brand-solid px-4 py-2.5 text-sm whitespace-pre-wrap text-white shadow-sm sm:max-w-[75%]">
          {message.content}
        </div>
        <Avatar role="user" />
      </li>
    );
  }
  const citations = message.citations ?? [];
  const sourceIds = new Set(citations.map((c) => c.sourceId));
  const select = (id) => onPreview(citations.find((c) => c.sourceId === id));
  return (
    <li className="flex gap-3" data-role="assistant">
      <Avatar role="assistant" />
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-steel-200 bg-surface px-4 py-3 shadow-sm sm:max-w-[85%]">
        {message.insufficientEvidence && (
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-warning-700">
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            Not covered by the available documentation - general guidance only, verify before use
          </p>
        )}
        <AnswerText text={message.content} sourceIds={sourceIds} onSelect={select} />
        {message.safetyNote && (
          <div className="mt-3 flex gap-2 rounded-lg border border-warning-500/40 bg-warning-50 px-3 py-2 text-xs text-warning-700">
            <HardHat className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Safety: </span>
              <CitedText text={message.safetyNote} sourceIds={sourceIds} onSelect={select} />
            </p>
          </div>
        )}
        <SourceStrip citations={citations} onSelect={select} />
        {message.createdAt && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-steel-500">{timeAgo(message.createdAt)}</p>
            {message.id && (
              <FeedbackWidget
                compact
                targetType="message"
                targetId={message.id}
                initial={feedback}
              />
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/** Shown while an answer is generated; the elapsed time sets expectations on slow days. */
export function TypingIndicator({ startedAt }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = Math.max(0, Math.round((now - startedAt) / 1000));
  return (
    <li className="flex gap-3" role="status" aria-live="polite" data-testid="typing">
      <Avatar role="assistant" />
      <div className="rounded-2xl rounded-tl-sm border border-steel-200 bg-surface px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex gap-1" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="size-1.5 animate-bounce rounded-full bg-brand-500"
                style={{ animationDelay: `${i * 150}ms` }}
              />
            ))}
          </span>
          <span className="text-sm text-steel-600">
            {seconds < 6 ? 'Searching your documentation…' : 'Writing a cited answer…'}
          </span>
          <span className="text-xs text-steel-500 tabular-nums">{seconds}s</span>
        </div>
      </div>
    </li>
  );
}

/** A question whose answer failed: keeps the text, offers retry or edit. */
export function FailedQuestion({ text, error, onRetry, onEdit }) {
  return (
    <li className="flex justify-end gap-3" data-testid="failed-question">
      <div className="max-w-[85%] sm:max-w-[75%]">
        <div className="rounded-2xl rounded-tr-sm border border-danger-500/40 bg-danger-50 px-4 py-2.5 text-sm whitespace-pre-wrap text-steel-800">
          {text}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2 text-xs">
          <span className="text-danger-700" role="alert">
            {error}
          </span>
          <Button size="sm" variant="secondary" leftIcon={RotateCcw} onClick={onRetry}>
            Retry
          </Button>
          <Button size="sm" variant="ghost" onClick={onEdit}>
            Edit
          </Button>
        </div>
      </div>
      <Avatar role="user" />
    </li>
  );
}
