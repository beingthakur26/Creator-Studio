import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Download,
  ExternalLink,
  LayoutGrid,
  Table2,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { getUploadsCursorStatus, loadMoreChannelUploads } from '@/src/data/youtubeSync';
import { cn, formatCompactNumber, formatDateShort, isLegacyVideo } from '@/src/lib/utils';
import type { Channel, Video } from '@/src/types/models';
import {
  formatVideoDuration,
  getVideoEngagementPct,
  getVideoFormat,
  getVideoThumbnailUrl,
  getVideoYouTubeHref,
  openInNewTab,
} from './videoFormat';

type ViewMode = 'grid' | 'table';
type FormatFilter = 'all' | 'Long' | 'Short';
type SortOption = 'newest' | 'oldest' | 'mostViews' | 'mostLikes' | 'highestEngagement';

const VIEW_STORAGE_KEY = 'cs_channel_videos_view';

function readInitialView(): ViewMode {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'table' ? 'table' : 'grid';
  } catch {
    return 'grid';
  }
}

function getFormatVariant(format: 'Short' | 'Long' | null): 'warning' | 'info' | 'default' {
  if (format === 'Short') return 'warning';
  if (format === 'Long') return 'info';
  return 'default';
}

function VideosSkeleton({ view }: { view: ViewMode }) {
  if (view === 'table') {
    return (
      <Card padding="none" className="divide-y divide-line-subtle" aria-label="Loading published videos">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3">
            <Skeleton className="w-24 aspect-video rounded-[var(--cs-radius-sm)] shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-1/4" />
            </div>
            <Skeleton className="h-3 w-16 hidden sm:block" />
          </div>
        ))}
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4" aria-label="Loading published videos">
      {Array.from({ length: 8 }).map((_, i) => (
        <Card key={i} padding="none" className="overflow-hidden">
          <Skeleton className="aspect-video w-full rounded-none" />
          <div className="p-3 space-y-2">
            <Skeleton className="h-3.5 w-11/12" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </Card>
      ))}
    </div>
  );
}

