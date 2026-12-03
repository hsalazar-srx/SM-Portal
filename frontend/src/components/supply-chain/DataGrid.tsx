// src/components/supply-chain/DataGrid.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import ColumnMenu from './ColumnMenu';
import {
  GRID_PAGE_SIZES, filterSummary, goToGridPage, gridRows, pageOf, setColumnFilter, setGridPageSize, sortColumn,
  type CellValue, type GridField, type GridState,
} from './gridModel';
import ListPager from './ListPager';
import { DAILY_MARK, DAILY_TITLE } from './rowFormat';
import { pageSelection, type Selection } from './selection';

/** A column: what it holds for filtering and sorting (GridField), and how a cell is drawn. */
export interface GridColumn<T> extends GridField<T> {
  render: (row: T) => ReactNode;
  align?: 'right';
  /** Read from the morning MSP file, so it changes once a day: the heading carries the daily mark. */
  daily?: boolean;
}

/** Ticking rows for a bulk edit. Left out where there is no bulk edit: then there is no tick column. */
export interface GridTicks<T> {
  selection: Selection;
  disabled: boolean;
  onToggleLine: (lineKey: string) => void;
  onTogglePage: (pageRows: T[]) => void;
  /** Names a row for a screen reader, e.g. "MO 9118010, ITEM1". */
  rowLabel: (row: T) => string;
}

