// src/components/supply-chain/ListPager.tsx
// Uses skill: architecture/ui-ux-best-practices
import { Button } from '@/components/ui/button';
import { Caption } from '@/components/ui/typography';
import { formatNumber } from './rowFormat';

/** Under every Workbench list: the range shown ("Showing 51 to 100 of 1,234"), rows per page, and Previous / Next. */
export default function ListPager({
  total, page, pageSize, sizes, loading, onPage, onPageSize,
}: {
  total: number;
  page: number;
  pageSize: number;
  sizes: readonly number[];
  loading: boolean;
  onPage: (page: number) => void;
  onPageSize: (pageSize: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-sm">
      <Caption>
        {total === 0 ? 'No rows' : `Showing ${formatNumber(from)} to ${formatNumber(to)} of ${formatNumber(total)}`}
      </Caption>
      <div className="flex items-center gap-sm">
        <label className="flex items-center gap-xs text-xs text-text-weak">
          Rows per page
          <select
            className="rounded-md border border-outline bg-bg px-sm py-xs text-sm"
            value={pageSize}
            disabled={loading}
            onChange={e => onPageSize(Number(e.target.value))}
          >
            {sizes.map(size => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => onPage(page - 1)}>Previous</Button>
        <Caption>Page {page} of {formatNumber(pages)}</Caption>
        <Button variant="secondary" size="sm" disabled={page >= pages || loading} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}
