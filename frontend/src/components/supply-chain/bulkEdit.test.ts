import { describe, expect, it, vi } from 'vitest';
import { bulkFields, planBulk, runBulk, summarizeBulk, type BulkResult } from './bulkEdit';
import {
  EntryConflictError, SupplyChainError, type EntryRequest, type LineEntry, type SavedEntry, type WorkbenchRow,
} from '@/services/supplyChainService';

const entry = (over: Partial<LineEntry> = {}): LineEntry =>
  ({ category: null, details: null, plannersNotes: null, updatedBy: null, updatedUtc: null, ...over });

const row = (n: number, over: Partial<LineEntry> = {}): WorkbenchRow =>
  ({ lineKey: `91000${n}|ITEM-${n}|1`, moOrder: `91000${n}`, item: `ITEM-${n}`, entry: entry(over) } as WorkbenchRow);

describe('bulkFields', () => {
  it('lets buyers and managers set Category and Details in bulk, and planners nothing (their Planners Notes are written line by line)', () => {
    expect(bulkFields('buyer')).toEqual(['category', 'details']);
    expect(bulkFields('manager')).toEqual(['category', 'details']);
    expect(bulkFields('planner')).toEqual([]);
  });
});

describe('planBulk', () => {
  it('makes one request per selected line, each expecting what that line showed', () => {
    const plan = planBulk([row(1), row(2, { category: 'Received' })], 'D', 'category', 'Expediting');

    expect(plan.items.map(i => i.request)).toEqual([
      { division: 'D', lineKey: '910001|ITEM-1|1', category: 'Expediting', expected: { category: null } },
      { division: 'D', lineKey: '910002|ITEM-2|1', category: 'Expediting', expected: { category: 'Received' } },
    ]);
  });

  it('names each line the way a person would find it', () => {
    expect(planBulk([row(1)], 'D', 'details', 'x').items[0].label).toBe('MO 910001, ITEM-1');
  });

  it('leaves out lines that already hold the value, and counts them', () => {
    const plan = planBulk([row(1, { category: 'Expediting' }), row(2)], 'D', 'category', 'Expediting');

    expect(plan.items.map(i => i.request.lineKey)).toEqual(['910002|ITEM-2|1']);
    expect(plan.unchanged).toBe(1);
  });

  it('clears a field with an empty string', () => {
    const plan = planBulk([row(1, { details: 'old' })], 'D', 'details', '');

    expect(plan.items[0].request).toMatchObject({ details: '', expected: { details: 'old' } });
  });
});

