import { cn } from '../../lib/cn';
import { Skeleton } from './Feedback';

/**
 * Simple data table.
 *   columns: [{ key, header, render?: (row) => node, className? }]
 *   rows:    array of objects with an `id`
 */
export function Table({ columns, rows, loading = false, onRowClick, empty, className }) {
  if (!loading && rows.length === 0 && empty) return empty;

  return (
    <div
      className={cn(
        'relative overflow-x-auto rounded-card border border-steel-200 bg-surface',
        className,
      )}
    >
      <table className="min-w-full divide-y divide-steel-200 text-sm">
        <thead className="bg-steel-50">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={cn(
                  'px-4 py-3 text-left text-xs font-semibold tracking-wide text-steel-500 uppercase',
                  col.className,
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-steel-100">
          {loading
            ? Array.from({ length: 4 }, (_, i) => (
                <tr key={`skeleton-${i}`}>
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3">
                      <Skeleton className="h-4 w-full max-w-[12rem]" />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(onRowClick && 'cursor-pointer hover:bg-steel-50')}
                >
                  {columns.map((col) => (
                    <td key={col.key} className={cn('px-4 py-3 text-steel-700', col.className)}>
                      {col.render ? col.render(row) : row[col.key]}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}
