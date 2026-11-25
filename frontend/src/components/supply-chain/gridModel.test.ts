import { describe, expect, it } from 'vitest';
import {
  BLANK, GRID_PAGE_SIZES, activeFilterCount, choiceFromFilter, clearGridFilters, filterFromChoice, filterSummary,
  goToGridPage,
  gridRows, initialGrid, pageOf,
  poLineSortKey, setColumnFilter, setGridPageSize, setSearch, sortColumn, valueKey, valueOptions,
  type GridField, type GridState,
} from './gridModel';

interface Row {
  lineKey: string;
  buyer: string | null;
  item: string;
  qty: number | null;
  due: string | null;
  note: string | null;
}

const rows: Row[] = [
  { lineKey: 'a', buyer: 'ANNA', item: 'LFCAP001', qty: 10, due: '2026-12-01', note: null },
  { lineKey: 'b', buyer: 'BEN', item: 'LFRES002', qty: 2, due: null, note: 'quote asked' },
  { lineKey: 'c', buyer: 'ANNA', item: 'LFCAP003', qty: null, due: '2026-11-20', note: 'Quote received' },
  { lineKey: 'd', buyer: null, item: 'LFIC0004', qty: 25, due: '2027-01-15', note: '' },
];

const fields: readonly GridField<Row>[] = [
  { id: 'buyer', label: 'Buyer', kind: 'text', value: r => r.buyer },
  { id: 'item', label: 'Item', kind: 'text', value: r => r.item },
  { id: 'qty', label: 'Qty', kind: 'number', value: r => r.qty },
  { id: 'due', label: 'Due', kind: 'date', value: r => r.due },
  { id: 'note', label: 'Note', kind: 'text', value: r => r.note },
];

const search = (r: Row) => [r.item, r.note];

const keys = (state: GridState) => gridRows(rows, fields, state, search).map(r => r.lineKey);

describe('valueKey', () => {
  it('treats null, empty and blank text as one Blanks value, and numbers as their text', () => {
    expect(valueKey(null)).toBe(BLANK);
    expect(valueKey('')).toBe(BLANK);
    expect(valueKey('  ')).toBe(BLANK);
    expect(valueKey(25)).toBe('25');
    expect(valueKey('ANNA')).toBe('ANNA');
  });
});

