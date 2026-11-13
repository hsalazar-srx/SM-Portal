import { describe, expect, it, vi } from 'vitest';
import { busyWaitMs, isBusy, waitFor } from './busyRetry';
import { SupplyChainError } from '@/services/supplyChainService';

const refused = (status: number, retryAfter: number | null = null) => new SupplyChainError('x', status, retryAfter);

describe('isBusy', () => {
  it('is true when the server said "busy, try again" (503) or "too many requests" (429)', () => {
    expect(isBusy(refused(503))).toBe(true);
    expect(isBusy(refused(429))).toBe(true);
  });

  it('is false for a refusal that retrying would not change, and for things that are not server answers', () => {
    expect(isBusy(refused(400))).toBe(false);
    expect(isBusy(refused(403))).toBe(false);
    expect(isBusy(refused(500))).toBe(false);
    expect(isBusy(new Error('busy'))).toBe(false);
    expect(isBusy(new TypeError('Failed to fetch'))).toBe(false);
  });
});

describe('busyWaitMs', () => {
  it('waits as long as the server asked', () => {
    expect(busyWaitMs(refused(503, 3))).toBe(3000);
    expect(busyWaitMs(refused(429, 42))).toBe(42_000);
  });

  it('waits two seconds for a busy store, and a minute for too many requests, when the server did not say', () => {
    // A 429 means the request budget (a one-minute window) is used up; trying again sooner would be refused again.
    expect(busyWaitMs(refused(503))).toBe(2000);
    expect(busyWaitMs(refused(429))).toBe(60_000);
  });

  it('never waits more than ten seconds for a busy store, or seventy for too many requests', () => {
    expect(busyWaitMs(refused(503, 600))).toBe(10_000);
    expect(busyWaitMs(refused(429, 600))).toBe(70_000);
  });
});

describe('waitFor', () => {
  it('waits the time given', async () => {
    vi.useFakeTimers();
    let done = false;

    const wait = waitFor(1000).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await wait;

    expect(done).toBe(true);
    vi.useRealTimers();
  });

  it('ends early when cancelled, without waiting out the time', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    let done = false;

    const wait = waitFor(60_000, controller.signal).then(() => { done = true; });
    controller.abort();
    await wait;

    expect(done).toBe(true);
    vi.useRealTimers();
  });
});
