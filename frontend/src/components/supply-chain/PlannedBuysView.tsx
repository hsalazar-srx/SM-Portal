// src/components/supply-chain/PlannedBuysView.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useMemo, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { LoadingState } from '@/components/ui/spinner';
import { Caption } from '@/components/ui/typography';
import supplyChainService, {
  type Category, type PlannedBuyRow, type PlannedBuysPage, type SupplyChainRole,
} from '@/services/supplyChainService';
import { clipped, codeWithText, muted } from './cells';
import DataGrid, { type GridColumn } from './DataGrid';
import DownloadButton from './DownloadButton';
import { entryColumns } from './entryColumns';
import { editableFields } from './entryEdit';
import GridToolbar from './GridToolbar';
import { setColumnFilter, type CellValue } from './gridModel';
import { plannedBuysFileName, toPlannedBuySheet } from './liveExportRows';
import { DASH, dateText, formatNumber } from './rowFormat';
import { useGridRows } from './useGridRows';
import { useWholeList } from './useWholeList';
import { toListParams } from './workbenchState';

const fetchPlannedBuys = (division: string, refresh: boolean) =>
  supplyChainService.getPlannedBuys(toListParams(division, refresh));

/** What the search box looks in: the fields a buyer types to find a planned buy. */
const SEARCH_HINT = 'Item, description, MPN, supplier, customer or plan order';
const searchFields = (r: PlannedBuyRow): CellValue[] =>
  [r.item, r.itemName, r.mpn, r.supplier, r.supplierName, String(r.planOrder), r.warehouse, ...r.customers];

/**
 * A planned buy on screen. Its note is kept per warehouse + item (lineKey), and MOVEX often holds several proposals for
 * one item (real data 2026-11-25: 143 items in D with up to 13 each), so the row itself is told apart by its plan
 * order. All proposals of an item show, and save, the same note.
 */
const plannedBuyRowKey = (r: PlannedBuyRow) => `${r.lineKey}|${r.planOrder}|${r.planSub}|${r.planSub2}`;

/** The Window column's value for a buy due within the division's window: Stargile's plain PPW. */
const withinLabel = (days: number | undefined) => `Within ${days ?? '…'} days`;
const LONG_WINDOW = 'Long window';

/**
 * PPW planned buys: Stargile's PPW, for every buyer the person may see, read live from MOVEX. A buy shows when it is due
 * for release within the division's window (D 14 days), or later when one of the long-window customers needs it; the
 * Window column says which, and "Due within N days only" filters it to Stargile's plain view. Every column filters
 * and sorts like the Excel copy of the PPW export buyers kept. Notes are kept per warehouse and item, so they stay when
 * MRP renumbers the proposal.
 */
