import { describe, expect, it } from 'vitest';
import {
  axisTicks, changeAt, crossesYear, describeChange, describeTrend, findDay, formatDay, isoDayOf, labelSide, metricValue,
  rangeChanges, rangeNotice, readout, toChartData, TREND_DEFAULT_WEEKS, TREND_METRICS, TREND_WEEK_OPTIONS,
} from './trendData';
import type { TrendDay } from '@/services/supplyChainService';

const day = (date: string, openLines: number, cards: TrendDay['cards'] = {}, rangeMonths?: number | null): TrendDay =>
  ({ date, openLines, cards, ...(rangeMonths === undefined ? {} : { rangeMonths }) });

describe('TREND_METRICS', () => {
  it('lists open lines and the five cards the daily figures keep, named as the cards are', () => {
    expect(TREND_METRICS.map(m => m.key)).toEqual(['openLines', 'noPo', 'overdueToOrder', 'ng', 'awaitingConfirmation', 'notUpdated']);
    expect(TREND_METRICS.map(m => m.label)).toEqual(
      ['Open lines', 'No PO', 'Overdue to order', 'NG', 'Awaiting confirmation', 'Not updated']);
  });
});

describe('metricValue', () => {
  it('reads open lines, or a card', () => {
    const d = day('2026-11-13', 100, { noPo: 7, ng: 0 });

    expect(metricValue(d, 'openLines')).toBe(100);
    expect(metricValue(d, 'noPo')).toBe(7);
    expect(metricValue(d, 'ng')).toBe(0);
  });

  it('is null when the day has no figure for it: MOVEX was unavailable, or the card was not kept', () => {
    expect(metricValue(day('2026-11-13', 100, { ng: null }), 'ng')).toBeNull();
    expect(metricValue(day('2026-11-13', 100), 'awaitingConfirmation')).toBeNull();
  });
});

describe('toChartData', () => {
  const days = [day('2026-11-09', 100, { ng: 40 }), day('2026-11-10', 110, { ng: null }), day('2026-11-12', 120, { ng: 0 })];

  it('gives one point per day, in order, placed by the date (midnight UTC), so days without a sync are a stretch of time', () => {
    const data = toChartData(days, 'ng');

    expect(data.map(p => p.date)).toEqual(['2026-11-09', '2026-11-10', '2026-11-12']);
    expect(data[0].time).toBe(Date.UTC(2026, 10, 9));
    expect(data[2].time - data[1].time).toBe(2 * 24 * 60 * 60 * 1000);
  });

  it('leaves the value empty (null) for a day MOVEX could not be read, so the line has a gap, never a zero', () => {
    expect(toChartData(days, 'ng').map(p => p.value)).toEqual([40, null, 0]);
  });

  it('reads the metric asked for', () => {
    expect(toChartData(days, 'openLines').map(p => p.value)).toEqual([100, 110, 120]);
  });

  it('is empty for no days', () => {
    expect(toChartData([], 'ng')).toEqual([]);
  });
});

describe('formatDay and isoDayOf', () => {
  it('shows day and short month', () => {
    expect(formatDay('2026-11-13')).toBe('13 Nov');
    expect(formatDay('2026-01-05')).toBe('5 Jan');
  });

  it('turns a chart position back into the day it stands for, whatever the time zone', () => {
    expect(isoDayOf(Date.UTC(2026, 10, 13))).toBe('2026-11-13');
    expect(formatDay(isoDayOf(Date.UTC(2026, 0, 5)))).toBe('5 Jan');
  });

  it('adds the year when asked, so a year-long axis does not show "27 Nov" at both ends', () => {
    expect(formatDay('2025-11-27', true)).toBe('27 Nov 2025');
    expect(formatDay('2026-11-26', true)).toBe('26 Nov 2026');
  });
});

describe('crossesYear', () => {
  it('is true only when the days shown run over a year end', () => {
    expect(crossesYear([day('2025-11-27', 1), day('2026-11-26', 1)])).toBe(true);
    expect(crossesYear([day('2026-01-05', 1), day('2026-11-26', 1)])).toBe(false);
    expect(crossesYear([day('2026-11-26', 1)])).toBe(false);
    expect(crossesYear([])).toBe(false);
  });
});

describe('TREND_WEEK_OPTIONS', () => {
  it('reaches back the 52 weeks the trend API serves and the backfill fills, and opens at 8', () => {
    expect(TREND_WEEK_OPTIONS).toEqual([4, 8, 12, 26, 52]);
    expect(TREND_WEEK_OPTIONS).toContain(TREND_DEFAULT_WEEKS);
    expect(TREND_DEFAULT_WEEKS).toBe(8);
  });
});

