import { describe, expect, it } from 'vitest';
import { pageSelection, selectedRows, toggleLine, togglePage } from './selection';
import type { WorkbenchRow } from '@/services/supplyChainService';

const row = (lineKey: string) => ({ lineKey } as WorkbenchRow);
const rows = [row('a'), row('b'), row('c')];

describe('toggleLine', () => {
  it('adds a line, and removes it again', () => {
    const on = toggleLine(new Set<string>(), 'a');
    expect([...on]).toEqual(['a']);
    expect([...toggleLine(on, 'a')]).toEqual([]);
  });

  it('does not change the selection it was given', () => {
    const before = new Set(['a']);

    toggleLine(before, 'b');

    expect([...before]).toEqual(['a']);
  });
});

describe('pageSelection', () => {
  it('says none, some or all of the lines on the page are selected', () => {
    expect(pageSelection(rows, new Set())).toBe('none');
    expect(pageSelection(rows, new Set(['b']))).toBe('some');
    expect(pageSelection(rows, new Set(['a', 'b', 'c']))).toBe('all');
  });

  it('counts only lines that are on this page', () => {
    expect(pageSelection(rows, new Set(['zzz']))).toBe('none');
  });

  it('is none for an empty page', () => {
    expect(pageSelection([], new Set(['a']))).toBe('none');
  });
});

describe('togglePage ("select all" in the header)', () => {
  it('selects every line on the page when none or only some are selected', () => {
    expect([...togglePage(rows, new Set())].sort()).toEqual(['a', 'b', 'c']);
    expect([...togglePage(rows, new Set(['b']))].sort()).toEqual(['a', 'b', 'c']);
  });

  it('clears the page when all of it is selected', () => {
    expect([...togglePage(rows, new Set(['a', 'b', 'c']))]).toEqual([]);
  });
});

describe('selectedRows', () => {
  it('gives the selected lines in page order, ignoring selected lines that are no longer on the page', () => {
    expect(selectedRows(rows, new Set(['c', 'a', 'gone'])).map(r => r.lineKey)).toEqual(['a', 'c']);
  });
});
