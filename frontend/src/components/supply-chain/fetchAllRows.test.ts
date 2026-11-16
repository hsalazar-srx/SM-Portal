import { describe, expect, it, vi } from 'vitest';
import { fetchAllRows, MAX_EXPORT_LINES } from './fetchAllRows';
import { SupplyChainError, type RowsPage, type WorkbenchRow } from '@/services/supplyChainService';

const row = (id: string) => ({ lineKey: id } as WorkbenchRow);

/** A fake server holding `keys`, answering pages of `pageSize`. */
function server(keys: string[], pageSize = 2, liveAvailable = true) {
  return vi.fn(async (page: number): Promise<RowsPage> => ({
    rows: keys.slice((page - 1) * pageSize, page * pageSize).map(row),
    total: keys.length, page, pageSize, liveAvailable, correlationId: 'c',
  }));
}

describe('fetchAllRows', () => {
  it('reads every page and puts the lines together in order', async () => {
    const fetchPage = server(['a', 'b', 'c', 'd', 'e']);

    const all = await fetchAllRows(fetchPage);

    expect(all.rows.map(r => r.lineKey)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(fetchPage.mock.calls.map(c => c[0])).toEqual([1, 2, 3]);
  });

  it('asks for one page when everything fits on it (or there is nothing), and for none beyond it', async () => {
    const one = server(['a', 'b']);
    const none = server([]);

    expect((await fetchAllRows(one)).rows).toHaveLength(2);
    expect((await fetchAllRows(none)).rows).toEqual([]);
    expect(one).toHaveBeenCalledTimes(1);
    expect(none).toHaveBeenCalledTimes(1);
  });

  it('reports progress after each page', async () => {
    const onProgress = vi.fn();

    await fetchAllRows(server(['a', 'b', 'c', 'd', 'e']), { onProgress });

    expect(onProgress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it('refuses to hand over a list that changed while it was being read, rather than a file with a line missing', async () => {
    // 'b' slid from page 1 to page 2 after page 1 was read, so 'c' was pushed off the end and is never seen.
    const fetchPage = vi.fn(async (page: number): Promise<RowsPage> => ({
      rows: (page === 1 ? ['a', 'b'] : ['b']).map(row),
      total: 3, page, pageSize: 2, liveAvailable: true, correlationId: 'c',
    }));

    await expect(fetchAllRows(fetchPage)).rejects.toThrow('The list changed while it was being read. Please try again.');
  });

  it('is fine when every line was seen, even if one was seen twice because it moved between pages', async () => {
    const fetchPage = vi.fn(async (page: number): Promise<RowsPage> => ({
      rows: (page === 1 ? ['a', 'b'] : ['b', 'c']).map(row),
      total: 3, page, pageSize: 2, liveAvailable: true, correlationId: 'c',
    }));

    expect((await fetchAllRows(fetchPage)).rows.map(r => r.lineKey)).toEqual(['a', 'b', 'c']);
  });

  it('says MOVEX was unavailable if any page said so, because those lines have no ETA or OK/NG', async () => {
    const fetchPage = vi.fn(async (page: number): Promise<RowsPage> => ({
      rows: [row(`k${page}`)], total: 3, page, pageSize: 1, liveAvailable: page !== 2, correlationId: 'c',
    }));

    expect((await fetchAllRows(fetchPage)).liveAvailable).toBe(false);
    expect((await fetchAllRows(server(['a', 'b', 'c']))).liveAvailable).toBe(true);
  });

  it('refuses a download that is too big, after the first page tells it so, without reading the rest', async () => {
    const fetchPage = vi.fn(async (page: number): Promise<RowsPage> => ({
      rows: [row('a')], total: MAX_EXPORT_LINES + 5000, page, pageSize: 100, liveAvailable: true, correlationId: 'c',
    }));

    await expect(fetchAllRows(fetchPage)).rejects.toThrow('Too many lines to download (25,000). Narrow the filters to 20,000 or fewer.');
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('stops when cancelled, between pages, and does not read the pages after', async () => {
    const controller = new AbortController();
    const fetchPage = server(['a', 'b', 'c', 'd', 'e', 'f']);
    const onProgress = vi.fn((loaded: number) => { if (loaded === 1) controller.abort(); });

    await expect(fetchAllRows(fetchPage, { signal: controller.signal, onProgress })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('passes the cancel signal on to each request, so a request in flight is dropped too', async () => {
    const controller = new AbortController();
    const fetchPage = vi.fn(async (...args: [page: number, signal?: AbortSignal]): Promise<RowsPage> => ({
      rows: [], total: 0, page: args[0], pageSize: 100, liveAvailable: true, correlationId: 'c',
    }));

    await fetchAllRows(fetchPage, { signal: controller.signal });

    expect(fetchPage.mock.calls[0][1]).toBe(controller.signal);
  });

  describe('when the server says "too many requests" or "busy"', () => {
    type Wait = (ms: number, signal?: AbortSignal) => Promise<void>;
    const tooMany = () => new SupplyChainError('Too many requests. Please retry after 42 seconds.', 429, 42);

    /** A server that refuses the first attempt at `page` with `error`, then answers normally. */
    function refusingOnce(keys: string[], page: number, error: Error) {
      const inner = server(keys);
      let refused = false;
      return vi.fn(async (...args: [page: number, signal?: AbortSignal]) => {
        if (args[0] === page && !refused) { refused = true; throw error; }
        return inner(args[0]);
      });
    }

    it('waits as long as it asked, then reads that page again, and carries on', async () => {
      const wait = vi.fn<Wait>(async () => {});
      const fetchPage = refusingOnce(['a', 'b', 'c', 'd', 'e'], 2, tooMany());

      const all = await fetchAllRows(fetchPage, { wait });

      expect(wait).toHaveBeenCalledWith(42_000, undefined);
      expect(all.rows.map(r => r.lineKey)).toEqual(['a', 'b', 'c', 'd', 'e']);
      expect(fetchPage.mock.calls.map(c => c[0])).toEqual([1, 2, 2, 3]);
    });

    it('says it is waiting, and for how long, so the person is not left looking at a stuck counter', async () => {
      const onWait = vi.fn();

      await fetchAllRows(refusingOnce(['a', 'b', 'c'], 1, tooMany()), { wait: async () => {}, onWait });

      expect(onWait).toHaveBeenCalledWith(42_000);
    });

    it('also waits out a busy store (503)', async () => {
      const wait = vi.fn<Wait>(async () => {});

      await fetchAllRows(refusingOnce(['a', 'b', 'c'], 2, new SupplyChainError('busy', 503, null)), { wait });

      expect(wait).toHaveBeenCalledWith(2000, undefined);
    });

    it('gives up if the same page is refused again after the wait, so nothing partial is downloaded', async () => {
      const fetchPage = vi.fn(async () => { throw tooMany(); });

      await expect(fetchAllRows(fetchPage, { wait: async () => {} })).rejects.toThrow('Too many requests');
      expect(fetchPage).toHaveBeenCalledTimes(2);
    });

    it('does not wait for a refusal that waiting would not change', async () => {
      const wait = vi.fn<Wait>(async () => {});
      const fetchPage = vi.fn(async () => { throw new SupplyChainError('not allowed', 403, null); });

      await expect(fetchAllRows(fetchPage, { wait })).rejects.toThrow('not allowed');
      expect(wait).not.toHaveBeenCalled();
      expect(fetchPage).toHaveBeenCalledTimes(1);
    });

    it('stops at once if cancelled while waiting', async () => {
      const controller = new AbortController();
      const wait = vi.fn<Wait>(async () => { controller.abort(); });
      const fetchPage = refusingOnce(['a', 'b', 'c', 'd', 'e'], 2, tooMany());

      await expect(fetchAllRows(fetchPage, { wait, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
      expect(fetchPage.mock.calls.map(c => c[0])).toEqual([1, 2]);
    });
  });

  it('lets a failed page through, so nothing partial is downloaded', async () => {
    const fetchPage = vi.fn(async (page: number): Promise<RowsPage> => {
      if (page === 2) throw new Error('The Workbench is temporarily unavailable.');
      return { rows: [row('a')], total: 3, page, pageSize: 1, liveAvailable: true, correlationId: 'c' };
    });

    await expect(fetchAllRows(fetchPage)).rejects.toThrow('temporarily unavailable');
  });
});
