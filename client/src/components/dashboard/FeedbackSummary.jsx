import { MessageSquareText, ThumbsUp } from 'lucide-react';
import { Link } from 'react-router-dom';

import { FEEDBACK_LABEL } from '../../lib/feedback';
import { timeAgo } from '../../lib/format';
import { PATHS } from '../../routes/paths';
import { Card, CardBody, CardHeader, EmptyState } from '../ui';

const ORDER = [
  'helpful',
  'not_helpful',
  'incorrect_diagnosis',
  'missing_documentation',
  'incorrect_source',
];

/**
 * Feedback on reports and answers (11.2.3), for evaluating answer quality:
 * the share marked helpful, a count per feedback type, and the latest problem reports.
 */
export function FeedbackSummary({ feedback }) {
  const total = feedback?.total ?? 0;
  const max = Math.max(1, ...ORDER.map((t) => feedback?.byType?.[t] ?? 0));
  return (
    <Card>
      <CardHeader
        icon={ThumbsUp}
        title="Answer quality feedback"
        description="Your ratings of reports and chat answers"
      />
      <CardBody>
        {total === 0 ? (
          <EmptyState
            className="border-none py-8"
            icon={ThumbsUp}
            title="No feedback yet"
            description="Rate a report or a chat answer with the thumbs buttons to track answer quality here."
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,1fr)]">
            <div data-testid="helpful-rate">
              <p className="text-4xl font-semibold text-steel-900 tabular-nums">
                {Math.round((feedback.helpfulRate ?? 0) * 100)}%
              </p>
              <p className="mt-1 text-sm text-steel-500">
                marked helpful, of {total} rating{total === 1 ? '' : 's'}
              </p>
              <p className="mt-3 text-xs text-steel-500">
                {feedback.byTarget.report} on reports · {feedback.byTarget.message} on chat answers
              </p>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold tracking-wide text-steel-500 uppercase">
                By type
              </p>
              <ul className="space-y-2" aria-label="Feedback by type">
                {ORDER.map((t) => {
                  const n = feedback.byType[t] ?? 0;
                  return (
                    <li key={t} className="grid grid-cols-[8.5rem_1fr_2rem] items-center gap-2">
                      <span className="truncate text-sm text-steel-700">{FEEDBACK_LABEL[t]}</span>
                      <span className="h-2 rounded-full bg-steel-100" aria-hidden="true">
                        <span
                          className="block h-2 rounded-full bg-brand-500"
                          style={{ width: `${(n / max) * 100}%` }}
                        />
                      </span>
                      <span className="text-right text-sm font-medium text-steel-900 tabular-nums">
                        {n}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold tracking-wide text-steel-500 uppercase">
                Latest problems reported
              </p>
              {feedback.recentIssues.length === 0 ? (
                <p className="text-sm text-steel-500">None - every rating so far is helpful.</p>
              ) : (
                <ul className="divide-y divide-steel-100">
                  {feedback.recentIssues.map((f) => {
                    const to =
                      f.targetType === 'message' && f.sessionId
                        ? PATHS.assistantSession(f.sessionId)
                        : f.reportId
                          ? PATHS.reportDetails(f.reportId)
                          : f.sessionId
                            ? PATHS.troubleshootingResult(f.sessionId)
                            : null;
                    const body = (
                      <>
                        <p className="flex items-center gap-1.5 text-sm font-medium text-steel-900">
                          {f.targetType === 'message' && (
                            <MessageSquareText
                              className="size-3.5 text-steel-400"
                              aria-label="Chat answer"
                            />
                          )}
                          {FEEDBACK_LABEL[f.type]}
                          <span className="ml-auto text-xs font-normal text-steel-400">
                            {timeAgo(f.at)}
                          </span>
                        </p>
                        <p className="truncate text-xs text-steel-500">
                          {f.comment || f.sessionTitle || 'No comment'}
                        </p>
                      </>
                    );
                    return (
                      <li key={f.id}>
                        {to ? (
                          <Link
                            to={to}
                            className="-mx-2 block rounded-lg px-2 py-2 hover:bg-steel-50"
                          >
                            {body}
                          </Link>
                        ) : (
                          <div className="py-2">{body}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