export default function PlannedBuysView({
  role, division, categories, active,
}: {
  role: SupplyChainRole;
  division: string;
  categories: Category[];
  /** Whether this list is the one on screen (see useWholeList). */
  active: boolean;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const { loaded, error, loading, reload, showSaved, grid, changeGrid, pinned } =
    useWholeList<string, PlannedBuysPage, PlannedBuyRow>(division, fetchPlannedBuys, { active });

  const list = loaded?.list ?? null;
  const windowDays = list?.windowDays;

  const columns = useMemo((): GridColumn<PlannedBuyRow>[] => [
    { id: 'buyer', label: 'Buyer', kind: 'text', value: r => r.buyer, render: r => muted(r.buyer) },
    {
      id: 'release', label: 'Release', kind: 'date', value: r => r.releaseDate,
      render: r => <span className="whitespace-nowrap">{dateText(r.releaseDate)}</span>,
    },
    {
      id: 'window', label: 'Window', kind: 'text', value: r => (r.withinWindow ? withinLabel(windowDays) : LONG_WINDOW),
      render: r => (r.withinWindow
        ? <span className="whitespace-nowrap text-text-weak">{withinLabel(windowDays)}</span>
        : (
          <Badge size="sm" variant="info" title={`Shown because ${r.longWindowCustomer ?? 'a long-window customer'} needs it`}>
            {LONG_WINDOW}
          </Badge>
        )),
    },
    { id: 'item', label: 'Item', kind: 'text', value: r => r.item, render: r => codeWithText(r.item, r.itemName) },
    { id: 'warehouse', label: 'Whs', kind: 'text', value: r => r.warehouse, render: r => r.warehouse },
    {
      id: 'planQty', label: 'Plan qty', kind: 'number', align: 'right', value: r => r.planQty,
      render: r => (
        <span className="font-mono">
          {formatNumber(r.planQty)}
          {r.shortageQty != null && <span className="block text-xs text-text-weak">short {formatNumber(r.shortageQty)}</span>}
        </span>
      ),
    },
    {
      id: 'supplier', label: 'Supplier', kind: 'text', value: r => r.supplierName ?? r.supplier,
      render: r => (
        <>
          {clipped(r.supplierName ?? r.supplier, 'max-w-[12rem]')}
          {r.supplierName && r.supplier && <span className="block text-xs text-text-weak font-mono">{r.supplier}</span>}
        </>
      ),
    },
    { id: 'mpn', label: 'MPN', kind: 'text', value: r => r.mpn, render: r => clipped(r.mpn, 'max-w-[10rem]') },
    {
      id: 'customers', label: 'Customers', kind: 'text', value: r => r.customers.join('; '),
      render: r => (r.customers.length === 0 ? muted(null) : clipped(r.customers.join('; '), 'max-w-[12rem]')),
    },
    {
      id: 'mrp', label: 'MRP', kind: 'text', value: r => r.actionMessage,
      render: r => (
        <span className="whitespace-nowrap">
          {r.actionMessage ?? DASH}
          {r.alternatePlanDate && <span className="block text-xs text-text-weak">wants {r.alternatePlanDate}</span>}
        </span>
      ),
    },
    {
      id: 'planOrder', label: 'Plan order', kind: 'number', value: r => r.planOrder,
      render: r => <span className="font-mono">{r.planOrder}</span>,
    },
    ...entryColumns<PlannedBuyRow>({
      fields: editableFields(role), view: 'ppw', division, categories, locked: loading, onSaved: showSaved,
      rowLabel: r => `planned buy ${r.item} in ${r.warehouse}, plan order ${r.planOrder}`,
    }),
  ], [role, division, categories, loading, showSaved, windowDays]);

  const rows = useMemo(() => list?.rows ?? [], [list]);
  const shown = useGridRows(rows, columns, grid, searchFields, pinned);

  const withinOnly = grid.filters.window?.type === 'values'
    && grid.filters.window.values.length === 1 && grid.filters.window.values[0] === withinLabel(windowDays);

  async function refresh() {
    setRefreshing(true);
    await reload(division, true);
    setRefreshing(false);
  }

  const updatedLabel = loaded
    ? `Updated ${loaded.at.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit' })}. `
    : '';

  return (
    <div className="space-y-md">
      <Card>
        <CardBody>
          <GridToolbar state={grid} onChange={changeGrid} searchHint={SEARCH_HINT} shown={shown.length} loaded={rows.length}>
            <label className="flex items-center gap-sm pb-lg text-sm">
              <input
                type="checkbox"
                checked={withinOnly}
                disabled={windowDays === undefined}
                onChange={e => changeGrid(s => setColumnFilter(s, 'window',
                  e.target.checked ? { type: 'values', values: [withinLabel(windowDays)] } : null))}
              />
              Due within {windowDays ?? '…'} days only
            </label>
          </GridToolbar>
        </CardBody>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-sm">
        <Caption>{updatedLabel}Planned buys are read from MOVEX and kept for up to a minute.</Caption>
        <div className="flex flex-wrap items-center gap-sm">
          <DownloadButton
            source={{
              rows: () => shown, toSheet: toPlannedBuySheet, sheetName: 'PPW', fileName: plannedBuysFileName,
              unavailableNote: null,
            }}
            movexUnavailable={false}
            disabled={loading || shown.length === 0}
          />
          <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={refreshing || loading}>
            {refreshing ? 'Refreshing…' : 'Refresh from MOVEX'}
          </Button>
        </div>
      </div>

      {list && !list.liveAvailable && (
        <Alert kind="warning" title="MOVEX could not be read">
          Planned buys come straight from MOVEX, so there is nothing to show until it answers. Try Refresh in a moment.
        </Alert>
      )}

      {error && (
        <Alert kind="danger" title="Could not load the planned buys">
          <p>{error}</p>
          <Button variant="secondary" size="sm" className="mt-sm" onClick={() => void reload(division, false)}>Try again</Button>
        </Alert>
      )}

      {!list && loading && <LoadingState isLoading message="Loading planned buys…" size="lg" />}

      {list && list.liveAvailable && rows.length === 0 && !loading && (
        <Alert kind="info" title="No planned buys">There are no planned buys due in this window.</Alert>
      )}

      {rows.length > 0 && (
        <DataGrid
          caption="PPW planned buys"
          rowKey={plannedBuyRowKey}
          columns={columns}
          rows={rows}
          shown={shown}
          state={grid}
          onChange={changeGrid}
          search={searchFields}
          loading={loading}
        />
      )}
    </div>
  );
}
