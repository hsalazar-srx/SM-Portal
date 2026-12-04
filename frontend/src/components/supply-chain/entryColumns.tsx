// src/components/supply-chain/entryColumns.tsx
// Uses skill: architecture/ui-ux-best-practices
import type { Category, CategoryView, EntryField, LineEntry } from '@/services/supplyChainService';
import { clipped, fieldStamp } from './cells';
import type { GridColumn } from './DataGrid';
import EntryCell from './EntryCell';
import { categoriesFor, type EntryRow } from './entryEdit';
import { updatedText } from './rowFormat';

/** What the entry columns need to let the person write on a row. */
export interface EntryColumnsOptions<T> {
  /** The fields this person's role may change; the others are shown read-only. */
  fields: readonly EntryField[];
  /**
   * The list, which decides the Category menu: each list has its own reasons. On the MSP lines tab rows differ (a PO-only
   * row, a line with a PO action), so it can be given per row.
   */
  view: CategoryView | ((row: T) => readonly CategoryView[]);
  division: string;
  categories: readonly Category[];
  /** True while the list reloads: cells cannot be edited until it has arrived. */
  locked: boolean;
  onSaved: (lineKey: string, field: EntryField, entry: LineEntry) => void;
  /** Names the row for a screen reader, e.g. "PO line 5306540.1.0". */
  rowLabel: (row: T) => string;
}

/**
 * The columns every Workbench list shares, last in each: Category, Details / Issue and Planners Notes (editable where the
 * role allows, filterable like any column), and who updated the row and when.
 */
export function entryColumns<T extends EntryRow>({
  fields, view, division, categories, locked, onSaved, rowLabel,
}: EntryColumnsOptions<T>): GridColumn<T>[] {
  // One menu per set of views, built once, so every row with the same views gets the same array.
  const menus = new Map<string, Category[]>();
  const menuFor = (row: T): Category[] => {
    const views = typeof view === 'function' ? view(row) : [view];
    const key = views.join();
    let menu = menus.get(key);
    if (!menu) {
      menu = categoriesFor(categories, views);
      menus.set(key, menu);
    }
    return menu;
  };

  // Each field shows the day it was last changed underneath, so a buyer sees what is fresh and what is carried over.
  const column = (id: string, label: string, field: EntryField, width: string): GridColumn<T> => ({
    id, label, kind: 'text',
    value: r => r.entry[field],
    render: r => (
      <>
        {fields.includes(field)
          ? <EntryCell row={r} rowLabel={rowLabel(r)} field={field} division={division}
              categories={menuFor(r)} locked={locked} onSaved={onSaved} />
          : clipped(r.entry[field], width)}
        {fieldStamp(r.entry, field)}
      </>
    ),
  });

  return [
    column('category', 'Category', 'category', 'max-w-[10rem]'),
    column('details', 'Details / Issue', 'details', 'max-w-[14rem]'),
    column('notes', 'Planners Notes', 'plannersNotes', 'max-w-[12rem]'),
    {
      id: 'updated', label: 'Updated', kind: 'date',
      value: r => r.entry.updatedUtc?.slice(0, 10) ?? null,
      render: r => <span className="whitespace-nowrap">{updatedText(r.entry)}</span>,
    },
  ];
}
