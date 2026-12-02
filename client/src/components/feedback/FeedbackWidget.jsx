import { Flag, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useId, useState } from 'react';

import { parseApiError } from '../../lib/api';
import { FEEDBACK_LABEL, PROBLEMS } from '../../lib/feedback';
import { cn } from '../../lib/cn';
import { toast } from '../../lib/toast';
import { feedbackService } from '../../services/feedback.service';
import { Button } from '../ui';

function IconToggle({ active, label, icon: Icon, onClick, disabled, tone }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-md border transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-50',
        active
          ? tone === 'good'
            ? 'border-success-500/40 bg-success-50 text-success-700'
            : 'border-danger-500/40 bg-danger-50 text-danger-700'
          : 'border-steel-200 bg-surface text-steel-500 hover:bg-steel-50 hover:text-steel-800',
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}

/**
 * "Was this helpful?" for a report or a chat answer. A thumbs-down opens a short form
 * (what was wrong + optional comment). One feedback per target; it can be changed.
 */
export function FeedbackWidget({ targetType, targetId, initial, compact = false, onChange }) {
  const [feedback, setFeedback] = useState(initial ?? null);
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(
    initial && initial.type !== 'helpful' ? initial.type : 'incorrect_diagnosis',
  );
  const [comment, setComment] = useState(initial?.comment ?? '');
  const [busy, setBusy] = useState(false);
  const formId = useId();

  const save = async (nextType, nextComment) => {
    setBusy(true);
    try {
      const saved = await feedbackService.submit({
        targetType,
        targetId,
        type: nextType,
        comment: nextComment?.trim() || undefined,
      });
      setFeedback(saved);
      setOpen(false);
      onChange?.(saved);
      toast.success('Thank you for the feedback');
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!feedback) return;
    setBusy(true);
    try {
      await feedbackService.remove(feedback.id);
      setFeedback(null);
      onChange?.(null);
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const helpful = feedback?.type === 'helpful';
  const problem = feedback && !helpful;
  const subject = targetType === 'message' ? 'answer' : 'report';

  return (
    <div className={cn(compact ? 'text-xs' : 'text-sm')} data-testid={`feedback-${targetType}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-steel-500">
          {compact ? 'Helpful?' : `Was this ${subject} helpful?`}
        </span>
        <IconToggle
          icon={ThumbsUp}
          label={`Mark this ${subject} as helpful`}
          tone="good"
          active={helpful}
          disabled={busy}
          onClick={() => (helpful ? remove() : save('helpful'))}
        />
        <IconToggle
          icon={ThumbsDown}
          label={`Report a problem with this ${subject}`}
          active={problem || open}
          disabled={busy}
          onClick={() => setOpen((o) => !o)}
        />
        {problem && !open && (
          <span className="inline-flex items-center gap-1 text-danger-700">
            <Flag className="size-3.5" aria-hidden="true" />
            {FEEDBACK_LABEL[feedback.type]}
            <button
              type="button"
              onClick={remove}
              className="ml-1 text-steel-500 underline hover:text-steel-800"
            >
              Withdraw
            </button>
          </span>
        )}
        {helpful && <span className="text-success-700">Thanks!</span>}
      </div>

      {open && (
        <form
          aria-label={`What was wrong with this ${subject}?`}
          className="mt-3 space-y-3 rounded-lg border border-steel-200 bg-surface p-3"
          onSubmit={(e) => {
            e.preventDefault();
            save(type, comment);
          }}
        >
          <fieldset>
            <legend className="mb-2 font-medium text-steel-800">What was wrong?</legend>
            <div className="flex flex-wrap gap-2">
              {PROBLEMS.map((p) => (
                <label
                  key={p.value}
                  className={cn(
                    'cursor-pointer rounded-full border px-3 py-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500',
                    type === p.value
                      ? 'border-brand-500 bg-brand-50 text-brand-800'
                      : 'border-steel-200 text-steel-600 hover:bg-steel-50',
                  )}
                >
                  <input
                    type="radio"
                    name={`${formId}-type`}
                    value={p.value}
                    checked={type === p.value}
                    onChange={() => setType(p.value)}
                    className="sr-only"
                  />
                  {p.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor={`${formId}-comment`} className="mb-1 block text-steel-700">
              Details <span className="text-steel-500">(optional)</span>
            </label>
            <textarea
              id={`${formId}-comment`}
              rows={2}
              maxLength={2000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="e.g. the manual says the limit is 6 L/min, not 8"
              className="w-full rounded-md border border-steel-300 px-3 py-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none"
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={busy}>
              Send feedback
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
