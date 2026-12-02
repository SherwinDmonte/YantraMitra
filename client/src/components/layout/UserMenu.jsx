import { ChevronDown, LogOut, Settings, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useAuth } from '../../hooks/useAuth';
import { PATHS } from '../../routes/paths';

const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '?';

export function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleLogout = () => {
    setOpen(false);
    logout();
    navigate(PATHS.login, { replace: true });
  };

  const itemClass =
    'flex w-full items-center gap-2.5 px-3 py-2 text-sm text-steel-700 hover:bg-steel-50';

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2.5 rounded-lg py-1.5 pr-2 pl-1.5 hover:bg-steel-100"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-ink-900 text-xs font-semibold text-brand-300 ring-1 ring-white/10">
          {initials(user?.name)}
        </span>
        <span className="hidden text-left sm:block">
          <span className="block max-w-[10rem] truncate text-sm font-medium text-steel-900">
            {user?.name}
          </span>
          {user?.jobTitle && (
            <span className="block max-w-[10rem] truncate text-xs text-steel-500">
              {user.jobTitle}
            </span>
          )}
        </span>
        <ChevronDown className="hidden size-4 text-steel-500 sm:block" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-56 animate-fade-in overflow-hidden rounded-lg border border-steel-200 bg-surface py-1 shadow-lg"
        >
          <div className="border-b border-steel-100 px-3 py-2.5">
            <p className="truncate text-sm font-medium text-steel-900">{user?.name}</p>
            <p className="truncate text-xs text-steel-500">{user?.email}</p>
          </div>
          <Link
            role="menuitem"
            to={PATHS.profile}
            className={itemClass}
            onClick={() => setOpen(false)}
          >
            <User className="size-4 text-steel-500" /> Profile
          </Link>
          <Link
            role="menuitem"
            to={PATHS.settings}
            className={itemClass}
            onClick={() => setOpen(false)}
          >
            <Settings className="size-4 text-steel-500" /> Settings
          </Link>
          <div className="my-1 border-t border-steel-100" />
          <button
            role="menuitem"
            type="button"
            onClick={handleLogout}
            className={`${itemClass} text-danger-700`}
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
