// src/components/supply-chain/sortDirection.ts
// Uses skill: architecture/ui-ux-best-practices

export type SortDirection = 'ascending' | 'descending' | undefined;

/** The direction to announce for a column: only the column the table is sorted by has one. */
export function directionOf(isSortedColumn: boolean, descending: boolean): SortDirection {
  return isSortedColumn ? (descending ? 'descending' : 'ascending') : undefined;
}
