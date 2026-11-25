// src/components/supply-chain/gridModel.ts
// Uses skill: architecture/ui-ux-best-practices

/**
 * The Workbench lists behave like the Excel sheets buyers keep today: the whole list is loaded once, and every column
 * heading sorts it and filters it (a tick list of the column's values, or a condition), with a search box on top.
 * This module is that behaviour as pure functions over rows, so it is tested without a browser.
 */

export type ColumnKind = 'text' | 'number' | 'date';
export type CellValue = string | number | null | undefined;

/** A column as the filter and sort see it: what the cell holds, as Excel would hold it. */
export interface GridField<T> {
  id: string;
  label: string;
  kind: ColumnKind;
  /** The value filtered, sorted and listed. Dates are ISO (yyyy-mm-dd, or a yyyy-mm-ddThh:mm stamp). */
  value: (row: T) => CellValue;
  /** Sorts by this instead of the value, e.g. PO lines in number order. */
  sortValue?: (row: T) => CellValue;
  /** False for a column with nothing worth filtering on. */
  filterable?: boolean;
}

/** The value list's name for an empty cell (null, empty or blank text). Cannot clash with real text. */
export const BLANK = '\u0000blank';

/** A column's filter: the values ticked in its list, or a condition. */
export type ColumnFilter =
  | { type: 'values'; values: readonly string[] }
  | { type: 'contains'; text: string }
  | { type: 'between'; from: string; to: string };

export interface GridState {
  search: string;
  filters: Readonly<Record<string, ColumnFilter>>;
  /** Null: the rows stay in the order they arrived (the source's own order). */
  sort: { column: string; descending: boolean } | null;
  page: number;
  pageSize: number;
}

/** Rows a page can show. The list is in the browser, so bigger pages cost nothing to fetch. */
export const GRID_PAGE_SIZES = [50, 100, 250, 500] as const;

export function initialGrid(patch: Partial<GridState> = {}): GridState {
  return { search: '', filters: {}, sort: null, page: 1, pageSize: GRID_PAGE_SIZES[0], ...patch };
}

/** The key a value has in a column's tick list. */
export function valueKey(value: CellValue): string {
  if (value == null) return BLANK;
  const text = String(value);
  return text.trim() === '' ? BLANK : text;
}

const isBlank = (value: CellValue) => valueKey(value) === BLANK;

const day = (value: CellValue) => String(value).slice(0, 10);

function inRange(value: CellValue, kind: ColumnKind, from: string, to: string): boolean {
  if (isBlank(value)) return false;
  if (kind === 'number') {
    const n = Number(value);
    return (from === '' || n >= Number(from)) && (to === '' || n <= Number(to));
  }
  const d = kind === 'date' ? day(value) : String(value);
  return (from === '' || d >= from) && (to === '' || d <= to);
}

function matches(value: CellValue, kind: ColumnKind, filter: ColumnFilter): boolean {
  switch (filter.type) {
    case 'values': return filter.values.includes(valueKey(value));
    case 'contains': return !isBlank(value) && String(value).toLowerCase().includes(filter.text.trim().toLowerCase());
    case 'between': return inRange(value, kind, filter.from.trim(), filter.to.trim());
  }
}

/** Every word must be found in at least one of the view's search fields; case is ignored. */
function matchesSearch(fields: readonly CellValue[], words: readonly string[]): boolean {
  if (words.length === 0) return true;
  const texts = fields.filter(f => !isBlank(f)).map(f => String(f).toLowerCase());
  return words.every(word => texts.some(t => t.includes(word)));
}

const collator = new Intl.Collator('en', { sensitivity: 'base' });

/** Ascending order of two non-blank values. */
function compare(a: CellValue, b: CellValue, kind: ColumnKind): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (kind === 'number') return Number(a) - Number(b);
  return collator.compare(String(a), String(b));
}

