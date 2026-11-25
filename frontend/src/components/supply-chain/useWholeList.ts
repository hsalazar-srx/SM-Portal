// src/components/supply-chain/useWholeList.ts
// Uses skill: architecture/ui-ux-best-practices
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EntryField, LineEntry } from '@/services/supplyChainService';
import { withEntry, type EntryRow } from './entryEdit';
import { initialGrid, type GridState } from './gridModel';
import { isStale } from './workbenchState';

/** A whole list as the Workbench receives it (`all=true`). */
export interface WholeList<T extends EntryRow> {
  rows: T[];
  total: number;
  liveAvailable: boolean;
}

const NONE: ReadonlySet<string> = new Set();

export interface WholeListOptions {
  /** The grid as the list opens (filters a Dashboard click asked for). */
  initial?: GridState;
  /** Whether the list is the one on screen. A list shown again after STALE_AFTER_MS is read again. */
  active: boolean;
}

/**
 * Loads a Workbench list whole whenever its source changes (division, card and the like), and holds the grid's state
 * (search, filters, sort, page) for filtering it in the browser. A newer request always wins over an older one still
 * in flight. `reload(true)` asks for a fresh MOVEX read instead of the one kept for the last minute.
 *
 * Data does not go stale unseen: when the list is shown again (another list was looked at, or the browser tab comes
 * back) and it loaded more than five minutes ago, it is read again, keeping its filters. Notes being typed survive a
 * reload (EntryCell keeps an unsaved draft).
 *
 * `showSaved` puts a saved note on its row without reloading, and pins the row: it stays in view until the filters
 * change, even if the note took it out of them. `fetchList` must not change between renders: define it outside the
 * component.
 */
export function useWholeList<S, L extends WholeList<T>, T extends EntryRow>(
  source: S,
  fetchList: (source: S, refresh: boolean) => Promise<L>,
  { initial = initialGrid(), active }: WholeListOptions,
) {
  const [loaded, setLoaded] = useState<{ list: L; at: Date } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [grid, setGrid] = useState(initial);
  const [pinned, setPinned] = useState<ReadonlySet<string>>(NONE);
  const latest = useRef(0);

  const reload = useCallback(async (s: S, refresh: boolean) => {
    const id = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchList(s, refresh);
      if (id !== latest.current) return;
      setLoaded({ list, at: new Date() });
      setPinned(NONE);
    } catch (err: unknown) {
      if (id !== latest.current) return;
      setError(err instanceof Error ? err.message : 'The list could not be loaded. Please try again.');
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [fetchList]);

  useEffect(() => { void reload(source, false); }, [source, reload]);

  // Shown again, or the browser tab is back: read the list again if it is old.
  const loadedAt = loaded?.at ?? null;
  useEffect(() => {
    if (!active || loading) return undefined;
    const freshen = () => {
      if (document.visibilityState === 'visible' && isStale(loadedAt, new Date())) void reload(source, false);
    };
    freshen();
    document.addEventListener('visibilitychange', freshen);
    return () => document.removeEventListener('visibilitychange', freshen);
  }, [active, loading, loadedAt, source, reload]);

  const showSaved = useCallback((lineKey: string, field: EntryField, entry: LineEntry) => {
    setLoaded(l => (l && { ...l, list: { ...l.list, rows: withEntry(l.list.rows, lineKey, field, entry) } }));
    setPinned(p => (p.has(lineKey) ? p : new Set(p).add(lineKey)));
  }, []);

  /** A change to the grid: the list is filtered afresh, so nothing stays pinned. */
  const changeGrid = useCallback((update: (state: GridState) => GridState) => {
    setGrid(update);
    setPinned(NONE);
  }, []);

  return { loaded, error, loading, reload, showSaved, grid, changeGrid, pinned };
}
