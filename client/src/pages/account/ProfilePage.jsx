import { KeyRound, Save, UserRound } from 'lucide-react';
import { useState } from 'react';

import { PasswordChecklist } from '../../components/auth/PasswordChecklist';
import { PageHeader } from '../../components/layout/PageHeader';
import { Alert, Button, Card, CardBody, CardHeader, Input } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { parseApiError } from '../../lib/api';
import { PASSWORD_RULES } from '../../lib/constants';
import { formatDate } from '../../lib/format';
import { toast } from '../../lib/toast';
import { authService } from '../../services/auth.service';

function ProfileForm({ user, onSaved }) {
  const [form, setForm] = useState({
    name: user.name ?? '',
    jobTitle: user.jobTitle ?? '',
    organization: user.organization ?? '',
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const dirty =
    form.name.trim() !== (user.name ?? '') ||
    form.jobTitle.trim() !== (user.jobTitle ?? '') ||
    form.organization.trim() !== (user.organization ?? '');

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      setErrors({ name: 'Name must be at least 2 characters' });
      return;
    }
    setSaving(true);
    try {
      const updated = await authService.updateProfile({
        name: form.name.trim(),
        jobTitle: form.jobTitle.trim(),
        organization: form.organization.trim(),
      });
      onSaved(updated);
      toast.success('Profile updated');
    } catch (err) {
      const { message, fieldErrors } = parseApiError(err);
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader icon={UserRound} title="Profile" description="How you appear in YantraMitra." />
      <CardBody>
        <form onSubmit={submit} noValidate className="space-y-4">
          <Input
            label="Full name"
            required
            value={form.name}
            maxLength={80}
            error={errors.name}
            onChange={(e) => set('name', e.target.value)}
          />
          <Input
            label="Email"
            value={user.email}
            disabled
            hint="Your sign-in email cannot be changed here."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Job title"
              value={form.jobTitle}
              maxLength={80}
              placeholder="e.g. Maintenance engineer"
              error={errors.jobTitle}
              onChange={(e) => set('jobTitle', e.target.value)}
            />
            <Input
              label="Organisation"
              value={form.organization}
              maxLength={120}
              placeholder="e.g. Plant 2, Pune"
              error={errors.organization}
              onChange={(e) => set('organization', e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-steel-500">
              Member since {formatDate(user.createdAt)}
              {user.lastLoginAt ? ` · last sign-in ${formatDate(user.lastLoginAt)}` : ''}
            </p>
            <Button type="submit" leftIcon={Save} loading={saving} disabled={!dirty}>
              Save changes
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function PasswordForm({ onChanged }) {
  const empty = { currentPassword: '', newPassword: '', confirm: '' };
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setFormError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.currentPassword) next.currentPassword = 'Enter your current password';
    const failed = PASSWORD_RULES.find((r) => !r.test(form.newPassword));
    if (failed) next.newPassword = failed.label;
    else if (form.newPassword === form.currentPassword)
      next.newPassword = 'New password must be different from the current password';
    if (form.confirm !== form.newPassword) next.confirm = 'Passwords do not match';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const result = await authService.changePassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      onChanged(result);
      setForm(empty);
      toast.success('Password changed. Other signed-in devices have been signed out.');
    } catch (err) {
      const { message, fieldErrors } = parseApiError(err);
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) setFormError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        icon={KeyRound}
        title="Change password"
        description="Changing it signs out every other device."
      />
      <CardBody>
        <form onSubmit={submit} noValidate className="space-y-4" aria-label="Change password">
          {formError && <Alert>{formError}</Alert>}
          <Input
            label="Current password"
            type="password"
            autoComplete="current-password"
            value={form.currentPassword}
            error={errors.currentPassword}
            onChange={(e) => set('currentPassword', e.target.value)}
          />
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            value={form.newPassword}
            error={errors.newPassword}
            onChange={(e) => set('newPassword', e.target.value)}
          />
          <PasswordChecklist password={form.newPassword} />
          <Input
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            value={form.confirm}
            error={errors.confirm}
            onChange={(e) => set('confirm', e.target.value)}
          />
          <div className="flex justify-end">
            <Button type="submit" leftIcon={KeyRound} loading={saving}>
              Change password
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export default function ProfilePage() {
  useDocumentTitle('Profile');
  const { user, setUser, startSession } = useAuth();
  if (!user) return null;
  return (
    <>
      <PageHeader eyebrow="Account" title="Profile" description="Your details and password." />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <ProfileForm key={user.updatedAt} user={user} onSaved={setUser} />
        <PasswordForm onChanged={startSession} />
      </div>
    </>
  );
}
