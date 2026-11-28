import { Menu } from 'lucide-react';

import { UserMenu } from './UserMenu';

export function Topbar({ onOpenMobileNav }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-steel-200 bg-white/90 px-4 backdrop-blur sm:px-6">
      <button
        type="button"
        onClick={onOpenMobileNav}
        className="rounded-md p-2 text-steel-600 hover:bg-steel-100 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </button>

      <div className="flex-1" />

      <UserMenu />
    </header>
  );
}
