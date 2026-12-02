import { Cog, Plus, Search, SearchX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { PageHeader } from '../../components/layout/PageHeader';
import { MachineCard } from '../../components/machines/MachineCard';
import { MachineFormModal } from '../../components/machines/MachineFormModal';
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  Select,
  Skeleton,
} from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDebounce } from '../../hooks/useDebounce';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { MACHINE_CATEGORIES } from '../../lib/constants';
import { PATHS } from '../../routes/paths';
import { machineService } from '../../services/machine.service';

const PAGE_SIZE = 12;
const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'manufacturer', label: 'Manufacturer (A–Z)' },
];

function CardSkeleton() {
  return (
    <div className="rounded-card border border-steel-200 bg-surface p-5">
      <div className="flex gap-3">
        <Skeleton className="size-10" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <Skeleton className="mt-5 h-3 w-full" />
    </div>
  );
}

export default function MachinesPage() {
  useDocumentTitle('Machines');
  const navigate = useNavigate();
  // Filters live in the URL so they survive reloads and back/forward navigation.
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const category = params.get('category') ?? '';
  const sort = params.get('sort') ?? 'newest';
  const [searchInput, setSearchInput] = useState(params.get('search') ?? '');
  const search = useDebounce(searchInput.trim());
  const [formOpen, setFormOpen] = useState(false);

  const updateParams = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === '' || v == null || (k === 'page' && v === 1) || (k === 'sort' && v === 'newest')) {
        next.delete(k);
      } else next.set(k, String(v));
    }
    setParams(next, { replace: true });
  };

  // Debounced search → URL (resets to page 1).
  useEffect(() => {
    if ((params.get('search') ?? '') !== search) updateParams({ search, page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to the debounced value
  }, [search]);

  const { data, loading, error, reload } = useApi(
    (signal) =>
      machineService.list(
        {
          page,
          limit: PAGE_SIZE,
          sort,
          category: category || undefined,
          search: search || undefined,
        },
        { signal },
      ),
    [page, sort, category, search],
  );

  const machines = data?.machines ?? [];
  const pagination = data?.pagination;
  const filtered = Boolean(category || search);

  let content;
  if (error && !data) {
    content = <ErrorState message={error.message} onRetry={reload} />;
  } else if (loading && !data) {
    content = (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  } else if (machines.length === 0) {
    content = filtered ? (
      <EmptyState
        icon={SearchX}
        title="No machines match your filters"
        description="Try a different search term or category."
        action={
          <Button
            variant="secondary"
            onClick={() => {
              setSearchInput('');
              updateParams({ category: '', search: '', page: 1 });
            }}
          >
            Clear filters
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={Cog}
        title="No machines yet"
        description="Add the equipment you maintain. Machine details are used to find the right manuals and error-code references."
        action={
          <Button leftIcon={Plus} onClick={() => setFormOpen(true)}>
            Add your first machine
          </Button>
        }
      />
    );
  } else {
    content = (
      <>
        <div
          className={`grid gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${loading ? 'opacity-60' : ''}`}
          aria-busy={loading}
        >
          {machines.map((m) => (
            <MachineCard key={m.id} machine={m} />
          ))}
        </div>
        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          limit={pagination.limit}
          label="machines"
          onPageChange={(p) => updateParams({ page: p })}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Assets"
        title="Machines"
        description="The equipment you maintain. Select a machine to see its troubleshooting history and documents."
        actions={
          <Button leftIcon={Plus} onClick={() => setFormOpen(true)}>
            Add machine
          </Button>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <Input
          aria-label="Search machines"
          leftIcon={Search}
          placeholder="Search by name, manufacturer, model, serial or location"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <Select
          aria-label="Filter by category"
          placeholder="All categories"
          options={MACHINE_CATEGORIES}
          value={category}
          onChange={(e) => updateParams({ category: e.target.value, page: 1 })}
        />
        <Select
          aria-label="Sort machines"
          options={SORT_OPTIONS}
          value={sort}
          onChange={(e) => updateParams({ sort: e.target.value, page: 1 })}
        />
      </div>

      {content}

      {formOpen && (
        <MachineFormModal
          open
          onClose={() => setFormOpen(false)}
          onSaved={(m) => navigate(PATHS.machineDetails(m.id))}
        />
      )}
    </>
  );
}
