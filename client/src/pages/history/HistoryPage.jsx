import { FileText, History, MessageSquareText, Plus, Search, SearchX, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { PageHeader } from '../../components/layout/PageHeader';
import {
  Button,
  CodeTag,
  ConfidenceMeter,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  Select,
  SessionStatusBadge,
  Table,
} from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDebounce } from '../../hooks/useDebounce';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { categoryLabel, MACHINE_CATEGORIES } from '../../lib/constants';
import { formatDate } from '../../lib/format';
import { machineTitle } from '../../lib/machine';
import { PATHS } from '../../routes/paths';
import { machineService } from '../../services/machine.service';
import { troubleshootingService } from '../../services/troubleshooting.service';

const PAGE_SIZE = 15;
const STATUSES = [
  { value: 'completed', label: 'Completed' },
  { value: 'processing', label: 'Analysing' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
];
const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'activity', label: 'Recent activity' },
];
const FILTER_KEYS = ['status', 'machineId', 'category', 'errorCode', 'from', 'to', 'search'];

/** Text filters wait for typing to pause, then update the URL. */
function useDebouncedParam(params, key, update) {
  const [value, setValue] = useState(params.get(key) ?? '');
  const debounced = useDebounce(value.trim());
  useEffect(() => {
    if ((params.get(key) ?? '') !== debounced) update({ [key]: debounced, page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to the debounced value
  }, [debounced]);
  return [value, setValue];
}

export default function HistoryPage() {
  useDocumentTitle('Troubleshooting History');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const get = (k) => params.get(k) ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const sort = get('sort') || 'newest';

  const updateParams = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === '' || v == null || (k === 'page' && v === 1)) next.delete(k);
      else next.set(k, String(v));
    }
    setParams(next, { replace: true });
  };
  const [searchInput, setSearchInput] = useDebouncedParam(params, 'search', updateParams);
  const [codeInput, setCodeInput] = useDebouncedParam(params, 'errorCode', updateParams);

  const { data: machineData } = useApi(
    (signal) => machineService.list({ limit: 100, sort: 'name' }, { signal }),
    [],
  );
  const machines = (machineData?.machines ?? []).map((m) => ({
    value: m.id,
    label: machineTitle(m),
  }));

  const query = Object.fromEntries(FILTER_KEYS.map((k) => [k, get(k) || undefined]));
  const { data, loading, error, reload } = useApi(
    (signal) => troubleshootingService.list({ ...query, sort, page, limit: PAGE_SIZE }, { signal }),
    [...FILTER_KEYS.map(get), sort, page],
  );
  const sessions = data?.sessions ?? [];
  const pagination = data?.pagination;
  const filtered = FILTER_KEYS.some((k) => get(k));
  const dateError = get('from') && get('to') && get('from') > get('to');

  const clearFilters = () => {
    setSearchInput('');
    setCodeInput('');
    setParams(sort === 'newest' ? {} : { sort }, { replace: true });
  };

  const columns = [
    {
      key: 'title',
      header: 'Session',
      render: (s) => (
        <div className="min-w-0 max-w-sm">
          <p className="truncate font-medium text-steel-900" title={s.title}>
            {s.title}
          </p>
          <p className="truncate text-xs text-steel-500">
            {s.machineSnapshot.manufacturer} {s.machineSnapshot.model} ·{' '}
            {s.machineSnapshot.customCategory || categoryLabel(s.machineSnapshot.category)}
          </p>
        </div>
      ),
    },
    {
      key: 'errorCode',
      header: 'Error code',
      className: 'hidden md:table-cell',
      render: (s) => (s.errorCode ? <CodeTag>{s.errorCode}</CodeTag> : '—'),
    },
    { key: 'status', header: 'Status', render: (s) => <SessionStatusBadge status={s.status} /> },
    {
      key: 'confidence',
      header: 'Confidence',
      className: 'hidden lg:table-cell',
      render: (s) =>
        s.report?.confidence?.level ? (
          <ConfidenceMeter
            level={s.report.confidence.level}
            className="[&>span:first-child]:sr-only"
          />
        ) : (
          '—'
        ),
    },
    {
      key: 'messages',
      header: 'Questions',
      className: 'hidden sm:table-cell text-right tabular-nums',
      render: (s) => (s.messageCount ? s.messageCount / 2 : '—'),
    },
    {
      key: 'createdAt',
      header: 'Started',
      className: 'hidden md:table-cell whitespace-nowrap',
      render: (s) => formatDate(s.createdAt),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (s) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="sm"
            to={PATHS.troubleshootingResult(s.id)}
            aria-label={`Open report: ${s.title}`}
            title="Report"
          >
            <FileText className="size-4" />
          </Button>
          {s.status === 'completed' && (
            <Button
              variant="ghost"
              size="sm"
              to={PATHS.assistantSession(s.id)}
              aria-label={`Ask follow-up questions: ${s.title}`}
              title="Follow-up questions"
            >
              <MessageSquareText className="size-4" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  let list;
  if (error && !data) list = <ErrorState message={error.message} onRetry={reload} />;
  else
    list = (
      <>
        <Table
          columns={columns}
          rows={sessions}
          loading={loading && !data}
          onRowClick={(s) => navigate(PATHS.troubleshootingResult(s.id))}
          empty={
            filtered ? (
              <EmptyState
                icon={SearchX}
                title="No sessions match your filters"
                action={
                  <Button variant="secondary" leftIcon={X} onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={History}
                title="No troubleshooting sessions yet"
                description="Every analysis you start is listed here with its report and follow-up questions."
                action={
                  <Button to={PATHS.newTroubleshooting} leftIcon={Plus}>
                    Start troubleshooting
                  </Button>
                }
              />
            )
          }
        />
        {pagination && (
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            limit={pagination.limit}
            label="sessions"
            onPageChange={(p) => updateParams({ page: p })}
          />
        )}
      </>
    );

  return (
    <>
      <PageHeader
        eyebrow="Troubleshooting"
        title="Troubleshooting History"
        description="Every analysis with its report and follow-up conversation."
        actions={
          <Button to={PATHS.newTroubleshooting} leftIcon={Plus}>
            New troubleshooting
          </Button>
        }
      />

      <div className="mb-4 space-y-3" role="search" aria-label="Filter sessions">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
          <Input
            aria-label="Search sessions"
            leftIcon={Search}
            placeholder="Search problem, title, manufacturer or model"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <Select
            aria-label="Filter by machine"
            placeholder="All machines"
            options={machines}
            value={get('machineId')}
            onChange={(e) => updateParams({ machineId: e.target.value, page: 1 })}
          />
          <Select
            aria-label="Filter by category"
            placeholder="All categories"
            options={MACHINE_CATEGORIES.map(({ value, label }) => ({ value, label }))}
            value={get('category')}
            onChange={(e) => updateParams({ category: e.target.value, page: 1 })}
          />
          <Select
            aria-label="Filter by status"
            placeholder="All statuses"
            options={STATUSES}
            value={get('status')}
            onChange={(e) => updateParams({ status: e.target.value, page: 1 })}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
          <Input
            aria-label="Filter by error code"
            placeholder="Error code, e.g. E-012"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
          />
          <Input
            type="date"
            aria-label="Started from"
            title="Started from"
            value={get('from')}
            max={get('to') || undefined}
            onChange={(e) => updateParams({ from: e.target.value, page: 1 })}
          />
          <Input
            type="date"
            aria-label="Started until"
            title="Started until"
            value={get('to')}
            min={get('from') || undefined}
            onChange={(e) => updateParams({ to: e.target.value, page: 1 })}
          />
          <Select
            aria-label="Sort"
            options={SORTS}
            value={sort}
            onChange={(e) =>
              updateParams({ sort: e.target.value === 'newest' ? '' : e.target.value, page: 1 })
            }
          />
          {filtered && (
            <Button variant="ghost" leftIcon={X} onClick={clearFilters}>
              Clear
            </Button>
          )}
        </div>
        {dateError && (
          <p className="text-xs text-danger-700" role="alert">
            The start date is after the end date.
          </p>
        )}
      </div>
      {list}
    </>
  );
}
