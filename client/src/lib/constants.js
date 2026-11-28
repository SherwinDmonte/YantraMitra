import {
  Bot,
  Boxes,
  Cable,
  Cog,
  Cpu,
  Droplets,
  Fan,
  Flame,
  Gauge,
  Package,
  Workflow,
  Zap,
} from 'lucide-react';

export const APP_NAME = 'YantraMitra';
export const TAGLINE = 'Your Intelligent Industrial Companion';
export const TAGLINE_HI = 'Har Machine Ka Intelligent Saathi';

/** Must match server/src/constants/index.js MACHINE_CATEGORIES. */
export const MACHINE_CATEGORIES = [
  { value: 'cnc_machine', label: 'CNC Machine', icon: Cog },
  { value: 'industrial_robot', label: 'Industrial Robot', icon: Bot },
  { value: 'electric_motor', label: 'Electric Motor', icon: Zap },
  { value: 'air_compressor', label: 'Air Compressor', icon: Fan },
  { value: 'hydraulic_system', label: 'Hydraulic System', icon: Droplets },
  { value: 'pump', label: 'Pump', icon: Gauge },
  { value: 'conveyor_system', label: 'Conveyor System', icon: Workflow },
  { value: 'generator', label: 'Generator', icon: Cable },
  { value: 'welding_machine', label: 'Welding Machine', icon: Flame },
  { value: 'automation_equipment', label: 'Automation Equipment', icon: Cpu },
  { value: 'packaging_machinery', label: 'Packaging Machinery', icon: Package },
  { value: 'other', label: 'Other Equipment', icon: Boxes },
];

export const categoryLabel = (value) =>
  MACHINE_CATEGORIES.find((c) => c.value === value)?.label ?? value;

/** Password rules — must match server/src/validators/auth.validators.js */
export const PASSWORD_RULES = [
  { id: 'length', label: 'At least 8 characters', test: (v) => v.length >= 8 && v.length <= 72 },
  { id: 'letter', label: 'Contains a letter', test: (v) => /[A-Za-z]/.test(v) },
  { id: 'number', label: 'Contains a number', test: (v) => /[0-9]/.test(v) },
];
