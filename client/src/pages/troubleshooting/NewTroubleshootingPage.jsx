import { Globe, Sparkles } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { PageHeader } from '../../components/layout/PageHeader';
import { CategoryPicker } from '../../components/machines/CategoryPicker';
import { DocumentPicker } from '../../components/troubleshooting/DocumentPicker';
import { SymptomInput } from '../../components/troubleshooting/SymptomInput';
import { Alert, Button, Card, CardBody, Input, Select, Textarea } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { parseApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { machineTitle } from '../../lib/machine';
import { toast } from '../../lib/toast';
import { PATHS } from '../../routes/paths';
import { machineService } from '../../services/machine.service';
import { troubleshootingService } from '../../services/troubleshooting.service';

const EMPTY_MACHINE = {
  category: '',
  customCategory: '',
  manufacturer: '',
  model: '',
  serialNumber: '',
  ageYears: '',
};

function validate(form, mode) {
  const errors = {};
  if (mode === 'saved' && !form.machineId) errors.machineId = 'Select a machine';
  if (mode === 'new') {
    const m = form.machine;
    if (!m.category) errors.category = 'Select a machine category';
    if (m.category === 'other' && !m.customCategory.trim())
      errors.customCategory = 'Describe the equipment type';
    if (!m.manufacturer.trim()) errors.manufacturer = 'Manufacturer is required';
    if (!m.model.trim()) errors.model = 'Model is required';
    if (m.ageYears !== '') {
      const age = Number(m.ageYears);
      if (!Number.isFinite(age) || age < 0 || age > 100) errors.ageYears = 'Enter 0–100 years';
    }
  }
  if (form.problemDescription.trim().length < 5)
    errors.problemDescription = 'Describe the problem in at least 5 characters';
  return errors;
}

function toPayload(form, mode) {
  const payload = {
    problemDescription: form.problemDescription.trim(),
    symptoms: form.symptoms,
    useWebSearch: form.useWebSearch,
  };
  if (form.errorCode.trim()) payload.errorCode = form.errorCode.trim();
  if (form.operatingConditions.trim())
    payload.operatingConditions = form.operatingConditions.trim();
  if (form.documentIds.length) payload.documentIds = form.documentIds;
  if (mode === 'saved') {
    payload.machineId = form.machineId;
  } else {
    const m = form.machine;
    payload.machine = {
      category: m.category,
      manufacturer: m.manufacturer.trim(),
      model: m.model.trim(),
      ...(m.category === 'other' ? { customCategory: m.customCategory.trim() } : {}),
      ...(m.serialNumber.trim() ? { serialNumber: m.serialNumber.trim() } : {}),
      ...(m.ageYears !== '' ? { ageYears: Number(m.ageYears) } : {}),
    };
  }
  return payload;
}

function ModeButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex-1 rounded-md px-3 py-2 text-sm font-medium transition',
        active ? 'bg-surface text-steel-900 shadow-sm' : 'text-steel-600 hover:text-steel-900',
      )}
    >
      {children}
    </button>
  );
}

