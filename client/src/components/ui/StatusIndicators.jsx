import { CircleAlert, CircleCheck, Clock, LoaderCircle } from 'lucide-react';

import { cn } from '../../lib/cn';
import { Badge } from './Badge';

const DOCUMENT_STATUS = {
  queued: { tone: 'neutral', label: 'Queued', icon: Clock },
  processing: { tone: 'info', label: 'Processing', icon: LoaderCircle, spin: true },
  indexed: { tone: 'success', label: 'Indexed', icon: CircleCheck },
  failed: { tone: 'danger', label: 'Failed', icon: CircleAlert },
};

/** Status badge for knowledge-base documents (queued / processing / indexed / failed). */
export function DocumentStatusBadge({ status }) {
  const cfg = DOCUMENT_STATUS[status] ?? DOCUMENT_STATUS.queued;
  const Icon = cfg.icon;
  return (
    <Badge tone={cfg.tone}>
      <Icon className={cn('size-3.5', cfg.spin && 'animate-spin')} aria-hidden="true" />
      {cfg.label}
    </Badge>
  );
}

const SESSION_STATUS = {
  pending: { tone: 'neutral', label: 'Pending' },
  processing: { tone: 'info', label: 'Analysing' },
  completed: { tone: 'success', label: 'Completed' },
  failed: { tone: 'danger', label: 'Failed' },
};

export function SessionStatusBadge({ status }) {
  const cfg = SESSION_STATUS[status] ?? SESSION_STATUS.pending;
  return (
    <Badge tone={cfg.tone} dot>
      {cfg.label}
    </Badge>
  );
}

const CONFIDENCE = {
  low: { label: 'Low', bars: 1, color: 'bg-danger-500', text: 'text-danger-700' },
  medium: { label: 'Medium', bars: 2, color: 'bg-warning-500', text: 'text-warning-700' },
  high: { label: 'High', bars: 3, color: 'bg-success-500', text: 'text-success-700' },
};

// Fixed colours for panels that are dark in both themes (e.g. the chat's machine panel).
const ON_DARK_TEXT = {
  low: 'text-danger-500',
  medium: 'text-warning-500',
  high: 'text-success-500',
};

/**
 * Three-segment meter for report confidence / evidence quality.
 * tone="onDark" for always-dark panels; the default follows the theme.
 */
export function ConfidenceMeter({ level = 'low', label = 'Confidence', tone, className }) {
  const cfg = CONFIDENCE[level] ?? CONFIDENCE.low;
  const onDark = tone === 'onDark';
  return (
    <div className={cn('inline-flex items-center gap-2', className)}>
      <span className={cn('text-xs font-medium', onDark ? 'text-ink-200' : 'text-steel-500')}>
        {label}
      </span>
      <div
        className="flex gap-0.5"
        role="meter"
        aria-valuemin={1}
        aria-valuemax={3}
        aria-valuenow={cfg.bars}
        aria-label={`${label}: ${cfg.label}`}
      >
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn(
              'h-2 w-5 rounded-sm',
              i <= cfg.bars ? cfg.color : onDark ? 'bg-ink-600' : 'bg-steel-200',
            )}
          />
        ))}
      </div>
      <span className={cn('text-xs font-semibold', onDark ? ON_DARK_TEXT[level] : cfg.text)}>
        {cfg.label}
      </span>
    </div>
  );
}

const EVIDENCE = {
  confirmed: { tone: 'success', label: 'Confirmed by documentation' },
  inferred: { tone: 'warning', label: 'Inferred from evidence' },
  requires_verification: { tone: 'info', label: 'Requires technician verification' },
};

/** Label distinguishing confirmed facts, inferences and items needing verification. */
export function EvidenceTypeBadge({ type }) {
  const cfg = EVIDENCE[type] ?? EVIDENCE.inferred;
  return <Badge tone={cfg.tone}>{cfg.label}</Badge>;
}
