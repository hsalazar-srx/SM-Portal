import { describe, expect, it } from 'vitest';
import type { PlannedBuyRow, PoActionRow } from '@/services/supplyChainService';
import { plannedBuysFileName, poActionsFileName, toPlannedBuySheet, toPoActionSheet } from './liveExportRows';

const noEntry = { category: null, details: null, plannersNotes: null, updatedBy: null, updatedUtc: null };

const plannedBuy = (over: Partial<PlannedBuyRow> = {}): PlannedBuyRow => ({
  lineKey: 'PPW|D01|ITEM-1', division: 'D', facility: 'D', warehouse: 'D01', item: 'ITEM-1', itemName: 'Part one',
  planOrder: 4911066, planSub: 0, planSub2: 0, actionMessage: 'A1', shortageQty: 12, planDate: '2026-12-10',
  releaseDate: '2026-11-26', planQty: 100, status: '10', warningMessage: null, supplier: 'SUP01', supplierName: 'Supplier One',
  ourReference: null, currency: 'AUD', purchasePrice: 1.25, goodsReceivingMethod: '010', alternatePlanDate: '2026-12-05',
  costPrice: 1.1, externalInstruction: null, mpn: 'MPN-1', text: null, buyer: 'BUYER1',
  customers: ['CUSTOMER A', 'CUSTOMER B'], longWindowCustomer: null, withinWindow: true, entry: noEntry, ...over,
});

const poAction = (over: Partial<PoActionRow> = {}): PoActionRow => ({
  lineKey: 'PO|5306540.1.0', poLine: '5306540.1.0', warehouse: 'L01', facility: 'L', item: 'ITEM-2',
  itemDescription: 'Filter', orderQty: 4000, receivedQty: 0, status: '35', orderSent: '2026-09-25',
  requestedDate: '2026-12-14', confirmedDate: '2026-12-28', newRequiredDate: '2027-02-22', devConfirmDate: '2027-02-22',
  buyer: 'BUYER2', supplier: 'SUP02', workingDays: 38, action: 'DEFER', actionName: 'Goods to be Deferred', reportAm: 'B1',
  mrpActionMessage: null, otherMrpEntries: 0, entry: noEntry, ...over,
});

describe('toPlannedBuySheet', () => {
  it('starts with the columns of Stargile\'s PPW export, in its order, then the Workbench\'s own', () => {
    const [first] = toPlannedBuySheet([plannedBuy()]);

    expect(Object.keys(first)).toEqual([
      'Facility', 'Warehouse', 'Item no', 'Plan order', 'PlO sub no', 'Sub no', 'Action msg', 'Shortage qty', 'Plan date',
      'Plan qty', 'Status', 'Warn msg', 'Supplier', 'Our ref no', 'Price Currency', 'PO item name', 'Purchase price',
      'GR mtd', 'Supplier name', 'Alt pl dt', 'Cost price', 'Ext instr', 'Manufacturer Part Number', 'Text', 'Division',
      'Buyer Code',
      'Release date', 'Customers', 'Long-window customer', 'Due within window',
      'Category', 'Details / Issue', 'Planners Notes', 'Updated by', 'Updated (UTC)',
    ]);
  });

  it('keeps numbers as numbers, lists customers in one cell, and leaves empty values empty', () => {
    const [r] = toPlannedBuySheet([plannedBuy({ shortageQty: null, mpn: null, withinWindow: false, longWindowCustomer: 'Long A' })]);

    expect(r['Plan qty']).toBe(100);
    expect(r['Purchase price']).toBe(1.25);
    expect(r['Shortage qty']).toBe('');
    expect(r['Manufacturer Part Number']).toBe('');
    expect(r.Customers).toBe('CUSTOMER A; CUSTOMER B');
    expect(r['Long-window customer']).toBe('Long A');
    expect(r['Due within window']).toBe('No');
  });
});

describe('toPoActionSheet', () => {
  it('starts with the weekly supplier action report\'s columns, in its order, then the Workbench\'s own', () => {
    const [first] = toPoActionSheet([poAction()]);

    expect(Object.keys(first)).toEqual([
      'PO', 'Warehouse', 'Item number', 'Item Description', 'Order Qty', 'Received Qty', 'Status', 'Order Sent',
      'Requested ETA Delivery', 'Confirmed ETA Delivery', 'New Required ETA', 'Dev. Confirm ETA Date', 'Buyer', 'Action',
      'Supplier', 'Supplier Name', 'Action message (AM)', 'MRP action message', 'Other MRP entries',
      'Category', 'Details / Issue', 'Planners Notes', 'Updated by', 'Updated (UTC)',
    ]);
  });

  it('names the supplier as the buyers\' OPO sheet does, empty from a server that does not send it', () => {
    expect(toPoActionSheet([poAction({ supplierName: 'SUPPLIER TWO' })])[0]['Supplier Name']).toBe('SUPPLIER TWO');
    expect(toPoActionSheet([poAction({ supplierName: undefined })])[0]['Supplier Name']).toBe('');
  });

  it('leaves out POs not yet sent, so the sheet stays the supplier report\'s lines (status 20 to 74)', () => {
    const sheet = toPoActionSheet([
      poAction({ poLine: '5311696.1.0', action: 'NOT_SENT', actionName: 'Not yet sent', status: '15' }),
      poAction({ poLine: '5306540.1.0' }),
    ]);

    expect(sheet.map(r => r.PO)).toEqual(['5306540.1.0']);
  });

  it('writes the action in the supplier report\'s words and the real line number', () => {
    const [r] = toPoActionSheet([poAction({ poLine: '5307238.280.1' })]);

    expect(r.PO).toBe('5307238.280.1');
    expect(r.Action).toBe('Goods to be Deferred');
    expect(r['Order Qty']).toBe(4000);
    expect(r['New Required ETA']).toBe('2027-02-22');
  });
});

describe('file names', () => {
  it('say which list and which day', () => {
    const day = new Date(2026, 10, 25);
    expect(plannedBuysFileName(day)).toBe('supply-chain-ppw-planned-buys-2026-11-25.xlsx');
    expect(poActionsFileName(day)).toBe('supply-chain-open-po-actions-2026-11-25.xlsx');
  });
});