describe('axisTicks', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const run = (n: number) => Array.from({ length: n }, (_, i) => Date.UTC(2026, 9, 1) + i * DAY);

  it('labels every day when there are only a few', () => {
    expect(axisTicks(run(3))).toEqual(run(3));
    expect(axisTicks(run(7))).toEqual(run(7));
  });

  it('labels about seven days when there are many, evenly spaced, always including the latest', () => {
    const ticks = axisTicks(run(60));

    expect(ticks.length).toBeGreaterThanOrEqual(5);
    expect(ticks.length).toBeLessThanOrEqual(8);
    expect(ticks[ticks.length - 1]).toBe(run(60)[59]);
    const gaps = ticks.slice(1).map((t, i) => t - ticks[i]);
    expect(new Set(gaps).size).toBe(1);
  });

  it('only ever labels a day that is in the data, so a label always has a figure or a reason behind it', () => {
    const times = run(40);

    for (const tick of axisTicks(times)) expect(times).toContain(tick);
  });

  it('labels the one day there is, and none for none', () => {
    expect(axisTicks(run(1))).toEqual(run(1));
    expect(axisTicks([])).toEqual([]);
  });
});

describe('findDay', () => {
  const HOUR = 60 * 60 * 1000;
  const days = [day('2026-11-06', 1), day('2026-11-09', 2), day('2026-11-10', 3)];

  it('finds the day a chart position stands for', () => {
    expect(findDay(days, Date.UTC(2026, 10, 10))).toBe(days[2]);
  });

  it('snaps a position between days to the nearest one, as the crosshair does when hovering', () => {
    expect(findDay(days, Date.UTC(2026, 10, 9) + 5 * HOUR)).toBe(days[1]);
    expect(findDay(days, Date.UTC(2026, 10, 9) - 5 * HOUR)).toBe(days[1]);
    expect(findDay(days, Date.UTC(2026, 10, 7))).toBe(days[0]);       // over the weekend gap, closer to Friday
    expect(findDay(days, Date.UTC(2026, 10, 8, 20))).toBe(days[1]);   // closer to Monday
  });

  it('finds the first or last day for a position beyond either end', () => {
    expect(findDay(days, Date.UTC(2026, 9, 1))).toBe(days[0]);
    expect(findDay(days, Date.UTC(2026, 11, 31))).toBe(days[2]);
  });

  it('finds nothing when there is no position or no days', () => {
    expect(findDay(days, undefined)).toBeUndefined();
    expect(findDay([], Date.UTC(2026, 10, 10))).toBeUndefined();
  });
});

describe('readout', () => {
  it('says the date with its weekday, and the value with thousands separators', () => {
    expect(readout(day('2026-11-13', 9825, { ng: 5844 }), 'ng')).toEqual({ date: 'Fri 13 Nov 2026', value: '5,844', note: null });
    expect(readout(day('2026-11-13', 9825), 'openLines').value).toBe('9,825');
  });

  it('says zero is zero', () => {
    expect(readout(day('2026-11-13', 1, { noPo: 0 }), 'noPo').value).toBe('0');
  });

  it('says why there is no value when MOVEX could not be read that day, rather than showing a dash with no reason', () => {
    expect(readout(day('2026-11-13', 1, { ng: null }), 'ng')).toEqual({
      date: 'Fri 13 Nov 2026', value: null, note: 'MOVEX could not be read that day, so this figure was not recorded.',
    });
  });
});

describe('describeTrend', () => {
  it('summarises the chart in words for a screen reader: what, over which days, and the latest figure', () => {
    const days = [day('2026-11-09', 1, { ng: 40 }), day('2026-11-13', 1, { ng: 5844 })];

    expect(describeTrend(days, 'ng')).toBe('NG from 9 Nov to 13 Nov, 2 days with figures. Latest: 5,844 on 13 Nov.');
  });

  it('gives the years when the days run over a year end', () => {
    const days = [day('2025-11-27', 1, { ng: 10 }), day('2026-11-26', 1, { ng: 20 })];

    expect(describeTrend(days, 'ng'))
      .toBe('NG from 27 Nov 2025 to 26 Nov 2026, 2 days with figures. Latest: 20 on 26 Nov 2026.');
  });

  it('says so for one day, and for none', () => {
    expect(describeTrend([day('2026-11-13', 1, { ng: 5 })], 'ng')).toBe('NG on 13 Nov, 1 day with figures. Latest: 5.');
    expect(describeTrend([], 'ng')).toBe('NG: no figures recorded yet.');
  });

  it('reports the latest day that has a figure when the last day has none', () => {
    const days = [day('2026-11-12', 1, { ng: 7 }), day('2026-11-13', 1, { ng: null })];

    expect(describeTrend(days, 'ng')).toContain('Latest: 7 on 12 Nov.');
  });

  it('says where the MSP range changed, so a screen reader does not take the step for the backlog growing', () => {
    const days = [day('2026-11-05', 6441, {}, 6), day('2026-11-06', 9464, {}, 12)];

    expect(describeTrend(days, 'openLines')).toContain('MSP range widened from 6 to 12 months ahead on 6 Nov');
  });
});