describe('gridRows: no filters', () => {
  it('keeps the order the rows came in until a column is sorted', () => {
    expect(keys(initialGrid())).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('gridRows: the value list filter (Excel AutoFilter checkboxes)', () => {
  it('keeps only the ticked values', () => {
    expect(keys(setColumnFilter(initialGrid(), 'buyer', { type: 'values', values: ['ANNA'] }))).toEqual(['a', 'c']);
  });

  it('can keep the blanks', () => {
    expect(keys(setColumnFilter(initialGrid(), 'buyer', { type: 'values', values: [BLANK, 'BEN'] }))).toEqual(['b', 'd']);
  });

  it('matches numbers by their text', () => {
    expect(keys(setColumnFilter(initialGrid(), 'qty', { type: 'values', values: ['25'] }))).toEqual(['d']);
  });
});

describe('gridRows: condition filters', () => {
  it('"contains" ignores case', () => {
    expect(keys(setColumnFilter(initialGrid(), 'note', { type: 'contains', text: 'QUOTE' }))).toEqual(['b', 'c']);
  });

  it('"between" on numbers includes both ends and leaves out blanks', () => {
    expect(keys(setColumnFilter(initialGrid(), 'qty', { type: 'between', from: '2', to: '10' }))).toEqual(['a', 'b']);
    expect(keys(setColumnFilter(initialGrid(), 'qty', { type: 'between', from: '11', to: '' }))).toEqual(['d']);
  });

  it('"between" on dates compares the day', () => {
    expect(keys(setColumnFilter(initialGrid(), 'due', { type: 'between', from: '2026-11-20', to: '2026-12-31' })))
      .toEqual(['a', 'c']);
    expect(keys(setColumnFilter(initialGrid(), 'due', { type: 'between', from: '', to: '2026-11-30' }))).toEqual(['c']);
  });

  it('an empty condition filters nothing', () => {
    expect(setColumnFilter(initialGrid(), 'note', { type: 'contains', text: '  ' }).filters).toEqual({});
    expect(setColumnFilter(initialGrid(), 'qty', { type: 'between', from: '', to: '' }).filters).toEqual({});
  });
});

describe('gridRows: several filters and the search', () => {
  it('a row must pass every column filter', () => {
    let state = setColumnFilter(initialGrid(), 'buyer', { type: 'values', values: ['ANNA'] });
    state = setColumnFilter(state, 'note', { type: 'contains', text: 'quote' });

    expect(keys(state)).toEqual(['c']);
  });

  it('search looks in the view\'s own fields, and every word must be found', () => {
    expect(keys(setSearch(initialGrid(), 'lfcap'))).toEqual(['a', 'c']);
    expect(keys(setSearch(initialGrid(), 'lfcap received'))).toEqual(['c']);
    expect(keys(setSearch(initialGrid(), 'ANNA'))).toEqual([]);   // buyer is not a searched field here
  });
});

describe('gridRows: sorting', () => {
  it('sorts text A to Z and back, blanks last either way', () => {
    expect(keys(sortColumn(initialGrid(), 'buyer', false))).toEqual(['a', 'c', 'b', 'd']);
    expect(keys(sortColumn(initialGrid(), 'buyer', true))).toEqual(['b', 'a', 'c', 'd']);
  });

  it('sorts numbers by size and dates by day, blanks last', () => {
    expect(keys(sortColumn(initialGrid(), 'qty', false))).toEqual(['b', 'a', 'd', 'c']);
    expect(keys(sortColumn(initialGrid(), 'due', true))).toEqual(['d', 'a', 'c', 'b']);
  });

  it('a column\'s sortValue decides the order when it has one', () => {
    const poFields: GridField<{ lineKey: string; po: string }>[] = [
      { id: 'po', label: 'PO line', kind: 'text', value: r => r.po, sortValue: r => poLineSortKey(r.po) },
    ];
    const pos = [{ lineKey: '1', po: '5306540.10.0' }, { lineKey: '2', po: '5306540.2.0' }, { lineKey: '3', po: '530654.1.0' }];

    expect(gridRows(pos, poFields, sortColumn(initialGrid(), 'po', false), () => []).map(r => r.lineKey))
      .toEqual(['3', '2', '1']);
  });

  it('clicking the sorted column again flips the direction', () => {
    const once = sortColumn(initialGrid(), 'item');
    expect(once.sort).toEqual({ column: 'item', descending: false });
    expect(sortColumn(once, 'item').sort).toEqual({ column: 'item', descending: true });
    expect(sortColumn(once, 'qty').sort).toEqual({ column: 'qty', descending: false });
  });
});

describe('valueOptions', () => {
  it('lists each value once with how many rows hold it, in column order, Blanks last', () => {
    expect(valueOptions(rows, fields[0])).toEqual([
      { key: 'ANNA', label: 'ANNA', count: 2 },
      { key: 'BEN', label: 'BEN', count: 1 },
      { key: BLANK, label: '(Blanks)', count: 1 },
    ]);
    expect(valueOptions(rows, fields[2]).map(o => o.key)).toEqual(['2', '10', '25', BLANK]);
  });

  it('like Excel, only offers the values left by the other columns\' filters', () => {
    const state = setColumnFilter(initialGrid(), 'buyer', { type: 'values', values: ['BEN'] });
    const others = gridRows(rows, fields, state, search, { exceptColumn: 'note' });

    expect(valueOptions(others, fields[4]).map(o => o.key)).toEqual(['quote asked']);
  });

  it('ignores the column\'s own filter, so a value can be ticked back', () => {
    const state = setColumnFilter(initialGrid(), 'buyer', { type: 'values', values: ['BEN'] });

    expect(valueOptions(gridRows(rows, fields, state, search, { exceptColumn: 'buyer' }), fields[0])).toHaveLength(3);
  });
});

describe('gridRows: rows edited since the filters were set', () => {
  it('stay in view even if they no longer match, as a typed cell stays in Excel until the filter is reapplied', () => {
    const state = setColumnFilter(initialGrid(), 'note', { type: 'values', values: [BLANK] });
    const edited = rows.map(r => (r.lineKey === 'a' ? { ...r, note: 'now has a note' } : r));

    expect(gridRows(edited, fields, state, search).map(r => r.lineKey)).toEqual(['d']);
    expect(gridRows(edited, fields, state, search, { keep: r => r.lineKey === 'a' }).map(r => r.lineKey)).toEqual(['a', 'd']);
  });
});

describe('state changes', () => {
  it('filters, search and sorting go back to page 1', () => {
    const onPage3 = goToGridPage(initialGrid(), 3);
    expect(setColumnFilter(onPage3, 'buyer', { type: 'values', values: ['ANNA'] }).page).toBe(1);
    expect(setSearch(onPage3, 'x').page).toBe(1);
    expect(sortColumn(onPage3, 'item').page).toBe(1);
  });

  it('removing a filter leaves no filter on the column', () => {
    const filtered = setColumnFilter(initialGrid(), 'buyer', { type: 'values', values: ['ANNA'] });
    expect(setColumnFilter(filtered, 'buyer', null).filters).toEqual({});
  });

  it('counts the filtered columns and the search', () => {
    let state = setColumnFilter(initialGrid(), 'buyer', { type: 'values', values: ['ANNA'] });
    state = setSearch(state, 'cap');
    expect(activeFilterCount(state)).toBe(2);
  });

  it('clearing removes filters and search, and keeps the sort and page size', () => {
    let state = setColumnFilter(sortColumn(initialGrid(), 'qty'), 'buyer', { type: 'values', values: ['ANNA'] });
    state = setGridPageSize(setSearch(state, 'cap'), 250);

    const cleared = clearGridFilters(state);

    expect(cleared.filters).toEqual({});
    expect(cleared.search).toBe('');
    expect(cleared.sort).toEqual({ column: 'qty', descending: false });
    expect(cleared.pageSize).toBe(250);
  });

  it('page sizes are the offered ones only', () => {
    expect(GRID_PAGE_SIZES).toEqual([50, 100, 250, 500]);
    expect(setGridPageSize(initialGrid(), 77).pageSize).toBe(50);
  });
});

describe('pageOf', () => {
  it('gives the page\'s rows, and the last page when the page is past the end', () => {
    const many = Array.from({ length: 120 }, (_, i) => i);
    expect(pageOf(many, { ...initialGrid(), page: 3 })).toEqual({ rows: many.slice(100, 120), page: 3 });
    expect(pageOf(many, { ...initialGrid(), page: 9 })).toEqual({ rows: many.slice(100, 120), page: 3 });
    expect(pageOf([], initialGrid())).toEqual({ rows: [], page: 1 });
  });
});

describe('the column menu: choiceFromFilter and filterFromChoice', () => {
  const allKeys = ['ANNA', 'BEN', BLANK];

  it('opens with every value ticked and no condition when the column is not filtered', () => {
    const choice = choiceFromFilter(undefined, allKeys);
    expect([...choice.ticked]).toEqual(allKeys);
    expect(choice).toMatchObject({ contains: '', from: '', to: '' });
  });

  it('opens with the filter\'s values ticked, or its condition filled in', () => {
    expect([...choiceFromFilter({ type: 'values', values: ['BEN'] }, allKeys).ticked]).toEqual(['BEN']);
    expect(choiceFromFilter({ type: 'contains', text: 'quo' }, allKeys).contains).toBe('quo');
    expect(choiceFromFilter({ type: 'between', from: '1', to: '9' }, allKeys)).toMatchObject({ from: '1', to: '9' });
  });

  it('OK with every value ticked removes the filter', () => {
    expect(filterFromChoice('text', allKeys, { ticked: new Set(allKeys), contains: '', from: '', to: '' })).toBeNull();
  });

  it('OK with some values ticked keeps those, in the list\'s order', () => {
    expect(filterFromChoice('text', allKeys, { ticked: new Set([BLANK, 'ANNA']), contains: '', from: '', to: '' }))
      .toEqual({ type: 'values', values: ['ANNA', BLANK] });
  });

  it('a condition wins over the ticks: contains for text, between for numbers and dates', () => {
    const ticked = new Set(['ANNA']);
    expect(filterFromChoice('text', allKeys, { ticked, contains: ' quo ', from: '', to: '' }))
      .toEqual({ type: 'contains', text: 'quo' });
    expect(filterFromChoice('number', allKeys, { ticked, contains: '', from: '5', to: '' }))
      .toEqual({ type: 'between', from: '5', to: '' });
    expect(filterFromChoice('date', allKeys, { ticked, contains: '', from: '', to: '2026-12-31' }))
      .toEqual({ type: 'between', from: '', to: '2026-12-31' });
  });
});

describe('filterSummary', () => {
  it('says in a few words what a column\'s filter keeps, for the chips above the list', () => {
    expect(filterSummary({ type: 'values', values: ['ANNA'] })).toBe('ANNA');
    expect(filterSummary({ type: 'values', values: ['ANNA', BLANK, 'BEN'] })).toBe('ANNA, (Blanks) +1');
    expect(filterSummary({ type: 'values', values: [] })).toBe('nothing');
    expect(filterSummary({ type: 'contains', text: 'quote' })).toBe('contains “quote”');
    expect(filterSummary({ type: 'between', from: '2026-12-01', to: '' })).toBe('from 2026-12-01');
    expect(filterSummary({ type: 'between', from: '', to: '10' })).toBe('up to 10');
    expect(filterSummary({ type: 'between', from: '1', to: '10' })).toBe('1 to 10');
  });
});

describe('poLineSortKey', () => {
  it('orders PO lines by PO, then line and sub-line as numbers', () => {
    const sorted = ['5306540.10.0', '5306540.2.1', '5306540.2.0', 'J11305.1.0']
      .sort((a, b) => poLineSortKey(a).localeCompare(poLineSortKey(b)));
    expect(sorted).toEqual(['5306540.2.0', '5306540.2.1', '5306540.10.0', 'J11305.1.0']);
  });
});
