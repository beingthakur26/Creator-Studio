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
  Badge,
  Button,
  Card,
  ChannelAvatar,
  ConfirmationDialog,
  EmptyState,
  ErrorBanner,
  IconButton,
  Input,
  Modal,
  SectionHeader,
  Skeleton,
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
      <div className="w-full h-full flex items-center justify-center bg-surface-secondary text-fg-muted">
        <Play className="w-6 h-6" aria-hidden="true" />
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
    <Card padding="md" className="space-y-4" aria-busy="true" aria-label="Loading competitor">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Skeleton className="w-10 h-10 rounded-[var(--cs-radius-button)] shrink-0" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-64" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-20" />
        </div>
      </div>
      <div className="flex gap-3.5 overflow-hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="w-[272px] shrink-0 rounded-[var(--cs-radius-card)] border border-line overflow-hidden"
          >
            <Skeleton className="aspect-video rounded-none" />
            <div className="p-3 space-y-2">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </Card>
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
      <SectionHeader
        title="Tracked competitors"
        description={`Top ${COMPETITOR_TOP_VIDEO_COUNT} outlier videos per channel via channels.list + uploads playlist (never search.list).`}
        actions={
          <>
            {scoped.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                loading={refreshingAll}
                leftIcon={<RefreshCw className={cn('w-3.5 h-3.5', refreshingAll && 'animate-spin')} aria-hidden="true" />}
                onClick={() => setRefreshAllModalOpen(true)}
              >
                Refresh all ({estimatedAllUnits} units)
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={openAddModal}
            >
              Add competitor
            </Button>
          </>
        }
      />

      {!ytStatus.apiKeyConfigured && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--cs-radius-button)] border border-[var(--cs-warning-border)] bg-warning-soft px-4 py-3 text-xs text-warning-text"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{ytStatus.message}</span>
        </div>
      )}

      {pageError && <ErrorBanner message={pageError} />}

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
              <Card key={comp.id} padding="md" className="space-y-4">
                {/* Competitor Header */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <ChannelAvatar
                      src={comp.avatarUrl}
                      name={comp.name}
                      color="#222B30"
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="cs-card-title truncate">{comp.name}</h3>
                        {comp.handle && (
                          <span className="font-mono text-xs text-fg-secondary truncate">
                            {comp.handle}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-secondary">
                        <span className="font-mono tabular-nums text-fg">
                          {formatSubscriberCount(comp.subscriberCount, comp.hiddenSubscriberCount)}{' '}
                          <span className="font-sans text-fg-muted">subs</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-fg">
                          {formatCompactNumber(comp.totalViews ?? 0)}{' '}
                          <span className="font-sans text-fg-muted">total views</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-fg">
                          {formatCompactNumber(comp.medianViews)}{' '}
                          <span className="font-sans text-fg-muted">median</span>
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] tabular-nums text-fg-muted">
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
                        className="inline-flex items-center gap-1.5 h-[var(--cs-control-sm)] px-3 rounded-[var(--cs-radius-button)] border border-line bg-surface text-xs font-medium text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors whitespace-nowrap"
                      >
                        Open on YouTube
                        <ExternalLink className="w-3 h-3 text-fg-secondary" aria-hidden="true" />
                      </a>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={isRefreshing}
                      disabled={refreshingAll}
                      leftIcon={<RefreshCw className={cn('w-3.5 h-3.5', isRefreshing && 'animate-spin')} aria-hidden="true" />}
                      onClick={() => void handleRefreshOne(comp)}
                    >
                      {isRefreshing ? 'Refreshing…' : 'Refresh'}
                    </Button>
                    <IconButton
                      label={`Remove ${comp.name}`}
                      variant="outline"
                      size="sm"
                      onClick={() => setRemoveTarget(comp)}
                      className="hover:text-danger-text hover:border-[var(--cs-error-border)] hover:bg-danger-soft"
                      icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                  </div>
                </div>

                {/* Top Outlier Videos Row */}
                {isRefreshing && topVideos.length === 0 ? (
                  <div className="flex gap-3.5 overflow-x-auto pb-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div
                        key={i}
                        className="w-[272px] shrink-0 rounded-[var(--cs-radius-card)] border border-line overflow-hidden"
                      >
                        <Skeleton className="aspect-video rounded-none" />
                        <div className="p-3 space-y-2">
                          <Skeleton className="h-3.5 w-full" />
                          <Skeleton className="h-3 w-2/3" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : topVideos.length === 0 ? (
                  <div className="rounded-[var(--cs-radius-button)] border border-dashed border-line-strong bg-surface-secondary/40 px-4 py-6 text-center">
                    <p className="text-xs text-fg-secondary">
                      No videos analyzed yet. Click <span className="font-medium text-fg">Refresh</span> to fetch the latest 50 uploads and rank the top {COMPETITOR_TOP_VIDEO_COUNT} outliers (~3 quota units).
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
                          <div className="relative aspect-video w-full overflow-hidden bg-surface-secondary border-b border-line-subtle">
                            <CompetitorVideoThumb src={v.thumbnailUrl} title={v.title} />
                            <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1.5">
                              <span
                                className={cn(
                                  'inline-flex items-center px-1.5 py-0.5 rounded-[var(--cs-radius-xs)] font-mono text-[11px] font-semibold tabular-nums',
                                  isOutlier
                                    ? 'bg-success text-white'
                                    : 'bg-black/80 text-white'
                                )}
                              >
                                {v.outlierScore.toFixed(1)}x
                              </span>
                              {isTrending && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[var(--cs-radius-xs)] text-[11px] font-semibold bg-warning text-white">
                                  <Flame className="w-3 h-3" aria-hidden="true" />
                                  Trending
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="p-3 pb-2 space-y-1.5">
                            <h4 className="text-[13px] font-medium leading-snug text-fg line-clamp-2 group-hover:text-accent transition-colors">
                              {v.title}
                            </h4>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-fg-secondary">
                              <span>{formatCompactNumber(v.views)} views</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatRelativeAge(v.publishedAt)}</span>
                              {engPct && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span title="Engagement rate (likes + comments) / views">
                                    {engPct} eng
                                  </span>
                                </>
                              )}
                            </div>
                            {typeof v.viewsPerDay === 'number' && v.viewsPerDay > 0 && (
                              <p className="font-mono text-[11px] tabular-nums text-fg-muted">
                                {formatCompactNumber(Math.round(v.viewsPerDay))} views/day
                              </p>
                            )}
                          </div>
                        </>
                      );

                      return (
                        <article
                          key={v.id}
                          className="w-[272px] sm:w-[290px] shrink-0 snap-start rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/35 overflow-hidden flex flex-col"
                        >
                          {watchUrl ? (
                            <a
                              href={watchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group block focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--cs-focus-ring)]"
                            >
                              {mediaBlock}
                            </a>
                          ) : (
                            <div className="group block">{mediaBlock}</div>
                          )}

                          {explanation && (
                            <div className="mx-3 mb-2 rounded-[var(--cs-radius-sm)] border border-[var(--cs-info-border)] bg-info-soft p-2.5 space-y-1">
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
                                  className="text-[11px] font-medium text-info-text hover:underline"
                                >
                                  Read full
                                </button>
                              </div>
                              <p className="text-[11px] leading-relaxed text-fg-secondary line-clamp-3">
                                {explanation.replace(/[#*_`>]/g, '')}
                              </p>
                            </div>
                          )}

                          <div className="mt-auto p-3 pt-2 border-t border-line-subtle flex items-center gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              loading={isExplaining}
                              className="flex-1 px-2 text-xs"
                              leftIcon={<Sparkles className={cn('w-3 h-3', isExplaining && 'animate-pulse')} aria-hidden="true" />}
                              onClick={() => void handleExplainWithAi(comp, v)}
                            >
                              {isExplaining ? 'Explaining…' : explanation ? 'Re-explain' : 'Explain'}
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              loading={isCreatingIdea}
                              className="flex-1 px-2 text-xs"
                              leftIcon={<Lightbulb className="w-3 h-3" aria-hidden="true" />}
                              onClick={() => void handleTurnIntoIdea(comp, v)}
                            >
                              {isCreatingIdea ? 'Saving…' : 'Use idea'}
                            </Button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </Card>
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
          <Input
            id="competitor-lookup-input"
            label="YouTube channel URL, @handle, or channel ID"
            hint="Uses channels.list (1 quota unit) to fetch name, handle, avatar, subscribers, total views, and URL."
            type="text"
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
            placeholder="@handle, https://youtube.com/@handle, or UC..."
            required
            autoFocus
            disabled={adding}
          />

          {addError && <ErrorBanner message={addError} />}

          <div className="flex justify-end gap-2 pt-2 border-t border-line-subtle">
            <Button variant="outline" size="md" disabled={adding} onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={adding}
              disabled={!lookupInput.trim()}
            >
              {adding ? 'Resolving…' : 'Add competitor'}
            </Button>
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
          <Card variant="muted" padding="sm" className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-fg-secondary">Competitors</span>
              <span className="font-mono font-semibold tabular-nums text-fg">{scoped.length}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-fg-secondary">Cost per competitor</span>
              <span className="font-mono tabular-nums text-fg">~{COMPETITOR_REFRESH_QUOTA_UNITS} units</span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-line-subtle">
              <span className="font-medium text-fg">Estimated total quota</span>
              <Badge variant={exceedsQuotaCap ? 'error' : 'default'} mono>
                ~{estimatedAllUnits} units
              </Badge>
            </div>
          </Card>

          <p className="text-xs text-fg-secondary leading-relaxed">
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
            <div className="text-xs font-mono tabular-nums text-info-text flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>
                Refreshing {Math.min(refreshAllProgress.done + 1, refreshAllProgress.total)} of{' '}
                {refreshAllProgress.total}: {refreshAllProgress.currentName}
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-line-subtle">
            <Button
              variant="outline"
              size="md"
              disabled={refreshingAll}
              onClick={() => setRefreshAllModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              loading={refreshingAll}
              disabled={exceedsQuotaCap || scoped.length === 0}
              onClick={() => void handleConfirmRefreshAll()}
            >
              {refreshingAll ? 'Refreshing…' : 'Start refresh'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Remove Competitor Confirmation */}
      <ConfirmationDialog
        open={Boolean(removeTarget)}
        title="Remove competitor"
        description={`Remove "${removeTarget?.name || ''}" and its tracked outlier videos from this channel?`}
        confirmLabel="Remove"
        variant="destructive"
        loading={removing}
        onConfirm={() => void handleConfirmRemove()}
        onClose={() => !removing && setRemoveTarget(null)}
      />

      {/* Full AI Explanation Modal */}
      <Modal
        open={Boolean(readingExplanation)}
        title="AI outlier explanation"
        onClose={() => setReadingExplanation(null)}
        maxWidth="max-w-lg"
      >
        {readingExplanation && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-line-subtle">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">
                  {readingExplanation.video.title}
                </p>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-fg-secondary">
                  {readingExplanation.competitor.name} ·{' '}
                  {formatCompactNumber(readingExplanation.video.views)} views ·{' '}
                  {readingExplanation.video.outlierScore.toFixed(1)}x median ·{' '}
                  {formatRelativeAge(readingExplanation.video.publishedAt)}
                </p>
              </div>
              <AiBadge />
            </div>
            <div className="prose prose-sm dark:prose-invert max-w-none text-fg-secondary">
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
