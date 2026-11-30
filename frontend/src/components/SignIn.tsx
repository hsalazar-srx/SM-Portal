import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardHeaderStrip, CardBody } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { H1, Body, Caption, Code } from '@/components/ui/typography';

export default function SignIn() {
  // `error` here is only "your session has ended"; each attempt's own error is kept below, under the form that was used.
  const { signIn, loginWithPassword, testUsers, error } = useAuth();
  const [busy, setBusy] = useState<'windows' | 'test' | null>(null);
  const [localError, setLocalError] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [testError, setTestError] = useState('');
  const isLoading = busy !== null;

  const attempt = async (
    which: 'windows' | 'test', signInWith: () => Promise<void>, onError: (message: string) => void,
  ) => {
    setLocalError('');
    setTestError('');
    setBusy(which);
    try {
      await signInWith();
      // Navigation to welcome page handled by App component
    } catch (err) {
      onError((err instanceof Error && err.message) || 'Sign-in failed. Please try again.');
      setBusy(null);
    }
  };

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    return attempt('windows', signIn, setLocalError);
  };

  const handleTestLogin = (e: React.FormEvent) => {
    e.preventDefault();
    return attempt('test', () => loginWithPassword(name.trim(), password), message => {
      setTestError(message);
      setPassword('');
    });
  };

  const windowsError = localError || (testError ? '' : error);

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-primary-100 to-primary-200 flex items-center justify-center px-sm py-md md:py-lg">
      <div className="w-full max-w-md animate-fadeIn">
        {/* Logo/Header */}
        <div className="text-center mb-lg md:mb-xl">
          <H1 className="text-primary m-0 mb-sm tracking-tight font-bold text-3xl md:text-4xl">
            Scanfil APAC Portal
          </H1>
          <Body className="text-text-weak opacity-90 text-sm md:text-base">
            Enterprise Integration Gateway
          </Body>
        </div>

        {/* Sign In Card */}
        <Card className="shadow-lg border border-primary-200 bg-bg">
          <CardHeaderStrip 
            title="Windows Authentication"
          />
          <CardBody className="space-y-md">
            <form onSubmit={handleSignIn} className="space-y-md">
              <Alert 
                kind="info" 
                title="ℹ️ How it works"
              >
                This portal uses <strong>Windows Active Directory</strong> for authentication. 
                Click <strong>Sign In</strong> to authenticate with your AD credentials.
              </Alert>

              <Button 
                type="submit" 
                className="w-full bg-primary hover:bg-primary-700 text-white font-semibold py-sm px-md rounded-md transition-all duration-normal shadow-md hover:shadow-lg"
                disabled={isLoading}
              >
                {busy === 'windows' ? (
                  <span className="flex items-center justify-center gap-xs">
                    <span className="animate-spin">⏳</span>
                    <span className="hidden sm:inline">Signing in...</span>
                    <span className="sm:hidden">Signing...</span>
                  </span>
                ) : (
                  <>
                    <span className="hidden sm:inline">Sign In with Windows AD</span>
                    <span className="sm:hidden">Sign In</span>
                  </>
                )}
              </Button>

              {windowsError && (
                <Alert
                  kind="danger"
                  title="❌ Authentication Failed"
                >
                  {windowsError}
                </Alert>
              )}

              <div className="pt-md border-t border-outline space-y-sm">
                <Caption className="text-xs flex gap-sm items-start text-text-weak">
                  <span className="text-sm flex-shrink-0">💡</span>
                  <span>
                    Make sure you're connected to the <strong>corporate network</strong> or <strong>VPN</strong> 
                    for Windows AD authentication to work.
                  </span>
                </Caption>
                <Caption className="text-xs flex gap-sm items-start text-text-weak">
                  <span className="text-sm">🔒</span>
                  <span>
                    Your authentication is handled securely by the backend 
                    using <strong>Negotiate</strong> (Kerberos/NTLM).
                  </span>
                </Caption>
              </div>
            </form>
          </CardBody>
        </Card>

        {/* UAT only: test accounts for testers Windows sign-in cannot let in */}
        {testUsers && (
          <Card className="mt-md shadow-lg border border-primary-200 bg-bg">
            <CardHeaderStrip title="Test account (UAT)" />
            <CardBody>
              <form onSubmit={handleTestLogin} className="space-y-md">
                <Body className="text-sm text-text-weak m-0">
                  No Windows account on SRXGLOBAL? Sign in with the test account you were given.
                </Body>
                <Input
                  label="User name"
                  name="username"
                  autoComplete="username"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  disabled={isLoading}
                  required
                />
                <Input
                  label="Password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  disabled={isLoading}
                  required
                />
                <Button
                  type="submit"
                  variant="secondary"
                  className="w-full"
                  disabled={isLoading || !name.trim() || !password}
                >
                  {busy === 'test' ? 'Signing in...' : 'Sign in with test account'}
                </Button>
                {testError && (
                  <Alert kind="danger" title="❌ Sign-in failed">
                    {testError}
                  </Alert>
                )}
              </form>
            </CardBody>
          </Card>
        )}

        {/* Support Footer */}
        <div className="mt-lg text-center">
          <Caption className="text-text-weak">
            Need help? Contact <Code className="text-error">itstaff_corp@srxglobal.com</Code>
          </Caption>
        </div>
      </div>
    </div>
  );
}
