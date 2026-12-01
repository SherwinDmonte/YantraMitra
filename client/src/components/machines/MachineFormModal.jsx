import { Save } from 'lucide-react';
import { useState } from 'react';

import { parseApiError } from '../../lib/api';
import { toast } from '../../lib/toast';
import { machineService } from '../../services/machine.service';
import { Alert, Button, Input, Modal, Textarea } from '../ui';
import { CategoryPicker } from './CategoryPicker';
import { useAuth } from '../../hooks/useAuth';

const EMPTY = {
  name: '',
  category: '',
  customCategory: '',
  manufacturer: '',
  model: '',
  serialNumber: '',
  ageYears: '',
  location: '',
  operatingConditions: '',
  notes: '',
};

const toForm = (machine) =>
  machine
    ? Object.fromEntries(
        Object.keys(EMPTY).map((k) => [k, machine[k] == null ? '' : String(machine[k])]),
      )
    : EMPTY;

function validate(form) {
  const errors = {};
  if (!form.category) errors.category = 'Select a machine category';
  if (form.category === 'other' && !form.customCategory.trim()) {
    errors.customCategory = 'Describe the equipment type';
  }
  if (!form.manufacturer.trim()) errors.manufacturer = 'Manufacturer is required';
  if (!form.model.trim()) errors.model = 'Model is required';
  if (form.ageYears !== '') {
    const age = Number(form.ageYears);
    if (!Number.isFinite(age) || age < 0 || age > 100) errors.ageYears = 'Enter 0–100 years';
  }
  return errors;
}

/** Build the API payload. On edit, cleared fields are sent as null so they are removed. */
function toPayload(form, isEdit) {
  const payload = {};
  for (const [key, raw] of Object.entries(form)) {
    const value = typeof raw === 'string' ? raw.trim() : raw;
    if (key === 'ageYears') {
      if (value !== '') payload.ageYears = Number(value);
      else if (isEdit) payload.ageYears = null;
    } else if (key === 'customCategory' && form.category !== 'other') {
      if (isEdit) payload.customCategory = null;
    } else if (value !== '') payload[key] = value;
    else if (isEdit && !['category', 'manufacturer', 'model'].includes(key)) payload[key] = null;
  }
  return payload;
}

/**
 * Add / edit machine dialog. Mount it with a `key` so the form resets when
 * the edited machine changes: <MachineFormModal key={machine?.id ?? 'new'} ... />
 */
export function MachineFormModal({ open, onClose, machine, onSaved }) {
  const { user } = useAuth();
  const isEdit = Boolean(machine);
  const [form, setForm] = useState(() => toForm(machine));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    if (errors[name]) setErrors((e) => ({ ...e, [name]: undefined }));
  };
  const onChange = (e) => set(e.target.name, e.target.value);

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const clientErrors = validate(form);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;

    setSaving(true);
    try {
      const payload = toPayload(form, isEdit);
      const saved = isEdit
        ? await machineService.update(machine.id, payload)
        : await machineService.create(payload);
      toast.success(isEdit ? 'Machine updated' : 'Machine added');
      onSaved?.(saved);
      onClose();
    } catch (err) {
      const { message, fieldErrors } = parseApiError(err);
      setErrors(fieldErrors);
      setFormError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      size="lg"
      title={isEdit ? 'Edit machine' : 'Add machine'}
      description="Machine details help YantraMitra find the right documentation."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="machine-form" loading={saving} leftIcon={Save}>
            {isEdit ? 'Save changes' : 'Add machine'}
          </Button>
        </>
      }
    >
      <form
        id="machine-form"
        onSubmit={onSubmit}
        noValidate
        className="max-h-[65vh] space-y-5 overflow-y-auto pr-1"
      >
        {formError && <Alert>{formError}</Alert>}

        <CategoryPicker
          preferred={user?.preferences?.preferredCategories}
          value={form.category}
          onChange={(v) => set('category', v)}
          error={errors.category}
        />

        {form.category === 'other' && (
          <Input
            label="Equipment type"
            name="customCategory"
            placeholder="e.g. Cooling tower"
            value={form.customCategory}
            onChange={onChange}
            error={errors.customCategory}
            required
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Manufacturer / brand"
            name="manufacturer"
            placeholder="e.g. Haas, Siemens, Atlas Copco"
            value={form.manufacturer}
            onChange={onChange}
            error={errors.manufacturer}
            required
          />
          <Input
            label="Model"
            name="model"
            placeholder="e.g. ST-20"
            value={form.model}
            onChange={onChange}
            error={errors.model}
            required
          />
          <Input
            label="Serial number"
            name="serialNumber"
            placeholder="Optional"
            value={form.serialNumber}
            onChange={onChange}
            error={errors.serialNumber}
          />
          <Input
            label="Machine age (years)"
            name="ageYears"
            type="number"
            min="0"
            max="100"
            step="0.5"
            placeholder="Optional"
            value={form.ageYears}
            onChange={onChange}
            error={errors.ageYears}
          />
          <Input
            label="Display name"
            name="name"
            placeholder="e.g. Line 3 lathe (optional)"
            value={form.name}
            onChange={onChange}
            error={errors.name}
          />
          <Input
            label="Location"
            name="location"
            placeholder="e.g. Plant 2, Bay 4 (optional)"
            value={form.location}
            onChange={onChange}
            error={errors.location}
          />
        </div>

        <Textarea
          label="Operating conditions"
          name="operatingConditions"
          rows={3}
          placeholder="e.g. Two shifts/day, high ambient temperature, dusty environment, heavy loads"
          hint="Duty cycle, environment, load and anything unusual about how the machine runs."
          value={form.operatingConditions}
          onChange={onChange}
          error={errors.operatingConditions}
        />
        <Textarea
          label="Notes"
          name="notes"
          rows={2}
          placeholder="Maintenance history, recent repairs, modifications (optional)"
          value={form.notes}
          onChange={onChange}
          error={errors.notes}
        />
      </form>
    </Modal>
  );
}
