// src/components/supply-chain/bulkEdit.ts
// Uses skill: architecture/ui-ux-best-practices
import {
  SupplyChainError, type EntryField, type EntryRequest, type LineEntry, type SavedEntry, type SupplyChainRole,
  type WorkbenchRow,
} from '@/services/supplyChainService';
import { buildEntryRequest, editableFields, isNetworkError, statusOfError } from './entryEdit';
import { lineCount } from './rowFormat';

/** The fields a bulk edit can set (Planners Notes are the planners' own and are not bulk-edited). */
export type BulkField = Extract<EntryField, 'category' | 'details'>;

/** What a role may set in bulk: whatever it may edit, except Planners Notes. None for a planner. */
export function bulkFields(role: SupplyChainRole): BulkField[] {
  return editableFields(role).filter((f): f is BulkField => f === 'category' || f === 'details');
}

/** One line's save in a bulk edit, with a name a person can find it by. */
export interface BulkItem {
  lineKey: string;
  label: string;
  request: EntryRequest;
}

export interface BulkPlan {
  items: BulkItem[];
  /** Selected lines that already hold the value, so need no save. */
  unchanged: number;
}

/** A line that was not saved, and why, in words for the person. */
export interface BulkProblem {
  kind: 'conflict' | 'failed';
  lineKey: string;
  label: string;
  message: string;
}

export interface BulkResult {
  saved: number;
  /** Lines the server found already holding the value. */
  unchanged: number;
  problems: BulkProblem[];
  /** Lines never attempted because the run was cancelled, the network failed, or the store stayed busy. */
  notTried: number;
}

/**
 * One save per selected line. Each carries what that line showed as `expected`, so a line someone else has changed
 * since is skipped and reported instead of being overwritten: a bulk edit is many saves, each as careful as one made
 * by hand.
 */
export function planBulk(rows: readonly WorkbenchRow[], division: string, field: BulkField, value: string): BulkPlan {
  const items: BulkItem[] = [];
  let unchanged = 0;
  for (const row of rows) {
    const request = buildEntryRequest(division, row.lineKey, field, value, row.entry[field]);
    if (request) items.push({ lineKey: row.lineKey, label: `MO ${row.moOrder}, ${row.item}`, request });
    else unchanged++;
  }
  return { items, unchanged };
}

type Attempt =
  | { kind: 'saved'; entry: LineEntry }
  | { kind: 'unchanged'; entry: LineEntry }
  | { kind: 'conflict'; message: string; entry: LineEntry }
  | { kind: 'failed'; message: string; error: unknown };

async function attempt(item: BulkItem, send: (request: EntryRequest) => Promise<SavedEntry>): Promise<Attempt> {
  try {
    const saved = await send(item.request);
    return saved.status === 'Saved' ? { kind: 'saved', entry: saved.entry } : { kind: 'unchanged', entry: saved.entry };
  } catch (error: unknown) {
    const status = statusOfError(error, item.request);
    return status.kind === 'conflict'
      ? { kind: 'conflict', message: status.message, entry: status.theirs }
      : { kind: 'failed', message: status.message, error };
  }
}

/** A 503 from the server: it is busy saving someone else's change and nothing of this request was applied. */
const isBusy = (error: unknown) => error instanceof SupplyChainError && error.status === 503;

const DEFAULT_BUSY_WAIT_SECONDS = 2;
const MAX_BUSY_WAIT_SECONDS = 10;

const busyWaitMs = (error: unknown) =>
  Math.min((error instanceof SupplyChainError && error.retryAfter) || DEFAULT_BUSY_WAIT_SECONDS, MAX_BUSY_WAIT_SECONDS) * 1000;

/** Waits, ending early if cancelled. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}

/**
 * Sends the saves one after another (never two at once: they write to the same store, and the order is easy to
 * follow in the audit log).
 *  - A conflict or a refusal on one line is recorded and the run carries on. For a conflict the line's current entry
 *    goes to `onEntry`, so the table shows what is there now.
 *  - If the store is busy (503) the run waits as long as the server asked and tries that line once more; if it is
 *    still busy the line is reported and the run stops, since the next ones would meet the same.
 *  - A network failure stops the run, since every other line would fail the same way.
 *  - Cancelling stops it after the line in progress.
 */
export async function runBulk(
  plan: BulkPlan,
  send: (request: EntryRequest) => Promise<SavedEntry>,
  options: {
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
    /** A line's entry as the server has it: after a save, or when a conflict showed what is there now. */
    onEntry?: (item: BulkItem, entry: LineEntry) => void;
    wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
  } = {},
): Promise<BulkResult> {
  const { signal, onProgress, onEntry, wait = sleep } = options;
  const result: BulkResult = { saved: 0, unchanged: 0, problems: [], notTried: 0 };
  let handled = 0;

  for (const item of plan.items) {
    if (signal?.aborted) break;

    let outcome = await attempt(item, send);
    if (outcome.kind === 'failed' && isBusy(outcome.error)) {
      await wait(busyWaitMs(outcome.error), signal);
      if (signal?.aborted) break;
      outcome = await attempt(item, send);
    }

    handled++;
    if (outcome.kind === 'saved' || outcome.kind === 'unchanged') result[outcome.kind]++;
    else result.problems.push({ kind: outcome.kind, lineKey: item.lineKey, label: item.label, message: outcome.message });
    if (outcome.kind !== 'failed') onEntry?.(item, outcome.entry);
    onProgress?.(handled, plan.items.length);

    if (outcome.kind === 'failed' && (isNetworkError(outcome.error) || isBusy(outcome.error))) break;
  }

  result.notTried = plan.items.length - handled;
  return result;
}

/** What happened, in plain words, for the message under the bulk bar. */
export function summarizeBulk(result: BulkResult, plannedUnchanged: number): string {
  const unchanged = result.unchanged + plannedUnchanged;
  const conflicts = result.problems.filter(p => p.kind === 'conflict').length;
  const failed = result.problems.length - conflicts;

  if (result.saved === 0 && result.unchanged === 0 && result.problems.length === 0 && result.notTried === 0) {
    return unchanged === 0
      ? 'Nothing to change.'
      : `Nothing to change: ${unchanged === 1 ? 'the line already has' : `all ${lineCount(unchanged)} already have`} this value.`;
  }

  const parts = [result.saved > 0 ? `Saved ${lineCount(result.saved)}.` : 'No lines were saved.'];
  if (unchanged > 0) parts.push(`${unchanged} already had this value.`);
  if (conflicts > 0) parts.push(`${conflicts} ${conflicts === 1 ? 'was' : 'were'} changed by someone else and skipped.`);
  if (failed > 0) parts.push(`${failed} could not be saved.`);
  if (result.notTried > 0) {
    parts.push(`Stopped: ${result.notTried === 1 ? '1 line was' : `${lineCount(result.notTried)} were`} not changed.`);
  }
  return parts.join(' ');
}
