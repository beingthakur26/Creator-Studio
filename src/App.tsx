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
  ChannelIdeaDetailRoute,
  ChannelIdeasRoute,
  ChannelImportRoute,
  ChannelOverviewRoute,
  ChannelPage,
  ChannelSettingsRoute,
  ChannelSponsorsRoute,
  ChannelVideosPlaceholderRoute,
} from '@/src/pages/ChannelPage';
import { DashboardPage } from '@/src/pages/DashboardPage';
import { GlobalCalendarPage } from '@/src/pages/GlobalCalendarPage';
import { GlobalTasksPage } from '@/src/pages/GlobalTasksPage';
import { LoginPage } from '@/src/pages/LoginPage';
import { NotFoundPage } from '@/src/pages/NotFoundPage';
import { NotificationsPage } from '@/src/pages/NotificationsPage';
import { ResourceLibraryPage } from '@/src/pages/ResourceLibraryPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { ShareViewPage } from '@/src/pages/ShareViewPage';
import { NotificationProvider } from '@/src/contexts/NotificationContext';
import { useStudio } from '@/src/contexts/StudioContext';
import { useParams } from 'react-router-dom';

function LegacyVideoRedirect() {
  const { id } = useParams<{ id: string }>();
  const { videos, loading } = useStudio();
  const match = videos.find((v) => v.id === id);

  if (match) {
    return <Navigate to={`/channel/${match.channelId}/ideas/${match.id}`} replace />;
  }
  if (loading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center">
        <div className="w-6 h-6 rounded-full border-2 border-line border-t-accent animate-spin" aria-label="Loading" />
      </div>
    );
  }
  return <Navigate to="/" replace />;
}

function AuthGate() {
  const { user, authReady, isAllowed } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <div className="w-7 h-7 rounded-full border-2 border-line border-t-accent animate-spin" aria-label="Loading" />
      </div>
    );
  }

  if (!user) return <LoginPage />;
  if (!isAllowed) return <LoginPage accessDenied />;

  return (
    <StudioProvider>
      <NotificationProvider>
        <AppShell>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/channel/:id" element={<ChannelPage />}>
              <Route index element={<Navigate to="overview" replace />} />
              <Route path="overview" element={<ChannelOverviewRoute />} />
              <Route path="ideas" element={<ChannelIdeasRoute />} />
              <Route path="ideas/:videoId" element={<ChannelIdeaDetailRoute />} />
              <Route path="videos" element={<ChannelVideosPlaceholderRoute />} />
              <Route path="calendar" element={<ChannelCalendarRoute />} />
              <Route path="competitors" element={<ChannelCompetitorsRoute />} />
              <Route path="analytics" element={<ChannelAnalyticsRoute />} />
              <Route path="assets" element={<ChannelAssetsRoute />} />
              <Route path="sponsors" element={<ChannelSponsorsRoute />} />
              <Route path="settings" element={<ChannelSettingsRoute />} />
              <Route path="import" element={<ChannelImportRoute />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
            <Route path="/video/:id" element={<LegacyVideoRedirect />} />
            <Route path="/calendar" element={<GlobalCalendarPage />} />
            <Route path="/tasks" element={<GlobalTasksPage />} />
            <Route path="/resources" element={<ResourceLibraryPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/competitors" element={<Navigate to="/" replace />} />
            <Route path="/stats" element={<Navigate to="/" replace />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AppShell>
      </NotificationProvider>
    </StudioProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/share/:shareId" element={<ShareViewPage />} />
            <Route path="/*" element={<AuthGate />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
