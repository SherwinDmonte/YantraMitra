import { m } from 'framer-motion';
import { Cog, FileText, TriangleAlert, Wrench } from 'lucide-react';

import { SessionsByCategoryChart, SessionsOverTimeChart } from '../components/dashboard/charts';
import { CommandBanner } from '../components/dashboard/CommandBanner';
import { FeedbackSummary } from '../components/dashboard/FeedbackSummary';
import { KpiCard } from '../components/dashboard/KpiCard';
import {
  RecentActivity,
  RecentDocuments,
  RecentErrorCodes,
  RecentReports,
} from '../components/dashboard/panels';
import { MotionRoot, Reveal } from '../components/motion/Motion';
import { stagger } from '../components/motion/variants';
import { ErrorState, Skeleton } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { formatNumber } from '../lib/format';
import { dashboardService } from '../services/dashboard.service';

const DAYS = 30;

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[8.5rem] rounded-card" />
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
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
        <m.div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          initial="hidden"
          animate="show"
          variants={stagger(0.1, 0.08)}
        >
          <KpiCard
            label="Troubleshooting sessions"
            value={totals.sessions}
            icon={Wrench}
            tone="brand"
            hint={`${formatNumber(totals.reports)} report${totals.reports === 1 ? '' : 's'} generated`}
            trend={charts.sessionsOverTime.map((d) => d.count)}
          />
          <KpiCard
            label="Machines analysed"
            value={totals.machinesAnalysed}
            icon={Cog}
            tone="ink"
            hint={`${formatNumber(totals.machinesRegistered)} registered`}
          />
          <KpiCard
            label="Documents uploaded"
            value={totals.documents}
            icon={FileText}
            tone="accent"
            hint={`${formatNumber(totals.documentsIndexed)} indexed`}
          />
          <KpiCard
            label="Error codes searched"
            value={totals.errorCodes}
            icon={TriangleAlert}
            tone="brand"
            hint="Distinct codes"
          />
        </m.div>

        <Reveal className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <SessionsOverTimeChart data={charts.sessionsOverTime} days={charts.days} />
          <SessionsByCategoryChart data={charts.sessionsByCategory} />
        </Reveal>

        <Reveal className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <RecentReports reports={data.recentReports} />
          <RecentErrorCodes codes={data.recentErrorCodes} />
        </Reveal>

        <Reveal className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <RecentActivity items={data.recentActivity} />
          <RecentDocuments documents={data.recentDocuments} />
        </Reveal>

        <Reveal className="mt-6">
          <FeedbackSummary feedback={data.feedback} />
        </Reveal>
      </>
    );
  }

  return (
    <MotionRoot>
      <div className="space-y-6">
        <CommandBanner firstName={firstName} />
        <div>{body}</div>
      </div>
    </MotionRoot>
  );
}
