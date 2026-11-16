// src/components/supply-chain/BacklogTable.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useState } from 'react';
import type { BuyerBacklog } from '@/services/supplyChainService';
import { BACKLOG_COLUMNS, backlogTotals, sortBacklog, type BacklogColumnKey } from './backlog';
import { DASH, formatNumber } from './rowFormat';
import SortHeader from './SortHeader';
import { directionOf } from './sortDirection';
import type { WorkbenchPreset } from './workbenchState';

// `text-link` is the theme's link colour: dark blue on the light page, light blue on the dark one.
const FIGURE_BUTTON =
  'w-full rounded-sm px-sm py-xs text-right tabular-nums text-link underline-offset-2 hover:underline '
  + 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500';

/**
 * What is outstanding per buyer, one row each. Every figure that is more than zero is a button that opens the
 * Workbench on exactly those lines (the buyer and, for a card column, that card), so the numbers can be checked against
 * the lines behind them. A zero has nothing behind it, so it is plain text; an unknown figure (MOVEX could not be read)
 * is a dash. Click a heading to sort; the biggest backlog is first by default.
 */
export default function BacklogTable({
  rows, onOpen,
}: {
  rows: readonly BuyerBacklog[];
  onOpen: (preset: WorkbenchPreset) => void;
}) {
  const [sort, setSort] = useState<{ key: BacklogColumnKey; descending: boolean }>({ key: 'openLines', descending: true });
  const sorted = sortBacklog(rows, sort.key, sort.descending);
  const totals = backlogTotals(rows);

  const sortBy = (key: BacklogColumnKey) =>
    setSort(s => (s.key === key ? { key, descending: !s.descending } : { key, descending: key !== 'buyer' }));

  return (
    <div className="max-h-[28rem] overflow-auto rounded-md border border-outline">
      <table className="w-full text-sm">
        <caption className="sr-only">Backlog by buyer. A figure opens those lines in the Workbench.</caption>
        <thead className="sticky top-0 z-10 bg-surface">
          <tr className="border-b border-outline">
            {BACKLOG_COLUMNS.map(col => (
              <SortHeader
                key={col.key}
                label={col.label}
                align={col.key === 'buyer' ? 'left' : 'right'}
                direction={directionOf(sort.key === col.key, sort.descending)}
                onSort={() => sortBy(col.key)}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map(row => (
            <tr key={row.buyer} className="border-b border-outline">
              {BACKLOG_COLUMNS.map(col => {
                if (col.key === 'buyer') {
                  return (
                    <th key={col.key} scope="row" className="px-md py-xs text-left font-normal">
                      <button
                        type="button"
                        onClick={() => onOpen({ buyer: row.buyer })}
                        className="rounded-sm font-mono text-link underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                        title="Open this buyer's lines in the Workbench"
                      >
                        {row.buyer}
                      </button>
                    </th>
                  );
                }
                const value = row[col.key];
                return (
                  <td key={col.key} className="px-md py-xs text-right">
                    {value === null ? (
                      <span className="text-text-weak" title="Unknown: MOVEX could not be read.">{DASH}</span>
                    ) : value === 0 ? (
                      <span className="px-sm tabular-nums text-text-weak">{formatNumber(0)}</span>
                    ) : (
                      <button
                        type="button"
                        className={FIGURE_BUTTON}
                        onClick={() => onOpen(col.card ? { buyer: row.buyer, card: col.card } : { buyer: row.buyer })}
                        aria-label={`${formatNumber(value)} ${col.label} for ${row.buyer}: open in the Workbench`}
                      >
                        {formatNumber(value)}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 bg-surface">
          <tr className="border-t border-outline font-semibold">
            <th scope="row" className="px-md py-sm text-left">{rows.length === 1 ? 'Total' : `All ${rows.length} buyers`}</th>
            {BACKLOG_COLUMNS.slice(1).map(col => {
              const total = totals[col.key as Exclude<BacklogColumnKey, 'buyer'>];
              return (
                <td key={col.key} className="px-md py-sm text-right tabular-nums" title={total === null ? 'Unknown: MOVEX could not be read for some buyers.' : undefined}>
                  {total === null ? DASH : formatNumber(total)}
                </td>
              );
            })}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
