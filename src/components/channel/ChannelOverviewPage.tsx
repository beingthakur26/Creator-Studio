import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ExternalLink, FileUp, Globe, Mail, RefreshCw } from 'lucide-react';
import { EmptyState, ErrorBanner } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { cacheLatestUploads, syncChannelFromYouTube } from '@/src/data/youtubeSync';
import {
  cn,
  formatCompactNumber,
  formatDateShort,
  formatDateTime,
  formatSubscriberCount,
  isLegacyVideo,
} from '@/src/lib/utils';
import { youtubeService } from '@/src/services/youtubeService';
import type { AutoChannelLink, Channel, ChannelLinkPlatform, ManualChannelLink, Video } from '@/src/types/models';

const PLATFORM_LABELS: Record<ChannelLinkPlatform, string> = {
  instagram: 'Instagram',
  discord: 'Discord',
  x: 'X / Twitter',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  website: 'Website',
  email: 'Email',
};

function isSafeLinkHref(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase().startsWith('mailto:')) return trimmed.includes('@');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function inferPlatform(url: string): ChannelLinkPlatform {
  const lower = url.toLowerCase();
  if (lower.startsWith('mailto:')) return 'email';
  if (lower.includes('instagram.com') || lower.includes('instagr.am')) return 'instagram';
  if (lower.includes('discord.gg') || lower.includes('discord.com')) return 'discord';
  if (lower.includes('x.com') || lower.includes('twitter.com')) return 'x';
  if (lower.includes('facebook.com') || lower.includes('fb.com')) return 'facebook';
  if (lower.includes('tiktok.com')) return 'tiktok';
  return 'website';
}

function LinkIcon({ type }: { type: ChannelLinkPlatform }) {
  switch (type) {
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-none stroke-current shrink-0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="0.8" className="fill-current stroke-none" />
        </svg>
      );
    case 'discord':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true">
          <path d="M19.3 5.3A16 16 0 0 0 15.4 4l-.2.4a14 14 0 0 1 3.4 1.2 13 13 0 0 0-13.2 0A14 14 0 0 1 8.8 4.4L8.6 4a16 16 0 0 0-3.9 1.3C2.2 9 1.5 12.6 1.8 16.2a16 16 0 0 0 4.8 2.4l1-1.6a10 10 0 0 1-1.6-.8l.4-.3a11.5 11.5 0 0 0 11.2 0l.4.3a10 10 0 0 1-1.6.8l1 1.6a16 16 0 0 0 4.8-2.4c.4-4.1-.7-7.7-2.9-10.9ZM8.7 14c-.9 0-1.7-.9-1.7-1.9s.7-1.9 1.7-1.9 1.7.9 1.7 1.9-.7 1.9-1.7 1.9Zm6.6 0c-.9 0-1.7-.9-1.7-1.9s.7-1.9 1.7-1.9 1.7.9 1.7 1.9-.7 1.9-1.7 1.9Z" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true">
          <path d="M18.2 3h3.1l-6.8 7.8L22.5 21h-6.3l-4.9-6.4L5.7 21H2.6l7.3-8.3L2 3h6.4l4.4 5.9L18.2 3Zm-1.1 16.1h1.7L7.5 4.8H5.7l11.4 14.3Z" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true">
          <path d="M14 8.5V7c0-.8.5-1 1-1h2V2.5h-2.8C11.2 2.5 10 4.3 10 6.8v1.7H7.5V12H10v9.5h4V12h2.8l.4-3.5H14Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true">
          <path d="M16.5 3h-2.9v11.8a2.6 2.6 0 1 1-2-2.5V9.3a5.5 5.5 0 1 0 4.9 5.5V8.6a6.7 6.7 0 0 0 3.9 1.2V6.9a3.9 3.9 0 0 1-3.9-3.9Z" />
        </svg>
      );
    case 'email':
      return <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
}

function formatIsoDuration(iso?: string): string {
  if (!iso) return '';
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!match) return '';
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(mins)}:${pad(secs)}`;
  return `${mins}:${pad(secs)}`;
}

function getYouTubeHref(video: Video): string {
  if (video.youtubeUrl && isSafeLinkHref(video.youtubeUrl)) return video.youtubeUrl;
  if (video.youtubeVideoId) return `https://www.youtube.com/watch?v=${encodeURIComponent(video.youtubeVideoId)}`;
  return '';
}

function getVideoThumbnail(video: Video): string {
  if (video.thumbnailUrl && isSafeLinkHref(video.thumbnailUrl)) return video.thumbnailUrl;
  if (video.youtubeVideoId) return `https://i.ytimg.com/vi/${encodeURIComponent(video.youtubeVideoId)}/hqdefault.jpg`;
  return '';
}

