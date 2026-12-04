// src/components/supply-chain/MspLinesView.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { LoadingState } from '@/components/ui/spinner';
import { Caption } from '@/components/ui/typography';
import supplyChainService, {
  type Category, type EntryField, type LineEntry, type RowsPage, type Summary, type SupplyChainRole, type WorkbenchRow,
} from '@/services/supplyChainService';
import BulkBar from './BulkBar';
import { bulkFields } from './bulkEdit';
import { clipped, codeWithText, muted, orderNumber } from './cells';
import DataGrid, { type GridColumn } from './DataGrid';
import DownloadButton from './DownloadButton';
import { entryColumns } from './entryColumns';
import { categoriesFor, categoryViewsOf, editableFields, sharedCategoryViews } from './entryEdit';
import { exportFileName, toExportRows } from './exportRows';
import GridToolbar from './GridToolbar';
import { poLineSortKey, type CellValue, type GridState } from './gridModel';
import { poActionRowsOf, poActionsFileName, toPoActionSheet } from './liveExportRows';
import PoActionBadge from './PoActionBadge';
import {
  buyStatusVariant, DASH, dateText, etaText, formatNumber, freshnessCaption, lineCorrections, okNgDisplay, poActionOrder,
  poStatusLabel,
} from './rowFormat';
import { selectedRows, toggleLine, togglePage, type Selection } from './selection';
import { useGridRows } from './useGridRows';
import { useWholeList } from './useWholeList';
import WorkbenchCards from './WorkbenchCards';
import {
  initialMspGrid, initialMspSource, toRowsParams, toggleCard, type MspSource, type WorkbenchPreset,
} from './workbenchState';

/** A fieldset with its browser styling removed, used only for its "disabled" (see the bulk edit lock below). */
const LOCKABLE = 'm-0 min-w-0 space-y-md border-0 p-0';

const fetchLines = (source: MspSource, refresh: boolean) => supplyChainService.getRows(toRowsParams(source, refresh));

/** How long after the last save the card counts are read again. */
const SUMMARY_AFTER_SAVES_MS = 3000;

/**
 * What the search box looks in: the fields of the MSP file a buyer types to find a line, and the PO line's supplier name
 * (from the supplier report), which buyers searched on the Open PO actions tab.
 */
const SEARCH_HINT = 'Item, MO, description, supplier, customer or PO line';
const searchFields = (r: WorkbenchRow): CellValue[] =>
  [r.item, r.moOrder, r.description, r.supplier, r.customer, r.poLine, r.poAction?.supplierName];

const OK_NG_UNKNOWN = 'Unknown';

/**
 * An open PO line on no MSP line: a stock buy, a PO for an MO outside MSP's range, or one MSP's allocation left over.
 * It has no MO, so the MO column says so, and filtering that column to it lists them all.
 */
const PO_ONLY = 'PO only';
const PO_ONLY_TITLE = 'An open PO line on no MSP line, so it has no MO: a stock buy, a PO for an MO outside MSP\'s range, '
  + 'or one MSP did not allocate. Its PO status, ETA and action are read live from MOVEX.';
const isPoOnly = (r: WorkbenchRow) => r.kind === 'PoOnly';

const PO_STATUS_TITLE = 'The PO line\'s status in MOVEX, read live: the lowest of its sub-lines. A code without a '
  + 'meaning has none confirmed yet.';

/** Names the row for a screen reader and the bulk edit. */
const rowLabel = (r: WorkbenchRow) => (isPoOnly(r) ? `PO line ${r.poLine ?? ''}` : `MO ${r.moOrder}, ${r.item}`);

