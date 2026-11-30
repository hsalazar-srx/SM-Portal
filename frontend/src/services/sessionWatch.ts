// With test accounts on (UAT), the portal session is a cookie that can end mid-use: 8 hours idle, the test-account list
// expiring, or a tester being taken off it. The portal then answers 401. Rather than teach every service about it, one
// wrapper around fetch notices the 401 and sends the person back to the sign-in page. The caller still gets the response.
//
// Not used with Windows sign-in only: there the browser answers a 401 itself with the Windows handshake.

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

// Sign-in calls answer for themselves on the sign-in page.
const SIGN_IN_CALL = /\/auth\/[^/?#]*([?#].*)?$/;

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export function watchForExpiredSession(inner: Fetch, onExpired: () => void): Fetch {
  return async (input, init) => {
    const response = await inner(input, init);
    if (response.status === 401 && !SIGN_IN_CALL.test(urlOf(input))) onExpired();
    return response;
  };
}