describe('runBulk', () => {
  const plan = (n: number) => planBulk(Array.from({ length: n }, (_, i) => row(i + 1)), 'D', 'category', 'Expediting');
  const saved = (r: EntryRequest): SavedEntry => ({ status: 'Saved', entry: entry({ category: r.category ?? null, updatedBy: 'me', updatedUtc: '2026-11-12T01:00:00' }) });
  const conflictFor = (prefix: string) => (r: EntryRequest) => {
    if (r.lineKey.startsWith(prefix)) {
      throw new EntryConflictError('changed', 'category', String.raw`SRXGLOBAL\ypkhor10`, '2026-11-12T00:30:00', entry({ category: 'Received' }));
    }
    return saved(r);
  };
  type Wait = (ms: number, signal?: AbortSignal) => Promise<void>;
  const noWait = vi.fn<Wait>(async () => {});

  it('sends the requests one after another, in order, never two at once', async () => {
    let active = 0;
    let most = 0;
    const order: string[] = [];
    const send = async (r: EntryRequest) => {
      active++; most = Math.max(most, active);
      order.push(r.lineKey);
      await Promise.resolve();
      active--;
      return saved(r);
    };

    await runBulk(plan(4), send);

    expect(most).toBe(1);
    expect(order).toEqual(['910001|ITEM-1|1', '910002|ITEM-2|1', '910003|ITEM-3|1', '910004|ITEM-4|1']);
  });

  it('counts what was saved', async () => {
    const result = await runBulk(plan(3), async r => saved(r));

    expect(result).toEqual({ saved: 3, unchanged: 0, problems: [], notTried: 0 });
  });

  it('hands over the entry the server returned for each line, so the table can update while the rest are still going', async () => {
    const onEntry = vi.fn();

    await runBulk(plan(2), async r => saved(r), { onEntry });

    expect(onEntry).toHaveBeenCalledTimes(2);
    expect(onEntry.mock.calls[0][0]).toMatchObject({ lineKey: '910001|ITEM-1|1' });
    expect(onEntry.mock.calls[0][1]).toMatchObject({ category: 'Expediting' });
  });

  it('reports progress after each line', async () => {
    const onProgress = vi.fn();

    await runBulk(plan(3), async r => saved(r), { onProgress });

    expect(onProgress.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it('counts a value the server found already there as unchanged, not saved', async () => {
    const result = await runBulk(plan(1), async r => ({ status: 'NoChange', entry: saved(r).entry }));

    expect(result).toMatchObject({ saved: 0, unchanged: 1 });
  });

  it('skips a line someone else changed, says who, and carries on with the rest', async () => {
    const result = await runBulk(plan(3), async r => conflictFor('910002')(r));

    expect(result.saved).toBe(2);
    expect(result.problems).toEqual([
      { kind: 'conflict', lineKey: '910002|ITEM-2|1', label: 'MO 910002, ITEM-2', message: 'ypkhor10 changed this at 2026-11-12 00:30 UTC.' },
    ]);
  });

  it('shows the table what the line holds now for a skipped line, so a second try is not refused on a stale value', async () => {
    const onEntry = vi.fn();

    await runBulk(plan(2), async r => conflictFor('910001')(r), { onEntry });

    expect(onEntry.mock.calls[0][0]).toMatchObject({ lineKey: '910001|ITEM-1|1' });
    expect(onEntry.mock.calls[0][1]).toMatchObject({ category: 'Received' });
  });

  it('records a refusal with the server\'s words and carries on', async () => {
    const send = async (r: EntryRequest) => {
      if (r.lineKey.startsWith('910001')) throw new Error('buyer may not change Category on this line.');
      return saved(r);
    };

    const result = await runBulk(plan(2), send);

    expect(result.saved).toBe(1);
    expect(result.problems).toEqual([
      { kind: 'failed', lineKey: '910001|ITEM-1|1', label: 'MO 910001, ITEM-1', message: 'buyer may not change Category on this line.' },
    ]);
  });

  it('stops when the network fails, since every other line would fail the same way, and says how many were not tried', async () => {
    const send = vi.fn(async (r: EntryRequest) => {
      if (r.lineKey.startsWith('910002')) throw new TypeError('Failed to fetch');
      return saved(r);
    });

    const result = await runBulk(plan(5), send);

    expect(send).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ saved: 1, notTried: 3 });
    expect(result.problems).toHaveLength(1);
  });

  it('stops when cancelled, after the line in progress, and says how many were not tried', async () => {
    const controller = new AbortController();
    const send = vi.fn(async (r: EntryRequest) => {
      if (r.lineKey.startsWith('910002')) controller.abort();
      return saved(r);
    });

    const result = await runBulk(plan(5), send, { signal: controller.signal });

    expect(send).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ saved: 2, unchanged: 0, problems: [], notTried: 3 });
  });

  it('does nothing for an empty plan', async () => {
    const send = vi.fn();

    const result = await runBulk({ items: [], unchanged: 0 }, send);

    expect(send).not.toHaveBeenCalled();
    expect(result).toEqual({ saved: 0, unchanged: 0, problems: [], notTried: 0 });
  });

  describe('when the store is busy saving someone else\'s change (503)', () => {
    const busy = (seconds: number | null = 2) => new SupplyChainError('The Workbench is busy saving someone else\'s change.', 503, seconds);

    it('waits as long as the server asked, then tries the same line once more', async () => {
      const wait = vi.fn<Wait>(async () => {});
      let first = true;
      const send = vi.fn(async (r: EntryRequest) => {
        if (first) { first = false; throw busy(3); }
        return saved(r);
      });

      const result = await runBulk(plan(2), send, { wait });

      expect(wait).toHaveBeenCalledWith(3000, undefined);
      expect(send.mock.calls.map(c => c[0].lineKey)).toEqual(['910001|ITEM-1|1', '910001|ITEM-1|1', '910002|ITEM-2|1']);
      expect(result).toEqual({ saved: 2, unchanged: 0, problems: [], notTried: 0 });
    });

    it('waits two seconds when the server did not say, and never more than ten', async () => {
      const wait = vi.fn<Wait>(async () => {});
      const run = (seconds: number | null) => {
        let first = true;
        return runBulk(plan(1), async r => { if (first) { first = false; throw busy(seconds); } return saved(r); }, { wait });
      };

      await run(null);
      await run(600);

      expect(wait.mock.calls.map(c => c[0])).toEqual([2000, 10000]);
    });

    it('gives up if it is still busy after the retry: reports the line and stops, leaving the rest untried', async () => {
      const send = vi.fn(async () => { throw busy(); });

      const result = await runBulk(plan(5), send, { wait: noWait });

      expect(send).toHaveBeenCalledTimes(2);
      expect(result.saved).toBe(0);
      expect(result.notTried).toBe(4);
      expect(result.problems).toEqual([
        { kind: 'failed', lineKey: '910001|ITEM-1|1', label: 'MO 910001, ITEM-1', message: 'The Workbench is busy saving someone else\'s change.' },
      ]);
    });

    it('treats "too many requests" (429) the same way: waits as long as asked, then tries that line again', async () => {
      const wait = vi.fn<Wait>(async () => {});
      let first = true;
      const send = vi.fn(async (r: EntryRequest) => {
        if (first) { first = false; throw new SupplyChainError('Too many requests.', 429, 42); }
        return saved(r);
      });

      const result = await runBulk(plan(2), send, { wait });

      expect(wait).toHaveBeenCalledWith(42_000, undefined);
      expect(result).toEqual({ saved: 2, unchanged: 0, problems: [], notTried: 0 });
    });

    it('does not retry after being cancelled while waiting', async () => {
      const controller = new AbortController();
      const wait = vi.fn<Wait>(async () => { controller.abort(); });
      const send = vi.fn(async () => { throw busy(); });

      const result = await runBulk(plan(3), send, { wait, signal: controller.signal });

      expect(send).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ saved: 0, unchanged: 0, problems: [], notTried: 3 });
    });

    it('treats any other server error as that line\'s own problem, with no waiting', async () => {
      const wait = vi.fn<Wait>(async () => {});
      const send = vi.fn(async (r: EntryRequest) => {
        if (r.lineKey.startsWith('910001')) throw new SupplyChainError('Could not save.', 500, null);
        return saved(r);
      });

      const result = await runBulk(plan(2), send, { wait });

      expect(wait).not.toHaveBeenCalled();
      expect(result.saved).toBe(1);
      expect(result.problems).toHaveLength(1);
    });
  });
});

