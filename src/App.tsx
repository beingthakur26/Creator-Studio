import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/src/components/AppShell';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { AuthProvider, useAuth } from '@/src/contexts/AuthContext';
import { StudioProvider } from '@/src/contexts/StudioContext';
import { CalendarPage } from '@/src/pages/CalendarPage';
import { ChannelPage } from '@/src/pages/ChannelPage';
import { CompetitorsPage } from '@/src/pages/CompetitorsPage';
import { DashboardPage } from '@/src/pages/DashboardPage';
import { LoginPage } from '@/src/pages/LoginPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { StatsPage } from '@/src/pages/StatsPage';
import { VideoDetailPage } from '@/src/pages/VideoDetailPage';

function AuthGate() {
  const { user, authReady, isAllowed } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-[#0B0D11]">
        <div className="w-7 h-7 rounded-full border-2 border-slate-300 border-t-blue-600 animate-spin" aria-label="Loading" />
      </div>
    );
  }

  if (!user) return <LoginPage />;
  if (!isAllowed) return <LoginPage accessDenied />;

  return (
    <StudioProvider>
      <AppShell>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/channel/:id" element={<ChannelPage />} />
          <Route path="/video/:id" element={<VideoDetailPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/competitors" element={<CompetitorsPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </StudioProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <AuthGate />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
