import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from './Button';

/** Previous / next pagination with a "Showing x–y of z" summary. */
export function Pagination({ page, totalPages, total, limit, onPageChange, label = 'items' }) {
  if (!total) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);

  return (
    <nav className="mt-6 flex items-center justify-between gap-4" aria-label="Pagination">
      <p className="text-sm text-steel-500">
        Showing <span className="font-medium text-steel-700">{from}</span>–
        <span className="font-medium text-steel-700">{to}</span> of{' '}
        <span className="font-medium text-steel-700">{total}</span> {label}
      </p>
      {totalPages > 1 && (
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={ChevronLeft}
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-steel-500 tabular-nums">
            {page} / {totalPages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            rightIcon={ChevronRight}
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </nav>
  );
}