function FunnelIcon({ active }: { active: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill={active ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M2 3h12l-4.5 5.5V13l-3 1.5V8.5z" />
    </svg>
  );
}

/**
 * A Workbench list that works like an Excel sheet with AutoFilter on: the whole list is in the browser, every heading
 * sorts (click the name) and filters (the funnel opens a menu with sort, a condition and a tick list of values), the
 * filters in force show as chips that remove with one click, and paging sits underneath. Rows edited since the filters
 * were set (`pinned`) stay in view until the filters change, as a typed cell stays in Excel until the filter is
 * reapplied. The header stays in view while the body scrolls.
 */
export default function DataGrid<T extends { lineKey: string }>({
  caption, columns, rows, shown, state, onChange, search, loading, ticks, rowClassName, rowKey = r => r.lineKey,
}: {
  /**
   * What tells rows apart on screen; the line key unless several rows share one. PPW planned buys do: the note is kept
   * per warehouse + item, and MOVEX often holds several proposals for one item.
   */
  rowKey?: (row: T) => string;
  caption: string;
  columns: readonly GridColumn<T>[];
  /** Every loaded row: the column menus list their values from these. */
  rows: readonly T[];
  /** The rows to show, filtered and sorted (see useGridRows). */
  shown: readonly T[];
  state: GridState;
  onChange: (update: (state: GridState) => GridState) => void;
  /** The fields the view's search box looks in. */
  search: (row: T) => readonly CellValue[];
  loading: boolean;
  ticks?: GridTicks<T>;
  rowClassName?: (row: T) => string | false | undefined;
}) {
  const [menu, setMenu] = useState<{ column: GridColumn<T>; anchor: HTMLElement } | null>(null);
  const filterButtons = useRef(new Map<string, HTMLButtonElement>());

  const { rows: pageRows, page } = pageOf(shown, state);

  // The value list offers what the other columns' filters leave, worked out when the menu opens.
  const menuRows = useMemo(
    () => (menu ? gridRows(rows, columns, state, search, { exceptColumn: menu.column.id }) : []),
    [menu, rows, columns, state, search],
  );

  // Focus goes back to the funnel the menu came from (a click elsewhere then moves it on, as the browser does).
  const closeMenu = useCallback(() => {
    if (menu) filterButtons.current.get(menu.column.id)?.focus();
    setMenu(null);
  }, [menu]);

  const ticked = ticks ? pageSelection(pageRows, ticks.selection) : 'none';
  const chips = columns.filter(c => state.filters[c.id]);

  return (
    <div className="space-y-sm">
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-xs" aria-label="Filters in force">
          {chips.map(c => (
            <button
              key={c.id}
              type="button"
              onClick={() => onChange(s => setColumnFilter(s, c.id, null))}
              className="inline-flex items-center gap-xs rounded-full border border-primary-200 bg-primary-50 px-sm py-[2px] text-xs text-primary-700 hover:bg-primary-100"
              title={`Remove the filter on ${c.label}`}
            >
              <span className="font-medium">{c.label}:</span> {filterSummary(state.filters[c.id])}
              <span aria-hidden="true">×</span>
              <span className="sr-only">(remove)</span>
            </button>
          ))}
        </div>
      )}

      <div className={cn('max-h-[70vh] overflow-auto rounded-md border border-outline transition-opacity', loading && 'opacity-60')}
        aria-busy={loading}>
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}. Each column heading sorts; its funnel button filters.</caption>
          <thead className="sticky top-0 z-10 bg-surface border-b border-outline">
            <tr>
              {ticks && (
                <th scope="col" className="w-8 px-md py-sm">
                  <input
                    type="checkbox"
                    aria-label="Select all lines on this page"
                    checked={ticked === 'all'}
                    ref={el => { if (el) el.indeterminate = ticked === 'some'; }}
                    disabled={ticks.disabled}
                    onChange={() => ticks.onTogglePage(pageRows)}
                  />
                </th>
              )}
              {columns.map(col => {
                const sorted = state.sort?.column === col.id ? (state.sort.descending ? 'descending' : 'ascending') : undefined;
                const filtered = Boolean(state.filters[col.id]);
                return (
                  <th key={col.id} scope="col" aria-sort={sorted}
                    className={cn('px-md py-sm font-semibold text-text-weak whitespace-nowrap', col.align === 'right' ? 'text-right' : 'text-left')}>
                    <span className={cn('inline-flex items-center gap-xs', col.align === 'right' && 'flex-row-reverse')}>
                      <button
                        type="button"
                        onClick={() => onChange(s => sortColumn(s, col.id))}
                        className="inline-flex items-center gap-xs rounded-sm hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                        title={col.daily ? `Sort by ${col.label}. ${DAILY_TITLE}` : `Sort by ${col.label}`}
                      >
                        {col.label}
                        {col.daily && (
                          <>
                            <span aria-hidden="true" className="font-normal">{DAILY_MARK}</span>
                            <span className="sr-only">(daily, from the MSP file)</span>
                          </>
                        )}
                        <span aria-hidden="true" className="w-3 text-xs">
                          {sorted === 'descending' ? '▼' : sorted === 'ascending' ? '▲' : ''}
                        </span>
                      </button>
                      {col.filterable !== false && (
                        <button
                          type="button"
                          ref={el => { if (el) filterButtons.current.set(col.id, el); else filterButtons.current.delete(col.id); }}
                          aria-label={`Filter ${col.label}${filtered ? ' (filtered)' : ''}`}
                          aria-haspopup="dialog"
                          aria-expanded={menu?.column.id === col.id}
                          // A click on the open menu's own button closes it rather than closing and reopening it.
                          onMouseDown={e => e.stopPropagation()}
                          onClick={e => {
                            const anchor = e.currentTarget;
                            setMenu(m => (m?.column.id === col.id ? null : { column: col, anchor }));
                          }}
                          className={cn(
                            'rounded-sm p-[2px] hover:bg-outline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                            filtered ? 'text-primary-600' : 'text-text-weak',
                          )}
                        >
                          <FunnelIcon active={filtered} />
                        </button>
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map(row => (
              <tr key={rowKey(row)}
                className={cn('border-b border-outline hover:bg-surface transition-colors duration-normal',
                  rowClassName?.(row), ticks?.selection.has(row.lineKey) && 'bg-primary-50')}>
                {ticks && (
                  <td className="px-md py-sm align-top">
                    <input
                      type="checkbox"
                      aria-label={`Select ${ticks.rowLabel(row)}`}
                      checked={ticks.selection.has(row.lineKey)}
                      disabled={ticks.disabled}
                      onChange={() => ticks.onToggleLine(row.lineKey)}
                    />
                  </td>
                )}
                {columns.map(col => (
                  <td key={col.id} className={cn('px-md py-sm align-top', col.align === 'right' && 'text-right')}>
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && (
          <p className="px-md py-lg text-center text-sm text-text-weak">No rows match the filters and search.</p>
        )}
      </div>

      <ListPager
        total={shown.length}
        page={page}
        pageSize={state.pageSize}
        sizes={GRID_PAGE_SIZES}
        loading={loading}
        onPage={p => onChange(s => goToGridPage(s, p))}
        onPageSize={size => onChange(s => setGridPageSize(s, size))}
      />

      {menu && (
        <ColumnMenu
          field={menu.column}
          rows={menuRows}
          filter={state.filters[menu.column.id]}
          anchor={menu.anchor}
          onApply={filter => { onChange(s => setColumnFilter(s, menu.column.id, filter)); closeMenu(); }}
          onSort={descending => { onChange(s => sortColumn(s, menu.column.id, descending)); closeMenu(); }}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}
