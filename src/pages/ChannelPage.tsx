import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, matchPath, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { ChannelAnalyticsTab } from '@/src/components/channel/ChannelAnalyticsTab';
import { ChannelAssetsTab } from '@/src/components/channel/ChannelAssetsTab';
import { ChannelCalendarView } from '@/src/components/channel/ChannelCalendarView';
import { ChannelCompetitorsTab } from '@/src/components/channel/ChannelCompetitorsTab';
import { ChannelIdeasPage } from '@/src/components/channel/ChannelIdeasPage';
import { ChannelImportPage } from '@/src/components/channel/ChannelImportPage';
import { ChannelOverviewPage, ChannelOverviewSkeleton } from '@/src/components/channel/ChannelOverviewPage';
import { ChannelPublishedVideosPage } from '@/src/components/channel/ChannelPublishedVideosPage';
import { ChannelSettingsTab } from '@/src/components/channel/ChannelSettingsTab';
import { ChannelSponsorsTab } from '@/src/components/channel/ChannelSponsorsTab';
import { ChannelAvatar, EmptyState, ErrorBanner, LoadingRows } from '@/src/components/ui/Primitives';
import { VideoDetailPage } from '@/src/pages/VideoDetailPage';
import { useStudio } from '@/src/contexts/StudioContext';
import { syncChannelFromYouTube } from '@/src/data/youtubeSync';
import { cn, formatCompactNumber, formatDateTime, formatSubscriberCount } from '@/src/lib/utils';
import type { Channel, ChannelSnapshot, Video } from '@/src/types/models';

export interface ChannelOutletContext {
  channel: Channel;
  channelVideos: Video[];
  channelSnapshots: ChannelSnapshot[];
}

export function ChannelPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { channels, videos, snapshots, loading, refreshAll, notify } = useStudio();

  const isOverview = Boolean(
    matchPath('/channel/:id/overview', location.pathname) ||
      matchPath('/channel/:id', location.pathname)
  );
  const isIdeaDetail = Boolean(
    matchPath('/channel/:id/ideas/:videoId', location.pathname)
  );

  const channel = useMemo(() => channels.find((c) => c.id === id), [channels, id]);
  const channelVideos = useMemo(() => videos.filter((v) => v.channelId === id), [videos, id]);
  const channelSnapshots = useMemo(() => snapshots.filter((s) => s.channelId === id), [snapshots, id]);

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);

  useEffect(() => {
    setSyncError(null);
    setBannerFailed(false);
  }, [id]);

  if (loading && !channel) {
    return isOverview ? <ChannelOverviewSkeleton /> : <LoadingRows count={4} />;
  }
  if (!channel) {
    return (
      <div className="space-y-4">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" /> Dashboard
        </Link>
        <EmptyState title="Channel not found" description="This channel may have been deleted or does not exist." />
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
    return <Outlet context={{ channel, channelVideos, channelSnapshots } satisfies ChannelOutletContext} />;
  }

  return (
    <div className="space-y-6">
      {channel.bannerUrl && !bannerFailed && (
        <div className="h-28 sm:h-36 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800">
          <img
            src={channel.bannerUrl}
            alt={`${channel.name} banner`}
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center gap-4">
        <ChannelAvatar src={channel.avatarUrl} name={channel.name} color={channel.color} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {channel.name}
            </h1>
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: channel.color }} aria-hidden="true" />
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {channel.handle} · {channel.niche} · {channel.language}
          </p>
          <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
            Last synced: {channel.lastSyncedAt ? formatDateTime(channel.lastSyncedAt) : 'Never'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <div className="flex items-center gap-5 font-mono tabular-nums text-right">
            <div>
              <p className="text-[11px] text-slate-500 font-sans">Subscribers</p>
              <p className="text-lg font-semibold">
                {formatSubscriberCount(channel.subscriberCount ?? channel.stats.subscribers, channel.hiddenSubscriberCount)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 font-sans">Views</p>
              <p className="text-lg font-semibold">{formatCompactNumber(channel.stats.totalViews)}</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 font-sans">Videos</p>
              <p className="text-lg font-semibold">{channelVideos.length}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', syncing && 'animate-spin')} />
            {syncing ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      </div>

      {syncError && <ErrorBanner message={syncError} onRetry={() => void handleSyncNow()} />}

      <Outlet context={{ channel, channelVideos, channelSnapshots } satisfies ChannelOutletContext} />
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
