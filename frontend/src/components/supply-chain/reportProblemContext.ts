// src/components/supply-chain/reportProblemContext.ts
// Uses skill: architecture/ui-ux-best-practices
import { createContext, useContext } from 'react';
import type { FeedbackAttach } from './feedback';

/**
 * Opens the feedback drawer with the lines a problem was seen on. Provided by the Supply Chain page, so any list can
 * offer "Report a problem with these lines" without passing a callback through every view. Null outside the page.
 */
export const ReportProblemContext = createContext<((attach: FeedbackAttach) => void) | null>(null);

export function useReportProblem(): ((attach: FeedbackAttach) => void) | null {
  return useContext(ReportProblemContext);
}
