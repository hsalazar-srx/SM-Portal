import { describe, expect, it } from 'vitest';
import { BACKLOG_COLUMNS, backlogTotals, sortBacklog } from './backlog';
import type { BuyerBacklog } from '@/services/supplyChainService';

const row = (buyer: string, over: Partial<BuyerBacklog> = {}): BuyerBacklog => ({
  buyer, openLines: 0, noPo: 0, overdueToOrder: 0, ng: 0, awaitingConfirmation: 0, notUpdated: 0, ...over,
});

describe('BACKLOG_COLUMNS', () => {
  it('has a column for the buyer, the open lines and each card, the cards opening the Workbench on that card', () => {
    expect(BACKLOG_COLUMNS.map(c => c.key)).toEqual(['buyer', 'openLines', 'noPo', 'overdueToOrder', 'ng', 'awaitingConfirmation', 'notUpdated']);
    expect(BACKLOG_COLUMNS.map(c => c.card)).toEqual([null, null, 'noPo', 'overdueToOrder', 'ng', 'awaitingConfirmation', 'notUpdated']);
  });

  it('names the columns as the cards are named', () => {
    expect(BACKLOG_COLUMNS.map(c => c.label)).toEqual(['Buyer', 'Open lines', 'No PO', 'Overdue to order', 'NG', 'Awaiting confirmation', 'Not updated']);
  });
});

describe('sortBacklog', () => {
  const rows = [row('B', { openLines: 10, ng: 5 }), row('A', { openLines: 30, ng: 1 }), row('C', { openLines: 20, ng: 9 })];

  it('puts the biggest first when descending, the smallest first when ascending', () => {
    expect(sortBacklog(rows, 'openLines', true).map(r => r.buyer)).toEqual(['A', 'C', 'B']);
    expect(sortBacklog(rows, 'openLines', false).map(r => r.buyer)).toEqual(['B', 'C', 'A']);
  });

  it('sorts by a card', () => {
    expect(sortBacklog(rows, 'ng', true).map(r => r.buyer)).toEqual(['C', 'B', 'A']);
  });

  it('sorts by buyer name', () => {
    expect(sortBacklog(rows, 'buyer', false).map(r => r.buyer)).toEqual(['A', 'B', 'C']);
    expect(sortBacklog(rows, 'buyer', true).map(r => r.buyer)).toEqual(['C', 'B', 'A']);
  });

  it('keeps a row whose figure is unknown (MOVEX unavailable) at the end whichever way it sorts, never as a smallest or biggest', () => {
    const unknown = [row('A', { ng: 3 }), row('B', { ng: null }), row('C', { ng: 8 })];

    expect(sortBacklog(unknown, 'ng', true).map(r => r.buyer)).toEqual(['C', 'A', 'B']);
    expect(sortBacklog(unknown, 'ng', false).map(r => r.buyer)).toEqual(['A', 'C', 'B']);
  });

  it('orders equal figures by buyer name, so the order is the same every time', () => {
    const ties = [row('C', { openLines: 5 }), row('A', { openLines: 5 }), row('B', { openLines: 5 })];

    expect(sortBacklog(ties, 'openLines', true).map(r => r.buyer)).toEqual(['A', 'B', 'C']);
    expect(sortBacklog(ties, 'openLines', false).map(r => r.buyer)).toEqual(['A', 'B', 'C']);
  });

  it('does not change the rows it was given', () => {
    const before = rows.map(r => r.buyer);

    sortBacklog(rows, 'openLines', true);

    expect(rows.map(r => r.buyer)).toEqual(before);
  });
});

describe('backlogTotals', () => {
  it('adds up every column', () => {
    const totals = backlogTotals([row('A', { openLines: 10, noPo: 1, ng: 4 }), row('B', { openLines: 5, noPo: 2, ng: 3 })]);

    expect(totals).toMatchObject({ openLines: 15, noPo: 3, ng: 7, overdueToOrder: 0 });
  });

  it('is unknown (null) for a column where any buyer\'s figure is unknown, never a total that quietly leaves a buyer out', () => {
    const totals = backlogTotals([row('A', { ng: 4 }), row('B', { ng: null })]);

    expect(totals.ng).toBeNull();
    expect(totals.noPo).toBe(0);
  });

  it('is all zeros for no buyers', () => {
    expect(backlogTotals([])).toEqual({ openLines: 0, noPo: 0, overdueToOrder: 0, ng: 0, awaitingConfirmation: 0, notUpdated: 0 });
  });
});