describe('summarizeBulk', () => {
  const result = (over: Partial<BulkResult> = {}): BulkResult => ({ saved: 0, unchanged: 0, problems: [], notTried: 0, ...over });
  const problem = (kind: 'conflict' | 'failed') => ({ kind, lineKey: 'k', label: 'MO 1', message: 'm' });

  it('says how many were saved when everything went well', () => {
    expect(summarizeBulk(result({ saved: 3 }), 0)).toBe('Saved 3 lines.');
    expect(summarizeBulk(result({ saved: 1 }), 0)).toBe('Saved 1 line.');
  });

  it('formats a long count with a thousands separator, as everywhere else', () => {
    expect(summarizeBulk(result({ saved: 1234 }), 0)).toBe('Saved 1,234 lines.');
  });

  it('says what happened to the ones that did not save, in plain words', () => {
    expect(summarizeBulk(result({ saved: 1, problems: [problem('conflict'), problem('conflict'), problem('failed')] }), 0))
      .toBe('Saved 1 line. 2 were changed by someone else and skipped. 1 could not be saved.');
  });

  it('mentions lines that already had the value, whether the server or the plan found them', () => {
    expect(summarizeBulk(result({ saved: 1, unchanged: 1 }), 2)).toBe('Saved 1 line. 3 already had this value.');
  });

  it('does not say "Saved 0 lines" when nothing was saved', () => {
    expect(summarizeBulk(result({ problems: [problem('conflict'), problem('failed')] }), 0))
      .toBe('No lines were saved. 1 was changed by someone else and skipped. 1 could not be saved.');
  });

  it('says so when nothing needed changing', () => {
    expect(summarizeBulk(result(), 4)).toBe('Nothing to change: all 4 lines already have this value.');
    expect(summarizeBulk(result(), 1)).toBe('Nothing to change: the line already has this value.');
    expect(summarizeBulk(result(), 0)).toBe('Nothing to change.');
  });

  it('says how many were not tried when it stopped', () => {
    expect(summarizeBulk(result({ saved: 1, notTried: 3 }), 0)).toBe('Saved 1 line. Stopped: 3 lines were not changed.');
    expect(summarizeBulk(result({ saved: 1, notTried: 1, problems: [problem('failed')] }), 0))
      .toBe('Saved 1 line. 1 could not be saved. Stopped: 1 line was not changed.');
  });
});
