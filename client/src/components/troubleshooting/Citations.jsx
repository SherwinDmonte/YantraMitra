import { cn } from '../../lib/cn';
import { focusSource } from '../../lib/troubleshooting';

/**
 * Clickable [S1] chip linking to a source. Unknown ids are never rendered as links.
 * By default it scrolls to the source in the page's sources panel; `onSelect` overrides that.
 */
export function CitationChip({ id, known = true, className, onSelect }) {
  if (!known) return null;
  return (
    <button
      type="button"
      onClick={() => (onSelect ? onSelect(id) : focusSource(id))}
      className={cn(
        'inline-flex h-5 items-center rounded bg-brand-100 px-1.5 align-baseline text-[11px] font-semibold text-brand-800 hover:bg-brand-200 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none',
        className,
      )}
      aria-label={`Show source ${id}`}
    >
      {id}
    </button>
  );
}

export function CitationList({ ids = [], sourceIds }) {
  const shown = ids.filter((id) => sourceIds.has(id));
  if (!shown.length) return null;
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-baseline">
      {shown.map((id) => (
        <CitationChip key={id} id={id} />
      ))}
    </span>
  );
}

/** Text with inline [S1] / [S1, S3] markers turned into chips. */
export function CitedText({ text, sourceIds, onSelect }) {
  if (!text) return null;
  const parts = text.split(/(\[S\d{1,3}(?:\s*,\s*S\d{1,3})*\])/g);
  return (
    <>
      {parts.map((part, i) => {
        const ids = part.match(/^\[(.*)\]$/)?.[1].split(/\s*,\s*/);
        if (!ids) return <span key={i}>{part}</span>;
        return (
          <span key={i} className="inline-flex gap-1">
            {ids
              .filter((id) => sourceIds.has(id))
              .map((id) => (
                <CitationChip key={id} id={id} onSelect={onSelect} />
              ))}
          </span>
        );
      })}
    </>
  );
}
