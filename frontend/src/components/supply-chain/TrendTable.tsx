// src/components/supply-chain/TrendTable.tsx
// Uses skill: architecture/ui-ux-best-practices
import { cn } from '@/lib/utils';
import type { TrendDay } from '@/services/supplyChainService';
import { DASH } from './rowFormat';
import { changeAt, labelOf, rangeChanges, readout, type TrendMetric } from './trendData';

/**
 * The trend as a table: every day with its figure, newest first. It is the chart's twin for anyone who cannot or does
 * not want to read a plot, and it carries every value the chart shows. A day MOVEX could not be read says so.
 */
export default function TrendTable({
  days, metric, dimmed = false,
}: {
  days: readonly TrendDay[];
  metric: TrendMetric;
  dimmed?: boolean;
}) {
  const label = labelOf(metric);
  const changes = rangeChanges(days);

  return (
    <div className={cn('max-h-[18rem] overflow-auto rounded-md border border-outline transition-opacity', dimmed && 'opacity-60')}>
      <table className="w-full text-sm">
        <caption className="sr-only">{label} for each day with figures, newest first</caption>
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-outline">
            <th scope="col" className="px-md py-sm text-left font-semibold text-text-weak">Day</th>
            <th scope="col" className="px-md py-sm text-right font-semibold text-text-weak">{label}</th>
            <th scope="col" className="px-md py-sm text-right font-semibold text-text-weak">MSP range</th>
          </tr>
        </thead>
        <tbody>
          {[...days].reverse().map(day => {
            const { date, value, note } = readout(day, metric);
            const change = changeAt(changes, day.date);
            return (
              <tr key={day.date} className="border-b border-outline last:border-b-0">
                <th scope="row" className="px-md py-xs text-left font-normal">{date}</th>
                <td className="px-md py-xs text-right tabular-nums">
                  {value ?? <span className="text-text-weak" title={note ?? undefined}>{DASH}</span>}
                  {note && <span className="sr-only">{note}</span>}
                </td>
                <td className="px-md py-xs text-right tabular-nums text-text-weak">
                  {typeof day.rangeMonths === 'number' ? `${day.rangeMonths} months` : DASH}
                  {change && <span className="font-medium text-text"> (was {change.from}: not comparable with earlier days)</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
