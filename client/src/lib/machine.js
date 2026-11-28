import { Boxes } from 'lucide-react';

import { categoryLabel, MACHINE_CATEGORIES } from './constants';

/** Lucide icon component for a machine category. */
export const categoryIcon = (value) =>
  MACHINE_CATEGORIES.find((c) => c.value === value)?.icon ?? Boxes;

/** Human-readable category, using the custom text for "other". */
export const machineCategoryText = (m) =>
  m.category === 'other' && m.customCategory ? m.customCategory : categoryLabel(m.category);

/** Display title: nickname, else "Manufacturer Model". */
export const machineTitle = (m) => m.name || `${m.manufacturer} ${m.model}`;
