// src/components/supply-chain/fetchAllRows.ts
// Uses skill: architecture/ui-ux-best-practices
import type { RowsPage, WorkbenchRow } from '@/services/supplyChainService';
import { busyWaitMs, isBusy, waitFor } from './busyRetry';
import { formatNumber } from './rowFormat';
import { pageCount } from './workbenchState';

/** The most lines one download will gather. Past this the person is asked to narrow the filters. */
export const MAX_EXPORT_LINES = 20_000;

export interface AllRows {
  rows: WorkbenchRow[];
  /** False if MOVEX could not be read for any page: PO status, ETA and OK/NG are then unknown for those lines. */
  liveAvailable: boolean;
}

/**
 * Every line of the current view, read page by page (the server returns at most 100 a page). The first page says how
 * many there are, so a download that is too big is refused before the rest is read. Cancelling stops between pages
 * and drops the request in flight. If the server says "not now" for a page (too many requests, or busy) it waits as
 * long as it asked and reads that page once more. Nothing partial is ever returned: a page that fails fails the whole
 * read, and so does a list that changed while it was being read (a line that slid from one page to the next is read
 * twice and listed once, but another pushed off the end is missed, and the count then falls short of the total).
 */
export async function fetchAllRows(
  fetchPage: (page: number, signal?: AbortSignal) => Promise<RowsPage>,
  options: {
    signal?: AbortSignal;
    onProgress?: (pagesRead: number, pages: number) => void;
    /** Called with the wait, in milliseconds, before a refused page is read again. */
    onWait?: (ms: number) => void;
    wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
  } = {},
): Promise<AllRows> {
  const { signal, onProgress, onWait, wait = waitFor } = options;
  const byKey = new Map<string, WorkbenchRow>();
  let expected = 0;
  let pages = 1;
  let liveAvailable = true;

  async function readPage(page: number): Promise<RowsPage> {
    try {
      return await fetchPage(page, signal);
    } catch (error: unknown) {
      if (!isBusy(error)) throw error;
      const ms = busyWaitMs(error);
      onWait?.(ms);
      await wait(ms, signal);
      signal?.throwIfAborted();
      return fetchPage(page, signal);
    }
  }

  for (let page = 1; page <= pages; page++) {
    signal?.throwIfAborted();
    const result = await readPage(page);

    if (page === 1) {
      expected = result.total;
      if (expected > MAX_EXPORT_LINES) {
        throw new Error(
          `Too many lines to download (${formatNumber(expected)}). Narrow the filters to ${formatNumber(MAX_EXPORT_LINES)} or fewer.`);
      }
      pages = pageCount(expected, result.pageSize);
    }

    result.rows.forEach(r => { if (!byKey.has(r.lineKey)) byKey.set(r.lineKey, r); });
    liveAvailable &&= result.liveAvailable;
    onProgress?.(page, pages);
  }

  if (byKey.size !== expected) throw new Error('The list changed while it was being read. Please try again.');
  return { rows: [...byKey.values()], liveAvailable };
}
