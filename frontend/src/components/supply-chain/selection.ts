// src/components/supply-chain/selection.ts
// Uses skill: architecture/ui-ux-best-practices
import type { WorkbenchRow } from '@/services/supplyChainService';

/** The lines ticked for a bulk edit, by line key. Covers one page: it is cleared when the list changes. */
export type Selection = ReadonlySet<string>;

export type PageSelection = 'none' | 'some' | 'all';

export function toggleLine(selection: Selection, lineKey: string): Selection {
  const next = new Set(selection);
  if (!next.delete(lineKey)) next.add(lineKey);
  return next;
}

/** How much of this page is ticked. Lines ticked on a page that is no longer showing do not count. */
export function pageSelection(rows: readonly WorkbenchRow[], selection: Selection): PageSelection {
  const ticked = rows.filter(r => selection.has(r.lineKey)).length;
  if (ticked === 0) return 'none';
  return ticked === rows.length ? 'all' : 'some';
}

/** The header box: tick the whole page, or untick it if all of it is ticked. */
export function togglePage(rows: readonly WorkbenchRow[], selection: Selection): Selection {
  return pageSelection(rows, selection) === 'all' ? new Set() : new Set(rows.map(r => r.lineKey));
}

/** The ticked lines that are on the page, in page order. */
export function selectedRows(rows: readonly WorkbenchRow[], selection: Selection): WorkbenchRow[] {
  return rows.filter(r => selection.has(r.lineKey));
}
