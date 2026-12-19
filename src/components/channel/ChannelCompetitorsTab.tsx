import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  Flame,
  Lightbulb,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AiBadge,
  ChannelAvatar,
  EmptyState,
  ErrorBanner,
  Modal,
} from '@/src/components/ui/Primitives';
import {
  addCompetitorFromYouTube,
  COMPETITOR_REFRESH_MAX_ESTIMATED_UNITS,
  COMPETITOR_REFRESH_QUOTA_UNITS,
  COMPETITOR_TOP_VIDEO_COUNT,
  refreshCompetitorFromYouTube,
  removeCompetitorWithVideos,
} from '@/src/data/competitorSync';
import { competitorVideoRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService } from '@/src/services/aiService';
import { getYouTubeKeyStatus, YouTubeApiError } from '@/src/services/youtubeService';
import {
  cn,
  formatCompactNumber,
  formatDateTime,
  formatRelativeAge,
  formatSubscriberCount,
  isValidSafeUrl,
} from '@/src/lib/utils';
import type { Competitor, CompetitorVideo } from '@/src/types/models';

const FATAL_YT_CODES = new Set([
  'keyMissing',
  'keyInvalid',
  'quotaExceeded',
  'referrerBlocked',
  'accessNotConfigured',
]);

function getVideoWatchUrl(video: CompetitorVideo): string {
  if (video.youtubeVideoId?.trim()) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(video.youtubeVideoId.trim())}`;
  }
  return '';
}

function CompetitorVideoThumb({ src, title }: { src?: string; title: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-slate-800/80 text-slate-400">
        <Play className="w-6 h-6" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
    />
  );
}

function CompetitorCardSkeleton() {
  return (
    <div
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4 animate-pulse"
      aria-busy="true"
      aria-label="Loading competitor"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0" />
          <div className="space-y-2">
            <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-64 rounded bg-slate-200/80 dark:bg-slate-800/70" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-8 w-28 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-20 rounded-lg bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>
      <div className="flex gap-3.5 overflow-hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="w-[272px] shrink-0 rounded-xl border border-slate-200/70 dark:border-slate-800/70 overflow-hidden"
          >
            <div className="aspect-video bg-slate-200 dark:bg-slate-800" />
            <div className="p-3 space-y-2">
              <div className="h-3.5 w-full rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3.5 w-3/4 rounded bg-slate-200/80 dark:bg-slate-800/70" />
              <div className="h-3 w-1/2 rounded bg-slate-200/70 dark:bg-slate-800/60" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChannelCompetitorsTab({ channelId }: { channelId: string }) {
  const navigate = useNavigate();
  const {
    channels,
    competitors,
    competitorVideos,
    loading,
    refreshAll,
    createVideo,
    notify,
  } = useStudio();

  const currentChannel = useMemo(
    () => channels.find((c) => c.id === channelId),
    [channels, channelId]
  );

  const scoped = useMemo(
    () =>
      competitors
        .filter((c) => c.channelId === channelId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [competitors, channelId]
  );

  const videosByCompetitor = useMemo(() => {
    const map = new Map<string, CompetitorVideo[]>();
    for (const v of competitorVideos) {
      const list = map.get(v.competitorId);
      if (list) list.push(v);
      else map.set(v.competitorId, [v]);
    }
    for (const [key, list] of map.entries()) {
      list.sort((a, b) => {
        if (b.outlierScore !== a.outlierScore) return b.outlierScore - a.outlierScore;
        if ((b.viewsPerDay ?? 0) !== (a.viewsPerDay ?? 0)) {
          return (b.viewsPerDay ?? 0) - (a.viewsPerDay ?? 0);
        }
        return (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0);
      });
      map.set(key, list.slice(0, COMPETITOR_TOP_VIDEO_COUNT));
    }
    return map;
  }, [competitorVideos]);

  const ytStatus = useMemo(() => getYouTubeKeyStatus(), []);

  const [pageError, setPageError] = useState<string | null>(null);

  // Add competitor modal
  const [addOpen, setAddOpen] = useState(false);
  const [lookupInput, setLookupInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Refresh single / refresh all
  const [refreshingIds, setRefreshingIds] = useState<Record<string, boolean>>({});
  const [refreshAllModalOpen, setRefreshAllModalOpen] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshAllProgress, setRefreshAllProgress] = useState<{
    done: number;
    total: number;
    currentName: string;
  } | null>(null);

  // Remove confirmation
  const [removeTarget, setRemoveTarget] = useState<Competitor | null>(null);
  const [removing, setRemoving] = useState(false);

  // AI explanation & Turn into idea
  const [explainingIds, setExplainingIds] = useState<Record<string, boolean>>({});
  const [turningIdeaIds, setTurningIdeaIds] = useState<Record<string, boolean>>({});
  const [explanationOverrides, setExplanationOverrides] = useState<Record<string, string>>({});
  const [readingExplanation, setReadingExplanation] = useState<{
    video: CompetitorVideo;
    competitor: Competitor;
    text: string;
  } | null>(null);

  const estimatedAllUnits = scoped.length * COMPETITOR_REFRESH_QUOTA_UNITS;
  const exceedsQuotaCap = estimatedAllUnits > COMPETITOR_REFRESH_MAX_ESTIMATED_UNITS;

  function openAddModal() {
    setLookupInput('');
    setAddError(null);
    setAddOpen(true);
  }

  async function handleAddCompetitor(e: FormEvent) {
    e.preventDefault();
    const raw = lookupInput.trim();
    if (!raw || adding) return;
    setAdding(true);
    setAddError(null);
    setPageError(null);
    try {
      const created = await addCompetitorFromYouTube(channelId, raw, competitors);
      await refreshAll();
      setAddOpen(false);
      setLookupInput('');
      notify(`Added "${created.name}". Click Refresh to pull top outlier videos.`, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to resolve competitor channel.';
      setAddError(msg);
      if (err instanceof YouTubeApiError && FATAL_YT_CODES.has(err.code)) {
        setPageError(msg);
      }
    } finally {
      setAdding(false);
    }
  }

  async function handleRefreshOne(comp: Competitor) {
    if (refreshingIds[comp.id] || refreshingAll) return;
    setRefreshingIds((prev) => ({ ...prev, [comp.id]: true }));
    setPageError(null);
    try {
      const summary = await refreshCompetitorFromYouTube(comp);
      await refreshAll();
      notify(
        `Refreshed ${comp.name}: analyzed ${summary.totalFetched} upload${summary.totalFetched === 1 ? '' : 's'} (median ${formatCompactNumber(summary.medianViews)} views).`,
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : `Failed to refresh ${comp.name}.`;
      setPageError(msg);
      notify(msg, 'error');
    } finally {
      setRefreshingIds((prev) => {
        const next = { ...prev };
        delete next[comp.id];
        return next;
      });
    }
  }

  async function handleConfirmRefreshAll() {
    if (scoped.length === 0 || exceedsQuotaCap || refreshingAll) return;
    setRefreshingAll(true);
    setPageError(null);
    setRefreshAllProgress({ done: 0, total: scoped.length, currentName: scoped[0].name });
    let successCount = 0;
    let firstError: string | null = null;
    let abortedFatal = false;

    try {
      for (let i = 0; i < scoped.length; i++) {
        const comp = scoped[i];
        setRefreshAllProgress({ done: i, total: scoped.length, currentName: comp.name });
        setRefreshingIds((prev) => ({ ...prev, [comp.id]: true }));
        try {
          await refreshCompetitorFromYouTube(comp);
          successCount += 1;
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : `Failed to refresh ${comp.name}.`;
          if (!firstError) firstError = msg;
          if (err instanceof YouTubeApiError && FATAL_YT_CODES.has(err.code)) {
            abortedFatal = true;
            setPageError(msg);
            notify(msg, 'error');
            setRefreshingIds((prev) => {
              const next = { ...prev };
              delete next[comp.id];
              return next;
            });
            break;
          }
        } finally {
          setRefreshingIds((prev) => {
            const next = { ...prev };
            delete next[comp.id];
            return next;
          });
        }
      }

      await refreshAll();
      setRefreshAllModalOpen(false);
      if (firstError && !abortedFatal) {
        setPageError(firstError);
        notify(`Refreshed ${successCount} of ${scoped.length} competitors with some errors.`, 'error');
      } else if (!abortedFatal) {
        notify(`Refreshed all ${successCount} competitor${successCount === 1 ? '' : 's'}.`, 'success');
      }
    } finally {
      setRefreshingAll(false);
      setRefreshAllProgress(null);
    }
  }

  async function handleConfirmRemove() {
    if (!removeTarget || removing) return;
    setRemoving(true);
    try {
      await removeCompetitorWithVideos(removeTarget.id);
      await refreshAll();
      notify(`Removed "${removeTarget.name}".`, 'info');
      setRemoveTarget(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to remove competitor.';
      setPageError(msg);
      notify(msg, 'error');
    } finally {
      setRemoving(false);
    }
  }

  async function handleExplainWithAi(comp: Competitor, video: CompetitorVideo) {
    if (explainingIds[video.id]) return;
    setExplainingIds((prev) => ({ ...prev, [video.id]: true }));
    setPageError(null);
    try {
      const medianViews = video.medianViews && video.medianViews > 0 ? video.medianViews : comp.medianViews;
      const age = `${formatRelativeAge(video.publishedAt)} (${formatDateTime(video.publishedAt)})`;
      const text = await aiService.generate('outlierExplanation', {
        channel: {
          name: currentChannel?.name || 'Channel',
          niche: currentChannel?.niche || 'General',
          language: currentChannel?.language || 'English',
          bible: currentChannel?.bible || '',
          bibleDetails: currentChannel?.bibleDetails,
        },
        competitorTitle: video.title,
        views: video.views,
        medianViews,
        age,
        outlierScore: video.outlierScore,
      });

      const bounded = text.trim().slice(0, 4000);
      await competitorVideoRepo.update(video.id, { aiExplanation: bounded });
      setExplanationOverrides((prev) => ({ ...prev, [video.id]: bounded }));
      setReadingExplanation({ video, competitor: comp, text: bounded });
      notify('AI outlier explanation saved.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to generate AI explanation.';
      setPageError(msg);
      notify(msg, 'error');
    } finally {
      setExplainingIds((prev) => {
        const next = { ...prev };
        delete next[video.id];
        return next;
      });
    }
  }

  async function handleTurnIntoIdea(comp: Competitor, video: CompetitorVideo) {
    if (turningIdeaIds[video.id]) return;
    setTurningIdeaIds((prev) => ({ ...prev, [video.id]: true }));
    setPageError(null);
    try {
      const watchUrl = getVideoWatchUrl(video);
      const refUrl = (watchUrl || (isValidSafeUrl(comp.url) ? comp.url : '')).slice(0, 500);
      const notes = [
        `Inspired by competitor: ${comp.name}${comp.handle ? ` (${comp.handle})` : ''}`,
        `Performance: ${formatCompactNumber(video.views)} views (${video.outlierScore.toFixed(1)}x median), ${formatRelativeAge(video.publishedAt)}.`,
      ].join('\n');

      const created = await createVideo({
        channelId,
        title: video.title.slice(0, 200),
        referenceUrl: refUrl || undefined,
        stage: 'Idea',
        priority: 'med',
        notes,
      });

      if (created) {
        navigate(`/channel/${channelId}/ideas/${created.id}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create idea.';
      setPageError(msg);
      notify(msg, 'error');
    } finally {
      setTurningIdeaIds((prev) => {
        const next = { ...prev };
        delete next[video.id];
        return next;
      });
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Competitors
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Top {COMPETITOR_TOP_VIDEO_COUNT} outlier videos per channel via{' '}
            <span className="font-mono">channels.list</span> + uploads playlist (never{' '}
            <span className="font-mono">search.list</span>).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {scoped.length > 0 && (
            <button
              type="button"
              disabled={refreshingAll}
              onClick={() => setRefreshAllModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', refreshingAll && 'animate-spin')} />
              Refresh all ({estimatedAllUnits} units)
            </button>
          )}
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add competitor
          </button>
        </div>
      </div>

      {/* Missing API key warning */}
      {!ytStatus.apiKeyConfigured && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{ytStatus.message}</span>
        </div>
      )}

      {pageError && <ErrorBanner message={pageError} />}

      {/* Content */}
      {loading && scoped.length === 0 ? (
        <div className="space-y-4">
          <CompetitorCardSkeleton />
          <CompetitorCardSkeleton />
        </div>
      ) : scoped.length === 0 ? (
        <EmptyState
          title="No competitors tracked yet"
          description="Add a rival YouTube channel by URL, @handle, or channel ID to track median views, outlier spikes, and trending uploads."
          actionLabel="Add competitor"
          onAction={openAddModal}
        />
      ) : (
        <div className="space-y-5">
          {scoped.map((comp) => {
            const topVideos = videosByCompetitor.get(comp.id) || [];
            const isRefreshing = Boolean(refreshingIds[comp.id]);
            const safeChannelUrl = isValidSafeUrl(comp.url) ? comp.url : '';

            return (
              <section
                key={comp.id}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 sm:p-5 space-y-4"
              >
                {/* Full-width Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <ChannelAvatar
                      src={comp.avatarUrl}
                      name={comp.name}
                      color="#2563EB"
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {comp.name}
                        </h3>
                        {comp.handle && (
                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {comp.handle}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        <span>
                          {formatSubscriberCount(comp.subscriberCount, comp.hiddenSubscriberCount)}{' '}
                          <span className="font-sans text-slate-400">subs</span>
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span>
                          {formatCompactNumber(comp.totalViews ?? 0)}{' '}
                          <span className="font-sans text-slate-400">total views</span>
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span>
                          {formatCompactNumber(comp.medianViews)}{' '}
                          <span className="font-sans text-slate-400">median</span>
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        Last checked:{' '}
                        {comp.lastCheckedAt
                          ? `${formatRelativeAge(comp.lastCheckedAt)} (${formatDateTime(comp.lastCheckedAt)})`
                          : 'Never'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {safeChannelUrl && (
                      <a
                        href={safeChannelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Open on YouTube
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={isRefreshing || refreshingAll}
                      onClick={() => void handleRefreshOne(comp)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw className={cn('w-3.5 h-3.5', isRefreshing && 'animate-spin')} />
                      {isRefreshing ? 'Refreshing…' : 'Refresh'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRemoveTarget(comp)}
                      aria-label={`Remove ${comp.name}`}
                      title={`Remove ${comp.name}`}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 dark:hover:text-red-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Horizontally Scrollable Top 8 Videos Row */}
                {isRefreshing && topVideos.length === 0 ? (
                  <div className="flex gap-3.5 overflow-x-auto pb-2 animate-pulse">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div
                        key={i}
                        className="w-[272px] shrink-0 rounded-xl border border-slate-200/70 dark:border-slate-800/70 overflow-hidden"
                      >
                        <div className="aspect-video bg-slate-200 dark:bg-slate-800" />
                        <div className="p-3 space-y-2">
                          <div className="h-3.5 w-full rounded bg-slate-200 dark:bg-slate-800" />
                          <div className="h-3 w-2/3 rounded bg-slate-200/80 dark:bg-slate-800/70" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : topVideos.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B0D11]/50 px-4 py-6 text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No videos analyzed yet. Click <span className="font-medium text-slate-700 dark:text-slate-200">Refresh</span> to fetch the latest 50 uploads and rank the top {COMPETITOR_TOP_VIDEO_COUNT} outliers (~3 quota units).
                    </p>
                  </div>
                ) : (
                  <div className="flex gap-3.5 overflow-x-auto pb-2 -mx-1 px-1 snap-x snap-mandatory">
                    {topVideos.map((v) => {
                      const watchUrl = getVideoWatchUrl(v);
                      const isOutlier = v.isOutlier ?? v.outlierScore >= 3;
                      const isTrending = Boolean(v.isTrending);
                      const explanation = explanationOverrides[v.id] ?? v.aiExplanation ?? '';
                      const isExplaining = Boolean(explainingIds[v.id]);
                      const isCreatingIdea = Boolean(turningIdeaIds[v.id]);
                      const engPct =
                        typeof v.engagementRate === 'number' && Number.isFinite(v.engagementRate)
                          ? `${(v.engagementRate * 100).toFixed(1)}%`
                          : null;

                      const mediaBlock = (
                        <>
                          <div className="relative aspect-video w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                            <CompetitorVideoThumb src={v.thumbnailUrl} title={v.title} />
                            <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1.5">
                              <span
                                className={cn(
                                  'inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold tabular-nums shadow-sm',
                                  isOutlier
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-900/80 text-white'
                                )}
                              >
                                {v.outlierScore.toFixed(1)}x
                              </span>
                              {isTrending && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-orange-500 text-white shadow-sm">
                                  <Flame className="w-3 h-3" />
                                  Trending
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="p-3 pb-2 space-y-1.5">
                            <h4 className="text-[13px] font-medium leading-snug text-slate-900 dark:text-slate-100 line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                              {v.title}
                            </h4>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              <span>{formatCompactNumber(v.views)} views</span>
                              <span>·</span>
                              <span>{formatRelativeAge(v.publishedAt)}</span>
                              {engPct && (
                                <>
                                  <span>·</span>
                                  <span title="Engagement rate (likes + comments) / views">
                                    {engPct} eng
                                  </span>
                                </>
                              )}
                            </div>
                            {typeof v.viewsPerDay === 'number' && v.viewsPerDay > 0 && (
                              <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                                {formatCompactNumber(Math.round(v.viewsPerDay))} views/day
                              </p>
                            )}
                          </div>
                        </>
                      );

                      return (
                        <article
                          key={v.id}
                          className="w-[272px] sm:w-[290px] shrink-0 snap-start rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0D11]/60 overflow-hidden flex flex-col"
                        >
                          {watchUrl ? (
                            <a
                              href={watchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                              {mediaBlock}
                            </a>
                          ) : (
                            <div className="group block">{mediaBlock}</div>
                          )}

                          {/* Saved AI Explanation preview */}
                          {explanation && (
                            <div className="mx-3 mb-2 rounded-lg border border-blue-200/70 dark:border-blue-900/50 bg-blue-50/60 dark:bg-blue-950/25 p-2.5 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <AiBadge />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReadingExplanation({
                                      video: v,
                                      competitor: comp,
                                      text: explanation,
                                    })
                                  }
                                  className="text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:underline"
                                >
                                  Read full
                                </button>
                              </div>
                              <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 line-clamp-3">
                                {explanation.replace(/[#*_`>]/g, '')}
                              </p>
                            </div>
                          )}

                          {/* Actions */}
                          <div className="mt-auto p-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isExplaining}
                              onClick={() => void handleExplainWithAi(comp, v)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-blue-200 dark:border-blue-900/60 bg-white dark:bg-[#13161C] text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-50 whitespace-nowrap"
                            >
                              <Sparkles className={cn('w-3 h-3', isExplaining && 'animate-pulse')} />
                              {isExplaining
                                ? 'Explaining…'
                                : explanation
                                ? 'Re-explain'
                                : 'Explain with AI'}
                            </button>
                            <button
                              type="button"
                              disabled={isCreatingIdea}
                              onClick={() => void handleTurnIntoIdea(comp, v)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                            >
                              <Lightbulb className="w-3 h-3" />
                              {isCreatingIdea ? 'Saving…' : 'Turn into idea'}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Add Competitor Modal */}
      <Modal
        open={addOpen}
        title="Add competitor"
        onClose={() => !adding && setAddOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={(e) => void handleAddCompetitor(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="competitor-lookup-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              YouTube channel URL, @handle, or channel ID
            </label>
            <input
              id="competitor-lookup-input"
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="@handle, https://youtube.com/@handle, or UC..."
              required
              autoFocus
              disabled={adding}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Uses <span className="font-mono">channels.list</span> (1 quota unit) to fetch name, handle, avatar, subscribers, total views, and URL.
            </p>
          </div>

          {addError && <ErrorBanner message={addError} />}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={adding}
              onClick={() => setAddOpen(false)}
              className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adding || !lookupInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {adding && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              {adding ? 'Resolving…' : 'Add competitor'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Refresh All Quota Estimate Modal */}
      <Modal
        open={refreshAllModalOpen}
        title="Refresh all competitors"
        onClose={() => !refreshingAll && setRefreshAllModalOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D11] p-4 space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">Competitors</span>
              <span className="font-mono font-semibold tabular-nums">{scoped.length}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">Cost per competitor</span>
              <span className="font-mono tabular-nums">~{COMPETITOR_REFRESH_QUOTA_UNITS} units</span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                Estimated total quota
              </span>
              <span
                className={cn(
                  'font-mono font-semibold tabular-nums',
                  exceedsQuotaCap
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-900 dark:text-slate-100'
                )}
              >
                ~{estimatedAllUnits} units
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Each refresh calls <span className="font-mono">channels.list</span> (1),{' '}
            <span className="font-mono">playlistItems.list</span> (1), and{' '}
            <span className="font-mono">videos.list</span> (1) — never{' '}
            <span className="font-mono">search.list</span>.
          </p>

          {exceedsQuotaCap && (
            <ErrorBanner
              message={`Refresh all refused: estimated quota cost (${estimatedAllUnits} units) exceeds the ${COMPETITOR_REFRESH_MAX_ESTIMATED_UNITS}-unit safety limit. Refresh competitors individually instead.`}
            />
          )}

          {refreshAllProgress && (
            <div className="text-xs font-mono tabular-nums text-blue-700 dark:text-blue-300 flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>
                Refreshing {Math.min(refreshAllProgress.done + 1, refreshAllProgress.total)} of{' '}
                {refreshAllProgress.total}: {refreshAllProgress.currentName}
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={refreshingAll}
              onClick={() => setRefreshAllModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={exceedsQuotaCap || refreshingAll || scoped.length === 0}
              onClick={() => void handleConfirmRefreshAll()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', refreshingAll && 'animate-spin')} />
              {refreshingAll ? 'Refreshing…' : 'Start refresh'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Remove Competitor Confirmation Modal */}
      <Modal
        open={Boolean(removeTarget)}
        title="Remove competitor"
        onClose={() => !removing && setRemoveTarget(null)}
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Remove{' '}
            <strong className="font-semibold text-slate-900 dark:text-slate-100">
              {removeTarget?.name}
            </strong>{' '}
            and its tracked outlier videos from this channel?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={removing}
              onClick={() => setRemoveTarget(null)}
              className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={removing}
              onClick={() => void handleConfirmRemove()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
            >
              {removing ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Full AI Explanation Modal */}
      <Modal
        open={Boolean(readingExplanation)}
        title="AI outlier explanation"
        onClose={() => setReadingExplanation(null)}
        maxWidth="max-w-lg"
      >
        {readingExplanation && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {readingExplanation.video.title}
                </p>
                <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {readingExplanation.competitor.name} ·{' '}
                  {formatCompactNumber(readingExplanation.video.views)} views ·{' '}
                  {readingExplanation.video.outlierScore.toFixed(1)}x median ·{' '}
                  {formatRelativeAge(readingExplanation.video.publishedAt)}
                </p>
              </div>
              <AiBadge />
            </div>
            <div className="prose prose-sm dark:prose-invert max-w-none text-slate-700 dark:text-slate-200">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {readingExplanation.text}
              </ReactMarkdown>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
