// src/components/supply-chain/useGridRows.ts
// Uses skill: architecture/ui-ux-best-practices
import { useMemo } from 'react';
import { gridRows, type CellValue, type GridField, type GridState } from './gridModel';

/**
 * The rows a grid shows: filtered by its search and column filters (rows edited since the filters were set stay),
 * then sorted. Worked out again only when the rows, the grid or the pinned rows change.
 */
export function useGridRows<T extends { lineKey: string }>(
  rows: readonly T[],
  columns: readonly GridField<T>[],
  state: GridState,
  search: (row: T) => readonly CellValue[],
  pinned: ReadonlySet<string>,
): T[] {
  return useMemo(
    () => gridRows(rows, columns, state, search, { keep: pinned.size ? r => pinned.has(r.lineKey) : undefined }),
    [rows, columns, state, search, pinned],
  );
}