export function ChannelPublishedVideosPage({
  channel,
  channelVideos,
}: {
  channel: Channel;
  channelVideos: Video[];
}) {
  const { loading, searchQuery, setSearchQuery, refreshAll, notify } = useStudio();
  const navigate = useNavigate();

  const [view, setView] = useState<ViewMode>(readInitialView);
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [excludeLegacy, setExcludeLegacy] = useState(true);
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState<boolean>(() => getUploadsCursorStatus(channel).exhausted);

  useEffect(() => {
    setExhausted(getUploadsCursorStatus(channel).exhausted);
    setLoadError(null);
  }, [channel]);

  function changeView(next: ViewMode) {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }

  const publishedVideos = useMemo(
    () =>
      channelVideos.filter(
        (v) => v.stage === 'Published' || v.stage === 'Analyzed' || Boolean(v.youtubeVideoId)
      ),
    [channelVideos]
  );

  const legacyCount = useMemo(
    () => publishedVideos.filter((v) => isLegacyVideo(v)).length,
    [publishedVideos]
  );

  const visibleVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = publishedVideos.filter((v) => {
      if (excludeLegacy && isLegacyVideo(v)) return false;
      if (formatFilter !== 'all') {
        const fmt = getVideoFormat(v.duration);
        if (fmt !== formatFilter) return false;
      }
      if (q) {
        const inTitle = v.title.toLowerCase().includes(q);
        const inHook = (v.hook || '').toLowerCase().includes(q);
        const inTags = v.tags.some((t) => t.toLowerCase().includes(q));
        if (!inTitle && !inHook && !inTags) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'newest') {
        return (b.publishedAt || b.publishAt || b.createdAt).localeCompare(
          a.publishedAt || a.publishAt || a.createdAt
        );
      }
      if (sortBy === 'oldest') {
        return (a.publishedAt || a.publishAt || a.createdAt).localeCompare(
          b.publishedAt || b.publishAt || b.createdAt
        );
      }
      if (sortBy === 'mostViews') {
        return (b.performance?.views ?? 0) - (a.performance?.views ?? 0);
      }
      if (sortBy === 'mostLikes') {
        return (b.performance?.likes ?? 0) - (a.performance?.likes ?? 0);
      }
      return (getVideoEngagementPct(b) ?? -1) - (getVideoEngagementPct(a) ?? -1);
    });
  }, [publishedVideos, excludeLegacy, formatFilter, searchQuery, sortBy]);

  const canLoadFromYouTube = Boolean(
    channel.uploadsPlaylistId || channel.youtubeChannelId || channel.handle || channel.url
  );

  async function handleLoadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    try {
      const result = await loadMoreChannelUploads(channel);
      setExhausted(!result.hasMore);
      await refreshAll();
      if (result.importedCount > 0) {
        notify(
          `Loaded ${result.importedCount} more video${result.importedCount === 1 ? '' : 's'} from YouTube.`,
          'success'
        );
      } else if (!result.hasMore) {
        notify('All available uploads are already cached.', 'info');
      } else {
        notify('No new uploads found in this batch. Click again to continue scanning.', 'info');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load more videos from YouTube.';
      setLoadError(msg);
      notify(msg, 'error');
    } finally {
      setLoadingMore(false);
    }
  }

  const hasActiveFilters = formatFilter !== 'all' || Boolean(searchQuery.trim()) || (excludeLegacy && legacyCount > 0);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs<ViewMode>
            variant="segmented"
            ariaLabel="Published videos view mode"
            value={view}
            onChange={changeView}
            items={[
              { value: 'grid', label: 'Grid', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
              { value: 'table', label: 'Table', icon: <Table2 className="w-3.5 h-3.5" /> },
            ]}
          />

          <Tabs<FormatFilter>
            variant="segmented"
            ariaLabel="Video format filter"
            value={formatFilter}
            onChange={setFormatFilter}
            items={[
              { value: 'all', label: 'All' },
              { value: 'Long', label: 'Long' },
              { value: 'Short', label: 'Short' },
            ]}
          />

          <div className="w-44">
            <Select
              size="sm"
              aria-label="Sort videos"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              options={[
                { value: 'newest', label: 'Newest' },
                { value: 'oldest', label: 'Oldest' },
                { value: 'mostViews', label: 'Most views' },
                { value: 'mostLikes', label: 'Most likes' },
                { value: 'highestEngagement', label: 'Highest engagement' },
              ]}
            />
          </div>

          <label className="inline-flex items-center gap-2 h-[var(--cs-control-sm)] px-3 rounded-[var(--cs-radius-input)] border border-line bg-surface text-xs font-medium text-fg-secondary hover:text-fg hover:border-line-strong cursor-pointer select-none whitespace-nowrap transition-colors">
            <input
              type="checkbox"
              checked={excludeLegacy}
              onChange={(e) => setExcludeLegacy(e.target.checked)}
              className="rounded border-line accent-[var(--cs-accent)]"
            />
            Exclude legacy{legacyCount > 0 ? ` (${legacyCount})` : ''}
          </label>

          {searchQuery.trim() && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="inline-flex items-center gap-1 rounded-[var(--cs-radius-sm)] border border-[var(--cs-info-border)] bg-info-soft text-info-text px-2 py-1 text-xs font-medium hover:opacity-85 transition-opacity"
            >
              Search: “{searchQuery.trim()}”
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </div>

        <span className="font-mono text-xs tabular-nums text-fg-secondary shrink-0">
          {visibleVideos.length} of {publishedVideos.length} video{publishedVideos.length === 1 ? '' : 's'}
        </span>
      </div>

      <p className="text-xs text-fg-muted">
        Format labels (Short ≤ 3:00, Long &gt; 3:00) are approximate because the YouTube Data API does not flag Shorts.
      </p>

      {loadError && <ErrorBanner message={loadError} onRetry={() => void handleLoadMore()} />}

      {loading && publishedVideos.length === 0 ? (
        <VideosSkeleton view={view} />
      ) : publishedVideos.length === 0 ? (
        <EmptyState
          title="No published videos cached yet"
          description={
            canLoadFromYouTube
              ? 'Load this channel’s uploads from YouTube using its uploads playlist. They will be cached in Firestore.'
              : 'Mark a video as Published or link this channel to YouTube to import uploads.'
          }
          actionLabel={canLoadFromYouTube ? 'Load videos from YouTube' : undefined}
          onAction={canLoadFromYouTube ? () => void handleLoadMore() : undefined}
        />
      ) : visibleVideos.length === 0 ? (
        <EmptyState
          title="No matching videos"
          description="Try clearing the format filter or top-bar search query."
          actionLabel={hasActiveFilters ? 'Clear filters' : undefined}
          onAction={
            hasActiveFilters
              ? () => {
                  setFormatFilter('all');
                  setExcludeLegacy(false);
                  setSearchQuery('');
                }
              : undefined
          }
        />
      ) : view === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visibleVideos.map((video) => {
            const ytHref = getVideoYouTubeHref(video);
            const thumb = getVideoThumbnailUrl(video);
            const duration = formatVideoDuration(video.duration);
            const fmt = getVideoFormat(video.duration);
            const hasPerf = Boolean(video.performance);
            const views = video.performance?.views;
            const likes = video.performance?.likes;
            const comments = video.performance?.comments;
            const eng = getVideoEngagementPct(video);
            const published = video.publishedAt || video.publishAt;

            return (
              <Card
                key={video.id}
                padding="none"
                className="group overflow-hidden flex flex-col hover:border-line-strong transition-colors"
              >
                <a
                  href={ytHref || `/channel/${channel.id}/ideas/${video.id}`}
                  target={ytHref ? '_blank' : undefined}
                  rel={ytHref ? 'noopener noreferrer' : undefined}
                  onClick={
                    ytHref
                      ? undefined
                      : (e) => {
                          e.preventDefault();
                          navigate(`/channel/${channel.id}/ideas/${video.id}`);
                        }
                  }
                  className="block flex-1 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--cs-focus-ring)]"
                >
                  <div className="relative aspect-video w-full bg-surface-secondary overflow-hidden border-b border-line-subtle">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={video.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-fg-muted">
                        <ExternalLink className="w-5 h-5" aria-hidden="true" />
                      </div>
                    )}
                    {duration && (
                      <span className="absolute bottom-1.5 right-1.5 rounded-[var(--cs-radius-xs)] bg-black/80 px-1.5 py-0.5 font-mono text-[11px] tabular-nums font-medium text-white leading-none">
                        {duration}
                      </span>
                    )}
                  </div>

                  <div className="p-3 space-y-1.5">
                    <h3 className="text-sm font-semibold text-fg leading-snug line-clamp-2 group-hover:text-accent transition-colors">
                      {video.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs tabular-nums text-fg-secondary">
                      <span>{formatDateShort(published)}</span>
                      {typeof views === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatCompactNumber(views)} views</span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5 font-mono text-[11px] tabular-nums text-fg-muted">
                      <span>
                        {hasPerf
                          ? `${formatCompactNumber(likes ?? 0)} likes · ${formatCompactNumber(comments ?? 0)} cmt`
                          : 'No stats yet'}
                      </span>
                      <span>{eng !== null ? `${eng.toFixed(1)}%` : '—'}</span>
                    </div>
                  </div>
                </a>

                <div className="px-3 py-2 border-t border-line-subtle flex items-center justify-between gap-2 bg-surface-secondary/35">
                  <Badge variant={getFormatVariant(fmt)} size="sm">
                    {fmt || '—'}
                  </Badge>
                  <Link
                    to={`/channel/${channel.id}/ideas/${video.id}`}
                    className="text-xs font-medium text-fg-secondary hover:text-accent transition-colors whitespace-nowrap"
                  >
                    Open in studio
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">Thumbnail</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Published</TableHead>
              <TableHead align="right">Views</TableHead>
              <TableHead align="right">Likes</TableHead>
              <TableHead align="right">Comments</TableHead>
              <TableHead align="right">Engagement</TableHead>
              <TableHead align="right">Duration</TableHead>
              <TableHead>Format</TableHead>
              <TableHead align="right">Studio</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleVideos.map((video) => {
              const ytHref = getVideoYouTubeHref(video);
              const thumb = getVideoThumbnailUrl(video);
              const duration = formatVideoDuration(video.duration);
              const fmt = getVideoFormat(video.duration);
              const hasPerf = Boolean(video.performance);
              const views = video.performance?.views;
              const likes = video.performance?.likes;
              const comments = video.performance?.comments;
              const eng = getVideoEngagementPct(video);
              const published = video.publishedAt || video.publishAt;

              return (
                <TableRow
                  key={video.id}
                  interactive
                  onClick={() => {
                    if (ytHref) openInNewTab(ytHref);
                    else navigate(`/channel/${channel.id}/ideas/${video.id}`);
                  }}
                >
                  <TableCell>
                    <div className="w-24 aspect-video rounded-[var(--cs-radius-sm)] overflow-hidden bg-surface-secondary border border-line-subtle">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-fg-muted">
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-xs">
                    {ytHref ? (
                      <a
                        href={ytHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="font-medium text-fg hover:text-accent line-clamp-2 transition-colors"
                      >
                        {video.title}
                      </a>
                    ) : (
                      <span className="font-medium text-fg line-clamp-2">{video.title}</span>
                    )}
                  </TableCell>
                  <TableCell mono muted className="whitespace-nowrap">
                    {formatDateShort(published)}
                  </TableCell>
                  <TableCell align="right" mono>
                    {typeof views === 'number' ? formatCompactNumber(views) : '—'}
                  </TableCell>
                  <TableCell align="right" mono muted>
                    {hasPerf ? formatCompactNumber(likes ?? 0) : '—'}
                  </TableCell>
                  <TableCell align="right" mono muted>
                    {hasPerf ? formatCompactNumber(comments ?? 0) : '—'}
                  </TableCell>
                  <TableCell align="right" mono muted>
                    {eng !== null ? `${eng.toFixed(2)}%` : '—'}
                  </TableCell>
                  <TableCell align="right" mono muted className="whitespace-nowrap">
                    {duration || '—'}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge variant={getFormatVariant(fmt)} size="sm">
                      {fmt || '—'}
                    </Badge>
                  </TableCell>
                  <TableCell align="right" className="whitespace-nowrap">
                    <Link
                      to={`/channel/${channel.id}/ideas/${video.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-xs font-medium text-fg-secondary hover:text-accent transition-colors"
                    >
                      Open in studio
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      {/* Pagination button */}
      {canLoadFromYouTube && publishedVideos.length > 0 && (
        <div className="flex items-center justify-center pt-2">
          {exhausted ? (
            <span className="text-xs text-fg-muted">
              All uploads loaded from YouTube.
            </span>
          ) : (
            <Button
              variant="outline"
              size="sm"
              loading={loadingMore}
              leftIcon={<Download className={cn('w-3.5 h-3.5', loadingMore && 'animate-bounce')} aria-hidden="true" />}
              onClick={() => void handleLoadMore()}
            >
              {loadingMore ? 'Loading from YouTube…' : 'Load more from YouTube'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
