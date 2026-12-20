import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Download,
  ExternalLink,
  LayoutGrid,
  Table2,
  X,
} from 'lucide-react';
import { EmptyState, ErrorBanner } from '@/src/components/ui/Primitives';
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

function formatBadgeClass(format: 'Short' | 'Long' | null): string {
  if (format === 'Short') {
    return 'bg-amber-500/12 text-amber-700 dark:text-amber-300';
  }
  if (format === 'Long') {
    return 'bg-blue-500/12 text-blue-700 dark:text-blue-300';
  }
  return 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
}

function VideosSkeleton({ view }: { view: ViewMode }) {
  if (view === 'table') {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80 animate-pulse" aria-label="Loading published videos">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3">
            <div className="w-24 aspect-video rounded-md bg-slate-200 dark:bg-slate-800 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-1/4 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="h-3 w-16 rounded bg-slate-200 dark:bg-slate-800 hidden sm:block" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 animate-pulse" aria-label="Loading published videos">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-3 space-y-2.5">
          <div className="aspect-video w-full rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-11/12 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
        </div>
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Grid / Table toggle */}
          <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => changeView('grid')}
              aria-pressed={view === 'grid'}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors',
                view === 'grid'
                  ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Grid
            </button>
            <button
              type="button"
              onClick={() => changeView('table')}
              aria-pressed={view === 'table'}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors',
                view === 'table'
                  ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              <Table2 className="w-3.5 h-3.5" />
              Table
            </button>
          </div>

          {/* Format filter */}
          <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70" role="group" aria-label="Format filter">
            {(['all', 'Long', 'Short'] as FormatFilter[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                aria-pressed={formatFilter === fmt}
                className={cn(
                  'px-2.5 py-1 text-xs font-medium rounded-md transition-colors',
                  formatFilter === fmt
                    ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {fmt === 'all' ? 'All' : fmt}
              </button>
            ))}
          </div>

          {/* Sort selector */}
          <select
            aria-label="Sort videos"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="mostViews">Most views</option>
            <option value="mostLikes">Most likes</option>
            <option value="highestEngagement">Highest engagement</option>
          </select>

          <label className="inline-flex items-center gap-2 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={excludeLegacy}
              onChange={(e) => setExcludeLegacy(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Exclude legacy{legacyCount > 0 ? ` (${legacyCount})` : ''}
          </label>

          {searchQuery.trim() && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="inline-flex items-center gap-1 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300 px-2 py-1 text-xs font-medium hover:bg-blue-500/20"
            >
              Search: “{searchQuery.trim()}”
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {visibleVideos.length} of {publishedVideos.length} video{publishedVideos.length === 1 ? '' : 's'}
        </span>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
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
            const views = video.performance?.views ?? 0;
            const likes = video.performance?.likes ?? 0;
            const comments = video.performance?.comments ?? 0;
            const eng = getVideoEngagementPct(video);
            const published = video.publishedAt || video.publishAt;

            return (
              <div
                key={video.id}
                className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden flex flex-col hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
              >
                <a
                  href={ytHref || `/video/${video.id}`}
                  target={ytHref ? '_blank' : undefined}
                  rel={ytHref ? 'noopener noreferrer' : undefined}
                  onClick={
                    ytHref
                      ? undefined
                      : (e) => {
                          e.preventDefault();
                          navigate(`/video/${video.id}`);
                        }
                  }
                  className="block flex-1 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500"
                >
                  <div className="relative aspect-video w-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={video.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <ExternalLink className="w-5 h-5" />
                      </div>
                    )}
                    {duration && (
                      <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-mono tabular-nums font-medium text-white leading-none">
                        {duration}
                      </span>
                    )}
                  </div>

                  <div className="p-3 space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {video.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{formatDateShort(published)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatCompactNumber(views)} views</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>
                        {formatCompactNumber(likes)} likes · {formatCompactNumber(comments)} cmt
                      </span>
                      <span>{eng !== null ? `${eng.toFixed(1)}%` : '—'}</span>
                    </div>
                  </div>
                </a>

                <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                  <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-medium', formatBadgeClass(fmt))}>
                    {fmt || '—'}
                  </span>
                  <Link
                    to={`/video/${video.id}`}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    Open in studio
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-2.5 w-28">Thumbnail</th>
                <th className="text-left font-medium px-4 py-2.5">Title</th>
                <th className="text-left font-medium px-4 py-2.5 whitespace-nowrap">Published</th>
                <th className="text-right font-medium px-4 py-2.5">Views</th>
                <th className="text-right font-medium px-4 py-2.5">Likes</th>
                <th className="text-right font-medium px-4 py-2.5">Comments</th>
                <th className="text-right font-medium px-4 py-2.5 whitespace-nowrap">Engagement %</th>
                <th className="text-right font-medium px-4 py-2.5">Duration</th>
                <th className="text-left font-medium px-4 py-2.5">Format</th>
                <th className="text-right font-medium px-4 py-2.5 whitespace-nowrap">Studio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {visibleVideos.map((video) => {
                const ytHref = getVideoYouTubeHref(video);
                const thumb = getVideoThumbnailUrl(video);
                const duration = formatVideoDuration(video.duration);
                const fmt = getVideoFormat(video.duration);
                const views = video.performance?.views ?? 0;
                const likes = video.performance?.likes ?? 0;
                const comments = video.performance?.comments ?? 0;
                const eng = getVideoEngagementPct(video);
                const published = video.publishedAt || video.publishAt;

                return (
                  <tr
                    key={video.id}
                    onClick={() => {
                      if (ytHref) openInNewTab(ytHref);
                      else navigate(`/video/${video.id}`);
                    }}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-2.5">
                      <div className="w-24 aspect-video rounded-md overflow-hidden bg-slate-200 dark:bg-slate-800">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <ExternalLink className="w-3.5 h-3.5" />
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 max-w-xs">
                      {ytHref ? (
                        <a
                          href={ytHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 line-clamp-2"
                        >
                          {video.title}
                        </a>
                      ) : (
                        <span className="font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                          {video.title}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateShort(published)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatCompactNumber(views)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatCompactNumber(likes)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatCompactNumber(comments)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {eng !== null ? `${eng.toFixed(2)}%` : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {duration || '—'}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className={cn('px-2 py-0.5 rounded text-[11px] font-medium', formatBadgeClass(fmt))}>
                        {fmt || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <Link
                        to={`/video/${video.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Open in studio
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination button */}
      {canLoadFromYouTube && publishedVideos.length > 0 && (
        <div className="flex items-center justify-center pt-2">
          {exhausted ? (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              All uploads loaded from YouTube.
            </span>
          ) : (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void handleLoadMore()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 disabled:opacity-50 transition-colors"
            >
              <Download className={cn('w-3.5 h-3.5', loadingMore && 'animate-bounce')} />
              {loadingMore ? 'Loading from YouTube…' : 'Load more from YouTube'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