// Columns marked daily come from the morning MSP file; the rest are read live from MOVEX or entered by buyers.
const COLUMNS: readonly GridColumn<WorkbenchRow>[] = [
  { id: 'buyer', label: 'Buyer', kind: 'text', daily: true, value: r => r.buyer, render: r => muted(r.buyer) },
  {
    id: 'mo', label: 'MO', kind: 'text', daily: true, value: r => (isPoOnly(r) ? PO_ONLY : r.moOrder),
    render: r => (isPoOnly(r)
      ? <span title={PO_ONLY_TITLE}><Badge size="sm" variant="info">{PO_ONLY}</Badge></span>
      : <span className="font-mono">{r.moOrder}</span>),
  },
  { id: 'moStart', label: 'MO start', kind: 'date', daily: true, value: r => r.moStartDate, render: r => dateText(r.moStartDate) },
  { id: 'item', label: 'Item', kind: 'text', daily: true, value: r => r.item, render: r => codeWithText(r.item, r.description) },
  {
    id: 'supplier', label: 'Supplier', kind: 'text', daily: true, value: r => r.supplier,
    render: r => clipped(r.supplier, 'max-w-[10rem]'),
  },
  {
    id: 'customer', label: 'Customer', kind: 'text', daily: true, value: r => r.customer,
    render: r => clipped(r.customer, 'max-w-[10rem]'),
  },
  {
    // MSP's "Buy status" as of the morning file: a PO raised or confirmed since then shows here tomorrow.
    id: 'status', label: 'Last MSP Status', kind: 'text', daily: true, value: r => r.buyStatus,
    render: r => (
      <span className="flex flex-col items-start gap-xs">
        {r.buyStatus ? <Badge size="sm" variant={buyStatusVariant(r.buyStatus)}>{r.buyStatus}</Badge> : muted(null)}
        {r.closedDate && <Badge size="sm" variant="neutral">Gone from MSP {r.closedDate}</Badge>}
        {lineCorrections(r).map(c => (
          <span key={c.label} title={c.title}><Badge size="sm" variant={c.variant}>{c.label}</Badge></span>
        ))}
      </span>
    ),
  },
  {
    id: 'poLine', label: 'PO line', kind: 'text', daily: true, value: r => r.poLine, sortValue: r => poLineSortKey(r.poLine),
    render: r => (r.poLine ? orderNumber('PO', r.poLine) : DASH),
  },
  {
    id: 'poStatus', label: 'PO status', kind: 'text', value: r => poStatusLabel(r.live),
    render: r => <span className="whitespace-nowrap" title={PO_STATUS_TITLE}>{poStatusLabel(r.live)}</span>,
  },
  {
    id: 'qty', label: 'Req qty', kind: 'number', align: 'right', daily: true, value: r => r.reqQty,
    render: r => <span className="font-mono">{formatNumber(r.reqQty)}</span>,
  },
  { id: 'requested', label: 'Requested', kind: 'date', value: r => r.live.requestedDate, render: r => dateText(r.live.requestedDate) },
  { id: 'eta', label: 'ETA (confirmed)', kind: 'date', value: r => r.live.eta, render: r => etaText(r.live) },
  {
    id: 'okNg', label: 'OK / NG', kind: 'text', value: r => r.okNg ?? OK_NG_UNKNOWN,
    render: r => {
      const d = okNgDisplay(r.okNg);
      return <Badge size="sm" variant={d.variant} title={d.title}>{d.label}</Badge>;
    },
  },
  {
    // The weekly supplier action report's action; its filter is the former Open PO actions tab's action list.
    id: 'poAction', label: 'PO action', kind: 'text', value: r => r.poAction?.actionName,
    sortValue: r => poActionOrder(r.poAction?.action),
    render: r => (r.poAction
      ? <PoActionBadge action={r.poAction.action} name={r.poAction.actionName}
          newRequiredDate={r.poAction.newRequiredDate} otherMrpEntries={r.poAction.otherMrpEntries} />
      : muted(null)),
  },
  {
    id: 'newRequired', label: 'New required (MRP)', kind: 'date', value: r => r.poAction?.newRequiredDate,
    render: r => <span className="whitespace-nowrap">{dateText(r.poAction?.newRequiredDate ?? null)}</span>,
  },
];

/**
 * The MSP lines: cards that pick which lines are loaded, then the lines as an Excel-style list (every heading sorts
 * and filters) with their live MOVEX fields. The person's role decides which cells are editable and whether lines can
 * be ticked for a bulk edit. Reporting-Service decides which lines the person may see and change.
 *
 * Since the Open PO actions tab was folded in (2026-12-04), a line whose PO line is open carries the supplier report's
 * action, and the open PO lines on no MSP line follow the MSP lines as "PO only" rows. The supplier report's own layout
 * downloads from here.
 *
 * Ticked lines belong to the list on screen: any change to the cards, filters, sort or paging unticks them. The lines
 * and the summary load separately, so the table appears without waiting for the (slower) summary.
 */
