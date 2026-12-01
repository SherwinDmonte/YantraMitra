import { ExternalLink } from 'lucide-react';

import { pagesText, sourceKind } from '../../lib/troubleshooting';
import { Badge, Modal } from '../ui';

/** Preview of a cited passage: where it comes from and the text the answer relied on. */
export function SourcePreview({ citation, onClose }) {
  if (!citation) return null;
  const kind = sourceKind(citation);
  const pages = pagesText(citation);
  return (
    <Modal
      open
      onClose={onClose}
      title={`Source ${citation.sourceId}`}
      description={citation.title}
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-steel-500">
          <Badge tone={kind.tone}>{kind.label}</Badge>
          {citation.isOfficial && citation.origin === 'knowledge_base' && (
            <Badge tone="success">Marked official</Badge>
          )}
          {pages && <span>{pages}</span>}
          <span>{kind.hint}</span>
        </div>
        {citation.excerpt ? (
          <blockquote
            className="rounded-lg border-l-4 border-brand-400 bg-steel-50 px-4 py-3 text-sm leading-relaxed text-steel-800"
            data-testid="source-excerpt"
          >
            {citation.excerpt}
          </blockquote>
        ) : (
          <p className="text-sm text-steel-500">No preview is available for this source.</p>
        )}
        {citation.url && (
          <a
            href={citation.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium break-all text-brand-700 hover:underline"
          >
            <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
            {citation.url}
          </a>
        )}
      </div>
    </Modal>
  );
}