function collectLinkChips(channel: Channel): { key: string; url: string; label: string; type: ChannelLinkPlatform }[] {
  const seen = new Set<string>();
  const chips: { key: string; url: string; label: string; type: ChannelLinkPlatform }[] = [];

  const push = (url: string, label: string, type: ChannelLinkPlatform) => {
    if (!isSafeLinkHref(url)) return;
    const norm = url.trim().toLowerCase();
    if (seen.has(norm)) return;
    seen.add(norm);
    chips.push({ key: norm, url: url.trim(), label, type });
  };

  for (const link of (channel.autoLinks || []) as AutoChannelLink[]) {
    push(link.url, PLATFORM_LABELS[link.type] || 'Link', link.type);
  }
  for (const link of (channel.manualLinks || []) as ManualChannelLink[]) {
    push(link.url, link.label || 'Link', inferPlatform(link.url));
  }
  return chips;
}

export function ChannelOverviewSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Loading channel overview">
      <div className="h-36 sm:h-48 lg:h-52 w-full rounded-2xl bg-slate-200 dark:bg-slate-800" />
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-20 h-20 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
        <div className="flex-1 min-w-[200px] space-y-2.5 pt-1">
          <div className="h-6 w-52 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-72 max-w-full rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-full max-w-xl rounded bg-slate-200 dark:bg-slate-800" />
          <div className="flex gap-2 pt-1">
            <div className="h-7 w-24 rounded-full bg-slate-200 dark:bg-slate-800" />
            <div className="h-7 w-24 rounded-full bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
      </div>
      <VideoGridSkeleton count={8} />
    </div>
  );
}

function VideoGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4" aria-label="Loading latest videos">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="space-y-2 animate-pulse">
          <div className="aspect-video w-full rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-11/12 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}