export default function MspLinesView({
  role, initial, categories, active,
}: {
  role: SupplyChainRole;
  initial?: WorkbenchPreset;
  categories: Category[];
  /** Whether this list is the one on screen (see useWholeList). */
  active: boolean;
}) {
  const [source, setSource] = useState<MspSource>(() => initialMspSource(undefined, initial));
  const [startGrid] = useState(() => initialMspGrid(initial));
  const { loaded, error, loading, reload, showSaved, grid, changeGrid, pinned } =
    useWholeList<MspSource, RowsPage, WorkbenchRow>(source, fetchLines, { initial: startGrid, active });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selection, setSelection] = useState<Selection>(() => new Set());
  const [bulkRunning, setBulkRunning] = useState(false);
  const summaryTimer = useRef<number | undefined>(undefined);

  const fetchSummary = useCallback(async () => {
    window.clearTimeout(summaryTimer.current);
    try {
      setSummary(await supplyChainService.getSummary({ division: source.division }));
    } catch {
      setSummary(null);   // the cards show dashes; the list and its own error say what is wrong
    }
  }, [source.division]);

  // The summary reads every line and asks MOVEX about all of them, exactly as loading the whole list does. Asked
  // together on a cold server they would make that MOVEX read twice; asked after the list has loaded (or failed), the
  // summary finds the read the list just made and answers at once. A Refresh re-reads the list, then this follows.
  const loadedAt = loaded?.at;
  useEffect(() => {
    if (loadedAt || error) void fetchSummary();
  }, [loadedAt, error, fetchSummary]);

  useEffect(() => () => window.clearTimeout(summaryTimer.current), []);

  // A different list is a different selection. (Nothing ticked stays the same Set, so no extra render.)
  const clearSelection = useCallback(() => setSelection(s => (s.size ? new Set() : s)), []);
  useEffect(() => { clearSelection(); }, [source, clearSelection]);

  const changeList = useCallback((update: (state: GridState) => GridState) => {
    changeGrid(update);
    clearSelection();
  }, [changeGrid, clearSelection]);

  // The summary is read again after saves because "Not updated" depends on them, but once a burst of saves has
  // settled, not after every one: a buyer working down a list saves every few seconds, and each summary reads every
  // line (and MOVEX, once its minute is up). A bulk edit reads it once at the end.
  const entrySaved = useCallback((lineKey: string, field: EntryField, entry: LineEntry) => {
    showSaved(lineKey, field, entry);
    window.clearTimeout(summaryTimer.current);
    summaryTimer.current = window.setTimeout(() => void fetchSummary(), SUMMARY_AFTER_SAVES_MS);
  }, [showSaved, fetchSummary]);

  const bulkRunningChanged = useCallback((running: boolean) => {
    setBulkRunning(running);
    if (!running) void fetchSummary();
  }, [fetchSummary]);

  const columns = useMemo(() => [
    ...COLUMNS,
    ...entryColumns<WorkbenchRow>({
      fields: editableFields(role), view: categoryViewsOf, division: source.division, categories,
      locked: loading || bulkRunning, onSaved: entrySaved, rowLabel,
    }),
  ], [role, source.division, categories, loading, bulkRunning, entrySaved]);

  const list = loaded?.list ?? null;
  const rows = useMemo(() => list?.rows ?? [], [list]);
  const shown = useGridRows(rows, columns, grid, searchFields, pinned);

  async function refresh() {
    setRefreshing(true);
    await reload(source, true);   // the summary follows the new list (see above)
    setRefreshing(false);
  }

  const canBulk = bulkFields(role).length > 0;
  const ticked = selectedRows(shown, selection);
  const caption = freshnessCaption(
    list, loaded ? loaded.at.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit' }) : null);

  return (
    <div className="space-y-md">
      {/* While a bulk edit runs, nothing may change the list under it: a disabled fieldset disables every control in it. */}
      <fieldset disabled={bulkRunning} className={LOCKABLE}>
        <WorkbenchCards
          summary={summary}
          active={source.card}
          onToggle={card => setSource(s => toggleCard(s, card))}
          onShowAll={() => setSource(s => (s.card ? toggleCard(s, s.card) : s))}
        />

        <Card>
          <CardBody>
            <GridToolbar state={grid} onChange={changeList} searchHint={SEARCH_HINT} shown={shown.length} loaded={rows.length}>
              <label className="flex items-center gap-sm pb-lg text-sm">
                <input
                  type="checkbox"
                  checked={source.includeGone}
                  onChange={e => setSource(s => ({ ...s, includeGone: e.target.checked }))}
                />
                Show lines gone from MSP
              </label>
              <label
                className="flex items-center gap-sm pb-lg text-sm"
                title={source.card ? 'Cards count MSP lines, so PO-only lines are not shown with a card.' : PO_ONLY_TITLE}
              >
                <input
                  type="checkbox"
                  checked={source.includePoOnly}
                  disabled={source.card !== null}
                  onChange={e => setSource(s => ({ ...s, includePoOnly: e.target.checked }))}
                />
                Show PO-only lines
              </label>
            </GridToolbar>
          </CardBody>
        </Card>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-sm">
        <Caption>{caption}</Caption>
        <div className="flex flex-wrap items-center gap-sm">
          <DownloadButton
            source={{
              rows: () => shown, toSheet: toExportRows, sheetName: 'Workbench', fileName: exportFileName,
              unavailableNote: 'MOVEX could not be read, so PO status, ETA and OK / NG show ? in the file.',
            }}
            movexUnavailable={list ? !list.liveAvailable : false}
            disabled={loading || bulkRunning || shown.length === 0}
          />
          {/* The weekly supplier action report's layout, which buyers' Open PO sheets and formulas are built on. */}
          <DownloadButton
            label="Download as Open PO actions"
            source={{
              rows: () => poActionRowsOf(shown), toSheet: toPoActionSheet, sheetName: 'Open PO actions',
              fileName: poActionsFileName, unavailableNote: null,
            }}
            movexUnavailable={false}
            disabled={loading || bulkRunning || !shown.some(r => r.poAction)}
          />
          <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={refreshing || loading || bulkRunning}>
            {refreshing ? 'Refreshing…' : 'Refresh from MOVEX'}
          </Button>
        </div>
      </div>

      {list && !list.liveAvailable && (
        <Alert kind="warning" title="MOVEX could not be read">
          The lines are shown, but PO status, ETA and OK/NG are unknown, and the NG and Awaiting confirmation cards cannot
          be counted. Try Refresh in a moment.
        </Alert>
      )}

      {list && list.poOnlyIncluded === false && (
        <Alert kind="warning" title="PO-only lines are missing">
          The open PO lines could not be read from MOVEX, so the PO lines on no MSP line are not shown. Try Refresh in a
          moment.
        </Alert>
      )}

      {error && (
        <Alert kind="danger" title="Could not load the lines">
          <p>{error}</p>
          <Button variant="secondary" size="sm" className="mt-sm" onClick={() => void reload(source, false)}>Try again</Button>
        </Alert>
      )}

      {!list && loading && <LoadingState isLoading message="Loading lines…" size="lg" />}

      {list && rows.length === 0 && !loading && (
        <Alert kind="info" title="No lines">
          {source.card ? 'This card has no lines.' : 'There are no lines.'}
          {source.card && (
            <Button variant="secondary" size="sm" className="mt-sm" onClick={() => setSource(s => ({ ...s, card: null }))}>
              Show all lines
            </Button>
          )}
        </Alert>
      )}

      {canBulk && ticked.length > 0 && (
        <BulkBar
          role={role}
          selected={ticked}
          division={source.division}
          categories={categoriesFor(categories, sharedCategoryViews(ticked))}
          busy={loading}
          onLineEntry={showSaved}
          onRunningChange={bulkRunningChanged}
          onClearSelection={clearSelection}
        />
      )}

      {rows.length > 0 && (
        <fieldset disabled={bulkRunning} className={LOCKABLE}>
          <DataGrid
            caption="MSP lines"
            columns={columns}
            rows={rows}
            shown={shown}
            state={grid}
            onChange={changeList}
            search={searchFields}
            loading={loading}
            rowClassName={r => r.closedDate !== null && 'opacity-70'}
            ticks={canBulk ? {
              selection,
              disabled: loading || bulkRunning,
              onToggleLine: lineKey => setSelection(s => toggleLine(s, lineKey)),
              onTogglePage: pageRows => setSelection(s => togglePage(pageRows, s)),
              rowLabel,
            } : undefined}
          />
        </fieldset>
      )}
    </div>
  );
}
