import { describe, expect, it, vi } from 'vitest';
import { watchForExpiredSession } from './sessionWatch';

// With test accounts on, a portal session can end mid-use (8 hours idle, the test-account list expiring, or a tester
// being taken off it). Every service would then fail with its own error; instead, one check sends the person back to
// the sign-in page.

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const respond = (status: number) => vi.fn<Fetch>(() => Promise.resolve(new Response(null, { status })));

describe('watchForExpiredSession', () => {
  it('reports an ended session when a portal call answers 401', async () => {
    const onExpired = vi.fn();
    const watched = watchForExpiredSession(respond(401), onExpired);

    const response = await watched('/api/supply-chain/rows');

    expect(response.status).toBe(401);   // the caller still gets the answer
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it.each([200, 400, 403, 404, 500, 503])('ignores %i', async status => {
    const onExpired = vi.fn();
    await watchForExpiredSession(respond(status), onExpired)('/api/supply-chain/rows');

    expect(onExpired).not.toHaveBeenCalled();
  });

  it.each(['/api/auth/me', '/api/auth/login', '/api/auth/windows', 'http://localhost:5050/auth/windows'])(
    'leaves sign-in calls to the sign-in page (%s)',
    async url => {
      const onExpired = vi.fn();
      await watchForExpiredSession(respond(401), onExpired)(url);

      expect(onExpired).not.toHaveBeenCalled();
    });

  it('reads the URL from a Request too', async () => {
    const onExpired = vi.fn();
    await watchForExpiredSession(respond(401), onExpired)(new Request('http://portal.test/api/reports'));

    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('passes the call through unchanged', async () => {
    const inner = respond(200);
    const init: RequestInit = { method: 'PATCH', credentials: 'include', body: '{}' };

    await watchForExpiredSession(inner, vi.fn())('/api/supply-chain/entry', init);

    expect(inner).toHaveBeenCalledWith('/api/supply-chain/entry', init);
  });
});
