// src/components/supply-chain/exportRows.ts
// Uses skill: architecture/ui-ux-best-practices
import type { WorkbenchRow } from '@/services/supplyChainService';
import { DASH, etaText, okNgDisplay, poStatusText, shortUser, utcText } from './rowFormat';

export type ExportRow = Record<string, string | number>;

/** A cell the screen would fill with a dash is left empty in the file, so filters and pivots treat it as blank. */
const blank = (text: string) => (text === DASH ? '' : text);

/**
 * The lines as spreadsheet rows, with the columns in the order the screen shows them and the same words for the
 * live fields (ETA, OK / NG), so what is downloaded matches what was seen. Quantities stay numbers so Excel can add
 * them up; everything else is text. An empty value is an empty cell.
 */
export function toExportRows(rows: readonly WorkbenchRow[]): ExportRow[] {
  return rows.map(r => ({
    'Buyer': r.buyer ?? '',
    'MO': r.moOrder,
    'MO start': r.moStartDate ?? '',
    'Item': r.item,
    'Description': r.description ?? '',
    'Supplier': r.supplier ?? '',
    'Customer': r.customer ?? '',
    'Type': r.type ?? '',
    'Last MSP Status': r.buyStatus ?? '',
    'Gone from MSP': r.closedDate ?? '',
    'PO cancelled in MOVEX': r.poCancelled ? 'Yes' : '',
    'PO raised since MSP file': r.poRaisedSinceFile?.poLine ?? '',
    'PO line': r.poLine ?? '',
    'PO only': r.kind === 'PoOnly' ? 'Yes' : '',
    'PO status': blank(poStatusText(r.live)),
    'Req qty': r.reqQty ?? '',
    'Requested': r.live.requestedDate ?? '',
    'ETA (confirmed)': blank(etaText(r.live)),
    'OK / NG': okNgDisplay(r.okNg).label,
    'PO action': r.poAction?.actionName ?? '',
    'New required (MRP)': r.poAction?.newRequiredDate ?? '',
    'Category': r.entry.category ?? '',
    'Details / Issue': r.entry.details ?? '',
    'Planners Notes': r.entry.plannersNotes ?? '',
    'Updated by': shortUser(r.entry.updatedBy),
    'Updated (UTC)': r.entry.updatedUtc ? utcText(r.entry.updatedUtc) : '',
  }));
}

/** supply-chain-workbench-2026-11-12.xlsx, for the person's own date. */
export function exportFileName(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `supply-chain-workbench-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.xlsx`;
}
