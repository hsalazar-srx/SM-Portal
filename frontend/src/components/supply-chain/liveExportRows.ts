// src/components/supply-chain/liveExportRows.ts
// Uses skill: architecture/ui-ux-best-practices
import type { LineEntry, PlannedBuyRow, PoActionRow, WorkbenchRow } from '@/services/supplyChainService';
import type { ExportRow } from './exportRows';
import { shortUser, utcText } from './rowFormat';

const text = (value: string | null | undefined) => value ?? '';
const amount = (value: number | null | undefined) => value ?? '';

/** The person's entry, the same last columns in every Workbench download. */
function entryColumns(entry: LineEntry): ExportRow {
  return {
    'Category': text(entry.category),
    'Details / Issue': text(entry.details),
    'Planners Notes': text(entry.plannersNotes),
    'Updated by': shortUser(entry.updatedBy),
    'Updated (UTC)': entry.updatedUtc ? utcText(entry.updatedUtc) : '',
  };
}

/**
 * Planned buys as a sheet: first the columns of Stargile's PPW export in its order (MSP/context/DBSRV-discovery/
 * 07-ppw-all-buyers.sql), so a buyer's existing filters and formulas still find them, then what the Workbench adds.
 * Quantities and prices stay numbers; an empty value is an empty cell.
 */
export function toPlannedBuySheet(rows: readonly PlannedBuyRow[]): ExportRow[] {
  return rows.map(r => ({
    'Facility': r.facility,
    'Warehouse': r.warehouse,
    'Item no': r.item,
    'Plan order': r.planOrder,
    'PlO sub no': r.planSub,
    'Sub no': r.planSub2,
    'Action msg': text(r.actionMessage),
    'Shortage qty': amount(r.shortageQty),
    'Plan date': text(r.planDate),
    'Plan qty': amount(r.planQty),
    'Status': text(r.status),
    'Warn msg': text(r.warningMessage),
    'Supplier': text(r.supplier),
    'Our ref no': text(r.ourReference),
    'Price Currency': text(r.currency),
    'PO item name': text(r.itemName),
    'Purchase price': amount(r.purchasePrice),
    'GR mtd': text(r.goodsReceivingMethod),
    'Supplier name': text(r.supplierName),
    'Alt pl dt': text(r.alternatePlanDate),
    'Cost price': amount(r.costPrice),
    'Ext instr': text(r.externalInstruction),
    'Manufacturer Part Number': text(r.mpn),
    'Text': text(r.text),
    'Division': r.division,
    'Buyer Code': text(r.buyer),
    'Release date': text(r.releaseDate),
    'Customers': r.customers.join('; '),
    'Long-window customer': text(r.longWindowCustomer),
    'Due within window': r.withinWindow ? 'Yes' : 'No',
    ...entryColumns(r.entry),
  }));
}

/**
 * Open PO lines as a sheet: first the weekly supplier action report's columns in its order (ActionOrders_*.txt), with
 * the action in the report's words and the real line number (the report itself prints "*" for lines 100 and above),
 * then what the Workbench adds (the supplier's name, which buyers' OPO sheets carry). The report's "Supplier Comments"
 * column is not here: replies are not captured yet.
 *
 * POs not yet sent (status 15) are on screen but left out here, so the sheet keeps the report's lines (status 20 to
 * 74): the supplier has nothing to act on until the PO is sent (2026-12-03).
 */
export function toPoActionSheet(rows: readonly PoActionRow[]): ExportRow[] {
  return rows.filter(r => r.action !== 'NOT_SENT').map(r => ({
    'PO': r.poLine,
    'Warehouse': r.warehouse,
    'Item number': r.item,
    'Item Description': text(r.itemDescription),
    'Order Qty': amount(r.orderQty),
    'Received Qty': amount(r.receivedQty),
    'Status': text(r.status),
    'Order Sent': text(r.orderSent),
    'Requested ETA Delivery': text(r.requestedDate),
    'Confirmed ETA Delivery': text(r.confirmedDate),
    'New Required ETA': text(r.newRequiredDate),
    'Dev. Confirm ETA Date': text(r.devConfirmDate),
    'Buyer': text(r.buyer),
    'Action': r.actionName,
    'Supplier': text(r.supplier),
    'Supplier Name': text(r.supplierName ?? null),
    'Action message (AM)': text(r.reportAm),
    'MRP action message': text(r.mrpActionMessage),
    'Other MRP entries': r.otherMrpEntries,
    ...entryColumns(r.entry),
  }));
}

/**
 * The supplier report's rows from the MSP lines tab, since the Open PO actions tab was folded into it (2026-12-04): the
 * rows with a PO action, in the order shown, one per PO line (MSP can put one PO line on several MOs; the first row
 * shown gives the note). Fields an older server does not send fall back to the row's own, or are left empty.
 */
export function poActionRowsOf(rows: readonly WorkbenchRow[]): PoActionRow[] {
  const seen = new Set<string>();
  const result: PoActionRow[] = [];
  for (const r of rows) {
    const a = r.poAction;
    if (!a || !r.poLine || seen.has(r.poLine)) continue;
    seen.add(r.poLine);
    result.push({
      lineKey: r.lineKey, poLine: r.poLine, warehouse: a.warehouse ?? '', facility: '', item: r.item,
      itemDescription: r.description, orderQty: a.orderQty ?? null, receivedQty: a.receivedQty ?? null,
      status: a.status ?? null, orderSent: a.orderSent ?? null, requestedDate: a.requestedDate ?? null,
      confirmedDate: a.confirmedDate ?? null, newRequiredDate: a.newRequiredDate, devConfirmDate: a.devConfirmDate ?? null,
      buyer: a.buyer ?? r.buyer, supplier: a.supplier ?? r.supplier, supplierName: a.supplierName ?? null,
      workingDays: a.workingDays ?? null, action: a.action, actionName: a.actionName, reportAm: a.reportAm,
      mrpActionMessage: a.mrpActionMessage ?? null, otherMrpEntries: a.otherMrpEntries, entry: r.entry,
    });
  }
  return result;
}

const stamp = (now: Date) => {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};

export const plannedBuysFileName = (now: Date) => `supply-chain-ppw-planned-buys-${stamp(now)}.xlsx`;
export const poActionsFileName = (now: Date) => `supply-chain-open-po-actions-${stamp(now)}.xlsx`;
