export interface UserContext {
  authenticated: boolean;
  identity: string; // "DOMAIN\username"
  displayName: string;
  email: string;
  roles: string[];
  authType: string;
  /** Limited to the Supply Chain module and Reports (test accounts: Supply Chain only). The portal enforces it. */
  supplyChainOnly: boolean;
}

export interface AuthContextType {
  user: UserContext | null;
  isLoading: boolean;
  error: string | null;
  /** UAT only: the sign-in page also offers test accounts next to Windows sign-in. */
  testUsers: boolean;
  /** Sign in with Windows. */
  signIn: () => Promise<void>;
  /** Sign in with a test account (only when testUsers is true). */
  loginWithPassword: (name: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}