/** Sorted copy; ties keep their order, and blanks go last whichever way it sorts (as Excel does). */
function sortRows<T>(rows: readonly T[], field: GridField<T>, descending: boolean): T[] {
  const key = field.sortValue ?? field.value;
  const decorated = rows.map((row, index) => ({ row, index, value: key(row) }));
  decorated.sort((x, y) => {
    const xBlank = isBlank(x.value);
    const yBlank = isBlank(y.value);
    if (xBlank || yBlank) return xBlank === yBlank ? x.index - y.index : xBlank ? 1 : -1;
    const order = compare(x.value, y.value, field.sortValue ? 'text' : field.kind);
    return (descending ? -order : order) || x.index - y.index;
  });
  return decorated.map(d => d.row);
}

export interface GridRowsOptions<T> {
  /**
   * Leaves this column's own filter out and does not sort: the rows its value list is built from, as in Excel, where
   * a column's list offers what the other columns' filters leave.
   */
  exceptColumn?: string;
  /** Rows shown whatever the filters say: those edited since the filters were last changed. */
  keep?: (row: T) => boolean;
}

/** The rows the grid shows: the search and every column filter applied, then sorted. */
export function gridRows<T>(
  rows: readonly T[],
  fields: readonly GridField<T>[],
  state: GridState,
  search: (row: T) => readonly CellValue[],
  { exceptColumn, keep }: GridRowsOptions<T> = {},
): T[] {
  const words = state.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const active = fields.filter(f => f.id !== exceptColumn && state.filters[f.id]);

  const kept = rows.filter(row => keep?.(row) ||
    (matchesSearch(search(row), words) && active.every(f => matches(f.value(row), f.kind, state.filters[f.id]))));

  if (exceptColumn !== undefined || !state.sort) return kept;
  const field = fields.find(f => f.id === state.sort!.column);
  return field ? sortRows(kept, field, state.sort.descending) : kept;
}

export interface ValueOption {
  key: string;
  label: string;
  count: number;
}

/** A column's tick list: each value once, with how many rows hold it, in the column's order and Blanks last. */
export function valueOptions<T>(rows: readonly T[], field: GridField<T>): ValueOption[] {
  const counts = new Map<string, { value: CellValue; count: number }>();
  for (const row of rows) {
    const value = field.value(row);
    const key = valueKey(value);
    const seen = counts.get(key);
    if (seen) seen.count += 1;
    else counts.set(key, { value, count: 1 });
  }
  const options = [...counts.entries()].map(([key, { value, count }]) => ({ key, value, count }));
  options.sort((x, y) => {
    if (x.key === BLANK || y.key === BLANK) return x.key === BLANK ? 1 : -1;
    return compare(x.value, y.value, field.kind);
  });
  return options.map(({ key, count }) => ({ key, label: key === BLANK ? '(Blanks)' : key, count }));
}

/** What the column menu holds while open: the ticked values and the condition boxes. */
export interface FilterChoice {
  ticked: ReadonlySet<string>;
  contains: string;
  from: string;
  to: string;
}

/** The menu as it opens for a column's current filter (none: every value ticked). */
export function choiceFromFilter(filter: ColumnFilter | undefined, allKeys: readonly string[]): FilterChoice {
  return {
    ticked: new Set(filter?.type === 'values' ? filter.values : allKeys),
    contains: filter?.type === 'contains' ? filter.text : '',
    from: filter?.type === 'between' ? filter.from : '',
    to: filter?.type === 'between' ? filter.to : '',
  };
}

/**
 * The filter OK applies. A condition, when one is typed, wins (contains for text, between for numbers and dates);
 * otherwise the ticked values, unless every value is ticked, which is no filter at all.
 */
export function filterFromChoice(kind: ColumnKind, allKeys: readonly string[], choice: FilterChoice): ColumnFilter | null {
  if (kind === 'text' && choice.contains.trim()) return { type: 'contains', text: choice.contains.trim() };
  if (kind !== 'text' && (choice.from.trim() || choice.to.trim())) {
    return { type: 'between', from: choice.from.trim(), to: choice.to.trim() };
  }
  if (allKeys.every(k => choice.ticked.has(k))) return null;
  return { type: 'values', values: allKeys.filter(k => choice.ticked.has(k)) };
}

