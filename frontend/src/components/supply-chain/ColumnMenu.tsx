// src/components/supply-chain/ColumnMenu.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import {
  BLANK, choiceFromFilter, filterFromChoice, keyLabel, valueOptions,
  type ColumnFilter, type ColumnKind, type FilterChoice, type GridField,
} from './gridModel';
import { formatNumber } from './rowFormat';

/** More values than this are not drawn at once; typing in the list's search narrows it. */
const MAX_LISTED = 500;
const WIDTH = 320;

const SORT_LABELS: Record<ColumnKind, [string, string]> = {
  text: ['Sort A to Z', 'Sort Z to A'],
  number: ['Sort smallest to largest', 'Sort largest to smallest'],
  date: ['Sort oldest to newest', 'Sort newest to oldest'],
};

const INPUT =
  'w-full rounded-md border border-outline bg-bg px-sm py-xs text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';

/** About how tall the menu is with a full value list, so it opens where it fits whole. */
const FULL_HEIGHT = 480;

/**
 * Below the heading when the whole menu fits there, otherwise on the side with more room (it scrolls inside if
 * that is still too little); never off the side of the window.
 */
function placement(anchor: DOMRect): CSSProperties {
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - WIDTH - 8));
  const below = window.innerHeight - anchor.bottom - 12;
  const above = anchor.top - 12;
  return below >= FULL_HEIGHT || below >= above
    ? { left, top: anchor.bottom + 4, maxHeight: below }
    : { left, bottom: window.innerHeight - anchor.top + 4, maxHeight: above };
}

/**
 * A column heading's menu, like Excel's AutoFilter: sort the list, filter by a condition (contains, or from / to for
 * numbers and dates), or tick the values to keep. The value list holds what the other columns' filters leave, with a
 * count each, and has its own search: with text in it, OK keeps only the matching values that are ticked, as in Excel.
 * OK applies; Cancel, Escape or a click elsewhere leaves the filter as it was.
 */
