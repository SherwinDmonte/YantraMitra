import { Database, Globe, Palette, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { PageHeader } from '../../components/layout/PageHeader';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Modal,
  ThemeSelect,
} from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { parseApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { MACHINE_CATEGORIES } from '../../lib/constants';
import { formatNumber } from '../../lib/format';
import { toast } from '../../lib/toast';
import { authService } from '../../services/auth.service';
import { deleteAllDocuments, documentService } from '../../services/document.service';
import { deleteHistory, troubleshootingService } from '../../services/troubleshooting.service';

function Preferences({ user, setUser }) {
  const prefs = user.preferences ?? {};
  const [web, setWeb] = useState(prefs.defaultWebSearch ?? true);
  const [categories, setCategories] = useState(prefs.preferredCategories ?? []);
  const [saving, setSaving] = useState(false);
  const dirty =
    web !== (prefs.defaultWebSearch ?? true) ||
    [...categories].sort().join() !== [...(prefs.preferredCategories ?? [])].sort().join();

  const toggle = (value) =>
    setCategories((list) =>
      list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
    );

  const save = async () => {
    setSaving(true);
    try {
      const updated = await authService.updateProfile({
        preferences: { defaultWebSearch: web, preferredCategories: categories },
      });
      setUser(updated);
      toast.success('Settings saved');
    } catch (err) {
      toast.error(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        icon={SlidersHorizontal}
        title="Troubleshooting defaults"
        description="Used when you start a new analysis."
      />
      <CardBody className="space-y-6">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-4 rounded border-steel-300 text-brand-600 focus:ring-brand-500"
            checked={web}
            onChange={(e) => setWeb(e.target.checked)}
          />
          <span>
            <span className="flex items-center gap-1.5 text-sm font-medium text-steel-900">
              <Globe className="size-4 text-steel-500" aria-hidden="true" />
              Search official documentation online by default
            </span>
            <span className="mt-0.5 block text-xs text-steel-500">
              Pre-selects web search on the New Troubleshooting form (uses free Tavily search
              credits). You can still change it for each analysis. Follow-up questions always start
              with web search off.
            </span>
          </span>
        </label>

        <fieldset>
          <legend className="text-sm font-medium text-steel-900">
            Preferred machine categories
          </legend>
          <p className="mt-0.5 mb-3 text-xs text-steel-500">
            Shown first when you pick a category; with exactly one selected it is pre-selected.
          </p>
          <div className="flex flex-wrap gap-2">
            {MACHINE_CATEGORIES.map(({ value, label, icon: Icon }) => {
              const on = categories.includes(value);
              return (
                <label
                  key={value}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500',
                    on
                      ? 'border-brand-500 bg-brand-50 font-medium text-brand-800'
                      : 'border-steel-200 text-steel-600 hover:bg-steel-50',
                  )}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={on}
                    onChange={() => toggle(value)}
                  />
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex items-center justify-end gap-3 border-t border-steel-100 pt-4">
          <Button onClick={save} loading={saving} disabled={!dirty}>
            Save settings
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function ConfirmDelete({ action, onClose, onDone }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!action) return null;

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await action.run(text);
      toast.success(action.success(result));
      onDone();
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? () => {} : onClose}
      title={action.title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="danger"
            leftIcon={Trash2}
            loading={busy}
            disabled={text !== 'DELETE'}
            onClick={run}
          >
            Delete permanently
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-steel-700">
        <p>{action.description}</p>
        <p className="font-medium text-danger-700">This cannot be undone.</p>
        {error && <Alert>{error}</Alert>}
        <Input
          label="Type DELETE to confirm"
          value={text}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
      </div>
    </Modal>
  );
}

function DataRow({ label, detail, count, onDelete }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div>
        <p className="font-medium text-steel-900">{label}</p>
        <p className="text-xs text-steel-500">{detail}</p>
      </div>
      <Button
        variant="secondary"
        leftIcon={Trash2}
        className="!text-danger-700"
        disabled={!count}
        onClick={onDelete}
      >
        {label}
      </Button>
    </div>
  );
}

function DataManagement() {
  const { data: docStats, reload: reloadDocs } = useApi(
    (signal) => documentService.stats({ signal }),
    [],
  );
  const { data: sessions, reload: reloadSessions } = useApi(
    (signal) => troubleshootingService.list({ limit: 1 }, { signal }),
    [],
  );
  const [action, setAction] = useState(null);
  const docCount = docStats?.totals?.documents ?? 0;
  const sessionCount = sessions?.pagination?.total ?? 0;

  const actions = {
    documents: {
      title: 'Delete all documents',
      description: `All ${docCount} uploaded document${docCount === 1 ? '' : 's'}, their files and their search index entries will be removed. Reports keep their text, but their document sources can no longer be opened.`,
      run: deleteAllDocuments,
      success: (r) =>
        `Deleted ${r.deletedDocuments} document${r.deletedDocuments === 1 ? '' : 's'}`,
    },
    history: {
      title: 'Delete troubleshooting history',
      description: `All ${sessionCount} troubleshooting session${sessionCount === 1 ? '' : 's'} with their reports, follow-up conversations and feedback will be removed. Machines and documents are kept.`,
      run: deleteHistory,
      success: (r) => `Deleted ${r.deletedSessions} session${r.deletedSessions === 1 ? '' : 's'}`,
    },
  };

  return (
    <Card>
      <CardHeader
        icon={Database}
        title="Data management"
        description="Remove data you no longer need. Your account stays active."
      />
      <CardBody className="divide-y divide-steel-100 py-0">
        <DataRow
          onDelete={() => setAction(actions.documents)}
          label="Delete all documents"
          count={docCount}
          detail={`${formatNumber(docCount)} document${docCount === 1 ? '' : 's'} · ${formatNumber(docStats?.totals?.chunks ?? 0)} indexed sections`}
        />
        <DataRow
          onDelete={() => setAction(actions.history)}
          label="Delete troubleshooting history"
          count={sessionCount}
          detail={`${formatNumber(sessionCount)} session${sessionCount === 1 ? '' : 's'} with reports, conversations and feedback`}
        />
      </CardBody>
      <ConfirmDelete
        key={action?.title}
        action={action}
        onClose={() => setAction(null)}
        onDone={() => {
          setAction(null);
          reloadDocs();
          reloadSessions();
        }}
      />
    </Card>
  );
}

/** Light, dark or follow the system (D47). Stored in this browser, not the account. */
function Appearance() {
  return (
    <Card>
      <CardHeader
        icon={Palette}
        title="Appearance"
        description="Choose a theme, or follow your device's light or dark setting. Saved in this browser."
      />
      <CardBody>
        <ThemeSelect />
      </CardBody>
    </Card>
  );
}

export default function SettingsPage() {
  useDocumentTitle('Settings');
  const { user, setUser } = useAuth();
  if (!user) return null;
  return (
    <>
      <PageHeader
        eyebrow="Account"
        title="Settings"
        description="Appearance, defaults and your data."
      />
      <div className="max-w-4xl space-y-6">
        <Appearance />
        <Preferences key={user.updatedAt} user={user} setUser={setUser} />
        <DataManagement />
      </div>
    </>
  );
}
