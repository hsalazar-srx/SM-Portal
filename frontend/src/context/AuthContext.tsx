import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import authService, { AuthResponse } from '@/services/authService';
import { watchForExpiredSession } from '@/services/sessionWatch';
import { UserContext, AuthContextType } from '@/types/auth';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserContext | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // UAT only: test accounts next to Windows sign-in. Off means Windows sign-in exactly as before.
  const [testUsers, setTestUsers] = useState(false);

  const accept = useCallback((response: AuthResponse) => {
    const userContext = authService.parseUserContext(response);
    setUser(userContext);
    sessionStorage.setItem('user', JSON.stringify(userContext));
  }, []);

  // Check if user is already authenticated on mount
  useEffect(() => {
    const checkAuth = async () => {
      try {
        setIsLoading(true);
        const mode = await authService.getMode();
        setTestUsers(mode.testUsers);
        if (mode.testUsers) {
          // Never asks for Windows credentials here: on a PC outside SRXGLOBAL that would open a login dialog.
          const response = await authService.me();
          if (response) accept(response);
          else setUser(null);
        } else {
          accept(await authService.testAuthentication());
        }
      } catch (err) {
        console.log('[AuthContext] User not authenticated');
        setUser(null);
        setError(null); // Not an error if not logged in
      } finally {
        setIsLoading(false);
      }
    };

    checkAuth();
  }, [accept]);

  // With test accounts on, a session can end mid-use; a 401 from any portal call returns the person to the sign-in page.
  useEffect(() => {
    if (!testUsers || !user) return;
    const original = window.fetch;
    window.fetch = watchForExpiredSession(original.bind(window), () => {
      sessionStorage.removeItem('user');
      setUser(null);
      setError('Your session has ended. Please sign in again.');
    });
    return () => {
      window.fetch = original;
    };
  }, [testUsers, user]);

  // Sign-in attempts leave isLoading alone: it swaps the whole page for a spinner, which would reset the sign-in form.
  // The sign-in page shows its own progress and the attempt's error.
  const run = async (attempt: () => Promise<AuthResponse>) => {
    setError(null);
    try {
      accept(await attempt());
    } catch (err) {
      setUser(null);
      throw err;
    }
  };

  const signIn = () =>
    run(() => (testUsers ? authService.signInWindows() : authService.testAuthentication()));

  const loginWithPassword = (name: string, password: string) =>
    run(() => authService.login(name, password));

  const signOut = async () => {
    try {
      setIsLoading(true);
      await authService.signOut(testUsers);
      setUser(null);
    } catch (err: any) {
      setError(err.message || 'Sign out failed');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, error, testUsers, signIn, loginWithPassword, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