// MSP's end date (ToDateMonths in its mailer config) decides how many months of MO starts a file holds: 6 until early
// Nov 2026, 12 since. The same backlog reads about 6,400 lines under 6 months and 9,500 under 12, so the trend marks the
// day the range changed instead of letting that step read as the backlog growing.
describe('rangeChanges', () => {
  it('finds the first day of a new range', () => {
    const days = [
      day('2026-11-04', 6441, {}, 6), day('2026-11-05', 6441, {}, 6), day('2026-11-06', 9464, {}, 12), day('2026-11-09', 9280, {}, 12),
    ];

    expect(rangeChanges(days)).toEqual([{ date: '2026-11-06', time: Date.UTC(2026, 10, 6), from: 6, to: 12 }]);
  });

  it('finds every change, in either direction', () => {
    const days = [day('2026-11-02', 1, {}, 6), day('2026-11-03', 1, {}, 12), day('2026-11-04', 1, {}, 6)];

    expect(rangeChanges(days).map(c => [c.date, c.from, c.to])).toEqual([['2026-11-03', 6, 12], ['2026-11-04', 12, 6]]);
  });

  it('finds none when the range never changes, or there is a single day', () => {
    expect(rangeChanges([day('2026-11-05', 1, {}, 6), day('2026-11-06', 1, {}, 6)])).toEqual([]);
    expect(rangeChanges([day('2026-11-06', 1, {}, 12)])).toEqual([]);
    expect(rangeChanges([])).toEqual([]);
  });

  it('skips a day whose range is unknown, and compares the days either side of it', () => {
    const days = [day('2026-11-05', 1, {}, 6), day('2026-11-06', 1, {}, null), day('2026-11-09', 1, {}, 12)];

    expect(rangeChanges(days).map(c => [c.date, c.from, c.to])).toEqual([['2026-11-09', 6, 12]]);
    expect(rangeChanges([day('2026-11-05', 1, {}, 6), day('2026-11-06', 1, {}, null), day('2026-11-09', 1, {}, 6)])).toEqual([]);
  });

  it('finds nothing when the server does not send the range (an older Reporting-Service), and does not fail', () => {
    expect(rangeChanges([day('2026-11-05', 1), day('2026-11-06', 1)])).toEqual([]);
  });
});

describe('changeAt', () => {
  const changes = rangeChanges([day('2026-11-05', 1, {}, 6), day('2026-11-06', 1, {}, 12)]);

  it('is the change that starts on that day, and nothing for any other day', () => {
    expect(changeAt(changes, '2026-11-06')?.to).toBe(12);
    expect(changeAt(changes, '2026-11-05')).toBeUndefined();
    expect(changeAt([], '2026-11-06')).toBeUndefined();
  });
});

describe('labelSide', () => {
  // A change on the given day of a window from 26 Oct to 13 Nov 2026 (the months are 1-based here).
  const change = (month: number, day: number) =>
    ({ date: `2026-${month}-${day}`, time: Date.UTC(2026, month - 1, day), from: 6, to: 12 });
  const FIRST = Date.UTC(2026, 9, 26);
  const LAST = Date.UTC(2026, 10, 13);

  it('puts the label after the line when the change is early in the window, where the room is', () => {
    expect(labelSide(change(10, 28), FIRST, LAST)).toBe('after');
  });

  it('puts it before the line when the change is late, so it is not cut off at the edge', () => {
    expect(labelSide(change(11, 10), FIRST, LAST)).toBe('before');
  });

  it('puts it before the line from the middle on: a label is wide, and the room runs out first on the right', () => {
    expect(labelSide(change(11, 4), FIRST, LAST)).toBe('before');
  });

  it('copes with a window of one day', () => {
    expect(labelSide(change(11, 4), Date.UTC(2026, 10, 4), Date.UTC(2026, 10, 4))).toBe('after');
  });
});

describe('describeChange and rangeNotice', () => {
  const widened = { date: '2026-11-06', time: Date.UTC(2026, 10, 6), from: 6, to: 12 };
  const narrowed = { date: '2026-12-01', time: Date.UTC(2026, 11, 1), from: 12, to: 6 };

  it('names the day and both ranges', () => {
    expect(describeChange(widened)).toBe('MSP range widened from 6 to 12 months ahead on 6 Nov');
    expect(describeChange(narrowed)).toBe('MSP range narrowed from 12 to 6 months ahead on 1 Dec');
  });

  it('explains that the step is a change of scope, and which side covers fewer MOs', () => {
    expect(rangeNotice([widened])).toBe(
      'MSP range widened from 6 to 12 months ahead on 6 Nov. The days before it cover fewer MOs, so the step is a change of scope, '
      + 'not the backlog growing.');
    expect(rangeNotice([narrowed])).toBe(
      'MSP range narrowed from 12 to 6 months ahead on 1 Dec. The days before it cover more MOs, so the step is a change of scope, '
      + 'not the backlog shrinking.');
  });

  it('gives one sentence per change, and nothing when there is none', () => {
    expect(rangeNotice([widened, narrowed])).toContain('widened from 6 to 12 months ahead on 6 Nov');
    expect(rangeNotice([widened, narrowed])).toContain('narrowed from 12 to 6 months ahead on 1 Dec');
    expect(rangeNotice([])).toBeNull();
  });
});
