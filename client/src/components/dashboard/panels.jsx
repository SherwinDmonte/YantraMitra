import { Cog, FileText, History, TriangleAlert, Upload, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';

import { formatDate, timeAgo } from '../../lib/format';
import { PATHS } from '../../routes/paths';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  CodeTag,
  ConfidenceMeter,
  DocumentStatusBadge,
  EmptyState,
} from '../ui';

const machineLine = (snapshot) => (snapshot ? `${snapshot.manufacturer} ${snapshot.model}` : '');

export function RecentReports({ reports }) {
  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title="Recent reports"
        description="Latest troubleshooting reports"
        icon={FileText}
      />
      <CardBody className="py-2">
        {reports.length === 0 ? (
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
        ) : (
          <ul className="divide-y divide-steel-100">
            {reports.map((r) => (
              <li key={r.id}>
                <Link
                  to={PATHS.reportDetails(r.id)}
                  className="-mx-2 flex flex-col gap-2 rounded-lg px-2 py-3 hover:bg-steel-50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-steel-900">
                      {r.session?.title ||
                        machineLine(r.session?.machineSnapshot) ||
                        'Troubleshooting report'}
                    </p>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-steel-500">
                      {r.session?.errorCode && <CodeTag>{r.session.errorCode}</CodeTag>}
                      {r.problemSummary && <span className="truncate">{r.problemSummary}</span>}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    {r.confidence?.level && <ConfidenceMeter level={r.confidence.level} />}
                    <span className="text-xs text-steel-400">{formatDate(r.createdAt)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

export function RecentErrorCodes({ codes }) {
  return (
    <Card>
      <CardHeader
        title="Recent error codes"
        description="Most recently searched"
        icon={TriangleAlert}
      />
      <CardBody className="py-2">
        {codes.length === 0 ? (
          <EmptyState
            className="border-none py-8"
            icon={TriangleAlert}
            title="No error codes searched yet"
          />
        ) : (
          <ul className="divide-y divide-steel-100">
            {codes.map((c) => (
              <li key={c.normalized}>
                <Link
                  to={PATHS.troubleshootingResult(c.sessionId)}
                  className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-steel-50"
                >
                  <div className="min-w-0">
                    <CodeTag>{c.errorCode}</CodeTag>
                    <p className="mt-1 truncate text-xs text-steel-500">
                      {c.manufacturer} {c.model}
                    </p>
                  </div>
                  <div className="shrink-0 text-right text-xs text-steel-500">
                    {c.count > 1 && <p className="font-semibold text-steel-700">{c.count}×</p>}
                    <p>{timeAgo(c.lastSearchedAt)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

export function RecentDocuments({ documents }) {
  return (
    <Card>
      <CardHeader
        title="Uploaded documents"
        description="Latest additions to your knowledge base"
        icon={Upload}
        action={
          <Link
            to={PATHS.documents}
            className="text-sm font-medium text-brand-600 hover:text-brand-700"
          >
            View all
          </Link>
        }
      />
      <CardBody className="py-2">
        {documents.length === 0 ? (
          <EmptyState
            className="border-none py-8"
            icon={FileText}
            title="No documents uploaded"
            description="Upload manuals to build your knowledge base."
          />
        ) : (
          <ul className="divide-y divide-steel-100">
            {documents.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-steel-900">{d.title}</p>
                  <p className="text-xs text-steel-500">{timeAgo(d.createdAt)}</p>
                </div>
                <DocumentStatusBadge status={d.status} />
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

const ACTIVITY = {
  session: {
    icon: Wrench,
    verb: 'Troubleshooting started',
    to: (id) => PATHS.troubleshootingResult(id),
  },
  report: { icon: FileText, verb: 'Report generated', to: (id) => PATHS.reportDetails(id) },
  document: { icon: Upload, verb: 'Document uploaded', to: () => PATHS.documents },
  machine: { icon: Cog, verb: 'Machine added', to: (id) => PATHS.machineDetails(id) },
};

export function RecentActivity({ items }) {
  return (
    <Card>
      <CardHeader title="Recent activity" icon={History} />
      <CardBody className="py-2">
        {items.length === 0 ? (
          <EmptyState className="border-none py-8" icon={History} title="No activity yet" />
        ) : (
          <ol className="relative space-y-1">
            {items.map((item) => {
              const cfg = ACTIVITY[item.type];
              const Icon = cfg.icon;
              return (
                <li key={`${item.type}-${item.id}`}>
                  <Link
                    to={cfg.to(item.id)}
                    className="-mx-2 flex gap-3 rounded-lg px-2 py-2 hover:bg-steel-50"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-steel-100 text-steel-600">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs text-steel-500">
                        {cfg.verb} · {timeAgo(item.at)}
                      </p>
                      <p className="truncate text-sm font-medium text-steel-900">{item.title}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}
