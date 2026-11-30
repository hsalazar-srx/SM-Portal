// src/components/supply-chain/trendData.ts
// Uses skill: architecture/ui-ux-best-practices
import type { TrendCardKey, TrendDay } from '@/services/supplyChainService';
import { CARDS } from './cards';
import { formatNumber } from './rowFormat';

/** What the trend can plot: the open lines, or one of the cards. One at a time, each on its own honest axis. */
export type TrendMetric = 'openLines' | TrendCardKey;

/** The height of the chart, in pixels. The page reserves the same room while the chart loads. */
export const TREND_CHART_HEIGHT = 260;

/**
 * How far back the trend can be shown, in weeks. 52 is the most the trend API serves and what the backfill fills
 * (`weeks` 1 to 52); without it a backfilled year was stored but never shown (UAT, 2026-11-26: 257 days on file).
 */
export const TREND_WEEK_OPTIONS = [4, 8, 12, 26, 52] as const;
export const TREND_DEFAULT_WEEKS = 8;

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

/** "13 Nov", or "13 Nov 2026" with the year. */
export function formatDay(date: string, withYear = false): string {
  const [year, month, day] = date.split('-').map(Number);
  return withYear ? `${day} ${MONTHS[month - 1]} ${year}` : `${day} ${MONTHS[month - 1]}`;
}

/** Whether the days run over a year end, so a date without its year would be ambiguous. Days are oldest first. */
export function crossesYear(days: readonly TrendDay[]): boolean {
  return days.length > 1 && days[0].date.slice(0, 4) !== days[days.length - 1].date.slice(0, 4);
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

/**
 * The first day of a new MSP range: the days either side of it cover a different set of MOs, so the step between them is
 * a change of scope, not the backlog moving.
 */
export interface RangeChange {
  /** The first day under the new range, yyyy-mm-dd. */
  date: string;
  /** The same day as a chart position (midnight UTC). */
  time: number;
  /** Months of MO starts before and after. */
  from: number;
  to: number;
}

/**
 * Where the range changed, in order. Days whose range is unknown (null, or absent from an older Reporting-Service) are
 * skipped, and the days either side of them are compared: not knowing is not a change.
 */
export function rangeChanges(days: readonly TrendDay[]): RangeChange[] {
  const changes: RangeChange[] = [];
  let previous: number | null = null;
  for (const d of days) {
    if (typeof d.rangeMonths !== 'number') continue;
    if (previous !== null && previous !== d.rangeMonths) {
      changes.push({ date: d.date, time: timeOfDay(d.date), from: previous, to: d.rangeMonths });
    }
    previous = d.rangeMonths;
  }
  return changes;
}

/**
 * Which side of the marker its label goes on. The label is wide (a third of a phone's chart), so from the middle of the
 * window on there is more room before the line than after it; earlier there is more after. A window of one day has no
 * "middle": the label goes after the line.
 */
export function labelSide(change: RangeChange, firstTime: number, lastTime: number): 'before' | 'after' {
  if (lastTime <= firstTime) return 'after';
  return (change.time - firstTime) / (lastTime - firstTime) >= 0.5 ? 'before' : 'after';
}

/** The change that starts on a day, if there is one. */
export function changeAt(changes: readonly RangeChange[], date: string): RangeChange | undefined {
  return changes.find(c => c.date === date);
}

/** "MSP range widened from 6 to 12 months ahead on 6 Nov". */
export function describeChange(change: RangeChange): string {
  const direction = change.to > change.from ? 'widened' : 'narrowed';
  return `MSP range ${direction} from ${change.from} to ${change.to} months ahead on ${formatDay(change.date)}`;
}

/**
 * Why there is a step in the figures: the days before a widened range cover fewer MOs (more, for a narrowed one), so the
 * step is a change of scope. One sentence per change; null when the range never changed.
 */
export function rangeNotice(changes: readonly RangeChange[]): string | null {
  if (changes.length === 0) return null;
  return changes.map(c => {
    const widened = c.to > c.from;
    return `${describeChange(c)}. The days before it cover ${widened ? 'fewer' : 'more'} MOs, so the step is a change of scope, `
      + `not the backlog ${widened ? 'growing' : 'shrinking'}.`;
  }).join(' ');
}

/** The chart in words, for a screen reader: what it shows, over which days, and the latest figure. */
export function describeTrend(days: readonly TrendDay[], metric: TrendMetric): string {
  const label = labelOf(metric);
  const withFigures = days.filter(d => metricValue(d, metric) !== null);
  if (withFigures.length === 0) return `${label}: no figures recorded yet.`;

  const latest = withFigures[withFigures.length - 1];
  const count = `${withFigures.length} ${withFigures.length === 1 ? 'day' : 'days'} with figures`;
  const latestFigure = formatNumber(metricValue(latest, metric));
  const notice = rangeNotice(rangeChanges(days));
  const rangeSentence = notice ? ` ${notice}` : '';
  if (days.length === 1) return `${label} on ${formatDay(days[0].date)}, ${count}. Latest: ${latestFigure}.${rangeSentence}`;
  const withYear = crossesYear(days);
  return `${label} from ${formatDay(days[0].date, withYear)} to ${formatDay(days[days.length - 1].date, withYear)}, ${count}. `
    + `Latest: ${latestFigure} on ${formatDay(latest.date, withYear)}.${rangeSentence}`;
}
