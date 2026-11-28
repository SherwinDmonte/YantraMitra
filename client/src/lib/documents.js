/** Must match server/src/constants/index.js DOCUMENT_TYPES. */
export const DOCUMENT_TYPES = [
  { value: 'manual', label: 'Manual' },
  { value: 'technical_documentation', label: 'Technical documentation' },
  { value: 'maintenance_report', label: 'Maintenance report' },
  { value: 'troubleshooting_guide', label: 'Troubleshooting guide' },
  { value: 'specification', label: 'Machine specification' },
  { value: 'other', label: 'Other' },
];

export const docTypeLabel = (value) =>
  DOCUMENT_TYPES.find((t) => t.value === value)?.label ?? value;

export const DOCUMENT_STATUSES = [
  { value: 'queued', label: 'Queued' },
  { value: 'processing', label: 'Processing' },
  { value: 'indexed', label: 'Indexed' },
  { value: 'failed', label: 'Failed' },
];

export const PROCESSING_STAGES = {
  extracting: 'Extracting text',
  chunking: 'Splitting into sections',
  embedding: 'Generating embeddings',
  storing: 'Saving to the vector store',
};

export const MAX_UPLOAD_MB = 25;

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** "Vortex-VL200_operator-manual.pdf" → "Vortex VL200 operator manual" */
export const titleFromFilename = (name) =>
  name
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const isActive = (doc) => doc.status === 'queued' || doc.status === 'processing';