/** How a value list key reads to a person. */
export const keyLabel = (key: string) => (key === BLANK ? '(Blanks)' : key);

/** A filter in a few words, for the chip that shows it above the list. */
export function filterSummary(filter: ColumnFilter): string {
  switch (filter.type) {
    case 'values': {
      if (filter.values.length === 0) return 'nothing';
      const first = filter.values.slice(0, 2).map(keyLabel).join(', ');
      return filter.values.length > 2 ? `${first} +${filter.values.length - 2}` : first;
    }
    case 'contains': return `contains “${filter.text}”`;
    case 'between': {
      const { from, to } = filter;
      if (from && to) return `${from} to ${to}`;
      return from ? `from ${from}` : `up to ${to}`;
    }
  }
}

/** Whether a filter would let every row through, so the column is better left unfiltered. */
function isEmpty(filter: ColumnFilter): boolean {
  switch (filter.type) {
    case 'values': return false;
    case 'contains': return filter.text.trim() === '';
    case 'between': return filter.from.trim() === '' && filter.to.trim() === '';
  }
}

// Anything that changes which rows are listed, or their order, returns to page 1.

/** Sets or (with null) removes a column's filter. */
export function setColumnFilter(state: GridState, column: string, filter: ColumnFilter | null): GridState {
  const filters = { ...state.filters };
  if (filter && !isEmpty(filter)) filters[column] = filter;
  else delete filters[column];
  return { ...state, filters, page: 1 };
}

/** Sorts by a column. Without a direction, a new column sorts ascending and the sorted one flips. */
export function sortColumn(state: GridState, column: string, descending?: boolean): GridState {
  const flip = state.sort?.column === column ? !state.sort.descending : false;
  return { ...state, sort: { column, descending: descending ?? flip }, page: 1 };
}

export function setSearch(state: GridState, search: string): GridState {
  return search === state.search ? state : { ...state, search, page: 1 };
}

/** Removes every filter and the search; keeps how the list is sorted and its page size. */
export function clearGridFilters(state: GridState): GridState {
  return { ...state, search: '', filters: {}, page: 1 };
}

/** How many things narrow the list: each filtered column, and the search. */
export function activeFilterCount(state: GridState): number {
  return Object.keys(state.filters).length + (state.search.trim() ? 1 : 0);
}

export function goToGridPage(state: GridState, page: number): GridState {
  return { ...state, page: Math.max(1, page) };
}

/** A size on offer goes back to page 1; anything else changes nothing. */
export function setGridPageSize(state: GridState, pageSize: number): GridState {
  const offered = (GRID_PAGE_SIZES as readonly number[]).includes(pageSize);
  return !offered || pageSize === state.pageSize ? state : { ...state, pageSize, page: 1 };
}

/** The rows of the state's page; past the end, the last page (a filter may have shortened the list). */
export function pageOf<T>(rows: readonly T[], state: GridState): { rows: T[]; page: number } {
  const pages = Math.max(1, Math.ceil(rows.length / state.pageSize));
  const page = Math.min(Math.max(1, state.page), pages);
  return { rows: rows.slice((page - 1) * state.pageSize, page * state.pageSize), page };
}

/**
 * "PO.line.sub" as a key that sorts PO lines as a buyer reads them: numeric POs by number, then letter-prefixed ones,
 * then line and sub-line as numbers (so line 2 comes before line 10).
 */
export function poLineSortKey(poLine: string | null | undefined): string {
  if (!poLine) return '';
  const [po = '', line = '', sub = ''] = poLine.split('.');
  return `${/^\d+$/.test(po) ? '0' : '1'}${po.padStart(10, '0')}|${line.padStart(5, '0')}|${sub.padStart(5, '0')}`;
}
