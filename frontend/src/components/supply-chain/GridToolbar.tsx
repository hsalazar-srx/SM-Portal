// src/components/supply-chain/GridToolbar.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Caption } from '@/components/ui/typography';
import { activeFilterCount, clearGridFilters, setSearch, type GridState } from './gridModel';
import { formatNumber } from './rowFormat';

/** How long typing pauses before the list follows: the list is in the browser, so this only saves redrawing per key. */
const SEARCH_PAUSE_MS = 250;

/**
 * Above a Workbench list: a search box that looks in that list's own fields (`searchHint` names them), how many rows
 * match out of how many loaded, the list's own quick filters (`children`), and "Clear all filters".
 */
export default function GridToolbar({
  state, onChange, searchHint, shown, loaded, children,
}: {
  state: GridState;
  onChange: (update: (state: GridState) => GridState) => void;
  /** The fields the search looks in, e.g. "PO, item, description or supplier". */
  searchHint: string;
  /** Rows matching the search and filters. */
  shown: number;
  /** Rows loaded. */
  loaded: number;
  children?: ReactNode;
}) {
  const [text, setText] = useState(state.search);

  // Follow the state when something else changes the search (Clear all filters).
  useEffect(() => { setText(state.search); }, [state.search]);

  useEffect(() => {
    if (text === state.search) return undefined;
    const timer = window.setTimeout(() => onChange(s => setSearch(s, text)), SEARCH_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [text, state.search, onChange]);

  const active = activeFilterCount(state);

  return (
    <div className="flex flex-wrap items-end gap-md">
      <div className="w-full max-w-md">
        <Input
          type="search"
          label="Search"
          placeholder={searchHint}
          helperText={`Looks in: ${searchHint}. Every word must match.`}
          value={text}
          onChange={e => setText(e.target.value)}
        />
      </div>
      {children}
      <div className="flex flex-wrap items-center gap-sm pb-lg">
        <Caption>
          {shown === loaded ? `${formatNumber(loaded)} rows` : `${formatNumber(shown)} of ${formatNumber(loaded)} rows`}
        </Caption>
        {active > 0 && (
          <Button type="button" variant="tertiary" size="sm" onClick={() => { setText(''); onChange(clearGridFilters); }}>
            Clear all filters ({active})
          </Button>
        )}
      </div>
    </div>
  );
}
