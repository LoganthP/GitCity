import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAccessibilityPrefs } from './hooks/useAccessibilityPrefs.js';
import { CityExplorerPage } from './pages/CityExplorerPage.js';
import { LandingPage } from './pages/LandingPage.js';
import { PrivacyPage } from './pages/PrivacyPage.js';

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
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/demo" element={<CityExplorerPage isDemoMode />} />
      <Route path="/city/:username" element={<CityExplorerPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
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
