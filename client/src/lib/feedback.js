/** Problem types (server FEEDBACK_TYPES, except "helpful"). */
export const PROBLEMS = [
  { value: 'not_helpful', label: 'Not helpful' },
  { value: 'incorrect_diagnosis', label: 'Incorrect diagnosis' },
  { value: 'missing_documentation', label: 'Missing documentation' },
  { value: 'incorrect_source', label: 'Incorrect source' },
];
export const FEEDBACK_LABEL = {
  helpful: 'Helpful',
  ...Object.fromEntries(PROBLEMS.map((p) => [p.value, p.label])),
};
