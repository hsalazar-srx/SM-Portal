import { describe, expect, it } from 'vitest';
import { exportFileName, toExportRows } from './exportRows';
import type { LiveFields, WorkbenchRow } from '@/services/supplyChainService';

const live = (over: Partial<LiveFields> = {}): LiveFields =>
  ({ state: 'Found', poStatus: '35', eta: '2026-11-27', requestedDate: '2026-11-03', ...over });

const row = (over: Partial<WorkbenchRow> = {}): WorkbenchRow => ({
  lineKey: '9100001|ITEM-0001|1', moOrder: '9100001', moStartDate: '2026-11-20', item: 'ITEM-0001', description: 'Part one',
  supplier: 'SUPPLIER 1', customer: 'CUSTOMER 1', buyer: 'BUYER1', type: 'SMT', status: '35', buyStatus: 'OK', reqQty: 1180,
  qtyShort: null, plannedDate: '2027-01-15', poLine: '5310001.1.0', closedDate: null,
  entry: { category: 'Expediting', details: 'DHL in transit', plannersNotes: 'Check MO split', updatedBy: String.raw`SRXGLOBAL\ypkhor10`, updatedUtc: '2026-11-10T01:00:00' },
  live: live(), okNg: 'OK', ...over,
});

describe('toExportRows', () => {
  it('gives one row per line with the columns in the order the screen shows them', () => {
    const [first] = toExportRows([row()]);

    expect(Object.keys(first)).toEqual([
      'Buyer', 'MO', 'MO start', 'Item', 'Description', 'Supplier', 'Customer', 'Type', 'Last MSP Status', 'Gone from MSP',
      'PO cancelled in MOVEX', 'PO raised since MSP file', 'PO line', 'PO only', 'PO status', 'Req qty', 'Requested',
      'ETA (confirmed)', 'OK / NG', 'PO action', 'New required (MRP)',
      'Category', 'Details / Issue', 'Planners Notes', 'Updated by', 'Updated (UTC)',
    ]);
  });

  it('marks an open PO line on no MSP line as PO only, and an MSP line (or one from an older server) not', () => {
    const [poOnly, msp, older] = toExportRows([
      row({ kind: 'PoOnly', lineKey: 'PO|5309000.1.0', moOrder: '', okNg: null }),
      row({ kind: 'Msp' }),
      row(),
    ]);

    expect(poOnly['PO only']).toBe('Yes');
    expect(poOnly.MO).toBe('');
    expect(msp['PO only']).toBe('');
    expect(older['PO only']).toBe('');
  });

  it('writes the corrections to the morning file: a cancelled PO, and the PO raised since', () => {
    const [cancelled, raised, plain] = toExportRows([
      row({ poCancelled: true }),
      row({ poRaisedSinceFile: { poLine: '5311696.1.0', status: '15', entered: '2026-12-03T10:30:00' } }),
      row(),
    ]);

    expect(cancelled['PO cancelled in MOVEX']).toBe('Yes');
    expect(raised['PO raised since MSP file']).toBe('5311696.1.0');
    expect(plain['PO cancelled in MOVEX']).toBe('');
    expect(plain['PO raised since MSP file']).toBe('');
  });

  it('writes the supplier report\'s action for an open PO line, and leaves it empty for the rest', () => {
    const withAction = row({
      poAction: { action: 'DEFER', actionName: 'Goods to be Deferred', newRequiredDate: '2027-02-22', reportAm: 'B1', otherMrpEntries: 0 },
    });

    const [deferred, none] = toExportRows([withAction, row({ poAction: null })]);

    expect(deferred['PO action']).toBe('Goods to be Deferred');
    expect(deferred['New required (MRP)']).toBe('2027-02-22');
    expect(none['PO action']).toBe('');
    expect(none['New required (MRP)']).toBe('');
  });

  it('keeps the quantity a number, so Excel can add it up', () => {
    expect(toExportRows([row({ reqQty: 1180 })])[0]['Req qty']).toBe(1180);
    expect(typeof toExportRows([row({ reqQty: 0.21 })])[0]['Req qty']).toBe('number');
  });

  it('leaves a cell empty for a missing value, not a dash or the word null', () => {
    const [r] = toExportRows([row({
      supplier: null, buyer: null, description: null, reqQty: null, moStartDate: null,
      entry: { category: null, details: null, plannersNotes: null, updatedBy: null, updatedUtc: null },
    })]);

    expect(r.Supplier).toBe('');
    expect(r.Buyer).toBe('');
    expect(r.Description).toBe('');
    expect(r['Req qty']).toBe('');
    expect(r['MO start']).toBe('');
    expect(r.Category).toBe('');
    expect(r['Updated by']).toBe('');
    expect(r['Updated (UTC)']).toBe('');
  });

  it('says what MOVEX said about the ETA, in the same words as the screen', () => {
    const eta = (l: LiveFields) => toExportRows([row({ live: l })])[0]['ETA (confirmed)'];

    expect(eta(live())).toBe('2026-11-27');
    expect(eta(live({ eta: null }))).toBe('No date yet');
    expect(eta(live({ state: 'NotInMovex', eta: null, poStatus: null }))).toBe('Not in MOVEX');
    expect(eta(live({ state: 'None', eta: null, poStatus: null }))).toBe('');
    expect(eta(live({ state: 'Unavailable', eta: null, poStatus: null }))).toBe('?');
  });

  it('exports OK or NG, and a question mark when it could not be known, never a guess', () => {
    expect(toExportRows([row({ okNg: 'OK' })])[0]['OK / NG']).toBe('OK');
    expect(toExportRows([row({ okNg: 'NG' })])[0]['OK / NG']).toBe('NG');
    expect(toExportRows([row({ okNg: null })])[0]['OK / NG']).toBe('?');
  });

  it('shows who last changed the line without the domain, and when, in UTC', () => {
    const [r] = toExportRows([row()]);

    expect(r['Updated by']).toBe('ypkhor10');
    expect(r['Updated (UTC)']).toBe('2026-11-10 01:00 UTC');
  });

  it('marks a line that has gone from MSP with the day it went', () => {
    expect(toExportRows([row({ closedDate: '2026-11-05' })])[0]['Gone from MSP']).toBe('2026-11-05');
    expect(toExportRows([row()])[0]['Gone from MSP']).toBe('');
  });

  it('keeps long free text whole, line breaks included', () => {
    const details = `${'x'.repeat(900)}\nsecond line`;

    expect(toExportRows([row({ entry: { ...row().entry, details } })])[0]['Details / Issue']).toBe(details);
  });

  it('gives no rows for no lines', () => {
    expect(toExportRows([])).toEqual([]);
  });
});

describe('exportFileName', () => {
  it('names the file for the day it was made, using the person\'s own date', () => {
    expect(exportFileName(new Date(2026, 10, 12, 23, 59))).toBe('supply-chain-workbench-2026-11-12.xlsx');
    expect(exportFileName(new Date(2026, 0, 5, 0, 1))).toBe('supply-chain-workbench-2026-01-05.xlsx');
  });
});
