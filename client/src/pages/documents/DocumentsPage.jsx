import { FileText, RefreshCw, Search, SearchX, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { DocumentDetailModal } from '../../components/documents/DocumentDetailModal';
import { UploadPanel } from '../../components/documents/UploadPanel';
import { PageHeader } from '../../components/layout/PageHeader';
import {
  Button,
  ConfirmDialog,
  DocumentStatusBadge,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  Select,
  Table,
} from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDebounce } from '../../hooks/useDebounce';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { parseApiError } from '../../lib/api';
import {
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  docTypeLabel,
  isActive,
  PROCESSING_STAGES,
} from '../../lib/documents';
import { timeAgo } from '../../lib/format';
import { toast } from '../../lib/toast';
import { documentService } from '../../services/document.service';

const PAGE_SIZE = 20;
const POLL_MS = 3000;

export default function DocumentsPage() {
  useDocumentTitle('Document Management');
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const status = params.get('status') ?? '';
  const docType = params.get('docType') ?? '';
  const [searchInput, setSearchInput] = useState(params.get('search') ?? '');
  const search = useDebounce(searchInput.trim());

  const [selectedId, setSelectedId] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const updateParams = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === '' || v == null || (k === 'page' && v === 1)) next.delete(k);
      else next.set(k, String(v));
    }
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if ((params.get('search') ?? '') !== search) updateParams({ search, page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to the debounced value
  }, [search]);

  const { data, loading, error, reload } = useApi(
    (signal) =>
      documentService.list(
        {
          page,
          limit: PAGE_SIZE,
          status: status || undefined,
          docType: docType || undefined,
          search: search || undefined,
        },
        { signal },
      ),
    [page, status, docType, search],
  );
  const documents = data?.documents ?? [];
  const pagination = data?.pagination;
  const anyActive = documents.some(isActive);

  // Refresh while any document is queued or processing, so statuses update live.
  useEffect(() => {
    if (!anyActive) return undefined;
    const id = setInterval(reload, POLL_MS);
    return () => clearInterval(id);
  }, [anyActive, reload]);

  const handleReindex = async (doc) => {
    setBusy(true);
    try {
      const result = await documentService.reindex(doc.id);
      if (result.processing?.queued) toast.success(`Re-indexing "${doc.title}"`);
      else toast.error(result.processing?.error ?? 'Re-indexing could not start');
      setSelectedId(null);
      reload();
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      const result = await documentService.remove(toDelete.id);
      toast.success(
        `Deleted "${toDelete.title}" and ${result.deletedChunks} indexed chunk${result.deletedChunks === 1 ? '' : 's'}`,
      );
      setToDelete(null);
      setSelectedId(null);
      reload();
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    {
      key: 'title',
      header: 'Document',
      render: (d) => (
        <div className="min-w-0 max-w-xs">
          <p className="truncate font-medium text-steel-900">{d.title}</p>
          <p className="truncate text-xs text-steel-500">
            {[d.manufacturer, d.model].filter(Boolean).join(' · ') || d.originalName}
          </p>
        </div>
      ),
    },
    {
      key: 'docType',
      header: 'Type',
      className: 'hidden md:table-cell',
      render: (d) => docTypeLabel(d.docType),
    },
    {
      key: 'revision',
      header: 'Revision',
      className: 'hidden lg:table-cell',
      render: (d) => d.revision ?? '—',
    },
    {
      key: 'status',
      header: 'Status',
      render: (d) => (
        <div>
          <DocumentStatusBadge status={d.status} />
          {d.processingStage && (
            <p className="mt-1 text-xs text-steel-500">{PROCESSING_STAGES[d.processingStage]}</p>
          )}
          {d.status === 'failed' && (
            <p
              className="mt-1 max-w-[14rem] truncate text-xs text-danger-700"
              title={d.processingError}
            >
              {d.processingError}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'chunks',
      header: 'Chunks',
      className: 'hidden sm:table-cell text-right tabular-nums',
      render: (d) => (d.status === 'indexed' ? d.chunkCount : '—'),
    },
    {
      key: 'createdAt',
      header: 'Uploaded',
      className: 'hidden md:table-cell whitespace-nowrap',
      render: (d) => timeAgo(d.createdAt),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (d) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Re-index ${d.title}`}
            title="Re-index"
            disabled={busy || isActive(d)}
            onClick={() => handleReindex(d)}
          >
            <RefreshCw className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Delete ${d.title}`}
            title="Delete"
            className="!text-danger-700"
            disabled={busy || d.status === 'processing'}
            onClick={() => setToDelete(d)}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ),
    },
  ];

  const filtered = Boolean(status || docType || search);
  let list;
  if (error && !data) list = <ErrorState message={error.message} onRetry={reload} />;
  else
    list = (
      <>
        <Table
          columns={columns}
          rows={documents}
          loading={loading && !data}
          onRowClick={(d) => setSelectedId(d.id)}
          empty={
            filtered ? (
              <EmptyState icon={SearchX} title="No documents match your filters" />
            ) : (
              <EmptyState
                icon={FileText}
                title="No documents yet"
                description="Upload your first manual above. It will be split into sections and indexed for search."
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
            label="documents"
            onPageChange={(p) => updateParams({ page: p })}
          />
        )}
      </>
    );

  return (
    <>
      <PageHeader
        eyebrow="Knowledge"
        title="Document Management"
        description="Upload, re-index and remove the documents YantraMitra uses as evidence."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="xl:sticky xl:top-24 xl:self-start">
          <UploadPanel
            onUploaded={reload}
            existingDocuments={documents.filter((d) => d.status === 'indexed')}
          />
        </div>

        <div className="min-w-0">
          <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <Input
              aria-label="Search documents"
              leftIcon={Search}
              placeholder="Search title, manufacturer, model or revision"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <Select
              aria-label="Filter by status"
              placeholder="All statuses"
              options={DOCUMENT_STATUSES}
              value={status}
              onChange={(e) => updateParams({ status: e.target.value, page: 1 })}
            />
            <Select
              aria-label="Filter by type"
              placeholder="All types"
              options={DOCUMENT_TYPES}
              value={docType}
              onChange={(e) => updateParams({ docType: e.target.value, page: 1 })}
            />
          </div>
          {list}
        </div>
      </div>

      {selectedId && (
        <DocumentDetailModal
          documentId={selectedId}
          busy={busy}
          onClose={() => setSelectedId(null)}
          onReindex={handleReindex}
          onDelete={(d) => setToDelete(d)}
        />
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        onConfirm={handleDelete}
        loading={busy}
        title="Delete this document?"
        confirmLabel="Delete document"
      >
        <p>
          <strong className="text-steel-900">{toDelete?.title}</strong> and all of its indexed
          chunks will be permanently removed from your knowledge base.
        </p>
      </ConfirmDialog>
    </>
  );
}
