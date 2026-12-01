import { Cog, FileText, TriangleAlert, Wrench } from 'lucide-react';

import { SessionsByCategoryChart, SessionsOverTimeChart } from '../components/dashboard/charts';
import { FeedbackSummary } from '../components/dashboard/FeedbackSummary';
import {
  RecentActivity,
  RecentDocuments,
  RecentErrorCodes,
  RecentReports,
} from '../components/dashboard/panels';
import { PageHeader } from '../components/layout/PageHeader';
import { Button, ErrorState, Skeleton, StatCard } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { formatNumber } from '../lib/format';
import { PATHS } from '../routes/paths';
import { dashboardService } from '../services/dashboard.service';

const DAYS = 30;

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[7.5rem] rounded-card" />
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-card lg:col-span-2" />
        <Skeleton className="h-80 rounded-card" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  useDocumentTitle('Dashboard');
  const { user } = useAuth();
  const firstName = user?.name?.split(' ')[0] ?? '';
  const { data, loading, error, reload } = useApi(
    (signal) => dashboardService.stats({ days: DAYS }, { signal }),
    [],
  );

  let body;
  if (error && !data) {
    body = (
      <ErrorState title="Could not load the dashboard" message={error.message} onRetry={reload} />
    );
  } else if (loading && !data) {
    body = <DashboardSkeleton />;
  } else {
    const { totals, charts } = data;
    body = (
      <>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Troubleshooting sessions"
            value={formatNumber(totals.sessions)}
            icon={Wrench}
            hint={`${formatNumber(totals.reports)} report${totals.reports === 1 ? '' : 's'} generated`}
          />
          <StatCard
            label="Machines analysed"
            value={formatNumber(totals.machinesAnalysed)}
            icon={Cog}
            hint={`${formatNumber(totals.machinesRegistered)} registered`}
          />
          <StatCard
            label="Documents uploaded"
            value={formatNumber(totals.documents)}
            icon={FileText}
            hint={`${formatNumber(totals.documentsIndexed)} indexed`}
          />
          <StatCard
            label="Error codes searched"
            value={formatNumber(totals.errorCodes)}
            icon={TriangleAlert}
            hint="Distinct codes"
          />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <SessionsOverTimeChart data={charts.sessionsOverTime} days={charts.days} />
          <SessionsByCategoryChart data={charts.sessionsByCategory} />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <RecentReports reports={data.recentReports} />
          <RecentErrorCodes codes={data.recentErrorCodes} />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <RecentActivity items={data.recentActivity} />
          <RecentDocuments documents={data.recentDocuments} />
        </div>

        <div className="mt-6">
          <FeedbackSummary feedback={data.feedback} />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={`Welcome, ${firstName}`}
        description="Your troubleshooting activity at a glance."
        actions={
          <Button to={PATHS.newTroubleshooting} leftIcon={Wrench}>
            New troubleshooting
          </Button>
        }
      />
      {body}
    </>
  );
}
