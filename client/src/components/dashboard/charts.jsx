import { Activity, PieChart } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { categoryLabel } from '../../lib/constants';
import { formatDayKey } from '../../lib/format';
import { EmptyState } from '../ui';
import { ChartCard, DataTable } from './ChartCard';

/*
 * Chart styling (single-series charts, so no legend — the card title names the series):
 * - Colours are theme tokens (CSS variables), so charts follow light/dark mode (D47).
 * - Mark: --color-chart-mark, validated >= 3:1 contrast on the card surface in each theme.
 * - Thin bars with 4px rounded data-ends, recessive grid, text in steel ink.
 */
const MARK = 'var(--color-chart-mark)';
const GRID = 'var(--color-steel-100)';
const CURSOR = 'var(--color-steel-100)';
const AXIS_TEXT = { fill: 'var(--color-steel-500)', fontSize: 12 };

function ChartTooltip({ active, payload, label, labelFormatter }) {
  if (!active || !payload?.length) return null;
  const value = payload[0].value;
  return (
    <div className="rounded-lg border border-steel-200 bg-surface px-3 py-2 text-sm shadow-lg">
      <p className="text-xs text-steel-500">
        {labelFormatter ? labelFormatter(label, payload) : label}
      </p>
      <p className="mt-0.5 font-semibold text-steel-900 tabular-nums">
        {value} session{value === 1 ? '' : 's'}
      </p>
    </div>
  );
}

export function SessionsOverTimeChart({ data, days }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  const tickEvery = Math.ceil(data.length / 6);

  const chart =
    total === 0 ? (
      <EmptyState
        className="border-none py-10"
        icon={Activity}
        title={`No sessions in the last ${days} days`}
        description="Daily troubleshooting activity will appear here."
      />
    ) : (
      <div
        className="h-64"
        role="img"
        aria-label={`Bar chart: ${total} troubleshooting sessions over the last ${days} days`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 4, bottom: 0, left: -20 }}
            barCategoryGap={2}
          >
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis
              dataKey="date"
              tickFormatter={formatDayKey}
              tick={AXIS_TEXT}
              tickLine={false}
              axisLine={{ stroke: GRID }}
              interval={tickEvery - 1}
            />
            <YAxis allowDecimals={false} tick={AXIS_TEXT} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: CURSOR }}
              content={<ChartTooltip labelFormatter={(l) => formatDayKey(l)} />}
            />
            <Bar dataKey="count" fill={MARK} radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );

  return (
    <ChartCard
      className="lg:col-span-2"
      title="Troubleshooting sessions"
      description={`${total} in the last ${days} days`}
      icon={Activity}
      chart={chart}
      table={
        <DataTable
          columns={[
            { key: 'day', header: 'Date' },
            { key: 'count', header: 'Sessions', numeric: true },
          ]}
          rows={[...data].reverse().map((d) => ({ day: formatDayKey(d.date), count: d.count }))}
        />
      }
    />
  );
}

export function SessionsByCategoryChart({ data }) {
  const rows = data.map((d) => ({ ...d, label: categoryLabel(d.category) }));
  const height = Math.max(120, rows.length * 34 + 16);

  const chart =
    rows.length === 0 ? (
      <EmptyState
        className="border-none py-10"
        icon={PieChart}
        title="No data yet"
        description="Sessions grouped by machine category will appear here."
      />
    ) : (
      <div
        style={{ height }}
        role="img"
        aria-label="Bar chart: troubleshooting sessions by machine category"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 0, right: 28, bottom: 0, left: 0 }}
            barCategoryGap={8}
          >
            <XAxis type="number" hide allowDecimals={false} />
            <YAxis
              type="category"
              dataKey="label"
              width={130}
              tick={{ ...AXIS_TEXT, fill: 'var(--color-steel-700)' }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip cursor={{ fill: CURSOR }} content={<ChartTooltip />} />
            <Bar dataKey="count" fill={MARK} radius={[0, 4, 4, 0]} maxBarSize={18}>
              {/* Direct value labels: a short ranked list, so every bar is labelled. */}
              <LabelList
                dataKey="count"
                position="right"
                style={{ fill: 'var(--color-steel-800)', fontSize: 12, fontWeight: 600 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );

  return (
    <ChartCard
      title="By category"
      description="All-time sessions by machine type"
      icon={PieChart}
      chart={chart}
      table={
        <DataTable
          columns={[
            { key: 'label', header: 'Category' },
            { key: 'count', header: 'Sessions', numeric: true },
          ]}
          rows={rows}
        />
      }
    />
  );
}
