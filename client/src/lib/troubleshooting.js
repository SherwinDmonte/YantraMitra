/** Progress stages of an analysis (server TROUBLESHOOTING_STAGES), in order. */
export const ANALYSIS_STAGES = [
  { value: 'queued', label: 'Queued' },
  { value: 'retrieving', label: 'Searching your documents' },
  { value: 'searching_web', label: 'Searching online documentation', webOnly: true },
  { value: 'ranking', label: 'Ranking and verifying evidence' },
  { value: 'generating', label: 'Analysing with the AI model' },
  { value: 'validating', label: 'Checking citations and confidence' },
  { value: 'saving', label: 'Saving the report' },
];

/** How a source is presented: label, badge tone and a short explanation. */
export function sourceKind(source) {
  if (source.origin === 'knowledge_base') {
    return { label: 'Your document', tone: 'brand', hint: 'From your knowledge base' };
  }
  // Reports saved before the source class was stored only know whether it was official.
  switch (source.sourceClass ?? (source.isOfficial ? 'official' : undefined)) {
    case 'official':
      return { label: 'Official', tone: 'success', hint: "Manufacturer's own website" };
    case 'known_technical':
      return { label: 'Technical source', tone: 'info', hint: 'Recognised technical publication' };
    case 'forum':
      return { label: 'Forum', tone: 'warning', hint: 'Discussion forum - verify before use' };
    default:
      return { label: 'Third-party', tone: 'neutral', hint: 'Not the manufacturer - lower trust' };
  }
}

export const LIKELIHOOD = {
  high: { label: 'High likelihood', tone: 'danger' },
  medium: { label: 'Medium likelihood', tone: 'warning' },
  low: { label: 'Low likelihood', tone: 'neutral' },
};

export const pagesText = (s) => {
  if (!s.pageStart) return null;
  return s.pageEnd && s.pageEnd !== s.pageStart
    ? `pp. ${s.pageStart}-${s.pageEnd}`
    : `p. ${s.pageStart}`;
};

/** Scroll to a source in the sources panel and flash it. */
export function focusSource(sourceId) {
  const el = document.getElementById(`source-${sourceId}`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('source-flash');
  // Restart the animation even when the same chip is clicked twice.
  void el.offsetWidth;
  el.classList.add('source-flash');
}
