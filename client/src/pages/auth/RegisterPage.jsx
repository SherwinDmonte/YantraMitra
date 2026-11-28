import {
  Building2,
  Check,
  Circle,
  Eye,
  EyeOff,
  HardHat,
  Lock,
  Mail,
  User,
  UserPlus,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { AuthLayout } from '../../components/layout/AuthLayout';
import { Alert, Button, Input } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { parseApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { PASSWORD_RULES } from '../../lib/constants';
import { toast } from '../../lib/toast';
import { PATHS } from '../../routes/paths';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(form) {
  const errors = {};
  if (form.name.trim().length < 2) errors.name = 'Name must be at least 2 characters';
  if (!form.email.trim()) errors.email = 'Email is required';
  else if (!EMAIL_RE.test(form.email.trim())) errors.email = 'Enter a valid email address';
  const failedRule = PASSWORD_RULES.find((rule) => !rule.test(form.password));
  if (failedRule) errors.password = 'Password does not meet the requirements below';
  if (form.confirmPassword !== form.password) errors.confirmPassword = 'Passwords do not match';
  return errors;
}

function PasswordChecklist({ password }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Password requirements">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(password);
        const Icon = ok ? Check : Circle;
        return (
          <li
            key={rule.id}
            className={cn(
              'flex items-center gap-1.5 text-xs',
              ok ? 'text-success-700' : 'text-steel-500',
            )}
          >
            <Icon className={cn('size-3.5', !ok && 'size-2.5')} aria-hidden="true" />
            {rule.label}
            <span className="sr-only">{ok ? '(met)' : '(not met)'}</span>
          </li>
        );
      })}
    </ul>
  );
}

export default function RegisterPage() {
  useDocumentTitle('Create account');
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    jobTitle: '',
    organization: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    if (errors[name]) setErrors((errs) => ({ ...errs, [name]: undefined }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const clientErrors = validate(form);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;

    setSubmitting(true);
    try {
      const user = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        jobTitle: form.jobTitle.trim() || undefined,
        organization: form.organization.trim() || undefined,
      });
      toast.success(`Account created. Welcome, ${user.name.split(' ')[0]}!`);
      navigate(PATHS.dashboard, { replace: true });
    } catch (err) {
      const { message, fieldErrors } = parseApiError(err);
      setErrors(fieldErrors);
      setFormError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const togglePassword = (
    <button
      type="button"
      onClick={() => setShowPassword((v) => !v)}
      className="rounded-md p-2 text-steel-400 hover:text-steel-700"
      aria-label={showPassword ? 'Hide password' : 'Show password'}
    >
      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </button>
  );

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start diagnosing machine problems with evidence-backed AI."
      footer={
        <>
          Already have an account?{' '}
          <Link to={PATHS.login} className="font-semibold text-brand-600 hover:text-brand-700">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert>{formError}</Alert>}

        <Input
          label="Full name"
          name="name"
          autoComplete="name"
          leftIcon={User}
          placeholder="e.g. Priya Sharma"
          value={form.name}
          onChange={onChange}
          error={errors.name}
          required
          autoFocus
        />
        <Input
          label="Work email"
          name="email"
          type="email"
          autoComplete="email"
          leftIcon={Mail}
          placeholder="you@company.com"
          value={form.email}
          onChange={onChange}
          error={errors.email}
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Job title"
            name="jobTitle"
            autoComplete="organization-title"
            leftIcon={HardHat}
            placeholder="Optional"
            value={form.jobTitle}
            onChange={onChange}
            error={errors.jobTitle}
          />
          <Input
            label="Organization"
            name="organization"
            autoComplete="organization"
            leftIcon={Building2}
            placeholder="Optional"
            value={form.organization}
            onChange={onChange}
            error={errors.organization}
          />
        </div>
        <div className="space-y-2">
          <Input
            label="Password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            leftIcon={Lock}
            placeholder="Create a password"
            value={form.password}
            onChange={onChange}
            error={errors.password}
            required
            rightElement={togglePassword}
          />
          <PasswordChecklist password={form.password} />
        </div>
        <Input
          label="Confirm password"
          name="confirmPassword"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          leftIcon={Lock}
          placeholder="Repeat your password"
          value={form.confirmPassword}
          onChange={onChange}
          error={errors.confirmPassword}
          required
        />

        <Button
          type="submit"
          fullWidth
          size="lg"
          loading={submitting}
          leftIcon={UserPlus}
          className="!mt-6"
        >
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  );
}
