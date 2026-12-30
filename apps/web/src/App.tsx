import { lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAccessibilityPrefs } from './hooks/useAccessibilityPrefs.js';
import { LandingPage } from './pages/LandingPage.js';

const loadExplorer = () => import('./pages/CityExplorerPage.js');
// A direct link to a city needs this code at once; from the landing page it is fetched when idle.
if (/^\/(city|demo)/.test(window.location.pathname)) void loadExplorer();
const CityExplorerPage = lazy(() => loadExplorer().then((m) => ({ default: m.CityExplorerPage })));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage.js').then((m) => ({ default: m.PrivacyPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 15,
      gcTime: 1000 * 60 * 30,
      refetchOnWindowFocus: false,
    },
  },
});

function AppRoutes() {
  useAccessibilityPrefs();

  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/demo" element={<CityExplorerPage isDemoMode />} />
        <Route path="/city/:username" element={<CityExplorerPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
