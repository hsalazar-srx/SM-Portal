// src/components/supply-chain/trendData.ts
// Uses skill: architecture/ui-ux-best-practices
import type { TrendCardKey, TrendDay } from '@/services/supplyChainService';
import { CARDS } from './cards';
import { formatNumber } from './rowFormat';

/** What the trend can plot: the open lines, or one of the cards. One at a time, each on its own honest axis. */
export type TrendMetric = 'openLines' | TrendCardKey;

/** The height of the chart, in pixels. The page reserves the same room while the chart loads. */
export const TREND_CHART_HEIGHT = 260;

/** Open lines, then every card the daily figures keep (all but "Gone from MSP"), named and ordered as the cards are. */
export const TREND_METRICS: readonly { key: TrendMetric; label: string }[] = [
  { key: 'openLines', label: 'Open lines' },
  ...CARDS.filter(c => c.key !== 'gone').map(c => ({ key: c.key as TrendCardKey, label: c.label })),
];

/** What a metric is called, for titles, tooltips and the table. */
export function labelOf(metric: TrendMetric): string {
  return TREND_METRICS.find(m => m.key === metric)?.label ?? metric;
}

/** A day (yyyy-mm-dd) as a position on a time axis: midnight UTC, in milliseconds. */
function timeOfDay(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

/** The day's figure, or null when there is none (MOVEX could not be read that day, or the card was not kept). */
export function metricValue(day: TrendDay, metric: TrendMetric): number | null {
  return metric === 'openLines' ? day.openLines : (day.cards[metric] ?? null);
}

/** One point of the chart. `time` places the day (midnight UTC) on a time axis; a null `value` is a gap in the line. */
export interface ChartPoint {
  time: number;
  date: string;
  value: number | null;
}

/** The days as chart points, oldest first. A day with no figure keeps its place with an empty value, so the line breaks there. */
export function toChartData(days: readonly TrendDay[], metric: TrendMetric): ChartPoint[] {
  return days.map(d => ({ time: timeOfDay(d.date), date: d.date, value: metricValue(d, metric) }));
}

const MOST_AXIS_LABELS = 7;

/**
 * The days to label along the axis, chosen from the days there are: all of them when there are few, otherwise about
 * seven, evenly spaced and counted back from the latest day so that one is always labelled. (The chart library's own
 * ticks on a time axis fall on arbitrary hours, so they would label days that have no figure.)
 */
export function axisTicks(times: readonly number[]): number[] {
  if (times.length <= MOST_AXIS_LABELS) return [...times];
  const step = Math.ceil((times.length - 1) / (MOST_AXIS_LABELS - 1));
  const ticks: number[] = [];
  for (let i = times.length - 1; i >= 0; i -= step) ticks.unshift(times[i]);
  return ticks;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "13 Nov". */
export function formatDay(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]}`;
}

/** The ISO date a chart position (midnight UTC) stands for. */
export function isoDayOf(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * The day a chart position stands for: the nearest one. Hovering gives a position anywhere along the axis, not
 * exactly a day, so it snaps to the closest day (over a weekend gap, to Friday or Monday, whichever is nearer).
 */
export function findDay(days: readonly TrendDay[], time: number | undefined): TrendDay | undefined {
  if (time === undefined) return undefined;
  let nearest: TrendDay | undefined;
  let nearestDistance = Infinity;
  for (const d of days) {
    const distance = Math.abs(timeOfDay(d.date) - time);
    if (distance < nearestDistance) { nearest = d; nearestDistance = distance; }
  }
  return nearest;
}

/** What a day says for a metric, for the tooltip and the table view: the date, the figure, and why there is none. */
export function readout(day: TrendDay, metric: TrendMetric): { date: string; value: string | null; note: string | null } {
  const [year, month, dayOfMonth] = day.date.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, dayOfMonth)).getUTCDay()];
  const date = `${weekday} ${dayOfMonth} ${MONTHS[month - 1]} ${year}`;
  const value = metricValue(day, metric);
  return value === null
    ? { date, value: null, note: 'MOVEX could not be read that day, so this figure was not recorded.' }
    : { date, value: formatNumber(value), note: null };
}

/** The chart in words, for a screen reader: what it shows, over which days, and the latest figure. */
export function describeTrend(days: readonly TrendDay[], metric: TrendMetric): string {
  const label = labelOf(metric);
  const withFigures = days.filter(d => metricValue(d, metric) !== null);
  if (withFigures.length === 0) return `${label}: no figures recorded yet.`;

  const latest = withFigures[withFigures.length - 1];
  const count = `${withFigures.length} ${withFigures.length === 1 ? 'day' : 'days'} with figures`;
  const latestFigure = formatNumber(metricValue(latest, metric));
  if (days.length === 1) return `${label} on ${formatDay(days[0].date)}, ${count}. Latest: ${latestFigure}.`;
  return `${label} from ${formatDay(days[0].date)} to ${formatDay(days[days.length - 1].date)}, ${count}. `
    + `Latest: ${latestFigure} on ${formatDay(latest.date)}.`;
}
