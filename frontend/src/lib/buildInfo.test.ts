import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILD, buildLabel, buildVersion, builtText, fetchServedBuild, isSameBuild, parseBuild, type BuildInfo } from './buildInfo';

const RELEASE: BuildInfo = { version: '0.2.0', commit: '4af23a7', dirty: false, built: '2026-12-04T00:40:00Z' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BUILD', () => {
  it('is a development build when the bundler stamped nothing (tests, a bare dev server)', () => {
    expect(BUILD).toEqual({ version: 'dev', commit: 'dev', dirty: false, built: '' });
  });
});

describe('buildVersion', () => {
  it('is the version and commit, as the servers write theirs', () => {
    expect(buildVersion(RELEASE)).toBe('0.2.0+4af23a7');
  });

  it('marks a build made with changes not committed, so it is never mistaken for the commit', () => {
    expect(buildVersion({ ...RELEASE, dirty: true })).toBe('0.2.0+4af23a7-dirty');
  });
});

describe('buildLabel', () => {
  it('reads as a version with its commit', () => {
    expect(buildLabel(RELEASE)).toBe('v0.2.0 (4af23a7)');
  });

  it('says when it was built with local changes', () => {
    expect(buildLabel({ ...RELEASE, dirty: true })).toBe('v0.2.0 (4af23a7, local changes)');
  });

  it('names a development build as such', () => {
    expect(buildLabel(BUILD)).toBe('development build');
  });
});

describe('builtText', () => {
  it('gives the build time in UTC', () => {
    expect(builtText(RELEASE)).toBe('Built 2026-12-04 00:40 UTC');
  });

  it('is empty when the time is unknown', () => {
    expect(builtText(BUILD)).toBe('');
  });
});

describe('parseBuild', () => {
  it('reads a served version file', () => {
    expect(parseBuild({ ...RELEASE, extra: 1 })).toEqual(RELEASE);
  });

  it.each([null, 'text', [], { version: '0.2.0' }, { ...RELEASE, dirty: 'no' }])('refuses %j', value => {
    expect(parseBuild(value)).toBeNull();
  });
});

describe('isSameBuild', () => {
  it('is the same build when commit, local changes and build time all match', () => {
    expect(isSameBuild(RELEASE, { ...RELEASE })).toBe(true);
  });

  it.each([
    ['another commit', { commit: '9999999' }],
    ['the same commit rebuilt with local changes', { dirty: true }],
    ['the same commit built again later', { built: '2026-12-05T00:00:00Z' }],
  ])('is a different build for %s', (_label, change) => {
    expect(isSameBuild(RELEASE, { ...RELEASE, ...change })).toBe(false);
  });
});

describe('fetchServedBuild', () => {
  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }

  it('asks for version.json without any cache, so a new deploy is seen at once', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json(RELEASE)));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchServedBuild()).toEqual(RELEASE);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/version\.json\?t=\d+$/);
    expect(init.cache).toBe('no-store');
  });

  it.each([
    ['a missing file', () => Promise.resolve(json({}, 404))],
    ['the dev server answering with the page', () => Promise.resolve(new Response('<!doctype html>', { status: 200 }))],
    ['no network', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('is null for %s, never an error', async (_label, respond) => {
    vi.stubGlobal('fetch', vi.fn(respond));

    expect(await fetchServedBuild()).toBeNull();
  });
});
