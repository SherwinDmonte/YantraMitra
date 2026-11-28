import { Boxes } from 'lucide-react';

import { MACHINE_CATEGORIES } from '../../lib/constants';

// Static lookup table (built once at module load, never during render).
const ICONS = Object.fromEntries(MACHINE_CATEGORIES.map((c) => [c.value, c.icon]));

/** Lucide icon for a machine category. */
export function CategoryIcon({ category, className = 'size-5' }) {
  const Icon = ICONS[category] ?? Boxes;
  return <Icon className={className} aria-hidden="true" />;
}
