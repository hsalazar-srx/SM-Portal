// src/components/supply-chain/DownloadButton.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { exportRowsToExcel } from '@/utils/exportToExcel';
import type { ExportRow } from './exportRows';
import { lineCount } from './rowFormat';

/** What to download: the rows as the list shows them, and how to lay them out in the sheet. */
export interface DownloadSource<T> {
  /** Every row that matches the search and filters, in the order shown (not only the page on screen). */
  rows: () => readonly T[];
  toSheet: (rows: readonly T[]) => ExportRow[];
  sheetName: string;
  fileName: (now: Date) => string;
  /** Said after a download made while MOVEX could not be read; null when that cannot happen. */
  unavailableNote: string | null;
}

type Progress =
  | { kind: 'idle' }
  | { kind: 'building' }
  | { kind: 'done'; lines: number }
  | { kind: 'failed'; message: string };

/**
 * "Download Excel": what the list shows, as Excel would save a filtered sheet: every matching row in the order shown,
 * in the layout the list's old export had. The list is already in the browser, so nothing is fetched again.
 */
export default function DownloadButton<T>({
  source, disabled, movexUnavailable, label = 'Download Excel',
}: { source: DownloadSource<T>; disabled: boolean; movexUnavailable: boolean; label?: string }) {
  const [progress, setProgress] = useState<Progress>({ kind: 'idle' });

  async function download() {
    // Building a big file freezes the page for a moment: say so first, and let the message appear.
    setProgress({ kind: 'building' });
    await new Promise(resolve => setTimeout(resolve, 0));
    try {
      // The count is the sheet's: a layout may leave rows out (the supplier report leaves out POs not yet sent).
      const sheet = source.toSheet(source.rows());
      exportRowsToExcel(sheet, source.sheetName, source.fileName(new Date()));
      setProgress({ kind: 'done', lines: sheet.length });
    } catch (err: unknown) {
      setProgress({ kind: 'failed', message: err instanceof Error ? err.message : 'The file could not be built. Please try again.' });
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-sm">
      {progress.kind === 'building' && <span role="status" className="text-xs text-text-weak">Building the file…</span>}
      {progress.kind === 'done' && (
        <span role="status" className="text-xs text-text-weak">
          Downloaded {lineCount(progress.lines)}.
          {movexUnavailable && source.unavailableNote && ` ${source.unavailableNote}`}
        </span>
      )}
      {progress.kind === 'failed' && <span role="alert" className="text-xs text-error">{progress.message}</span>}
      <Button variant="secondary" size="sm" onClick={() => void download()} disabled={disabled || progress.kind === 'building'}>
        {label}
      </Button>
    </div>
  );
}
