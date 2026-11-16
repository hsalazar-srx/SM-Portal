// src/components/supply-chain/SortHeader.tsx
// Uses skill: architecture/ui-ux-best-practices
import { cn } from '@/lib/utils';
import type { SortDirection } from './sortDirection';

/**
 * A column heading. With `onSort` it is a button that sorts by the column (and the sorted column shows its direction,
 * to the eye as an arrow and to a screen reader as `aria-sort`); without it, it is just the label.
 */
export default function SortHeader({
  label, direction, onSort, align = 'left',
}: {
  label: string;
  direction?: SortDirection;
  onSort?: () => void;
  align?: 'left' | 'right';
}) {
  return (
    <th
      scope="col"
      aria-sort={direction}
      className={cn('px-md py-sm font-semibold text-text-weak whitespace-nowrap', align === 'right' ? 'text-right' : 'text-left')}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className="inline-flex items-center gap-xs rounded-sm hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        >
          {label}
          <span aria-hidden="true" className="w-3 text-xs">
            {direction === 'descending' ? '▼' : direction === 'ascending' ? '▲' : ''}
          </span>
        </button>
      ) : label}
    </th>
  );
}
