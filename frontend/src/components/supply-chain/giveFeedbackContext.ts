// src/components/supply-chain/giveFeedbackContext.ts
// Uses skill: architecture/ui-ux-best-practices
import { createContext, useContext } from 'react';
import type { FeedbackAttach } from './feedback';

/**
 * Opens the feedback panel with the lines the feedback is about. Provided by the Supply Chain page, so any list can
 * offer "Give feedback on these lines" without passing a callback through every view. Null outside the page.
 */
export const GiveFeedbackContext = createContext<((attach: FeedbackAttach) => void) | null>(null);

export function useGiveFeedback(): ((attach: FeedbackAttach) => void) | null {
  return useContext(GiveFeedbackContext);
}
