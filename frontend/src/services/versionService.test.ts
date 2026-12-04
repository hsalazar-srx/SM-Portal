import { afterEach, describe, expect, it, vi } from 'vitest';
import { getServerVersions } from './versionService';

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('getServerVersions', () => {
  it('asks the portal which builds are answering, with Windows credentials', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json(200, { portal: '1.0.0+4af23a7', reporting: '1.0.0+d7bfb3d' })));
    vi.stubGlobal('fetch', fetchMock);

    expect(await getServerVersions()).toEqual({ portal: '1.0.0+4af23a7', reporting: '1.0.0+d7bfb3d' });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/version$/);
    expect(init.credentials).toBe('include');
  });

  it('keeps a version it was given and drops anything that is not text', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json(200, { portal: '1.0.0+4af23a7', reporting: null }))));
    expect(await getServerVersions()).toEqual({ portal: '1.0.0+4af23a7', reporting: null });

    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json(200, { portal: 7, reporting: ['x'] }))));
    expect(await getServerVersions()).toEqual({ portal: null, reporting: null });
  });

  it.each([
    ['a refusal', () => Promise.resolve(json(401, { error: 'no' }))],
    ['no network', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('knows neither on %s, and never throws', async (_label, respond) => {
    vi.stubGlobal('fetch', vi.fn(respond));

    expect(await getServerVersions()).toEqual({ portal: null, reporting: null });
  });
});
