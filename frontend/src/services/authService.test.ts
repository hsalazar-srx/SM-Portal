import { afterEach, describe, expect, it, vi } from 'vitest';
import authService, { isTestAccount } from './authService';

// Sign-in. Test users off: Windows sign-in via /auth/test, as before. Test users on (UAT): the page reads /auth/mode and
// /auth/me, then signs in with Windows (/auth/windows) or a test account (/auth/login).

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function stubFetch(respond: (url: string, init: RequestInit) => Promise<Response>) {
  const fetchMock = vi.fn(respond);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function call(fetchMock: ReturnType<typeof stubFetch>, index = 0) {
  return fetchMock.mock.calls[index] as unknown as [string, RequestInit];
}

const signedIn = {
  authenticated: true,
  identity: 'UAT\\kmei',
  claims: [{ type: 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name', value: 'UAT\\kmei' }],
  authType: 'TestUser',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('authService.getMode', () => {
  it('reads whether test accounts are offered', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { testUsers: true })));

    expect(await authService.getMode()).toEqual({ testUsers: true });
    const [url, init] = call(fetchMock);
    expect(url).toMatch(/\/auth\/mode$/);
    expect(init.credentials).toBe('include');
  });

  it.each([
    ['the server cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['an older portal without the endpoint', () => Promise.resolve(json(404, {}))],
    ['an answer that is not a yes', () => Promise.resolve(json(200, { testUsers: 'true' }))],
  ])('falls back to Windows sign-in only when %s', async (_label, respond) => {
    stubFetch(respond);

    expect(await authService.getMode()).toEqual({ testUsers: false });
  });
});

describe('authService.me', () => {
  it('returns the signed-in person', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, signedIn)));

    expect(await authService.me()).toEqual(signedIn);
    expect(call(fetchMock)[0]).toMatch(/\/auth\/me$/);
  });

  it('returns null when nobody is signed in', async () => {
    stubFetch(() => Promise.resolve(json(200, { authenticated: false })));

    expect(await authService.me()).toBeNull();
  });
});

describe('authService.signInWindows', () => {
  it('asks the portal to sign in with Windows and keep the session', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { ...signedIn, identity: 'SRXGLOBAL\\someone' })));

    expect((await authService.signInWindows()).identity).toBe('SRXGLOBAL\\someone');
    const [url, init] = call(fetchMock);
    expect(url).toMatch(/\/auth\/windows$/);
    expect(init.credentials).toBe('include');
  });

  it('explains a failed Windows sign-in', async () => {
    stubFetch(() => Promise.resolve(json(401, {})));

    await expect(authService.signInWindows()).rejects.toThrow(/Windows sign-in failed/);
  });
});

describe('authService.login', () => {
  it('posts the name and password as JSON, with credentials so the session cookie is kept', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, signedIn)));

    expect(await authService.login('kmei', 'pw-1')).toEqual(signedIn);
    const [url, init] = call(fetchMock);
    expect(url).toMatch(/\/auth\/login$/);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({ name: 'kmei', password: 'pw-1' });
  });

  it('shows the server\'s message for a wrong password', async () => {
    stubFetch(() => Promise.resolve(json(400, { error: 'The user name or password is wrong.', code: 'INVALID_CREDENTIALS' })));

    await expect(authService.login('kmei', 'wrong')).rejects.toThrow('The user name or password is wrong.');
  });

  it('gives a plain message when the server sends no explanation', async () => {
    stubFetch(() => Promise.resolve(new Response('', { status: 500 })));

    await expect(authService.login('kmei', 'pw-1')).rejects.toThrow(/Sign-in failed/);
  });
});

describe('authService.parseUserContext supplyChainOnly', () => {
  // Supply-Chain-only people (test accounts, and people whose only roles are Supply Chain ones) get Supply Chain and,
  // unless a test account, Reports. The portal decides; an older portal that does not say means every module.
  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])('reads supplyChainOnly %s as %s', (sent, expected) => {
    expect(authService.parseUserContext({ ...signedIn, supplyChainOnly: sent }).supplyChainOnly).toBe(expected);
  });
});

describe('isTestAccount', () => {
  // Test accounts reach the Supply Chain module only; the home page and routes hide the rest.
  it('is true for a test account and false for Windows sign-in or nobody', () => {
    expect(isTestAccount(authService.parseUserContext(signedIn))).toBe(true);
    expect(isTestAccount(authService.parseUserContext({ ...signedIn, identity: 'SRXGLOBAL\\someone', authType: 'Negotiate' }))).toBe(false);
    expect(isTestAccount(null)).toBe(false);
  });
});

describe('authService.signOut', () => {
  it('ends the portal session when test accounts are on', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(new Response(null, { status: 204 })));

    await authService.signOut(true);

    const [url, init] = call(fetchMock);
    expect(url).toMatch(/\/auth\/logout$/);
    expect(init.method).toBe('POST');
  });

  it('calls nothing with Windows sign-in only, as before', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(new Response(null, { status: 204 })));

    await authService.signOut(false);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('still signs out locally when the server cannot be reached', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    await expect(authService.signOut(true)).resolves.toBeUndefined();
  });
});
