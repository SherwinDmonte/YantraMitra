import { PanelLeftClose, PanelLeftOpen, Plus, X } from 'lucide-react';
import { NavLink } from 'react-router-dom';

import { cn } from '../../lib/cn';
import { ACCOUNT_NAV, NAV_SECTIONS, PATHS } from '../../routes/paths';
import { Logo } from './Logo';

function NavItem({ item, collapsed, onNavigate }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === PATHS.dashboard}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-steel-800 text-white'
            : 'text-steel-300 hover:bg-steel-800/60 hover:text-white',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-brand-500" />
          )}
          <Icon
            className={cn(
              'size-5 shrink-0',
              isActive ? 'text-brand-400' : 'text-steel-500 group-hover:text-steel-200',
            )}
            aria-hidden="true"
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </>
      )}
    </NavLink>
  );
}

/**
 * Dark steel sidebar.
 * - Desktop: fixed column that can collapse to icons only.
 * - Mobile: off-canvas drawer opened from the top bar.
 */
export function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const content = (isMobile) => {
    const isCollapsed = collapsed && !isMobile;
    const onNavigate = isMobile ? onCloseMobile : undefined;
    return (
      <div className="flex h-full flex-col bg-steel-950 text-white">
        <div className="hazard-stripe h-1 shrink-0" aria-hidden="true" />
        <div
          className={cn(
            'flex h-16 items-center px-4',
            isCollapsed ? 'justify-center' : 'justify-between',
          )}
        >
          <Logo to={PATHS.dashboard} collapsed={isCollapsed} />
          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-md p-1.5 text-steel-500 hover:bg-steel-800 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="size-5" />
            </button>
          )}
        </div>

        <div className="px-3 pb-2">
          <NavLink
            to={PATHS.newTroubleshooting}
            onClick={onNavigate}
            title={isCollapsed ? 'Start troubleshooting' : undefined}
            className={cn(
              'flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 text-sm font-semibold text-steel-950 shadow-sm transition-colors hover:bg-brand-400',
            )}
          >
            <Plus className="size-4" aria-hidden="true" />
            {!isCollapsed && 'Start Troubleshooting'}
          </NavLink>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3" aria-label="Main navigation">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              {!isCollapsed && (
                <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-steel-500 uppercase">
                  {section.title}
                </p>
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => (
                  <NavItem
                    key={item.to}
                    item={item}
                    collapsed={isCollapsed}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-0.5 border-t border-steel-800 px-3 py-3">
          {ACCOUNT_NAV.map((item) => (
            <NavItem key={item.to} item={item} collapsed={isCollapsed} onNavigate={onNavigate} />
          ))}
          {!isMobile && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-steel-500 transition-colors hover:bg-steel-800/60 hover:text-white',
                isCollapsed && 'justify-center px-0',
              )}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isCollapsed ? (
                <PanelLeftOpen className="size-5" />
              ) : (
                <>
                  <PanelLeftClose className="size-5" />
                  <span>Collapse</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 lg:block',
          collapsed ? 'w-[4.5rem]' : 'w-64',
        )}
      >
        {content(false)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <div
            className="absolute inset-0 animate-fade-in bg-steel-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative h-full w-72 max-w-[85vw] animate-slide-in">
            {content(true)}
          </aside>
        </div>
      )}
    </>
  );
}
