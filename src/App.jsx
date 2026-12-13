import React, { Component, Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation, Navigate } from 'react-router-dom';
import Login from './components/Login';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/useAuth';
import './index.css';

const FleetDashboard = lazy(() => import('./components/FleetDashboard'));
const MachineUtilization = lazy(() => import('./components/MachineUtilization'));
const DataInsights = lazy(() => import('./components/DataInsights'));
const WifiDashboard = lazy(() => import('./components/WifiDashboard'));
const PayLedgerDashboard = lazy(() => import('./components/PayLedgerDashboard'));
const Gstr2aDashboard = lazy(() => import('./components/Gstr2aDashboard'));

function ProtectedRoute({ children }) {
  const { session } = useAuth();
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

class ViewErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('View render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex-1 flex items-center justify-center p-6 bg-slate-50">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8 max-w-md w-full text-center space-y-4">
            <h1 className="text-xl font-bold text-slate-900">Unable to display view</h1>
            <p className="text-sm text-slate-600">
              A temporary rendering error occurred. Reload this view to continue.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-900 font-bold text-sm shadow-sm border border-yellow-500/40 transition-colors cursor-pointer"
            >
              Reload View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function NotFoundView() {
  return (
    <div className="flex-1 flex items-center justify-center p-6 bg-slate-50">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8 max-w-md w-full text-center space-y-4">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">404</p>
        <h1 className="text-2xl font-bold text-slate-900">Page Not Found</h1>
        <p className="text-sm text-slate-600">
          The route you opened does not exist in OpenLiveLink.
        </p>
        <Link
          to="/"
          className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-900 font-bold text-sm shadow-sm border border-yellow-500/40 transition-colors cursor-pointer"
        >
          Back to Event Map
        </Link>
      </div>
    </div>
  );
}

const STATUS_LABELS = {
  '/': 'Event Map',
  '/utilization': 'Machine Utilization',
  '/insights': 'Data Insights',
  '/wifi': 'Wi-Fi Usage',
  '/ledger': 'Payment Ledger',
  '/gstr2a': 'GSTR-2A',
};

function MainLayout() {
  const location = useLocation();
  const currentPath = location.pathname;
  const { signOut } = useAuth();
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const navItems = [
    { path: '/', label: 'FLEET' },
    { path: '/wifi', label: 'WI-FI' },
    { path: '/ledger', label: 'ACCOUNTS' },
  ];

  const isFleetSection =
    currentPath === '/' || currentPath === '/utilization' || currentPath === '/insights';
  const isAccountsSection = currentPath === '/ledger' || currentPath === '/gstr2a';

  useEffect(() => {
    const pageTitle = STATUS_LABELS[currentPath];
    document.title = pageTitle ? `${pageTitle} — OpenLiveLink` : 'Page Not Found — OpenLiveLink';
  }, [currentPath]);

  return (
    <div className="flex flex-col h-dvh bg-slate-50 font-sans text-slate-800 selection:bg-yellow-400 selection:text-slate-900">
      {/* Shared Navigation Header */}
      <header className="bg-white border-b border-slate-200 px-3 md:px-6 py-2.5 md:py-4 flex flex-col md:flex-row justify-between md:items-center gap-2 md:gap-0 z-10 sticky top-0 shadow-sm shrink-0">
        <div className="flex justify-between items-center w-full md:w-auto">
          <Link
            to="/"
            className="text-lg md:text-2xl font-black tracking-tight text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-500"
          >
            OpenLiveLink<span className="text-yellow-500">.</span>
          </Link>
          <div className="flex items-center gap-2.5 md:hidden">
            <span
              className={`w-2 h-2 rounded-full ${
                isOnline
                  ? 'bg-emerald-500 motion-safe:animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.6)]'
                  : 'bg-amber-500'
              }`}
              title={isOnline ? 'Online' : 'Offline'}
              aria-hidden="true"
            />
            {!isOnline && (
              <span className="text-[11px] font-bold text-amber-700">Offline</span>
            )}
            <button
              type="button"
              onClick={signOut}
              className="px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors border border-slate-200 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
        <div className="flex justify-between items-center w-full md:w-auto">
          <nav
            aria-label="Primary sections"
            className="flex w-full md:w-auto gap-1.5 md:gap-3 text-xs md:text-sm font-semibold text-slate-600"
          >
            {navItems.map((item) => {
              const isActive =
                item.path === '/'
                  ? isFleetSection
                  : item.path === '/ledger'
                    ? isAccountsSection
                    : currentPath === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex-1 md:flex-none text-center px-3 md:px-4 py-1.5 rounded-full transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                    isActive
                      ? 'bg-yellow-400 text-slate-900 font-bold shadow-sm border border-yellow-500/40'
                      : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="hidden md:flex items-center gap-4 ml-6 border-l border-slate-200 pl-6">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  isOnline
                    ? 'bg-emerald-500 motion-safe:animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.6)]'
                    : 'bg-amber-500'
                }`}
                title={isOnline ? 'Online' : 'Offline'}
                aria-hidden="true"
              />
              <span className="text-sm font-semibold text-slate-700 whitespace-nowrap">
                {isOnline ? STATUS_LABELS[currentPath] || 'Not Found' : 'Offline'}
              </span>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors border border-slate-200 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Fleet Sub-Navigation */}
      {isFleetSection && (
        <nav
          aria-label="Fleet views"
          className="bg-slate-100/90 border-b border-slate-200 px-3 md:px-6 py-2 grid grid-cols-3 md:flex md:items-center gap-1.5 md:gap-2 shrink-0"
        >
          <Link
            to="/"
            aria-current={currentPath === '/' ? 'page' : undefined}
            className={`px-2 md:px-3 py-2 md:py-1.5 rounded-lg text-xs sm:text-sm md:text-xs font-semibold text-center transition-all truncate focus-visible:outline-2 focus-visible:outline-yellow-500 ${
              currentPath === '/'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            Event Map
          </Link>
          <Link
            to="/utilization"
            aria-current={currentPath === '/utilization' ? 'page' : undefined}
            className={`px-2 md:px-3 py-2 md:py-1.5 rounded-lg text-xs sm:text-sm md:text-xs font-semibold text-center transition-all truncate focus-visible:outline-2 focus-visible:outline-yellow-500 ${
              currentPath === '/utilization'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            Utilization
          </Link>
          <Link
            to="/insights"
            aria-current={currentPath === '/insights' ? 'page' : undefined}
            className={`px-2 md:px-3 py-2 md:py-1.5 rounded-lg text-xs sm:text-sm md:text-xs font-semibold text-center transition-all truncate focus-visible:outline-2 focus-visible:outline-yellow-500 ${
              currentPath === '/insights'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            Data Insights
          </Link>
        </nav>
      )}

      {/* Accounts Sub-Navigation */}
      {isAccountsSection && (
        <nav
          aria-label="Accounts views"
          className="bg-slate-100/90 border-b border-slate-200 px-3 md:px-6 py-2 grid grid-cols-2 md:flex md:items-center gap-1.5 md:gap-2 shrink-0"
        >
          <Link
            to="/ledger"
            aria-current={currentPath === '/ledger' ? 'page' : undefined}
            className={`px-2 md:px-3 py-2 md:py-1.5 rounded-lg text-xs sm:text-sm md:text-xs font-semibold text-center transition-all truncate focus-visible:outline-2 focus-visible:outline-yellow-500 ${
              currentPath === '/ledger'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            Payment Ledger
          </Link>
          <Link
            to="/gstr2a"
            aria-current={currentPath === '/gstr2a' ? 'page' : undefined}
            className={`px-2 md:px-3 py-2 md:py-1.5 rounded-lg text-xs sm:text-sm md:text-xs font-semibold text-center transition-all truncate focus-visible:outline-2 focus-visible:outline-yellow-500 ${
              currentPath === '/gstr2a'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            GSTR-2A
          </Link>
        </nav>
      )}

      {/* Main Content Router */}
      <main className="flex-1 overflow-hidden relative flex">
        <ViewErrorBoundary key={currentPath}>
          <Suspense
            fallback={
              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-sm font-medium text-slate-600">
                <div className="w-6 h-6 rounded-full border-2 border-slate-300 border-t-yellow-500 animate-spin" />
                <span>Loading view...</span>
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<FleetDashboard />} />
              <Route path="/utilization" element={<MachineUtilization />} />
              <Route path="/insights" element={<DataInsights />} />
              <Route path="/wifi" element={<WifiDashboard />} />
              <Route path="/ledger" element={<PayLedgerDashboard />} />
              <Route path="/gstr2a" element={<Gstr2aDashboard />} />
              <Route path="*" element={<NotFoundView />} />
            </Routes>
          </Suspense>
        </ViewErrorBoundary>
      </main>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*" element={
            <ProtectedRoute>
              <MainLayout />
            </ProtectedRoute>
          } />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
