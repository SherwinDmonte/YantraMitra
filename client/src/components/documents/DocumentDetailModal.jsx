import { CircleAlert, RefreshCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useApi } from '../../hooks/useApi';
import { categoryLabel } from '../../lib/constants';
import { docTypeLabel, formatBytes, PROCESSING_STAGES } from '../../lib/documents';
import { formatDate } from '../../lib/format';
import { machineTitle } from '../../lib/machine';
import { PATHS } from '../../routes/paths';
import { documentService } from '../../services/document.service';
import { Badge, Button, DocumentStatusBadge, ErrorState, Modal, Spinner } from '../ui';

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-3 gap-3 py-2 text-sm">
      <dt className="text-steel-500">{label}</dt>
      <dd className="col-span-2 break-words text-steel-900">
        {children ?? <span className="text-steel-500">—</span>}
      </dd>
    </div>
  );
}

/** Full metadata for one document, with re-index and delete actions. */
export function DocumentDetailModal({ documentId, onClose, onReindex, onDelete, busy }) {
  const { data, loading, error, reload } = useApi(
    (signal) => documentService.get(documentId, { signal }),
    [documentId],
  );
  const doc = data?.document;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={doc?.title ?? 'Document'}
      description={doc?.originalName}
      footer={
        doc && (
          <>
            <Button
              variant="secondary"
              leftIcon={Trash2}
              className="!text-danger-700"
              onClick={() => onDelete(doc)}
              disabled={busy || doc.status === 'processing'}
            >
              Delete
            </Button>
            <Button
              variant="secondary"
              leftIcon={RefreshCw}
              onClick={() => onReindex(doc)}
              disabled={busy || ['queued', 'processing'].includes(doc.status)}
            >
              Re-index
            </Button>
            <Button onClick={onClose}>Close</Button>
          </>
        )
      }
    >
      {loading && !data ? (
        <div className="flex justify-center py-10">
          <Spinner className="size-6" />
        </div>
      ) : error && !data ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : (
        <div className="max-h-[60vh] overflow-y-auto pr-1">
          {doc.status === 'failed' && doc.processingError && (
            <div
              className="mb-3 flex gap-2 rounded-lg border border-danger-500/30 bg-danger-50 px-3 py-2.5 text-sm text-danger-700"
              role="alert"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <span>{doc.processingError}</span>
            </div>
          )}
          <dl className="divide-y divide-steel-100">
            <Row label="Status">
              <span className="inline-flex items-center gap-2">
                <DocumentStatusBadge status={doc.status} />
                {doc.processingStage && (
                  <span className="text-xs text-steel-500">
                    {PROCESSING_STAGES[doc.processingStage] ?? doc.processingStage}
                  </span>
                )}
              </span>
            </Row>
            <Row label="Type">{docTypeLabel(doc.docType)}</Row>
            <Row label="Manufacturer / model">
              {[doc.manufacturer, doc.model].filter(Boolean).join(' · ') || null}
            </Row>
            <Row label="Category">{doc.category ? categoryLabel(doc.category) : null}</Row>
            <Row label="Machine">
              {doc.machine ? (
                <Link
                  to={PATHS.machineDetails(doc.machine.id)}
                  className="font-medium text-brand-700 hover:text-brand-800"
                  onClick={onClose}
                >
                  {machineTitle(doc.machine)}
                </Link>
              ) : null}
            </Row>
            <Row label="Revision">{doc.revision ? <Badge>{doc.revision}</Badge> : null}</Row>
            <Row label="Replaces">
              {doc.previousRevision
                ? `${doc.previousRevision.title}${doc.previousRevision.revision ? ` (${doc.previousRevision.revision})` : ''}`
                : null}
            </Row>
            {data.newerRevisions.length > 0 && (
              <Row label="Superseded by">
                <span className="text-warning-700">
                  {data.newerRevisions
                    .map((r) => `${r.title}${r.revision ? ` (${r.revision})` : ''}`)
                    .join(', ')}
                </span>
              </Row>
            )}
            <Row label="Source">{doc.sourceType === 'web' ? doc.sourceUrl : 'Uploaded file'}</Row>
            <Row label="Pages">{doc.pageCount ?? null}</Row>
            <Row label="Indexed chunks">{doc.status === 'indexed' ? doc.chunkCount : null}</Row>
            <Row label="File size">{formatBytes(doc.sizeBytes)}</Row>
            <Row label="Uploaded">{formatDate(doc.createdAt)}</Row>
            <Row label="Last indexed">{doc.indexedAt ? formatDate(doc.indexedAt) : null}</Row>
            <Row label="Checksum">
              <code className="font-mono text-xs text-steel-500">
                {doc.checksum?.slice(0, 16)}…
              </code>
            </Row>
          </dl>
        </div>
      )}
    </Modal>
  );
}
