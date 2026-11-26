// src/components/supply-chain/TrendChart.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useMemo } from 'react';
import {
  Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps,
} from 'recharts';
import { cn } from '@/lib/utils';
import type { TrendDay } from '@/services/supplyChainService';
import { DASH, formatNumber } from './rowFormat';
import {
  axisTicks, changeAt, crossesYear, describeChange, describeTrend, findDay, formatDay, isoDayOf, labelOf, labelSide,
  rangeChanges, readout, toChartData, TREND_CHART_HEIGHT, type TrendMetric,
} from './trendData';

// The portal's own tokens, so the chart follows light and dark with the rest of the page. Marks wear the series
// colour; text, axes and grid are recessive (text-weak, outline), and nothing draws a border round a mark.
const SERIES = 'var(--color-primary)';
const SURFACE = 'var(--color-bg)';
const GRID = 'var(--color-outline)';
const AXIS_TEXT = { fill: 'var(--color-text-weak)', fontSize: 12 };
const DAY_MS = 24 * 60 * 60 * 1000;
/** Up to this many days each gets a dot (>= 8px with its surface ring); beyond it the dots would be a blur. */
const MOST_DOTS = 31;

function TrendTooltip({
  active, label, days, metric,
}: Pick<TooltipContentProps<number, string>, 'active' | 'label'> & { days: readonly TrendDay[]; metric: TrendMetric }) {
  const day = active ? findDay(days, typeof label === 'number' ? label : undefined) : undefined;
  if (!day) return null;

  const { date, value, note } = readout(day, metric);
  const change = changeAt(rangeChanges(days), day.date);
  return (
    <div className="max-w-[16rem] rounded-md border border-outline bg-bg px-sm py-xs text-xs shadow-md">
      <p className="text-text-weak">{date}</p>
      <p className="mt-xs flex items-center gap-xs">
        <span aria-hidden="true" className="inline-block h-0.5 w-3 rounded" style={{ background: SERIES }} />
        <span className="text-sm font-semibold text-text">{value ?? DASH}</span>
        <span className="text-text-weak">{labelOf(metric)}</span>
      </p>
      {note && <p className="mt-xs text-text-weak">{note}</p>}
      {typeof day.rangeMonths === 'number' && (
        <p className="mt-xs text-text-weak">MSP range: {day.rangeMonths} months ahead</p>
      )}
      {change && <p className="mt-xs font-medium text-text">{describeChange(change)}: not comparable with the days before.</p>}
    </div>
  );
}

/**
 * The trend of one figure over the days that have figures: a 2px line with a faint wash under it, from a zero baseline
 * so a line's height is its value. A day MOVEX could not be read is a gap in the line, never a zero. Hovering, or
 * focusing the chart and using the arrow keys, shows a crosshair and that day's figure. The same data is available as a
 * table (see TrendTable) and described in words for screen readers.
 *
 * This is the only file that imports the chart library, and it is loaded on demand when the Dashboard opens.
 */
export default function TrendChart({
  days, metric, dimmed = false,
}: {
  days: readonly TrendDay[];
  metric: TrendMetric;
  /** The figures are being reloaded: keep the chart where it is, faded, rather than flashing a placeholder. */
  dimmed?: boolean;
}) {
  const data = useMemo(() => toChartData(days, metric), [days, metric]);
  const changes = useMemo(() => rangeChanges(days), [days]);
  const times = useMemo(() => data.map(p => p.time), [data]);
  const lone = times.length === 1;
  const withYear = useMemo(() => crossesYear(days), [days]);
  const dot = { r: 4, fill: SERIES, stroke: SURFACE, strokeWidth: 2 };

  return (
    <figure className={cn('m-0 transition-opacity', dimmed && 'opacity-60')} aria-busy={dimmed}>
      <figcaption className="sr-only">{describeTrend(days, metric)}</figcaption>
      <ResponsiveContainer width="100%" height={TREND_CHART_HEIGHT}>
        <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} strokeWidth={1} />
          <XAxis
            dataKey="time"
            type="number"
            scale="time"
            domain={lone ? [times[0] - DAY_MS, times[0] + DAY_MS] : ['dataMin', 'dataMax']}
            ticks={axisTicks(times)}
            tickFormatter={(t: number) => formatDay(isoDayOf(t), withYear)}
            tick={AXIS_TEXT}
            tickLine={false}
            axisLine={{ stroke: GRID }}
            padding={{ left: 8, right: 8 }}
          />
          <YAxis
            domain={[0, 'auto']}
            allowDecimals={false}
            tickFormatter={(v: number) => formatNumber(v)}
            tick={AXIS_TEXT}
            tickLine={false}
            axisLine={false}
            width={56}
          />
          {changes.map(c => (
            <ReferenceLine
              key={c.date}
              x={c.time}
              stroke={AXIS_TEXT.fill}
              strokeDasharray="4 3"
              strokeWidth={1}
              ifOverflow="visible"
              label={{
                value: `MSP range ${c.from}→${c.to} mo`,
                // In Recharts' naming "left" puts the text after a vertical line, "right" before it.
                position: labelSide(c, times[0], times[times.length - 1]) === 'before' ? 'insideBottomRight' : 'insideBottomLeft',
                fill: AXIS_TEXT.fill,
                fontSize: 12,
              }}
            />
          ))}
          <Tooltip
            cursor={{ stroke: GRID, strokeWidth: 1 }}
            content={props => <TrendTooltip active={props.active} label={props.label} days={days} metric={metric} />}
          />
          <Area
            type="linear"
            dataKey="value"
            stroke={SERIES}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            fill={SERIES}
            fillOpacity={0.1}
            connectNulls={false}
            dot={data.length <= MOST_DOTS ? dot : false}
            activeDot={{ ...dot, r: 5 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </figure>
  );
}
