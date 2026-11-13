// src/components/supply-chain/DownloadButton.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import supplyChainService from '@/services/supplyChainService';
import { exportRowsToExcel } from '@/utils/exportToExcel';
import { exportFileName, toExportRows } from './exportRows';
import { fetchAllRows } from './fetchAllRows';
import { formatNumber, lineCount } from './rowFormat';
import { MAX_PAGE_SIZE, toRowsParams, type WorkbenchState } from './workbenchState';

type Progress =
  | { kind: 'idle' }
  | { kind: 'reading'; pagesRead: number; pages: number }
  | { kind: 'waiting'; seconds: number }
  | { kind: 'building' }
  | { kind: 'done'; lines: number; movexUnavailable: boolean }
  | { kind: 'failed'; message: string };

/**
 * "Download Excel": every line of the current view (the cards and filters in force, in the order shown), not only the
 * page on screen. It reads the view page by page with progress and a Cancel button, then builds the file in the
 * browser. Nothing is downloaded if any page fails or the list changes while it is read. The PO status, ETA and
 * OK / NG in the file are the live values as of this moment, kept for up to a minute like the screen.
 */
export default function DownloadButton({ state, disabled }: { state: WorkbenchState; disabled: boolean }) {
  const [progress, setProgress] = useState<Progress>({ kind: 'idle' });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function download() {
    const abort = new AbortController();
    controller.current = abort;
    setProgress({ kind: 'reading', pagesRead: 0, pages: 1 });
    try {
      const all = await fetchAllRows(
        (page, signal) => supplyChainService.getRows(toRowsParams({ ...state, page, pageSize: MAX_PAGE_SIZE }), signal),
        {
          signal: abort.signal,
          onProgress: (pagesRead, pages) => setProgress({ kind: 'reading', pagesRead, pages }),
          onWait: ms => setProgress({ kind: 'waiting', seconds: Math.ceil(ms / 1000) }),
        },
      );
      // Building a big file freezes the page for a moment: say so first, and let the message appear.
      setProgress({ kind: 'building' });
      await new Promise(resolve => setTimeout(resolve, 0));
      exportRowsToExcel(toExportRows(all.rows), 'Workbench', exportFileName(new Date()));
      setProgress({ kind: 'done', lines: all.rows.length, movexUnavailable: !all.liveAvailable });
    } catch (err: unknown) {
      setProgress(abort.signal.aborted
        ? { kind: 'idle' }
        : { kind: 'failed', message: err instanceof Error ? err.message : 'The download could not be prepared. Please try again.' });
    }
  }

  const reading = progress.kind === 'reading' || progress.kind === 'waiting';
  const working = reading || progress.kind === 'building';

  return (
    <div className="flex flex-wrap items-center gap-sm">
      {progress.kind === 'reading' && (
        <span role="status" className="text-xs text-text-weak">
          Preparing the file: {formatNumber(progress.pagesRead)} of {formatNumber(progress.pages)} pages…
        </span>
      )}
      {progress.kind === 'waiting' && (
        <span role="status" className="text-xs text-text-weak">
          The server asked for a pause (too many requests). Continuing in about {formatNumber(progress.seconds)} seconds…
        </span>
      )}
      {progress.kind === 'building' && <span role="status" className="text-xs text-text-weak">Building the file…</span>}
      {progress.kind === 'done' && (
        <span role="status" className="text-xs text-text-weak">
          Downloaded {lineCount(progress.lines)}.
          {progress.movexUnavailable && ' MOVEX could not be read, so PO status, ETA and OK / NG show ? in the file.'}
        </span>
      )}
      {progress.kind === 'failed' && <span role="alert" className="text-xs text-error">{progress.message}</span>}

      {reading ? (
        <Button variant="tertiary" size="sm" onClick={() => controller.current?.abort()}>Cancel</Button>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => void download()} disabled={disabled || working}>Download Excel</Button>
      )}
    </div>
  );
}
