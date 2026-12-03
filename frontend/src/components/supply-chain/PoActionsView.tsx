// src/components/supply-chain/PoActionsView.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useMemo, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { LoadingState } from '@/components/ui/spinner';
import { Caption } from '@/components/ui/typography';
import supplyChainService, {
  type Category, type PoActionCode, type PoActionRow, type PoActionsPage, type SupplyChainRole,
} from '@/services/supplyChainService';
import { clipped, codeWithText, muted } from './cells';
import DataGrid, { type GridColumn } from './DataGrid';
import DownloadButton from './DownloadButton';
import { entryColumns } from './entryColumns';
import { editableFields } from './entryEdit';
import GridToolbar from './GridToolbar';
import { poLineSortKey, type CellValue } from './gridModel';
import { poActionsFileName, toPoActionSheet } from './liveExportRows';
import PoActionBadge from './PoActionBadge';
import { dateText, formatNumber } from './rowFormat';
import { useGridRows } from './useGridRows';
import { useWholeList } from './useWholeList';
import { toListParams } from './workbenchState';

const fetchPoActions = (division: string, refresh: boolean) =>
  supplyChainService.getPoActions(toListParams(division, refresh));

/** What the search box looks in: the fields a buyer types to find a PO line. */
const SEARCH_HINT = 'PO line, item, description or supplier';
const searchFields = (r: PoActionRow): CellValue[] =>
  [r.poLine, r.item, r.itemDescription, r.supplier, r.supplierName, r.warehouse];

/**
 * The supplier report's actions, in its order, so sorting by Action groups them as the report does; then POs not yet
 * sent, which the report does not list.
 */
const ACTION_ORDER: readonly PoActionCode[] =
  ['CANCEL', 'CONFIRM', 'DEFER', 'BRING_FORWARD', 'NO_ACTION', 'NOTE_NO_ACTION', 'NOT_SENT'];

const outstanding = (r: PoActionRow) =>
  r.orderQty == null ? null : r.orderQty - (r.receivedQty ?? 0);

const COLUMNS: readonly GridColumn<PoActionRow>[] = [
  { id: 'buyer', label: 'Buyer', kind: 'text', value: r => r.buyer, render: r => muted(r.buyer) },
  {
    id: 'poLine', label: 'PO line', kind: 'text', value: r => r.poLine, sortValue: r => poLineSortKey(r.poLine),
    render: r => <span className="font-mono whitespace-nowrap">{r.poLine}</span>,
  },
  {
    id: 'action', label: 'Action', kind: 'text', value: r => r.actionName, sortValue: r => ACTION_ORDER.indexOf(r.action),
    render: r => <PoActionBadge action={r.action} name={r.actionName} otherMrpEntries={r.otherMrpEntries} />,
  },
  { id: 'item', label: 'Item', kind: 'text', value: r => r.item, render: r => codeWithText(r.item, r.itemDescription) },
  {
    id: 'supplier', label: 'Supplier', kind: 'text', value: r => r.supplierName ?? r.supplier,
    render: r => (
      <>
        {clipped(r.supplierName ?? r.supplier, 'max-w-[12rem]')}
        {r.supplierName && r.supplier && <span className="block text-xs text-text-weak font-mono">{r.supplier}</span>}
      </>
    ),
  },
  {
    id: 'outstanding', label: 'Outstanding', kind: 'number', align: 'right', value: outstanding,
    render: r => (
      <span className="font-mono whitespace-nowrap" title={`Ordered ${formatNumber(r.orderQty)}, received ${formatNumber(r.receivedQty)}`}>
        {formatNumber(outstanding(r))}
      </span>
    ),
  },
  { id: 'status', label: 'Status', kind: 'text', value: r => r.status, render: r => muted(r.status) },
  { id: 'requested', label: 'Requested', kind: 'date', value: r => r.requestedDate, render: r => <span className="whitespace-nowrap">{dateText(r.requestedDate)}</span> },
  { id: 'confirmed', label: 'Confirmed', kind: 'date', value: r => r.confirmedDate, render: r => <span className="whitespace-nowrap">{dateText(r.confirmedDate)}</span> },
  {
    id: 'newRequired', label: 'New required (MRP)', kind: 'date', value: r => r.newRequiredDate,
    render: r => <span className="whitespace-nowrap">{dateText(r.newRequiredDate)}</span>,
  },
];

/**
 * Open PO actions: every open PO line with the action the weekly supplier action report gives it (the same rules and
 * words suppliers receive), read live from MOVEX, one row per PO line. Every column filters and sorts like the Excel
 * copy of the Crystal report buyers kept; their notes are kept per PO line, in place of that copy.
 */
export default function PoActionsView({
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
    useWholeList<string, PoActionsPage, PoActionRow>(division, fetchPoActions, { active });

  const columns = useMemo(() => [
    ...COLUMNS,
    ...entryColumns<PoActionRow>({
      fields: editableFields(role), view: 'po', division, categories, locked: loading, onSaved: showSaved,
      rowLabel: r => `PO line ${r.poLine}`,
    }),
  ], [role, division, categories, loading, showSaved]);

  const list = loaded?.list ?? null;
  const rows = useMemo(() => list?.rows ?? [], [list]);
  const shown = useGridRows(rows, columns, grid, searchFields, pinned);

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
          <GridToolbar state={grid} onChange={changeGrid} searchHint={SEARCH_HINT} shown={shown.length} loaded={rows.length} />
        </CardBody>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-sm">
        <Caption>{updatedLabel}Open PO lines and their actions are read from MOVEX and kept for up to a minute.</Caption>
        <div className="flex flex-wrap items-center gap-sm">
          <DownloadButton
            source={{
              rows: () => shown, toSheet: toPoActionSheet, sheetName: 'Open PO actions', fileName: poActionsFileName,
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
          Open PO lines come straight from MOVEX, so there is nothing to show until it answers. Try Refresh in a moment.
        </Alert>
      )}

      {error && (
        <Alert kind="danger" title="Could not load the open PO lines">
          <p>{error}</p>
          <Button variant="secondary" size="sm" className="mt-sm" onClick={() => void reload(division, false)}>Try again</Button>
        </Alert>
      )}

      {!list && loading && <LoadingState isLoading message="Loading open PO lines…" size="lg" />}

      {list && list.liveAvailable && rows.length === 0 && !loading && (
        <Alert kind="info" title="No open PO lines">There are no open PO lines.</Alert>
      )}

      {rows.length > 0 && (
        <DataGrid
          caption="Open PO lines with the supplier action report's action"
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
