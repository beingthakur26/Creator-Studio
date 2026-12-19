import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/src/components/AppShell';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { AuthProvider, useAuth } from '@/src/contexts/AuthContext';
import { StudioProvider } from '@/src/contexts/StudioContext';
import {
  ChannelAnalyticsRoute,
  ChannelAssetsRoute,
  ChannelCalendarRoute,
  ChannelCompetitorsRoute,
  ChannelIdeasRoute,
  ChannelOverviewRoute,
  ChannelPage,
  ChannelSettingsRoute,
  ChannelVideosPlaceholderRoute,
} from '@/src/pages/ChannelPage';
import { DashboardPage } from '@/src/pages/DashboardPage';
import { LoginPage } from '@/src/pages/LoginPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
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
          <Route path="/channel/:id" element={<ChannelPage />}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<ChannelOverviewRoute />} />
            <Route path="ideas" element={<ChannelIdeasRoute />} />
            <Route path="videos" element={<ChannelVideosPlaceholderRoute />} />
            <Route path="calendar" element={<ChannelCalendarRoute />} />
            <Route path="competitors" element={<ChannelCompetitorsRoute />} />
            <Route path="analytics" element={<ChannelAnalyticsRoute />} />
            <Route path="assets" element={<ChannelAssetsRoute />} />
            <Route path="settings" element={<ChannelSettingsRoute />} />
            <Route path="*" element={<Navigate to="overview" replace />} />
          </Route>
          <Route path="/video/:id" element={<VideoDetailPage />} />
          <Route path="/calendar" element={<Navigate to="/" replace />} />
          <Route path="/competitors" element={<Navigate to="/" replace />} />
          <Route path="/stats" element={<Navigate to="/" replace />} />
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
