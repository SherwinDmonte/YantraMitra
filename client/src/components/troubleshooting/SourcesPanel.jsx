import { BookOpen, ExternalLink, Globe } from 'lucide-react';

import { pagesText, sourceKind } from '../../lib/troubleshooting';
import { Badge, Card, CardBody, CardHeader } from '../ui';

/** Numbered sources (S1, S2, …) with provenance; citation chips scroll here. */
export function SourcesPanel({ sources, citedIds }) {
  return (
    <Card>
      <CardHeader
        title="Sources"
        icon={BookOpen}
        description={
          sources.length
            ? `${sources.length} passage${sources.length > 1 ? 's' : ''} given to the AI as evidence`
            : 'No documentation was found for this problem'
        }
      />
      <CardBody className="space-y-3">
        {sources.length === 0 && (
          <p className="text-sm text-steel-500">
            Upload the machine&apos;s manual or enable web search to get a documented diagnosis.
          </p>
        )}
        {sources.map((s) => {
          const kind = sourceKind(s);
          const pages = pagesText(s);
          const cited = citedIds.has(s.sourceId);
          return (
            <div
              key={s.sourceId}
              id={`source-${s.sourceId}`}
              className="scroll-mt-24 rounded-lg border border-steel-200 p-3 transition"
            >
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-brand-100 px-1.5 text-xs font-semibold text-brand-800">
                  {s.sourceId}
                </span>
                <Badge tone={kind.tone}>{kind.label}</Badge>
                {s.origin === 'knowledge_base' && s.isOfficial && (
                  <Badge tone="success">Official</Badge>
                )}
                {!cited && <span className="text-[11px] text-steel-400">not cited</span>}
              </div>
              <p className="text-sm font-medium break-words text-steel-900">{s.title}</p>
              <p className="mt-0.5 text-xs text-steel-500">
                {[pages, s.section, s.publisher].filter(Boolean).join(' · ') || kind.hint}
              </p>
              {s.url && (
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="mt-1.5 inline-flex max-w-full items-center gap-1 text-xs text-brand-700 hover:underline"
                >
                  <Globe className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{s.url.replace(/^https?:\/\//, '')}</span>
                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                </a>
              )}
              {typeof s.relevanceScore === 'number' && (
                <div className="mt-2 flex items-center gap-2" title="Reranker relevance">
                  <div className="h-1 flex-1 rounded bg-steel-100">
                    <div
                      className="h-1 rounded bg-brand-500"
                      style={{ width: `${Math.round(s.relevanceScore * 100)}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-steel-500">
                    {Math.round(s.relevanceScore * 100)}% relevant
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </CardBody>
    </Card>
  );
}
