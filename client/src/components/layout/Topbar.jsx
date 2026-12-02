import { Menu } from 'lucide-react';

import { ThemeToggle } from '../ui';
import { UserMenu } from './UserMenu';

export function Topbar({ onOpenMobileNav }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-steel-200 bg-surface/80 px-4 backdrop-blur-md sm:px-6">
      <button
        type="button"
        onClick={onOpenMobileNav}
        className="rounded-md p-2 text-steel-600 hover:bg-steel-100 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </button>

      <div className="flex-1" />

      <ThemeToggle />
      <span className="h-6 w-px bg-steel-200" aria-hidden="true" />
      <UserMenu />
    </header>
  );
}
