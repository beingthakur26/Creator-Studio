import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Save } from 'lucide-react';
import { ChannelAnalyticsTab } from '@/src/components/channel/ChannelAnalyticsTab';
import { ChannelAssetsTab } from '@/src/components/channel/ChannelAssetsTab';
import { ChannelCalendarView } from '@/src/components/channel/ChannelCalendarView';
import { ChannelCompetitorsTab } from '@/src/components/channel/ChannelCompetitorsTab';
import { ChannelSettingsTab } from '@/src/components/channel/ChannelSettingsTab';
import { ChannelVideosTab } from '@/src/components/channel/ChannelVideosTab';
import { ChannelAvatar, EmptyState, ErrorBanner, LoadingRows } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { syncChannelFromYouTube } from '@/src/data/youtubeSync';
import { PIPELINE_STAGES } from '@/src/lib/constants';
import { cn, formatCompactNumber, formatDateShort, formatDateTime } from '@/src/lib/utils';

type TabKey = 'overview' | 'videos' | 'calendar' | 'competitors' | 'analytics' | 'assets' | 'settings';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'videos', label: 'Videos' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'competitors', label: 'Competitors' },
  { key: 'analytics', label: 'Analytics' },
  { key: 'assets', label: 'Assets' },
  { key: 'settings', label: 'Settings' },
];

export function ChannelPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { channels, videos, snapshots, loading, updateChannel, refreshAll, notify } = useStudio();

  const initialTab = (searchParams.get('tab') as TabKey) || 'overview';
  const stageQuery = searchParams.get('stage') || 'all';
  const activeTab: TabKey = TABS.some((t) => t.key === initialTab) ? initialTab : 'overview';

  const channel = useMemo(() => channels.find((c) => c.id === id), [channels, id]);
  const channelVideos = useMemo(() => videos.filter((v) => v.channelId === id), [videos, id]);
  const channelSnapshots = useMemo(() => snapshots.filter((s) => s.channelId === id), [snapshots, id]);

  const [bibleDraft, setBibleDraft] = useState<string | null>(null);
  const [savingBible, setSavingBible] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);

  useEffect(() => {
    setSyncError(null);
    setBannerFailed(false);
  }, [id]);

  if (loading && !channel) return <LoadingRows count={4} />;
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

  const upcoming7 = channelVideos
    .filter((v) => {
      if (!v.publishAt) return false;
      const t = new Date(v.publishAt).getTime();
      return t >= Date.now() - 86_400_000 && t <= Date.now() + 7 * 86_400_000;
    })
    .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''));

  async function saveBible() {
    if (!channel || bibleDraft === null) return;
    setSavingBible(true);
    try {
      await updateChannel(channel.id, { bible: bibleDraft });
      setBibleDraft(null);
      notify('Channel bible saved.', 'success');
    } finally {
      setSavingBible(false);
    }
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
              <p className="text-lg font-semibold">{formatCompactNumber(channel.stats.subscribers)}</p>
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

      {/* Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex gap-1 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSearchParams({ tab: tab.key })}
            className={cn(
              'px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0',
              activeTab === tab.key
                ? 'border-blue-600 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Active tab */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold">Channel bible</h2>
                {bibleDraft !== null && (
                  <button
                    type="button"
                    disabled={savingBible}
                    onClick={() => void saveBible()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingBible ? 'Saving…' : 'Save bible'}
                  </button>
                )}
              </div>
              <textarea
                value={bibleDraft !== null ? bibleDraft : channel.bible || ''}
                onChange={(e) => setBibleDraft(e.target.value)}
                rows={7}
                placeholder="Tone, script structure rules, banned topics, and title style. Included automatically in every AI prompt for this channel."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D11] p-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold">Pipeline snapshot</h2>
                <button
                  type="button"
                  onClick={() => setSearchParams({ tab: 'videos' })}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Open board
                </button>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {PIPELINE_STAGES.map((s) => (
                  <div key={s} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] px-3 py-2">
                    <p className="font-mono tabular-nums text-base font-semibold">
                      {channelVideos.filter((v) => v.stage === s).length}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{s}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-2">
              <h2 className="font-display text-sm font-semibold">Upload schedule</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {channel.uploadsPerWeek} upload{channel.uploadsPerWeek === 1 ? '' : 's'} / week ·{' '}
                {channel.uploadDays.length ? channel.uploadDays.join(', ') : 'Flexible days'}
              </p>
              {channel.description && (
                <p className="pt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed border-t border-slate-100 dark:border-slate-800">
                  {channel.description}
                </p>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
              <h2 className="font-display text-sm font-semibold">Next 7 days</h2>
              {upcoming7.length === 0 ? (
                <p className="text-sm text-slate-500">No uploads scheduled in the next week.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {upcoming7.map((v) => (
                    <Link key={v.id} to={`/video/${v.id}`} className="py-2.5 flex items-center justify-between gap-3 hover:text-blue-600">
                      <span className="text-sm truncate font-medium">{v.title}</span>
                      <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">{formatDateShort(v.publishAt)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {activeTab === 'videos' && (
        <ChannelVideosTab channel={channel} videos={channelVideos} initialStageFilter={stageQuery} />
      )}
      {activeTab === 'calendar' && <ChannelCalendarView scopedChannelId={channel.id} />}
      {activeTab === 'competitors' && <ChannelCompetitorsTab channelId={channel.id} />}
      {activeTab === 'analytics' && (
        <ChannelAnalyticsTab channel={channel} videos={channelVideos} snapshots={channelSnapshots} />
      )}
      {activeTab === 'assets' && <ChannelAssetsTab channelId={channel.id} />}
      {activeTab === 'settings' && <ChannelSettingsTab channel={channel} />}
    </div>
  );
}
