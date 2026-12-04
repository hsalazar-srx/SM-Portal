// src/components/supply-chain/workbenchState.ts
// Uses skill: architecture/ui-ux-best-practices
import type { CardKey, SupplyChainRole } from '@/services/supplyChainService';
import { initialGrid, type GridState } from './gridModel';

/** Melbourne. Johor Bahru (L) follows once the module is proven. */
export const DEFAULT_DIVISION = 'D';

/** What a click on the Dashboard asks the Workbench to open on. */
export interface WorkbenchPreset {
  card?: CardKey;
  buyer?: string;
}

/**
 * The Workbench's row types: what a buyer works from. Two tabs since 2026-12-04 (Ruwani's feedback): the Open PO actions
 * are on the MSP lines, and open PO lines on no MSP line are "PO only" rows there.
 */
export type RowType = 'ppw' | 'msp';

export const ROW_TYPES: readonly { id: RowType; label: string }[] = [
  { id: 'ppw', label: 'PPW planned buys' },
  { id: 'msp', label: 'MSP lines' },
];

/**
 * Where the Workbench opens. Buyers start their day on the PPW (purchasing, 2026-11-18), so they open on planned buys;
 * planners and managers open on MSP lines. A click on the Dashboard (a card or a buyer) is about MSP lines, so it opens
 * there for everyone.
 */
export function defaultRowType(role: SupplyChainRole, preset?: WorkbenchPreset): RowType {
  if (preset?.card || preset?.buyer) return 'msp';
  return role === 'buyer' ? 'ppw' : 'msp';
}

/**
 * Which MSP lines are loaded from the server. Everything else (column filters, search, sort, paging) happens in the
 * browser on the loaded list, as in Excel. A card stays a server question because the server's own card definition
 * also gives the card's count.
 */
export interface MspSource {
  division: string;
  card: CardKey | null;
  includeGone: boolean;
  /** Also the open PO lines on no MSP line ("PO only"). Shown by default; a card leaves them out. */
  includePoOnly: boolean;
}

export function initialMspSource(division: string = DEFAULT_DIVISION, preset?: WorkbenchPreset): MspSource {
  return { division, card: preset?.card ?? null, includeGone: false, includePoOnly: true };
}

/** Clicking a card shows only its lines; clicking the active card again shows everything. */
export function toggleCard(source: MspSource, card: CardKey): MspSource {
  return { ...source, card: source.card === card ? null : card };
}

/**
 * The query string for GET /supply-chain/rows: the whole list, and the card, gone lines and PO-only lines when set.
 * PO-only lines are not asked for with a card: cards count MSP lines, and the server would leave them out anyway.
 */
export function toRowsParams(source: MspSource, refresh = false): Record<string, string> {
  const params: Record<string, string> = { division: source.division, all: 'true' };
  if (source.card) params.card = source.card;
  if (source.includeGone) params.includeGone = 'true';
  if (source.includePoOnly && !source.card) params.includePoOnly = 'true';
  if (refresh) params.refresh = 'true';
  return params;
}

/** The MSP grid as it opens: in the server's order (oldest MO start first), filtered to a Dashboard click's buyer. */
export function initialMspGrid(preset?: WorkbenchPreset): GridState {
  return initialGrid(preset?.buyer ? { filters: { buyer: { type: 'values', values: [preset.buyer] } } } : {});
}

/**
 * How old a list may be when it is shown again (another list was looked at, or the browser tab was away) before it is
 * read again. MOVEX answers are kept 60 s on the server and other people's notes arrive only with a reload, so a list
 * left open all morning would otherwise show the morning's data.
 */
export const STALE_AFTER_MS = 5 * 60_000;

export function isStale(loadedAt: Date | null, now: Date): boolean {
  return loadedAt !== null && now.getTime() - loadedAt.getTime() >= STALE_AFTER_MS;
}

/** The query string for the live list (PPW planned buys): the division's whole list. */
export function toListParams(division: string, refresh = false): Record<string, string> {
  return refresh ? { division, all: 'true', refresh: 'true' } : { division, all: 'true' };
}