export function ChannelOverviewPage({
  channel,
  channelVideos,
}: {
  channel: Channel;
  channelVideos: Video[];
}) {
  const { refreshAll, notify } = useStudio();
  const [bannerFailed, setBannerFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [descTruncatable, setDescTruncatable] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [fetchingVideos, setFetchingVideos] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const descRef = useRef<HTMLParagraphElement>(null);
  const autoFetchedRef = useRef<Set<string>>(new Set());

  const [excludeLegacy, setExcludeLegacy] = useState(true);

  const linkChips = useMemo(() => collectLinkChips(channel), [channel]);

  const legacyVideosCount = useMemo(
    () => channelVideos.filter((v) => Boolean(v.youtubeVideoId) && isLegacyVideo(v)).length,
    [channelVideos]
  );

  const latestVideos = useMemo(
    () =>
      channelVideos
        .filter((v) => Boolean(v.youtubeVideoId) && (!excludeLegacy || !isLegacyVideo(v)))
        .sort((a, b) => (b.publishedAt || b.publishAt || '').localeCompare(a.publishedAt || a.publishAt || ''))
        .slice(0, 12),
    [channelVideos, excludeLegacy]
  );

  // Reset per-channel UI state
  useEffect(() => {
    setBannerFailed(false);
    setAvatarFailed(false);
    setDescExpanded(false);
    setSyncError(null);
  }, [channel.id]);

  // Measure whether description overflows 2 lines
  useEffect(() => {
    const el = descRef.current;
    if (!el || descExpanded) return;
    const checkOverflow = () => {
      setDescTruncatable(el.scrollHeight > el.clientHeight + 2);
    };
    checkOverflow();
    window.addEventListener('resize', checkOverflow);
    return () => window.removeEventListener('resize', checkOverflow);
  }, [channel.description, descExpanded]);

  // Auto-fetch uploads from playlist once when no YouTube videos are cached yet
  useEffect(() => {
    if (latestVideos.length > 0) return;
    if (!channel.uploadsPlaylistId) return;
    if (!youtubeService.getYouTubeKeyStatus().apiKeyConfigured) return;
    if (autoFetchedRef.current.has(channel.id)) return;

    autoFetchedRef.current.add(channel.id);
    const controller = new AbortController();
    let active = true;

    setFetchingVideos(true);
    setSyncError(null);
    void cacheLatestUploads(channel, { maxUploads: 50, signal: controller.signal })
      .then(async () => {
        if (!active) return;
        await refreshAll();
      })
      .catch((err: unknown) => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) return;
        setSyncError(err instanceof Error ? err.message : 'Could not load latest YouTube videos.');
      })
      .finally(() => {
        if (active) setFetchingVideos(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [channel, latestVideos.length, refreshAll]);

  async function handleSyncNow() {
    if (syncing) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const summary = await syncChannelFromYouTube(channel, { importUploads: true, maxUploads: 50 });
      await refreshAll();
      notify(
        `Synced ${channel.name}: ${summary.importedCount} new, ${summary.updatedCount} updated upload${summary.updatedCount === 1 ? '' : 's'}.`,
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

  const subsText = formatSubscriberCount(
    channel.subscriberCount ?? channel.stats.subscribers,
    channel.hiddenSubscriberCount
  );
  const viewsText = formatCompactNumber(channel.viewCount ?? channel.stats.totalViews);
  const videosTotal = channel.videoCount ?? channel.stats.videoCount;

  const initials = channel.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="space-y-6">
      {/* 1. Banner image (gradient fallback in channel color) */}
      <div
        className="h-36 sm:h-48 lg:h-52 w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800"
        style={
          !channel.bannerUrl || bannerFailed
            ? { backgroundImage: `linear-gradient(135deg, ${channel.color || '#2563EB'} 0%, #0f172a 100%)` }
            : undefined
        }
      >
        {channel.bannerUrl && !bannerFailed && (
          <img
            src={channel.bannerUrl}
            alt={`${channel.name} banner`}
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="w-full h-full object-cover"
          />
        )}
      </div>

      {/* 2–5. Channel header block */}
      <section className="flex flex-col md:flex-row md:items-start gap-4 md:gap-5">
        <div className="shrink-0">
          {channel.avatarUrl && !avatarFailed ? (
            <img
              src={channel.avatarUrl}
              alt={channel.name}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-20 h-20 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-800 bg-slate-200 dark:bg-slate-800"
            />
          ) : (
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center font-display text-2xl font-bold text-white ring-1 ring-slate-200 dark:ring-slate-800 select-none"
              style={{ backgroundColor: channel.color || '#2563EB' }}
              aria-label={channel.name}
            >
              {initials || 'C'}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          {/* Name + handle + stats + country */}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {channel.name}
              </h1>
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: channel.color }}
                aria-hidden="true"
              />
            </div>

            <p className="text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-medium text-slate-700 dark:text-slate-300">{channel.handle}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{subsText === 'Hidden' ? 'Hidden subscribers' : `${subsText} subscribers`}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{viewsText} views</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{videosTotal.toLocaleString()} videos</span>
              {channel.country && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{channel.country}</span>
                </>
              )}
            </p>
          </div>

          {/* 3. Description (2 lines + ...more toggle) */}
          {channel.description && (
            <div className="max-w-3xl text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <p
                ref={descRef}
                className={cn('whitespace-pre-line break-words', !descExpanded && 'line-clamp-2')}
              >
                {channel.description}
              </p>
              {(descTruncatable || descExpanded) && (
                <button
                  type="button"
                  onClick={() => setDescExpanded((prev) => !prev)}
                  className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:underline"
                >
                  {descExpanded ? 'Show less' : '...more'}
                </button>
              )}
            </div>
          )}

          {/* 4. Link chips */}
          {linkChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {linkChips.map((chip) => (
                <a
                  key={chip.key}
                  href={chip.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#13161C] px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  <LinkIcon type={chip.type} />
                  <span>{chip.label}</span>
                </a>
              ))}
            </div>
          )}

          {/* 5. Sync now + Import from Notion + last synced */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={syncing || fetchingVideos}
              onClick={() => void handleSyncNow()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', (syncing || fetchingVideos) && 'animate-spin')} />
              {syncing ? 'Syncing…' : 'Sync now'}
            </button>
            <Link
              to={`/channel/${channel.id}/import`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
            >
              <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
              Import from Notion
            </Link>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Last synced: {channel.lastSyncedAt ? formatDateTime(channel.lastSyncedAt) : 'Never'}
            </span>
          </div>
        </div>
      </section>

      {syncError && <ErrorBanner message={syncError} onRetry={() => void handleSyncNow()} />}

      {/* 6. Latest videos */}
      <section className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Latest videos
          </h2>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={excludeLegacy}
                onChange={(e) => setExcludeLegacy(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Exclude legacy{legacyVideosCount > 0 ? ` (${legacyVideosCount})` : ''}
            </label>
            <Link
              to={`/channel/${channel.id}/videos`}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {(fetchingVideos || syncing) && latestVideos.length === 0 ? (
          <VideoGridSkeleton count={12} />
        ) : latestVideos.length === 0 ? (
          <EmptyState
            title="No cached videos yet"
            description={
              channel.youtubeChannelId || channel.uploadsPlaylistId
                ? 'Click Sync now to fetch and cache the latest uploads from YouTube.'
                : 'Link this channel to YouTube or click Sync now to load its latest uploads.'
            }
            actionLabel="Sync now"
            onAction={() => void handleSyncNow()}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {latestVideos.map((video) => {
              const href = getYouTubeHref(video);
              const thumb = getVideoThumbnail(video);
              const duration = formatIsoDuration(video.duration);
              const views = video.performance?.views;
              const published = video.publishedAt || video.publishAt;

              return (
                <a
                  key={video.id}
                  href={href || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col gap-2 focus:outline-none focus:ring-2 focus:ring-blue-500 rounded-xl"
                >
                  <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-800">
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

                  <div className="space-y-1 min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {video.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex items-center gap-1.5">
                      {typeof views === 'number' && <span>{formatCompactNumber(views)} views</span>}
                      {typeof views === 'number' && published && <span aria-hidden="true">·</span>}
                      {published && <span>{formatDateShort(published)}</span>}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
