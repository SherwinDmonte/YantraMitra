import { LoaderCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

import { cn } from '../../lib/cn';

const VARIANTS = {
  primary:
    'bg-brand-500 text-steel-950 shadow-sm hover:bg-brand-400 active:bg-brand-400 disabled:bg-brand-200 disabled:text-steel-500',
  secondary:
    'bg-white text-steel-800 border border-steel-300 shadow-sm hover:bg-steel-50 active:bg-steel-100 disabled:text-steel-400',
  dark: 'bg-steel-900 text-white shadow-sm hover:bg-steel-800 active:bg-steel-950 disabled:bg-steel-500',
  ghost: 'text-steel-700 hover:bg-steel-100 active:bg-steel-200 disabled:text-steel-400',
  danger:
    'bg-danger-500 text-white shadow-sm hover:bg-danger-700 active:bg-danger-700 disabled:opacity-60',
};

const SIZES = {
  sm: 'h-8 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-base gap-2',
  icon: 'size-10 justify-center',
};

/**
 * Button with variants, sizes, loading state and optional icons.
 * Pass `to` to render a React Router <Link> styled as a button.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  leftIcon: LeftIcon,
  rightIcon: RightIcon,
  fullWidth = false,
  className,
  children,
  to,
  type = 'button',
  ...props
}) {
  const classes = cn(
    'inline-flex shrink-0 items-center justify-center rounded-lg font-medium transition-colors',
    'disabled:cursor-not-allowed',
    VARIANTS[variant],
    SIZES[size],
    fullWidth && 'w-full',
    className,
  );

  const content = (
    <>
      {loading ? (
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      ) : (
        LeftIcon && <LeftIcon className="size-4" aria-hidden="true" />
      )}
      {children}
      {!loading && RightIcon && <RightIcon className="size-4" aria-hidden="true" />}
    </>
  );

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {content}
      </Link>
    );
  }

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {content}
    </button>
  );
}
