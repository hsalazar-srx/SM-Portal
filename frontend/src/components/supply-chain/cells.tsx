// src/components/supply-chain/cells.tsx
// Uses skill: architecture/ui-ux-best-practices
import { DASH } from './rowFormat';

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