export default function ColumnMenu<T>({
  field, rows, filter, anchor, onApply, onSort, onClose,
}: {
  field: GridField<T>;
  /** The rows the value list is built from: the list with every other column's filter applied. */
  rows: readonly T[];
  filter: ColumnFilter | undefined;
  /** The heading's funnel button: the menu opens under it and follows it. */
  anchor: HTMLElement;
  onApply: (filter: ColumnFilter | null) => void;
  onSort: (descending: boolean) => void;
  onClose: () => void;
}) {
  const options = useMemo(() => valueOptions(rows, field), [rows, field]);
  const allKeys = useMemo(() => options.map(o => o.key), [options]);
  const [choice, setChoice] = useState<FilterChoice>(() => choiceFromFilter(filter, allKeys));
  const [find, setFind] = useState('');
  const menu = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const visible = useMemo(() => {
    const text = find.trim().toLowerCase();
    return text ? options.filter(o => keyLabel(o.key).toLowerCase().includes(text)) : options;
  }, [options, find]);
  const visibleTicked = visible.filter(o => choice.ticked.has(o.key)).length;

  // Focus moves into the menu (without scrolling the page). Escape or a click elsewhere closes it.
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true });
    const outside = (e: Event) => { if (!menu.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener('mousedown', outside);
    return () => window.removeEventListener('mousedown', outside);
  }, [onClose]);

  // The menu follows its heading when the page or the table scrolls, or the window is resized.
  const [rect, setRect] = useState(() => anchor.getBoundingClientRect());
  useEffect(() => {
    let frame = 0;
    const follow = (e: Event) => {
      if (e.target instanceof Node && menu.current?.contains(e.target)) return;   // the value list's own scrolling
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setRect(anchor.getBoundingClientRect()));
    };
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [anchor]);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  }

  function tick(key: string) {
    setChoice(c => {
      const ticked = new Set(c.ticked);
      if (!ticked.delete(key)) ticked.add(key);
      return { ...c, ticked };
    });
  }

  /** "(Select all)": ticks every value shown (all of them, or the search's matches), or unticks them if all are ticked. */
  function tickAll() {
    setChoice(c => {
      const ticked = new Set(c.ticked);
      const on = visibleTicked < visible.length;
      for (const o of visible) {
        if (on) ticked.add(o.key);
        else ticked.delete(o.key);
      }
      return { ...c, ticked };
    });
  }

  function ok() {
    // With a search in the list, only its ticked matches are kept (Excel's "Select All Search Results").
    const ticked = find.trim() ? new Set(visible.filter(o => choice.ticked.has(o.key)).map(o => o.key)) : choice.ticked;
    onApply(filterFromChoice(field.kind, allKeys, { ...choice, ticked }));
  }

  const condition = field.kind === 'text'
    ? (
      <label className="block space-y-xs text-xs text-text-weak">
        Contains
        <input className={INPUT} value={choice.contains} placeholder="Any text"
          onChange={e => setChoice(c => ({ ...c, contains: e.target.value }))}
          onKeyDown={e => { if (e.key === 'Enter') ok(); }} />
      </label>
    )
    : (
      <div className="grid grid-cols-2 gap-sm">
        {(['from', 'to'] as const).map(end => (
          <label key={end} className="block space-y-xs text-xs text-text-weak">
            {end === 'from' ? 'From' : 'To'}
            <input className={INPUT} type={field.kind === 'date' ? 'date' : 'number'} value={choice[end]}
              onChange={e => setChoice(c => ({ ...c, [end]: e.target.value }))}
              onKeyDown={e => { if (e.key === 'Enter') ok(); }} />
          </label>
        ))}
      </div>
    );

  const [ascending, descending] = SORT_LABELS[field.kind];
  const optionLabel = (key: string) => (key !== BLANK && field.kind === 'number' ? formatNumber(Number(key)) : keyLabel(key));

  return createPortal(
    <div
      ref={menu}
      role="dialog"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      style={{ position: 'fixed', width: WIDTH, ...placement(rect) }}
      className="z-50 overflow-auto rounded-md border border-outline bg-bg p-md text-sm shadow-lg"
    >
      <p id={titleId} className="mb-sm font-semibold">{field.label}</p>

      <div className="flex flex-col items-start border-b border-outline pb-sm">
        <button type="button" className="py-xs hover:underline" onClick={() => onSort(false)}>{ascending}</button>
        <button type="button" className="py-xs hover:underline" onClick={() => onSort(true)}>{descending}</button>
        {filter && (
          <button type="button" className="py-xs text-error hover:underline" onClick={() => onApply(null)}>
            Clear filter from “{field.label}”
          </button>
        )}
      </div>

      <div className="space-y-xs border-b border-outline py-sm">
        <p className="text-xs font-medium">Filter by condition</p>
        {condition}
      </div>

      <div className="space-y-xs pt-sm">
        <p className="text-xs font-medium">Filter by values</p>
        <input className={INPUT} type="search" placeholder="Search the values" aria-label={`Search the values of ${field.label}`}
          value={find} onChange={e => setFind(e.target.value)} />
        <div className="max-h-56 overflow-auto rounded-md border border-outline p-xs">
          <label className="flex items-center gap-sm px-xs py-[2px] font-medium">
            <input
              type="checkbox"
              checked={visible.length > 0 && visibleTicked === visible.length}
              ref={el => { if (el) el.indeterminate = visibleTicked > 0 && visibleTicked < visible.length; }}
              onChange={tickAll}
            />
            {find.trim() ? '(Select all search results)' : '(Select all)'}
          </label>
          {visible.slice(0, MAX_LISTED).map(o => (
            <label key={o.key} className="flex items-center gap-sm px-xs py-[2px] hover:bg-surface">
              <input type="checkbox" checked={choice.ticked.has(o.key)} onChange={() => tick(o.key)} />
              <span className="flex-1 truncate" title={optionLabel(o.key)}>{optionLabel(o.key)}</span>
              <span className="text-xs text-text-weak tabular-nums">{formatNumber(o.count)}</span>
            </label>
          ))}
          {visible.length === 0 && <p className="px-xs py-xs text-xs text-text-weak">No values match.</p>}
        </div>
        {visible.length > MAX_LISTED && (
          <p className="text-xs text-text-weak">
            Showing the first {formatNumber(MAX_LISTED)} of {formatNumber(visible.length)} values. Type above to narrow the list.
          </p>
        )}
      </div>

      <div className="mt-md flex justify-end gap-sm">
        <Button type="button" variant="tertiary" size="sm" onClick={onClose}>Cancel</Button>
        <Button type="button" variant="primary" size="sm" onClick={ok}>OK</Button>
      </div>
    </div>,
    document.body,
  );
}
