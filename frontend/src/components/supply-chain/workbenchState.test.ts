import { describe, expect, it } from 'vitest';
import {
  ROW_TYPES,
  STALE_AFTER_MS,
  defaultRowType,
  isStale,
  initialMspGrid,
  initialMspSource,
  toListParams,
  toRowsParams,
  toggleCard,
} from './workbenchState';

describe('the row types', () => {
  it('are two tabs since the Open PO actions were folded into MSP lines, in the order the screen shows them', () => {
    expect(ROW_TYPES.map(t => t.id)).toEqual(['ppw', 'msp']);
  });

  it('start buyers on PPW planned buys, where their day begins, and everyone else on MSP lines', () => {
    expect(defaultRowType('buyer')).toBe('ppw');
    expect(defaultRowType('planner')).toBe('msp');
    expect(defaultRowType('manager')).toBe('msp');
  });

  it('open MSP lines when the Dashboard asked for a card or a buyer, whatever the role', () => {
    expect(defaultRowType('buyer', { card: 'ng' })).toBe('msp');
    expect(defaultRowType('buyer', { buyer: 'BUYER1' })).toBe('msp');
    expect(defaultRowType('buyer', {})).toBe('ppw');
  });
});

describe('MSP lines: what the server is asked for', () => {
  it('starts with Melbourne\'s open lines and the open PO lines on no MSP line, no card', () => {
    expect(initialMspSource()).toEqual({ division: 'D', card: null, includeGone: false, includePoOnly: true });
  });

  it('opens on the card a Dashboard click asked for', () => {
    expect(initialMspSource('D', { card: 'ng', buyer: 'BUYER1' }).card).toBe('ng');
  });

  it('a card turns on, switches, and turns off when clicked twice', () => {
    const on = toggleCard(initialMspSource(), 'noPo');
    expect(on.card).toBe('noPo');
    expect(toggleCard(on, 'ng').card).toBe('ng');
    expect(toggleCard(on, 'noPo').card).toBeNull();
  });

  it('always asks for the whole list, plus the card, gone lines and PO-only lines only when set', () => {
    expect(toRowsParams({ ...initialMspSource(), includePoOnly: false })).toEqual({ division: 'D', all: 'true' });
    expect(toRowsParams(initialMspSource())).toEqual({ division: 'D', all: 'true', includePoOnly: 'true' });
    expect(toRowsParams({ division: 'L', card: 'gone', includeGone: true, includePoOnly: false }, true))
      .toEqual({ division: 'L', all: 'true', card: 'gone', includeGone: 'true', refresh: 'true' });
  });

  it('does not ask for PO-only lines with a card: cards are about MSP lines', () => {
    expect(toRowsParams(toggleCard(initialMspSource(), 'noPo'))).toEqual({ division: 'D', all: 'true', card: 'noPo' });
  });
});

describe('initialMspGrid', () => {
  it('has no filters, and keeps the server\'s order (oldest MO start first)', () => {
    expect(initialMspGrid()).toMatchObject({ filters: {}, search: '', sort: null, page: 1 });
  });

  it('filters the Buyer column to the buyer a Dashboard click asked for; an empty buyer filters nothing', () => {
    expect(initialMspGrid({ buyer: 'BUYER1' }).filters).toEqual({ buyer: { type: 'values', values: ['BUYER1'] } });
    expect(initialMspGrid({ buyer: '' }).filters).toEqual({});
  });
});

describe('isStale', () => {
  const at = new Date(2026, 10, 25, 9, 0, 0);
  const later = (minutes: number) => new Date(at.getTime() + minutes * 60_000);

  it('a list shown again more than 5 minutes after it loaded is read again; a fresher one is not', () => {
    expect(STALE_AFTER_MS).toBe(5 * 60_000);
    expect(isStale(at, later(4.9))).toBe(false);
    expect(isStale(at, later(5))).toBe(true);
  });

  it('a list that never loaded is not "stale": its own load is already on the way', () => {
    expect(isStale(null, later(60))).toBe(false);
  });
});

describe('toListParams (PPW planned buys)', () => {
  it('asks for the division\'s whole list, and a fresh MOVEX read only when told to', () => {
    expect(toListParams('D')).toEqual({ division: 'D', all: 'true' });
    expect(toListParams('L', true)).toEqual({ division: 'L', all: 'true', refresh: 'true' });
  });
});
