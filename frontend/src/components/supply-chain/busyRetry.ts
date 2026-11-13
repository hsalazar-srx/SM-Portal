// src/components/supply-chain/busyRetry.ts
// Uses skill: architecture/ui-ux-best-practices
import { SupplyChainError } from '@/services/supplyChainService';

/**
 * The server said "not now" rather than "no": the store is busy saving someone else's change (503), or this person
 * has used up their request budget for the minute (429, which a long download or a big bulk edit can). Nothing of the
 * request was applied, so asking again after a wait is safe. Any other refusal (not allowed, not found, a fault) is
 * not something waiting would change.
 */
export function isBusy(error: unknown): error is SupplyChainError {
  return error instanceof SupplyChainError && (error.status === 503 || error.status === 429);
}

/**
 * How long to wait before asking again: as long as the server said, otherwise a short while for a busy store and a
 * minute for a used-up budget (it refills each minute, so asking sooner would be refused again). Never longer than
 * the caps, so a surprising answer cannot park the screen for ever.
 */
export function busyWaitMs(error: unknown): number {
  const budgetUsedUp = error instanceof SupplyChainError && error.status === 429;
  const [fallbackSeconds, maxSeconds] = budgetUsedUp ? [60, 70] : [2, 10];
  const askedSeconds = error instanceof SupplyChainError && error.retryAfter ? error.retryAfter : fallbackSeconds;
  return Math.min(askedSeconds, maxSeconds) * 1000;
}

/** Waits, ending early if cancelled (the caller then checks the signal). */
export function waitFor(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}
