// src/components/supply-chain/cells.tsx
// Uses skill: architecture/ui-ux-best-practices
import { Badge } from '@/components/ui/badge';
import type { EntryField, LineEntry } from '@/services/supplyChainService';
import { DASH, fieldUpdated } from './rowFormat';

/** A secondary value, greyed; a dash when there is none. */
export const muted = (text: string | null | undefined) => <span className="text-text-weak">{text ?? DASH}</span>;

/** A cell that may hold long text: cut to the column, with the whole text on hover. */
export const clipped = (text: string | null | undefined, width: string) => (
  <span className={`block truncate ${width}`} title={text ?? undefined}>{text ?? DASH}</span>
);

/** A code (item, PO line, MO) with an optional description underneath. */
export const codeWithText = (code: string, text: string | null | undefined) => (
  <>
    <span className="font-mono whitespace-nowrap">{code}</span>
    {text && <span className="block max-w-[16rem] truncate text-xs text-text-weak" title={text}>{text}</span>}
  </>
);

/** The day a written field was last changed, small under its cell; who and when on hover, and for a screen reader. */
export const fieldStamp = (entry: LineEntry, field: EntryField) => {
  const shown = fieldUpdated(entry, field);
  return shown && (
    <span className="block whitespace-nowrap text-xs text-text-weak" title={shown.title}>
      {shown.text}<span className="sr-only">. {shown.title}</span>
    </span>
  );
};

const ORDER_KINDS = {
  PLO: { title: 'Plan order: a MOVEX purchase proposal, not yet a PO', variant: 'neutral' },
  PO: { title: 'Purchase order', variant: 'primary' },
} as const;

/**
 * A plan order or PO number with its kind in front. Both are 7-digit MOVEX numbers that buyers found easy to confuse
 * (purchasing feedback, 2026-12-02); the label tells them apart without any MOVEX change. Only the screen shows it:
 * downloads, sorting and filters keep the bare number.
 */
export const orderNumber = (kind: keyof typeof ORDER_KINDS, number: string | number) => (
  <div className="flex items-center gap-xs whitespace-nowrap">
    <Badge size="sm" variant={ORDER_KINDS[kind].variant}>
      <abbr className="no-underline" title={ORDER_KINDS[kind].title}>{kind}</abbr>
    </Badge>
    <span className="font-mono">{number}</span>
  </div>
);
