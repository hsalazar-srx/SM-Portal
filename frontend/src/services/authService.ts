import { UserContext } from '@/types/auth';

const API_BASE = (import.meta as any).env.VITE_API_URL || 'http://localhost:5050';

export interface AuthResponse {
  authenticated: boolean;
  identity: string;
  claims: Array<{ type: string; value: string }>;
  authType: string;
  /** Limited to the Supply Chain module (and Reports, unless a test account). Absent from an older portal. */
  supplyChainOnly?: boolean;
}

/** Whether the sign-in page offers test accounts (UAT only) next to Windows sign-in. */
export interface SignInMode {
  testUsers: boolean;
}

/**
 * Whether the person signed in with a UAT test account. Test accounts are Supply Chain only and, unlike other
 * Supply-Chain-only people, get no Reports either (the portal refuses them).
 */
export function isTestAccount(user: UserContext | null): boolean {
  return user?.authType === 'TestUser';
}

async function failure(res: Response, fallback: string): Promise<Error> {
  try {
    const body = await res.json();
    if (body && typeof body.error === 'string' && body.error.trim()) return new Error(body.error);
  } catch {
    // no JSON body: use the fallback
  }
  return new Error(`${fallback} (${res.status})`);
}

class AuthService {
  /**
   * Windows sign-in only (test accounts off): the browser does the Windows handshake on this call, as before.
   */
  async testAuthentication(): Promise<AuthResponse> {
    try {
      const res = await fetch(`${API_BASE}/auth/test`, {
        method: 'GET',
        credentials: 'include', // Include Windows Auth cookies
      });

      if (!res.ok) {
        throw new Error(`Authentication failed: ${res.status} ${res.statusText}`);
      }

      return await res.json();
    } catch (err) {
      console.error('[AuthService] Authentication error:', err);
      throw err;
    }
  }

  /**
   * Whether test accounts are on. Anything other than a clear yes means Windows sign-in only, as before: an older
   * portal, a network error, or a PC that Windows sign-in turns away all land there.
   */
  async getMode(): Promise<SignInMode> {
    try {
      const res = await fetch(`${API_BASE}/auth/mode`, { method: 'GET', credentials: 'include' });
      if (!res.ok) return { testUsers: false };
      const body = await res.json();
      return { testUsers: body?.testUsers === true };
    } catch {
      return { testUsers: false };
    }
  }

  /** Who is signed in, or null. With test accounts on, this never asks the browser for Windows credentials. */
  async me(): Promise<AuthResponse | null> {
    const res = await fetch(`${API_BASE}/auth/me`, { method: 'GET', credentials: 'include' });
    if (!res.ok) throw await failure(res, 'Could not check who is signed in');
    const body = await res.json();
    return body?.authenticated === true ? (body as AuthResponse) : null;
  }

  /** Test accounts on: sign in with Windows. The browser does the handshake here, and the portal keeps the session. */
  async signInWindows(): Promise<AuthResponse> {
    const res = await fetch(`${API_BASE}/auth/windows`, { method: 'GET', credentials: 'include' });
    if (!res.ok) throw await failure(res, 'Windows sign-in failed');
    return res.json();
  }

  /** Test accounts on: sign in with a test account. */
  async login(name: string, password: string): Promise<AuthResponse> {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, password }),
    });
    if (!res.ok) throw await failure(res, 'Sign-in failed');
    return res.json();
  }

  /**
   * Sign out. With test accounts on, the portal ends its session; with Windows sign-in only there is no session to end.
   * Always clears what the browser keeps, even if the portal cannot be reached.
   */
  async signOut(testUsers: boolean): Promise<void> {
    try {
      if (testUsers) await fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' });
    } catch (err) {
      console.error('[AuthService] Sign out error:', err);
    } finally {
      globalThis.sessionStorage?.removeItem('user');
    }
  }

  /**
   * Parse claims to extract user info and roles.
   */
  parseUserContext(response: AuthResponse): UserContext {
    const roles = response.claims
      .filter(c => c.type.includes('role') || c.type === 'groups')
      .map(c => c.value);

    const email = response.claims.find(c => c.type.includes('email'))?.value || '';
    const displayName = response.claims.find(c => c.type.includes('name'))?.value ||
                       response.identity.split('\\')[1] || // Extract username from DOMAIN\username
                       'User';

    return {
      authenticated: response.authenticated,
      identity: response.identity,
      displayName,
      email,
      roles,
      authType: response.authType,
      supplyChainOnly: response.supplyChainOnly === true,
    };
  }
}

export default new AuthService();
