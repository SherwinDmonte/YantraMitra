import { BarChart3, Table2 } from 'lucide-react';
import { useState } from 'react';

import { cn } from '../../lib/cn';
import { Card, CardBody, CardHeader } from '../ui';

/**
 * Card wrapper for a chart with a Chart / Table toggle, so every chart
 * has an accessible tabular view of the same numbers.
 */
export function ChartCard({ title, description, icon, chart, table, className }) {
  const [view, setView] = useState('chart');
  const toggle = (
    <div
      className="flex rounded-lg border border-steel-200 p-0.5"
      role="group"
      aria-label="Display as"
    >
      {[
        { value: 'chart', label: 'Chart', Icon: BarChart3 },
        { value: 'table', label: 'Table', Icon: Table2 },
      ].map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          onClick={() => setView(value)}
          aria-pressed={view === value}
          className={cn(
            'flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
            view === value ? 'bg-steel-900 text-steel-50' : 'text-steel-500 hover:text-steel-800',
          )}
        >
          <Icon className="size-3.5" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <Card className={cn('min-w-0', className)}>
      <CardHeader title={title} description={description} icon={icon} action={toggle} />
      <CardBody>{view === 'chart' ? chart : table}</CardBody>
    </Card>
  );
}

/** Two-column table used for chart table views. */
export function DataTable({ columns, rows }) {
  return (
    <div className="max-h-64 overflow-y-auto">
      <table className="min-w-full text-sm">
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-steel-200">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  'py-2 font-semibold text-steel-500',
                  c.numeric ? 'text-right' : 'text-left',
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-steel-100">
          {rows.map((row, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cn('py-1.5 text-steel-700', c.numeric && 'text-right tabular-nums')}
                >
                  {row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
