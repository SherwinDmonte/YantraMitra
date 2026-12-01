import {
  ArrowRight,
  BookOpen,
  Boxes,
  Database,
  FileSearch,
  FileText,
  Layers,
  ScanSearch,
  Upload,
} from 'lucide-react';

import { PageHeader } from '../../components/layout/PageHeader';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  DocumentStatusBadge,
  EmptyState,
  ErrorState,
  Skeleton,
  StatCard,
} from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { docTypeLabel, formatBytes } from '../../lib/documents';
import { formatNumber, timeAgo } from '../../lib/format';
import { PATHS } from '../../routes/paths';
import { documentService } from '../../services/document.service';

const PIPELINE = [
  { icon: Upload, title: 'Upload', text: 'PDF manuals and records are stored locally.' },
  {
    icon: FileSearch,
    title: 'Extract',
    text: 'Text, headings and page numbers are read with PyMuPDF.',
  },
  {
    icon: Layers,
    title: 'Chunk',
    text: 'Sections are split into passages tagged with error codes.',
  },
  {
    icon: Database,
    title: 'Embed & index',
    text: 'BGE embeddings go to ChromaDB; keywords to a BM25 index.',
  },
  { icon: ScanSearch, title: 'Retrieve', text: 'Hybrid search finds evidence for each diagnosis.' },
];

function BarList({ rows, labelKey, format = (v) => v }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="space-y-2.5">
      {rows.map((row) => (
        <li key={row[labelKey]} className="text-sm">
          <div className="mb-1 flex justify-between gap-3">
            <span className="truncate text-steel-700">{format(row[labelKey])}</span>
            <span className="font-semibold text-steel-900 tabular-nums">{row.count}</span>
          </div>
          <div className="h-1.5 rounded-full bg-steel-100">
            <div
              className="h-full rounded-full bg-brand-600"
              style={{ width: `${(row.count / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function KnowledgeBasePage() {
  useDocumentTitle('Knowledge Base');
  const stats = useApi((signal) => documentService.stats({ signal }), []);
  const recent = useApi((signal) => documentService.list({ limit: 6 }, { signal }), []);

  const actions = (
    <Button to={PATHS.documents} leftIcon={Upload}>
      Upload documents
    </Button>
  );

  if (stats.error && !stats.data) {
    return (
      <>
        <PageHeader eyebrow="Knowledge" title="Knowledge Base" actions={actions} />
        <ErrorState message={stats.error.message} onRetry={stats.reload} />
      </>
    );
  }

  const s = stats.data;
  return (
    <>
      <PageHeader
        eyebrow="Knowledge"
        title="Knowledge Base"
        description="Your indexed manuals and technical documents. Every troubleshooting report searches this first."
        actions={actions}
      />

      {!s ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[7.5rem] rounded-card" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Documents"
            value={formatNumber(s.totals.documents)}
            icon={FileText}
            hint={formatBytes(s.totals.bytes)}
          />
          <StatCard
            label="Indexed"
            value={formatNumber(s.byStatus.indexed)}
            icon={BookOpen}
            hint={`${s.byStatus.queued + s.byStatus.processing} in progress · ${s.byStatus.failed} failed`}
          />
          <StatCard
            label="Searchable chunks"
            value={formatNumber(s.totals.chunks)}
            icon={Layers}
            hint="Passages in ChromaDB + BM25"
          />
          <StatCard
            label="Pages processed"
            value={formatNumber(s.totals.pages)}
            icon={FileSearch}
          />
        </div>
      )}

      <Card className="mt-6">
        <CardHeader title="How the knowledge base works" icon={Database} />
        <CardBody>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {PIPELINE.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="relative rounded-lg border border-steel-200 p-4">
                <span className="absolute top-3 right-3 font-mono text-xs text-steel-500">
                  0{i + 1}
                </span>
                <Icon className="size-5 text-brand-600" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-steel-900">{title}</p>
                <p className="mt-0.5 text-xs text-steel-500">{text}</p>
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recently added"
            icon={FileText}
            action={
              <Button to={PATHS.documents} variant="ghost" size="sm" rightIcon={ArrowRight}>
                Manage
              </Button>
            }
          />
          <CardBody className="py-2">
            {!recent.data ? (
              <div className="space-y-3 py-2">
                {Array.from({ length: 3 }, (_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : recent.data.documents.length === 0 ? (
              <EmptyState
                className="border-none"
                icon={BookOpen}
                title="Your knowledge base is empty"
                description="Upload manuals so troubleshooting reports can cite your own documentation."
                action={actions}
              />
            ) : (
              <ul className="divide-y divide-steel-100">
                {recent.data.documents.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-steel-900">{d.title}</p>
                      <p className="text-xs text-steel-500">
                        {docTypeLabel(d.docType)} ·{' '}
                        {d.status === 'indexed' ? `${d.chunkCount} chunks · ` : ''}
                        {timeAgo(d.createdAt)}
                      </p>
                    </div>
                    <DocumentStatusBadge status={d.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="By document type" icon={FileText} />
            <CardBody>
              {s?.byType.length ? (
                <BarList rows={s.byType} labelKey="docType" format={docTypeLabel} />
              ) : (
                <p className="text-sm text-steel-500">No documents yet.</p>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="By manufacturer" icon={Boxes} />
            <CardBody>
              {s?.byManufacturer.length ? (
                <BarList rows={s.byManufacturer} labelKey="manufacturer" />
              ) : (
                <p className="text-sm text-steel-500">
                  Add a manufacturer when uploading to see coverage.
                </p>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
