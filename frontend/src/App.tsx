// src/App.tsx
// Implements: architecture/ui-ux-best-practices
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { isTestAccount } from '@/services/authService';
import SignIn from './components/SignIn';
import WelcomePage from './components/WelcomePage';
import ComponentShowcase from './components/ComponentShowcase';
import InvoicesPage from './components/InvoicesPage';
import ExchangeRatePage from './components/ExchangeRatePage';
import ReportsPage from './components/ReportsPage';
import SupplyChainPage from './components/SupplyChainPage';
import NewVersionBanner from './components/NewVersionBanner';

export default function App() {
  const { user, isLoading } = useAuth();

  // Show loading state while checking auth
  if (isLoading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-primary mb-4"></div>
          <p className="text-muted-foreground">Authenticating...</p>
        </div>
      </div>
    );
  }

  // Public routes (no auth required)
  if (!user?.authenticated) {
    return <SignIn />;
  }

  // Supply-Chain-only people reach Supply Chain and Reports; test accounts Supply Chain only. Their other paths fall
  // through to the home page. The portal refuses them there anyway.
  const allModules = !user.supplyChainOnly;
  const reports = !isTestAccount(user);

  // Protected routes (auth required)
  return (
    <>
      <Routes>
        <Route path="/" element={<WelcomePage />} />
        {allModules && <Route path="/components" element={<ComponentShowcase />} />}
        {allModules && <Route path="/invoices" element={<InvoicesPage />} />}
        {allModules && <Route path="/exchange-rates" element={<ExchangeRatePage />} />}
        {reports && <Route path="/reports" element={<ReportsPage />} />}
        <Route path="/supply-chain" element={<SupplyChainPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <NewVersionBanner />
    </>
  );
}
