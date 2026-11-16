// src/components/supply-chain/backlog.ts
// Uses skill: architecture/ui-ux-best-practices
import type { BuyerBacklog, CardKey, TrendCardKey } from '@/services/supplyChainService';
import { CARDS } from './cards';

export type BacklogColumnKey = 'buyer' | 'openLines' | TrendCardKey;

/** The figure columns, which are the ones with a number in them. */
type FigureKey = Exclude<BacklogColumnKey, 'buyer'>;

/**
 * The columns, in order: the buyer, the open lines, then one per card (all but "Gone from MSP"), named and ordered as
 * the cards are. `card` is the Workbench card a click on that column's figure opens (none for open lines).
 */
export const BACKLOG_COLUMNS: readonly { key: BacklogColumnKey; label: string; card: CardKey | null }[] = [
  { key: 'buyer', label: 'Buyer', card: null },
  { key: 'openLines', label: 'Open lines', card: null },
  ...CARDS.filter(c => c.key !== 'gone').map(c => ({ key: c.key as TrendCardKey, label: c.label, card: c.key })),
];

/**
 * The buyers ordered by a column. A figure that is unknown (null: MOVEX could not be read) goes last whichever way
 * the column sorts, since it is neither the smallest nor the biggest. Ties are ordered by buyer name, so the order is
 * the same every time. The rows given are not changed.
 */
export function sortBacklog(rows: readonly BuyerBacklog[], key: BacklogColumnKey, descending: boolean): BuyerBacklog[] {
  const byName = (a: BuyerBacklog, b: BuyerBacklog) => a.buyer.localeCompare(b.buyer);
  return [...rows].sort((a, b) => {
    if (key === 'buyer') return descending ? byName(b, a) : byName(a, b);

    const x = a[key];
    const y = b[key];
    if (x === null && y === null) return byName(a, b);
    if (x === null) return 1;
    if (y === null) return -1;
    return x === y ? byName(a, b) : (descending ? y - x : x - y);
  });
}

/**
 * Every column added up. A total is unknown (null) where any buyer's figure is, rather than a sum that quietly leaves
 * that buyer out.
 */
export function backlogTotals(rows: readonly BuyerBacklog[]): Record<FigureKey, number | null> {
  const totals = { openLines: 0, noPo: 0, overdueToOrder: 0, ng: 0, awaitingConfirmation: 0, notUpdated: 0 } as Record<FigureKey, number | null>;
  for (const key of Object.keys(totals) as FigureKey[]) {
    totals[key] = rows.some(r => r[key] === null) ? null : rows.reduce((sum, r) => sum + (r[key] as number), 0);
  }
  return totals;
}
