// Shared enumerations used by models, validators and (later) the frontend.

export const MACHINE_CATEGORIES = Object.freeze([
  'cnc_machine',
  'industrial_robot',
  'electric_motor',
  'air_compressor',
  'hydraulic_system',
  'pump',
  'conveyor_system',
  'generator',
  'welding_machine',
  'automation_equipment',
  'packaging_machinery',
  'other',
]);

export const USER_ROLES = Object.freeze(['user', 'admin']);

export const DOCUMENT_TYPES = Object.freeze([
  'manual',
  'technical_documentation',
  'maintenance_report',
  'troubleshooting_guide',
  'specification',
  'other',
]);

export const DOCUMENT_STATUSES = Object.freeze(['queued', 'processing', 'indexed', 'failed']);
export const SOURCE_TYPES = Object.freeze(['upload', 'web']);

export const SESSION_STATUSES = Object.freeze(['pending', 'processing', 'completed', 'failed']);

// Progress stages of a report while it is processing (reported by the AI service).
export const TROUBLESHOOTING_STAGES = Object.freeze([
  'queued',
  'retrieving',
  'searching_web',
  'ranking',
  'generating',
  'validating',
  'saving',
  'done',
]);

export const CONFIDENCE_LEVELS = Object.freeze(['low', 'medium', 'high']);
export const EVIDENCE_TYPES = Object.freeze(['confirmed', 'inferred', 'requires_verification']);

export const CHAT_ROLES = Object.freeze(['user', 'assistant', 'system']);

export const FEEDBACK_TYPES = Object.freeze([
  'helpful',
  'not_helpful',
  'incorrect_diagnosis',
  'missing_documentation',
  'incorrect_source',
]);
export const FEEDBACK_TARGETS = Object.freeze(['report', 'message', 'session']);
