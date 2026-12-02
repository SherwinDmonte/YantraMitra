import { MessageSquareText, Plus, Search, SearchX } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { PageHeader } from '../../components/layout/PageHeader';
import { CategoryIcon } from '../../components/machines/CategoryIcon';
import {
  Button,
  Card,
  CodeTag,
  ConfidenceMeter,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  Skeleton,
} from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDebounce } from '../../hooks/useDebounce';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { timeAgo } from '../../lib/format';
import { PATHS } from '../../routes/paths';
import { troubleshootingService } from '../../services/troubleshooting.service';

const PAGE_SIZE = 12;

function SessionCard({ session }) {
  const machine = session.machineSnapshot;
  const count = session.messageCount ?? 0;
  return (
    <li>
      <Link
        to={PATHS.assistantSession(session.id)}
        className="group flex h-full flex-col rounded-card border border-steel-200 bg-surface p-4 shadow-card transition hover:border-brand-300 hover:shadow-md focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
      >
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-steel-100 text-steel-600 group-hover:bg-brand-50 group-hover:text-brand-600">
            <CategoryIcon category={machine.category} className="size-4.5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-steel-500">
              {machine.manufacturer} {machine.model}
            </p>
            <p className="line-clamp-2 font-medium text-steel-900">{session.title}</p>
          </div>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-4 text-xs text-steel-500">
          {session.errorCode && <CodeTag>{session.errorCode}</CodeTag>}
          {session.report?.confidence?.level && (
            <ConfidenceMeter level={session.report.confidence.level} />
          )}
          <span className="inline-flex items-center gap-1">
            <MessageSquareText className="size-3.5" aria-hidden="true" />
            {count ? `${count / 2} question${count === 2 ? '' : 's'}` : 'No questions yet'}
          </span>
          <span className="ml-auto">{timeAgo(session.lastActivityAt ?? session.createdAt)}</span>
        </div>
      </Link>
    </li>
  );
}

export default function AssistantPage() {
  useDocumentTitle('AI Assistant');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const search = useDebounce(searchInput.trim());

  const { data, loading, error, reload } = useApi(
    (signal) =>
      troubleshootingService.list(
        {
          status: 'completed',
          sort: 'activity',
          page,
          limit: PAGE_SIZE,
          search: search || undefined,
        },
        { signal },
      ),
    [page, search],
  );
  const sessions = data?.sessions ?? [];
  const pagination = data?.pagination;

  let content;
  if (error && !data) content = <ErrorState message={error.message} onRetry={reload} />;
  else if (loading && !data) {
    content = (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-36" />
        ))}
      </div>
    );
  } else if (!sessions.length) {
    content = search ? (
      <EmptyState icon={SearchX} title="No conversations match your search" />
    ) : (
      <Card>
        <EmptyState
          icon={MessageSquareText}
          title="No completed analyses yet"
          description="Follow-up questions belong to a troubleshooting session. Start an analysis; once its report is ready you can ask about any step, value or part here."
          action={
            <Button to={PATHS.newTroubleshooting} leftIcon={Plus}>
              Start troubleshooting
            </Button>
          }
        />
      </Card>
    );
  } else {
    content = (
      <>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Sessions">
          {sessions.map((s) => (
            <SessionCard key={s.id} session={s} />
          ))}
        </ul>
        {pagination && pagination.totalPages > 1 && (
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            limit={pagination.limit}
            label="sessions"
            onPageChange={setPage}
          />
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Troubleshooting"
        title="AI Assistant"
        description="Continue a troubleshooting session with follow-up questions. Answers stay on that session's machine and cite your documents."
        actions={
          <Button to={PATHS.newTroubleshooting} leftIcon={Plus}>
            New session
          </Button>
        }
      />
      <div className="mb-4 max-w-md">
        <Input
          aria-label="Search sessions"
          leftIcon={Search}
          placeholder="Search by problem, error code, manufacturer or model"
          value={searchInput}
          onChange={(e) => {
            setSearchInput(e.target.value);
            setPage(1);
          }}
        />
      </div>
      {content}
    </>
  );
}