export default function NewTroubleshootingPage() {
  useDocumentTitle('New Troubleshooting');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: machineData, loading: machinesLoading } = useApi(
    (signal) => machineService.list({ limit: 100, sort: 'name' }, { signal }),
    [],
  );
  const machines = machineData?.machines ?? [];

  const [modeChoice, setModeChoice] = useState(null); // null = automatic
  // Settings > Troubleshooting defaults (web search, preferred categories).
  const { user } = useAuth();
  const preferred = user?.preferences?.preferredCategories ?? [];
  const [form, setForm] = useState(() => ({
    machineId: params.get('machine') ?? '',
    machine: { ...EMPTY_MACHINE, category: preferred.length === 1 ? preferred[0] : '' },
    operatingConditions: '',
    errorCode: '',
    problemDescription: '',
    symptoms: [],
    documentIds: [],
    useWebSearch: user?.preferences?.defaultWebSearch ?? true,
  }));
  const { data: usage } = useApi((signal) => troubleshootingService.usage({ signal }), []);
  const limitReached = Boolean(usage?.limit) && usage.remaining === 0;
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const onBusyChange = useCallback((busy) => setUploading(busy), []);

  // Without saved machines the details form is the only option.
  const mode = modeChoice ?? (machinesLoading || machines.length ? 'saved' : 'new');
  const selectedMachine = machines.find((m) => m.id === form.machineId);

  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setFormError('');
    if (errors[name]) setErrors((e) => ({ ...e, [name]: undefined }));
  };
  const setMachine = (name, value) => {
    setForm((f) => ({ ...f, machine: { ...f.machine, [name]: value } }));
    setFormError('');
    if (errors[name]) setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const uploadMeta =
    mode === 'saved'
      ? form.machineId
        ? { machine: form.machineId }
        : {}
      : {
          manufacturer: form.machine.manufacturer.trim(),
          model: form.machine.model.trim(),
          category: form.machine.category,
        };

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const clientErrors = validate(form, mode);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) {
      setFormError('Please fix the highlighted fields.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await troubleshootingService.create(toPayload(form, mode));
      toast.success('Analysis started');
      navigate(PATHS.troubleshootingResult(session.id));
    } catch (err) {
      const { message, fieldErrors } = parseApiError(err);
      setErrors(fieldErrors);
      setFormError(message);
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Troubleshooting"
        title="New troubleshooting"
        description="Describe the problem. YantraMitra searches your manuals (and, if enabled, official documentation online) and writes a cited, evidence-based report."
      />

      <form
        onSubmit={onSubmit}
        noValidate
        className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
      >
        <div className="space-y-6">
          {formError && <Alert>{formError}</Alert>}

          <Card>
            <CardBody className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-steel-900">1. Machine</h2>
                {machines.length > 0 && (
                  <div className="flex w-full max-w-xs gap-1 rounded-lg bg-steel-100 p-1">
                    <ModeButton active={mode === 'saved'} onClick={() => setModeChoice('saved')}>
                      Saved machine
                    </ModeButton>
                    <ModeButton active={mode === 'new'} onClick={() => setModeChoice('new')}>
                      Enter details
                    </ModeButton>
                  </div>
                )}
              </div>

              {mode === 'saved' ? (
                <div className="space-y-2">
                  <Select
                    label="Machine"
                    value={form.machineId}
                    onChange={(e) => set('machineId', e.target.value)}
                    placeholder={machinesLoading ? 'Loading machines…' : 'Select a machine'}
                    options={machines.map((m) => ({
                      value: m.id,
                      label: `${machineTitle(m)} — ${m.manufacturer} ${m.model}`,
                    }))}
                    error={errors.machineId}
                    required
                  />
                  <p className="text-xs text-steel-500">
                    Not listed?{' '}
                    <Link
                      to={PATHS.machines}
                      className="text-brand-700 underline hover:text-brand-800"
                    >
                      Add it to your machines
                    </Link>{' '}
                    or switch to &ldquo;Enter details&rdquo;.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <CategoryPicker
                    preferred={preferred}
                    value={form.machine.category}
                    onChange={(v) => setMachine('category', v)}
                    error={errors.category}
                  />
                  {form.machine.category === 'other' && (
                    <Input
                      label="Equipment type"
                      value={form.machine.customCategory}
                      onChange={(e) => setMachine('customCategory', e.target.value)}
                      error={errors.customCategory}
                      required
                    />
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Manufacturer / brand"
                      placeholder="e.g. Siemens, ABB, Atlas Copco"
                      value={form.machine.manufacturer}
                      onChange={(e) => setMachine('manufacturer', e.target.value)}
                      error={errors.manufacturer}
                      required
                    />
                    <Input
                      label="Model"
                      placeholder="e.g. SINUMERIK 828D"
                      value={form.machine.model}
                      onChange={(e) => setMachine('model', e.target.value)}
                      error={errors.model}
                      required
                    />
                    <Input
                      label="Serial number"
                      placeholder="Optional"
                      value={form.machine.serialNumber}
                      onChange={(e) => setMachine('serialNumber', e.target.value)}
                    />
                    <Input
                      label="Machine age (years)"
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      placeholder="Optional"
                      value={form.machine.ageYears}
                      onChange={(e) => setMachine('ageYears', e.target.value)}
                      error={errors.ageYears}
                    />
                  </div>
                </div>
              )}

              <Textarea
                label="Operating conditions"
                rows={2}
                placeholder={
                  selectedMachine?.operatingConditions
                    ? `Saved: ${selectedMachine.operatingConditions}`
                    : 'e.g. Three shifts, ambient 35 °C, dusty environment'
                }
                hint={
                  mode === 'saved'
                    ? "Leave empty to use the machine's saved conditions."
                    : 'Duty cycle, environment, load.'
                }
                value={form.operatingConditions}
                onChange={(e) => set('operatingConditions', e.target.value)}
              />
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-5">
              <h2 className="text-base font-semibold text-steel-900">2. Problem</h2>
              <Input
                label="Error / alarm code"
                placeholder="e.g. ALM 2104, E-012, 207016 (optional)"
                value={form.errorCode}
                onChange={(e) => set('errorCode', e.target.value)}
                error={errors.errorCode}
                hint="Exactly as shown on the display. Formatting does not matter (E-012 = E 12)."
              />
              <Textarea
                label="Problem description"
                rows={5}
                placeholder="What happens, when it started, what changed, what you already checked…"
                value={form.problemDescription}
                onChange={(e) => set('problemDescription', e.target.value)}
                error={errors.problemDescription}
                required
              />
              <SymptomInput
                value={form.symptoms}
                onChange={(v) => set('symptoms', v)}
                error={errors.symptoms}
              />
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-5">
              <h2 className="text-base font-semibold text-steel-900">3. Evidence</h2>
              <DocumentPicker
                selected={form.documentIds}
                onChange={(ids) => set('documentIds', ids)}
                uploadMeta={uploadMeta}
                onBusyChange={onBusyChange}
              />
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-steel-200 p-3 hover:bg-steel-50">
                <input
                  type="checkbox"
                  checked={form.useWebSearch}
                  onChange={(e) => set('useWebSearch', e.target.checked)}
                  className="mt-0.5 size-4 rounded border-steel-300 text-brand-600 focus:ring-brand-500"
                />
                <span>
                  <span className="flex items-center gap-1.5 text-sm font-medium text-steel-800">
                    <Globe className="size-4 text-brand-600" aria-hidden="true" />
                    Search official and public documentation online
                  </span>
                  <span className="mt-0.5 block text-xs text-steel-500">
                    Finds manufacturer manuals and notes for this exact model. Pages are only used
                    when the site allows it; results are cached for a week.
                  </span>
                </span>
              </label>
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card>
            <CardBody className="space-y-4">
              <Button
                type="submit"
                className="w-full"
                size="lg"
                leftIcon={Sparkles}
                loading={submitting}
                disabled={uploading || limitReached}
              >
                Analyse problem
              </Button>
              {uploading && (
                <p className="text-xs text-steel-500">Waiting for the upload to finish indexing…</p>
              )}
              <p className="text-xs text-steel-500">
                Analysis usually takes 20–90 seconds. You can follow the progress on the next page.
              </p>
              {usage?.limit > 0 && (
                <p
                  data-testid="daily-usage"
                  className={cn('text-xs', limitReached ? 'text-danger-700' : 'text-steel-500')}
                >
                  {limitReached
                    ? `Today's limit of ${usage.limit} analyses is reached; it resets at midnight US Pacific time.`
                    : `${usage.remaining} of ${usage.limit} analyses left today (protects the free AI quota).`}
                </p>
              )}
            </CardBody>
          </Card>
          <Alert tone="warning" title="Safety first">
            Reports support qualified technicians. Always follow lockout/tagout and the
            manufacturer&apos;s safety instructions before working on equipment.
          </Alert>
        </aside>
      </form>
    </>
  );
}
