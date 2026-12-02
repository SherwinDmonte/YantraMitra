import { Link } from 'react-router-dom';

import markUrl from '../../assets/logo-mark.webp';
import { cn } from '../../lib/cn';

/**
 * The YantraMitra mark (robot technician, gear and manual) in its navy tile (D46).
 * The artwork has its own dark background, so the tile looks the same on both themes.
 */
export function LogoMark({ className, alt = '' }) {
  return (
    <img
      src={markUrl}
      alt={alt}
      width="32"
      height="32"
      decoding="async"
      draggable="false"
      className={cn('size-8 shrink-0 rounded-lg bg-ink-950 ring-1 ring-white/10', className)}
    />
  );
}

/**
 * Mark + wordmark. tone="light" is for dark backgrounds (sidebar, hero panels);
 * tone="dark" follows the theme (dark text in light mode, light text in dark mode).
 */
export function Logo({ to = '/', collapsed = false, tone = 'light', size = 'md', className }) {
  return (
    <Link
      to={to}
      className={cn('group flex items-center gap-2.5', className)}
      aria-label="YantraMitra home"
    >
      <LogoMark
        className={cn(
          'transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3',
          size === 'lg' && 'size-11 rounded-xl',
        )}
      />
      {!collapsed && (
        <span
          className={cn(
            'font-bold tracking-tight',
            size === 'lg' ? 'text-2xl' : 'text-lg',
            tone === 'light' ? 'text-white' : 'text-steel-900',
          )}
        >
          Yantra<span className="text-brand-500">Mitra</span>
        </span>
      )}
    </Link>
  );
}
