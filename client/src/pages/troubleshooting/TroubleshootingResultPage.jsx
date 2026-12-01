import { MessageSquareText, Plus, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';

import { PageHeader } from '../../components/layout/PageHeader';
import { AnalysisProgress } from '../../components/troubleshooting/AnalysisProgress';
import { ReportView } from '../../components/troubleshooting/ReportView';
import { Alert, Button, ErrorState, PageLoader, SessionStatusBadge } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { parseApiError } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { toast } from '../../lib/toast';
import { PATHS } from '../../routes/paths';
import { troubleshootingService } from '../../services/troubleshooting.service';

const POLL_MS = 2000;
const isRunning = (s) => s && ['pending', 'processing'].includes(s.status);

export default function TroubleshootingResultPage() {
  const { sessionId } = useParams();
  const { data, loading, error, reload } = useApi(
    (signal) => troubleshootingService.get(sessionId, { signal }),
    [sessionId],
  );
  const session = data?.session;
  const report = data?.report;
  const [retrying, setRetrying] = useState(false);
  useDocumentTitle(session?.title ?? 'Troubleshooting result');

  // Poll while the analysis runs; stops automatically once it is completed or failed.
  const running = isRunning(session);
  useEffect(() => {
    if (!running) return undefined;
    const t = setTimeout(reload, POLL_MS);
    return () => clearTimeout(t);
  }, [running, data, reload]);

  const onRetry = async () => {
    setRetrying(true);
    try {
      await troubleshootingService.retry(sessionId);
      toast.success('Analysis restarted');
      reload();
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setRetrying(false);
    }
  };

  if (loading && !data) return <PageLoader message="Loading the analysis…" />;
  if (error && !data) {
    return (
      <ErrorState title="Could not load this analysis" message={error.message} onRetry={reload} />
    );
  }
  if (!session) return null;

  const machine = session.machineSnapshot;
  return (
    <>
      <PageHeader
        eyebrow={`${machine.manufacturer} ${machine.model}`}
        title={session.title}
        description={`Started ${formatDate(session.createdAt)}`}
        actions={
          <>
            <SessionStatusBadge status={session.status} />
            {session.status === 'failed' && (
              <Button variant="secondary" leftIcon={RotateCcw} loading={retrying} onClick={onRetry}>
                Retry analysis
              </Button>
            )}
            {session.status === 'completed' && (
              <Button
                variant="secondary"
                leftIcon={MessageSquareText}
                to={PATHS.assistantSession(session.id)}
              >
                Ask a follow-up
              </Button>
            )}
            <Button to={PATHS.newTroubleshooting} leftIcon={Plus}>
              New troubleshooting
            </Button>
          </>
        }
      />

      {running && <AnalysisProgress session={session} />}

      {session.status === 'failed' && (
        <Alert title="The analysis could not be completed">
          {session.statusMessage || 'Something went wrong.'} Your problem description is saved; use{' '}
          <strong>Retry analysis</strong> to run it again.
        </Alert>
      )}

      {session.status === 'completed' && report && <ReportView report={report} session={session} />}
    </>
  );
}
