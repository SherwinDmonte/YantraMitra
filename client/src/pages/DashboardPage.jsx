import { Cog, FileText, History, TriangleAlert, Wrench } from 'lucide-react';

import { PageHeader } from '../components/layout/PageHeader';
import { Button, Card, CardBody, CardHeader, EmptyState, StatCard } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { PATHS } from '../routes/paths';

/**
 * Phase 3: dashboard shell with layout and empty states.
 * Phase 4 connects these cards to GET /api/dashboard/stats.
 */
export default function DashboardPage() {
  useDocumentTitle('Dashboard');
  const { user } = useAuth();
  const firstName = user?.name?.split(' ')[0] ?? '';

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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Troubleshooting sessions"
          value="—"
          icon={Wrench}
          hint="Available in Phase 4"
        />
        <StatCard label="Machines analysed" value="—" icon={Cog} hint="Available in Phase 4" />
        <StatCard label="Documents indexed" value="—" icon={FileText} hint="Available in Phase 6" />
        <StatCard
          label="Error codes searched"
          value="—"
          icon={TriangleAlert}
          hint="Available in Phase 4"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent reports"
            description="Latest troubleshooting reports"
            icon={FileText}
          />
          <CardBody>
            <EmptyState
              className="border-none"
              icon={FileText}
              title="No reports yet"
              description="Start a troubleshooting session to generate your first evidence-based report."
              action={
                <Button to={PATHS.newTroubleshooting} variant="secondary" leftIcon={Wrench}>
                  Start troubleshooting
                </Button>
              }
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent activity" icon={History} />
          <CardBody>
            <EmptyState className="border-none" icon={History} title="No activity yet" />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
