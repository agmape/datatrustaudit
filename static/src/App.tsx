import { lazy, ReactNode, Suspense, useEffect, useRef } from 'react';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { I18nProvider } from '@/context/I18nContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { AdminRoute, ProtectedRoute } from '@/components/RouteGuards';
import { RunProvider } from '@/features/run/RunContext';
import { LoadingBlock } from '@/components/app/States';
import Index from './pages/Index';
import AuthPage from './pages/Auth';
import AuthCallback from './pages/AuthCallback';
import NotFound from './pages/NotFound';

// The public page loads first; the signed-in area, the report and admin are split into their own chunks.
const Overview = lazy(() => import('./pages/app/Overview'));
const Diagnostics = lazy(() => import('./pages/app/Diagnostics'));
const ActionPlanPage = lazy(() => import('./pages/app/ActionPlanPage'));
const HistoryPage = lazy(() => import('./pages/app/HistoryPage'));
const ComparePage = lazy(() => import('./pages/app/ComparePage'));
const IntegrationsPage = lazy(() => import('./pages/app/IntegrationsPage'));
const AuditView = lazy(() => import('./pages/AuditView'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const AdminPage = lazy(() => import('./pages/Admin'));
const Demo = lazy(() => import('./pages/Demo'));

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });

// Legacy URLs keep working: /settings -> /configuracoes, /audit/:id -> /auditorias/:id
const LegacyAudit = () => { const { pathname } = useLocation(); return <Navigate to={pathname.replace('/audit/', '/auditorias/')} replace />; };

/** Cached audits belong to one account: drop them when the signed-in user changes or signs out. */
function CacheIsolation() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const uid = session?.user.id ?? null;
  const prev = useRef(uid);
  useEffect(() => { if (prev.current !== uid) qc.clear(); prev.current = uid; }, [uid, qc]);
  return null;
}

const Page = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<div className="ui-page"><div className="mx-auto max-w-5xl p-6"><LoadingBlock rows={3} /></div></div>}>{children}</Suspense>
);

// Provider order matters: language and theme first, then the session (which needs only the API client).
const App = () => (
  <ThemeProvider>
    <I18nProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <CacheIsolation />
          <TooltipProvider>
            <Toaster />
            <BrowserRouter>
              <RunProvider>
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/demonstracao" element={<Page><Demo /></Page>} />
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/auth/callback" element={<AuthCallback />} />
                  <Route path="/app" element={<ProtectedRoute><Page><Overview /></Page></ProtectedRoute>} />
                  <Route path="/app/diagnosticos" element={<ProtectedRoute><Page><Diagnostics /></Page></ProtectedRoute>} />
                  <Route path="/app/plano" element={<ProtectedRoute><Page><ActionPlanPage /></Page></ProtectedRoute>} />
                  <Route path="/app/historico" element={<ProtectedRoute><Page><HistoryPage /></Page></ProtectedRoute>} />
                  <Route path="/app/historico/comparar" element={<ProtectedRoute><Page><ComparePage /></Page></ProtectedRoute>} />
                  <Route path="/app/integracoes" element={<ProtectedRoute><Page><IntegrationsPage /></Page></ProtectedRoute>} />
                  <Route path="/auditorias/:id" element={<ProtectedRoute><Page><AuditView /></Page></ProtectedRoute>} />
                  <Route path="/audit/:id" element={<LegacyAudit />} />
                  <Route path="/configuracoes" element={<ProtectedRoute><Page><SettingsPage /></Page></ProtectedRoute>} />
                  <Route path="/settings" element={<Navigate to="/configuracoes" replace />} />
                  <Route path="/admin" element={<AdminRoute><Page><AdminPage /></Page></AdminRoute>} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </RunProvider>
            </BrowserRouter>
          </TooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
    </I18nProvider>
  </ThemeProvider>
);

export default App;
