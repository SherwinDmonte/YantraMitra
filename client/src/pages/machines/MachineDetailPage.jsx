import {
  ArrowLeft,
  Calendar,
  FileText,
  Hash,
  History,
  MapPin,
  Pencil,
  Tag,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { PageHeader } from '../../components/layout/PageHeader';
import { MachineFormModal } from '../../components/machines/MachineFormModal';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CodeTag,
  ConfirmDialog,
  DocumentStatusBadge,
  EmptyState,
  ErrorState,
  PageLoader,
  SessionStatusBadge,
} from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { parseApiError } from '../../lib/api';
import { formatDate, timeAgo } from '../../lib/format';
import { categoryIcon, machineCategoryText, machineTitle } from '../../lib/machine';
import { toast } from '../../lib/toast';
import { PATHS } from '../../routes/paths';
import { machineService } from '../../services/machine.service';

function Spec({ icon: Icon, label, children }) {
  return (
    // A <dl> group may only contain <dt>/<dd>, so the icon lives inside the <dt>.
    <div className="py-2.5">
      <dt className="flex items-center gap-3 text-xs font-medium tracking-wide text-steel-500 uppercase">
        <Icon className="size-4 shrink-0 text-steel-500" aria-hidden="true" />
        {label}
      </dt>
      <dd className="mt-0.5 ml-7 min-w-0 text-sm break-words text-steel-900">
        {children || <span className="text-steel-500">Not specified</span>}
      </dd>
    </div>
  );
}

export default function MachineDetailPage() {
  const { machineId } = useParams();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { data, loading, error, reload } = useApi(
    (signal) => machineService.get(machineId, { signal }),
    [machineId],
  );
  const machine = data?.machine;
  useDocumentTitle(machine ? machineTitle(machine) : 'Machine');

  if (loading && !data) return <PageLoader message="Loading machine…" />;
  if (error && !data) {
    return (
      <ErrorState
        title={
          error.status === 404 || error.status === 400
            ? 'Machine not found'
            : 'Could not load machine'
        }
        message={
          error.status === 404 || error.status === 400
            ? 'It may have been deleted, or the link is incorrect.'
            : error.message
        }
        onRetry={error.status >= 500 || error.status === 0 ? reload : undefined}
      />
    );
  }

  const Icon = categoryIcon(machine.category);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const result = await machineService.remove(machine.id);
      toast.success(
        result.unlinkedSessions
          ? `Machine deleted. ${result.unlinkedSessions} session(s) kept in history.`
          : 'Machine deleted',
      );
      navigate(PATHS.machines, { replace: true });
    } catch (err) {
      toast.error(parseApiError(err).message);
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <>
      <Link
        to={PATHS.machines}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-steel-500 hover:text-steel-800"
      >
        <ArrowLeft className="size-4" /> All machines
      </Link>

      <PageHeader
        eyebrow={machineCategoryText(machine)}
        title={machineTitle(machine)}
        description={machine.name ? `${machine.manufacturer} · ${machine.model}` : undefined}
        actions={
          <>
            <Button variant="secondary" leftIcon={Pencil} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button
              variant="secondary"
              leftIcon={Trash2}
              onClick={() => setConfirmDelete(true)}
              className="!text-danger-700"
            >
              Delete
            </Button>
            <Button leftIcon={Wrench} to={`${PATHS.newTroubleshooting}?machine=${machine.id}`}>
              Troubleshoot
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1 lg:self-start">
          <CardHeader title="Specifications" icon={Icon} />
          <CardBody className="py-2">
            <dl className="divide-y divide-steel-100">
              <Spec
                icon={Tag}
                label="Manufacturer / model"
              >{`${machine.manufacturer} · ${machine.model}`}</Spec>
              <Spec icon={Hash} label="Serial number">
                {machine.serialNumber && <CodeTag>{machine.serialNumber}</CodeTag>}
              </Spec>
              <Spec icon={Calendar} label="Age">
                {machine.ageYears != null && `${machine.ageYears} years`}
              </Spec>
              <Spec icon={MapPin} label="Location">
                {machine.location}
              </Spec>
              <Spec icon={Wrench} label="Operating conditions">
                {machine.operatingConditions && (
                  <span className="whitespace-pre-line">{machine.operatingConditions}</span>
                )}
              </Spec>
              <Spec icon={FileText} label="Notes">
                {machine.notes && <span className="whitespace-pre-line">{machine.notes}</span>}
              </Spec>
            </dl>
            <p className="pt-2 pb-1 text-xs text-steel-500">
              Added {formatDate(machine.createdAt)}
            </p>
          </CardBody>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Troubleshooting sessions"
              description={`${data.sessionCount} session${data.sessionCount === 1 ? '' : 's'} for this machine`}
              icon={History}
            />
            <CardBody>
              {data.sessions.length === 0 ? (
                <EmptyState
                  className="border-none py-8"
                  icon={Wrench}
                  title="No troubleshooting sessions yet"
                  description="Start a session to diagnose a problem with this machine."
                  action={
                    <Button
                      variant="secondary"
                      leftIcon={Wrench}
                      to={`${PATHS.newTroubleshooting}?machine=${machine.id}`}
                    >
                      Troubleshoot this machine
                    </Button>
                  }
                />
              ) : (
                <ul className="divide-y divide-steel-100">
                  {data.sessions.map((s) => (
                    <li key={s.id}>
                      <Link
                        to={PATHS.troubleshootingResult(s.id)}
                        className="flex items-center justify-between gap-4 py-3 hover:bg-steel-50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-steel-900">
                            {s.title || s.problemDescription}
                          </p>
                          <p className="mt-0.5 flex items-center gap-2 text-xs text-steel-500">
                            {s.errorCode && <CodeTag>{s.errorCode}</CodeTag>}
                            {timeAgo(s.lastActivityAt)}
                          </p>
                        </div>
                        <SessionStatusBadge status={s.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Linked documents"
              description="Manuals and records attached to this machine"
              icon={FileText}
            />
            <CardBody>
              {data.documents.length === 0 ? (
                <EmptyState
                  className="border-none py-8"
                  icon={FileText}
                  title="No documents linked"
                  description="Upload manuals for this machine in Document Management and link them to it."
                />
              ) : (
                <ul className="divide-y divide-steel-100">
                  {data.documents.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-steel-900">{d.title}</p>
                        <p className="mt-0.5 text-xs text-steel-500">
                          {d.revision && <Badge className="mr-2">Rev {d.revision}</Badge>}
                          Uploaded {formatDate(d.createdAt)}
                        </p>
                      </div>
                      <DocumentStatusBadge status={d.status} />
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {editing && (
        <MachineFormModal
          open
          machine={machine}
          onClose={() => setEditing(false)}
          onSaved={() => reload()}
        />
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete this machine?"
        confirmLabel="Delete machine"
      >
        <p>
          <strong className="text-steel-900">{machineTitle(machine)}</strong> will be removed from
          your machines.
        </p>
        {data.sessionCount > 0 && (
          <p className="mt-2">
            Its {data.sessionCount} troubleshooting session{data.sessionCount === 1 ? '' : 's'} and
            reports will be kept in your history.
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
