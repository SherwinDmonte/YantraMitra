import { ArrowLeft, Cpu, MessageSquareText } from 'lucide-react';
import { useParams } from 'react-router-dom';

import { FeedbackWidget } from '../../components/feedback/FeedbackWidget';
import { PageHeader } from '../../components/layout/PageHeader';
import { DownloadPdfButton } from '../../components/troubleshooting/DownloadPdfButton';
import { ReportView } from '../../components/troubleshooting/ReportView';
import { Button, Card, CardBody, CardHeader, ErrorState, PageLoader } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { formatDate } from '../../lib/format';
import { sourceKind } from '../../lib/troubleshooting';
import { PATHS } from '../../routes/paths';
import { reportService } from '../../services/report.service';

function Stat({ label, value }) {
  return (
    <div>
      <dt className="text-xs text-steel-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-steel-900 tabular-nums">{value}</dd>
    </div>
  );
}

/** How the report was produced: model, timings, source mix and citation checks. */
function GenerationCard({ report }) {
  const gen = report.generation ?? {};
  const stats = gen.retrievalStats ?? {};
  const validation = stats.validation ?? {};
  const kinds = {};
  for (const s of report.sources ?? []) {
    const k = sourceKind(s).label;
    kinds[k] = (kinds[k] ?? 0) + 1;
  }
  const seconds = (ms) => (ms != null ? `${(ms / 1000).toFixed(1)} s` : '—');
  return (
    <Card>
      <CardHeader
        icon={Cpu}
        title="Source review and generation details"
        description="How this report was produced - for checking and evaluation."
      />
      <CardBody>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Model" value={gen.model ?? '—'} />
          <Stat label="Prompt version" value={gen.promptVersion ?? '—'} />
          <Stat label="Total time" value={seconds(gen.latencyMs)} />
          <Stat label="Sources used" value={report.sources?.length ?? 0} />
          <Stat
            label="Invented citations removed"
            value={validation.inventedCitationsRemoved ?? 0}
          />
          <Stat label="Claims downgraded" value={validation.claimsDowngraded ?? 0} />
        </dl>
        {Object.keys(kinds).length > 0 && (
          <p className="mt-4 text-sm text-steel-600">
            Source mix:{' '}
            {Object.entries(kinds)
              .map(([k, n]) => `${n} × ${k}`)
              .join(' · ')}
            {stats.rerankerUsed === false ? ' · reranker not used' : ''}
          </p>
        )}
        {stats.llmEvents?.length > 0 && (
          <p className="mt-1 text-xs text-steel-500">Model calls: {stats.llmEvents.join(' → ')}</p>
        )}
      </CardBody>
    </Card>
  );
}

export default function ReportDetailsPage() {
  const { reportId } = useParams();
  const { data, loading, error, reload } = useApi(
    (signal) => reportService.get(reportId, { signal }),
    [reportId],
  );
  const report = data?.report;
  const session = data?.session;
  useDocumentTitle(session ? `Report · ${session.title}` : 'Report details');

  if (loading && !data) return <PageLoader message="Loading the report…" />;
  if (error && !data) {
    return (
      <ErrorState title="Could not load this report" message={error.message} onRetry={reload} />
    );
  }
  if (!report || !session) return null;

  const machine = session.machineSnapshot;
  return (
    <>
      <PageHeader
        eyebrow={`Report · ${machine.manufacturer} ${machine.model}`}
        title={session.title}
        description={`Generated ${formatDate(report.createdAt)}`}
        actions={
          <>
            <Button
              variant="ghost"
              leftIcon={ArrowLeft}
              to={PATHS.troubleshootingResult(session.id)}
            >
              Session
            </Button>
            <Button
              variant="secondary"
              leftIcon={MessageSquareText}
              to={PATHS.assistantSession(session.id)}
            >
              Ask a follow-up
            </Button>
            <DownloadPdfButton reportId={report.id} variant="primary" />
          </>
        }
      />
      <div className="space-y-6">
        <ReportView report={report} session={session} />
        <GenerationCard report={report} />
        <div className="rounded-card border border-steel-200 bg-surface px-5 py-4 shadow-card">
          <FeedbackWidget
            key={report.id}
            targetType="report"
            targetId={report.id}
            initial={data.feedback}
          />
        </div>
      </div>
    </>
  );
}
