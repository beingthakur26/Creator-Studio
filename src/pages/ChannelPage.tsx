import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, Outlet, matchPath, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, RefreshCw } from 'lucide-react';
import { ChannelOverviewPage, ChannelOverviewSkeleton } from '@/src/components/channel/ChannelOverviewPage';
import {
  Badge,
  Button,
  ChannelAvatar,
  EmptyState,
  ErrorBanner,
  LoadingRows,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { syncChannelFromYouTube } from '@/src/data/youtubeSync';
import {
  cn,
  formatCompactNumber,
  formatDateTime,
  formatSubscriberCount,
  isValidSafeUrl,
} from '@/src/lib/utils';
import type { Channel, ChannelSnapshot, Video } from '@/src/types/models';

const ChannelAnalyticsTab = lazy(() =>
  import('@/src/components/channel/ChannelAnalyticsTab').then((m) => ({ default: m.ChannelAnalyticsTab }))
);
const ChannelAssetsTab = lazy(() =>
  import('@/src/components/channel/ChannelAssetsTab').then((m) => ({ default: m.ChannelAssetsTab }))
);
const ChannelCalendarView = lazy(() =>
  import('@/src/components/channel/ChannelCalendarView').then((m) => ({ default: m.ChannelCalendarView }))
);
const ChannelCompetitorsTab = lazy(() =>
  import('@/src/components/channel/ChannelCompetitorsTab').then((m) => ({ default: m.ChannelCompetitorsTab }))
);
const ChannelIdeasPage = lazy(() =>
  import('@/src/components/channel/ChannelIdeasPage').then((m) => ({ default: m.ChannelIdeasPage }))
);
const ChannelImportPage = lazy(() =>
  import('@/src/components/channel/ChannelImportPage').then((m) => ({ default: m.ChannelImportPage }))
);
const ChannelPublishedVideosPage = lazy(() =>
  import('@/src/components/channel/ChannelPublishedVideosPage').then((m) => ({
    default: m.ChannelPublishedVideosPage,
  }))
);
const ChannelSettingsTab = lazy(() =>
  import('@/src/components/channel/ChannelSettingsTab').then((m) => ({ default: m.ChannelSettingsTab }))
);
const ChannelSponsorsTab = lazy(() =>
  import('@/src/components/channel/ChannelSponsorsTab').then((m) => ({ default: m.ChannelSponsorsTab }))
);
const VideoDetailPage = lazy(() =>
  import('@/src/pages/VideoDetailPage').then((m) => ({ default: m.VideoDetailPage }))
);

function RouteLoadingFallback() {
  return <LoadingRows count={4} />;
}

export interface ChannelOutletContext {
  channel: Channel;
  channelVideos: Video[];
  channelSnapshots: ChannelSnapshot[];
}

const SECTION_LABELS: Record<string, string> = {
  ideas: 'Ideas',
  videos: 'Videos',
  calendar: 'Calendar',
  competitors: 'Competitors',
  analytics: 'Analytics',
  assets: 'Assets',
  sponsors: 'Sponsors',
  settings: 'Settings',
  import: 'Import from Notion',
};

function getStatusVariant(status: Channel['status']): 'success' | 'warning' | 'default' {
  if (status === 'active') return 'success';
  if (status === 'paused') return 'warning';
  return 'default';
}

export function ChannelPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { channels, videos, snapshots, loading, refreshAll, notify } = useStudio();

  const isOverview = Boolean(
    matchPath('/channel/:id/overview', location.pathname) ||
      matchPath('/channel/:id', location.pathname)
  );
  const isIdeaDetail = Boolean(matchPath('/channel/:id/ideas/:videoId', location.pathname));
  const sectionMatch = matchPath('/channel/:id/:section', location.pathname);
  const activeSection = sectionMatch?.params.section || '';
  const sectionLabel = SECTION_LABELS[activeSection] || '';

  const channel = useMemo(() => channels.find((c) => c.id === id), [channels, id]);
  const channelVideos = useMemo(() => videos.filter((v) => v.channelId === id), [videos, id]);
  const channelSnapshots = useMemo(() => snapshots.filter((s) => s.channelId === id), [snapshots, id]);

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    setSyncError(null);
  }, [id]);

  if (loading && !channel) {
    return isOverview ? <ChannelOverviewSkeleton /> : <LoadingRows count={4} />;
  }
  if (!channel) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-fg-secondary hover:text-fg transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          All channels
        </Link>
        <EmptyState
          title="Channel not found"
          description="This channel may have been deleted or does not exist."
        />
      </div>
    );
  }

  async function handleSyncNow() {
    if (!channel || syncing) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const summary = await syncChannelFromYouTube(channel, { importUploads: true, maxUploads: 50 });
      await refreshAll();
      notify(
        `Synced ${channel.name}: ${summary.importedCount} new, ${summary.updatedCount} updated upload${summary.updatedCount === 1 ? '' : 's'} (snapshot ${summary.snapshotAction}).`,
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'YouTube sync failed.';
      setSyncError(msg);
      notify(msg, 'error');
    } finally {
      setSyncing(false);
    }
  }

  if (isOverview || isIdeaDetail) {
    return (
      <Suspense fallback={isOverview ? <ChannelOverviewSkeleton /> : <RouteLoadingFallback />}>
        <Outlet context={{ channel, channelVideos, channelSnapshots } satisfies ChannelOutletContext} />
      </Suspense>
    );
  }

  const subsRaw = channel.subscriberCount ?? channel.stats.subscribers;
  const viewsRaw = channel.viewCount ?? channel.stats.totalViews;
  const safeChannelUrl = channel.url && isValidSafeUrl(channel.url) ? channel.url : '';

  return (
    <div className="space-y-6">
      {/* Compact channel workspace header for sub-pages */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between pb-5 border-b border-line-subtle">
        <div className="flex items-center gap-3.5 min-w-0">
          <ChannelAvatar src={channel.avatarUrl} name={channel.name} color={channel.color} size="md" />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="cs-page-title text-[20px] sm:text-[22px] truncate">
                {sectionLabel ? sectionLabel : channel.name}
              </h1>
              <Badge variant={getStatusVariant(channel.status)} size="sm" className="capitalize">
                {channel.status}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-fg-secondary">
              <Link
                to={`/channel/${channel.id}/overview`}
                className="font-medium text-fg hover:text-accent transition-colors truncate"
              >
                {channel.name}
              </Link>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px]">{channel.handle}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline font-mono text-[11px] tabular-nums">
                {formatSubscriberCount(subsRaw, channel.hiddenSubscriberCount)} subs
              </span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline font-mono text-[11px] tabular-nums">
                {formatCompactNumber(viewsRaw)} views
              </span>
              <span aria-hidden="true" className="hidden md:inline">·</span>
              <span className="hidden md:inline font-mono text-[11px] tabular-nums text-fg-muted">
                Synced {channel.lastSyncedAt ? formatDateTime(channel.lastSyncedAt) : 'Never'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {safeChannelUrl && (
            <a
              href={safeChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 h-[var(--cs-control-sm)] px-3 rounded-[var(--cs-radius-button)] border border-line bg-surface text-[13px] font-medium text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors whitespace-nowrap"
            >
              YouTube
              <ExternalLink className="w-3.5 h-3.5 text-fg-secondary" aria-hidden="true" />
            </a>
          )}
          <Button
            variant="outline"
            size="sm"
            loading={syncing}
            leftIcon={<RefreshCw className={cn('w-3.5 h-3.5', syncing && 'animate-spin')} aria-hidden="true" />}
            onClick={() => void handleSyncNow()}
          >
            {syncing ? 'Syncing…' : 'Sync now'}
          </Button>
        </div>
      </header>

      {syncError && <ErrorBanner message={syncError} onRetry={() => void handleSyncNow()} />}

      <Suspense fallback={<RouteLoadingFallback />}>
        <Outlet context={{ channel, channelVideos, channelSnapshots } satisfies ChannelOutletContext} />
      </Suspense>
    </div>
  );
}

export function ChannelOverviewRoute() {
  const { channel, channelVideos } = useOutletContext<ChannelOutletContext>();
  return <ChannelOverviewPage channel={channel} channelVideos={channelVideos} />;
}

export function ChannelIdeasRoute() {
  const { channel, channelVideos } = useOutletContext<ChannelOutletContext>();
  const [searchParams] = useSearchParams();
  const stageQuery = searchParams.get('stage') || 'all';
  return <ChannelIdeasPage channel={channel} channelVideos={channelVideos} initialStageFilter={stageQuery} />;
}

export function ChannelIdeaDetailRoute() {
  return <VideoDetailPage />;
}

export function ChannelVideosPlaceholderRoute() {
  const { channel, channelVideos } = useOutletContext<ChannelOutletContext>();
  return <ChannelPublishedVideosPage channel={channel} channelVideos={channelVideos} />;
}

export function ChannelCalendarRoute() {
  const { channel } = useOutletContext<ChannelOutletContext>();
  return <ChannelCalendarView scopedChannelId={channel.id} />;
}

export function ChannelCompetitorsRoute() {
  const { channel } = useOutletContext<ChannelOutletContext>();
  return <ChannelCompetitorsTab channelId={channel.id} />;
}

export function ChannelAnalyticsRoute() {
  const { channel, channelVideos, channelSnapshots } = useOutletContext<ChannelOutletContext>();
  return <ChannelAnalyticsTab channel={channel} videos={channelVideos} snapshots={channelSnapshots} />;
}

export function ChannelAssetsRoute() {
  const { channel } = useOutletContext<ChannelOutletContext>();
  return <ChannelAssetsTab channelId={channel.id} />;
}

export function ChannelSettingsRoute() {
  const { channel } = useOutletContext<ChannelOutletContext>();
  return <ChannelSettingsTab channel={channel} />;
}

export function ChannelImportRoute() {
  const { channel } = useOutletContext<ChannelOutletContext>();
  return <ChannelImportPage channel={channel} />;
}

export function ChannelSponsorsRoute() {
  const { channel, channelVideos } = useOutletContext<ChannelOutletContext>();
  return <ChannelSponsorsTab channel={channel} channelVideos={channelVideos} />;
}
