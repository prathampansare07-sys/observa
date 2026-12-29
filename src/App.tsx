import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { AppleCursor, TapRippleLayer } from './components/ui/AppleMotion.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { OverviewPage } from './pages/OverviewPage.tsx';
import { ApplicationsPage } from './pages/ApplicationsPage.tsx';
import { ApplicationDetailPage } from './pages/ApplicationDetailPage.tsx';
import { ApiPerformancePage } from './pages/ApiPerformancePage.tsx';
import { ErrorIntelligencePage } from './pages/ErrorIntelligencePage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { ActivityLogsPage } from './pages/ActivityLogsPage.tsx';
import { IncidentsPage } from './pages/IncidentsPage.tsx';
import { DeveloperToolsPage } from './pages/DeveloperToolsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { StatusSloPage } from './pages/StatusSloPage.tsx';
import { LiveTailPage } from './pages/LiveTailPage.tsx';

function AppRoutes() {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="ambient-obsidian apple-light flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#0071E3]/20 border-t-[#0071E3]" />
          <p className="text-xs font-medium text-[#6E6E73]">Loading OBSERVA...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="apple-light">
        <AuthPage />
      </div>
    );
  }

  return (
    <div className="apple-light">
      <AppShell>
        <Routes>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/live" element={<LiveTailPage />} />
          <Route path="/status" element={<StatusSloPage />} />
          <Route path="/applications" element={<ApplicationsPage />} />
          <Route path="/applications/:id" element={<ApplicationDetailPage />} />
          <Route path="/performance" element={<ApiPerformancePage />} />
          <Route path="/errors" element={<ErrorIntelligencePage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/activity" element={<ActivityLogsPage />} />
          <Route path="/incidents" element={<IncidentsPage />} />
          <Route path="/developer" element={<DeveloperToolsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AppProvider>
          <AppleCursor />
          <TapRippleLayer />
          <AppRoutes />
        </AppProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
