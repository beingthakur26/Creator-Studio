import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Clock,
  ExternalLink,
  FileUp,
  FolderOpen,
  Globe,
  Lightbulb,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorBanner,
  Skeleton,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { syncChannelFromYouTube } from '@/src/data/youtubeSync';
import {
  cn,
  formatCompactNumber,
  formatDateShort,
  formatDateTime,
  formatRelativeAge,
  formatSubscriberCount,
  isValidSafeUrl,
} from '@/src/lib/utils';
import type {
  AutoChannelLink,
  Channel,
  ChannelLinkPlatform,
  ManualChannelLink,
  PipelineStage,
  PriorityLevel,
  Video,
} from '@/src/types/models';
import { NewIdeaModal } from './NewIdeaModal';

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
  return isValidSafeUrl(trimmed);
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

function getStatusVariant(status: Channel['status']): 'success' | 'warning' | 'default' {
  if (status === 'active') return 'success';
  if (status === 'paused') return 'warning';
  return 'default';
}

function getStageBadgeVariant(stage: PipelineStage): 'success' | 'warning' | 'info' | 'default' {
  if (stage === 'Scheduled' || stage === 'Ready' || stage === 'Published' || stage === 'Analyzed') {
    return 'success';
  }
  if (stage === 'Editing' || stage === 'Production') return 'warning';
  if (stage === 'Scripting' || stage === 'Script Done' || stage === 'Researching' || stage === 'Approved') {
    return 'info';
  }
  return 'default';
}

function getPriorityVariant(priority: PriorityLevel): 'error' | 'warning' | 'default' {
  if (priority === 'high') return 'error';
  if (priority === 'med') return 'warning';
  return 'default';
}

function isPublishedOrAnalyzed(stage: PipelineStage): boolean {
  return stage === 'Published' || stage === 'Analyzed';
}

export function ChannelOverviewSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading channel overview">
      <Card padding="none" className="overflow-hidden">
        <Skeleton className="h-28 sm:h-36 lg:h-40 w-full rounded-none" />
        <div className="p-5 flex flex-col md:flex-row md:items-start gap-4">
          <Skeleton className="w-16 h-16 sm:w-20 sm:h-20 rounded-[var(--cs-radius-card)] shrink-0" />
          <div className="flex-1 space-y-2.5">
            <Skeleton className="h-6 w-52" />
            <Skeleton className="h-4 w-72 max-w-full" />
            <Skeleton className="h-4 w-full max-w-xl" />
          </div>
        </div>
      </Card>
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-[var(--cs-radius-card)]" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Skeleton className="h-64 lg:col-span-2 rounded-[var(--cs-radius-card)]" />
        <Skeleton className="h-64 rounded-[var(--cs-radius-card)]" />
      </div>
    </div>
  );
}

interface StrategyRow {
  label: string;
  value: string;
  multiline?: boolean;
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
  const [syncError, setSyncError] = useState<string | null>(null);
  const [newIdeaOpen, setNewIdeaOpen] = useState(false);
  const descRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    setBannerFailed(false);
    setAvatarFailed(false);
    setDescExpanded(false);
    setSyncError(null);
  }, [channel.id]);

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

  const linkChips = useMemo(() => collectLinkChips(channel), [channel]);
  const safeChannelUrl = channel.url && isValidSafeUrl(channel.url) ? channel.url : '';
  const emailChip = useMemo(
    () => linkChips.find((chip) => chip.type === 'email'),
    [linkChips]
  );

  // Real derived stats (never invent missing numbers as zero)
  const hasSubscribers =
    channel.hiddenSubscriberCount ||
    typeof channel.subscriberCount === 'number' ||
    typeof channel.stats?.subscribers === 'number';
  const subsValue = hasSubscribers
    ? formatSubscriberCount(
        channel.subscriberCount ?? channel.stats.subscribers,
        channel.hiddenSubscriberCount
      )
    : '—';

  const viewsRaw = channel.viewCount ?? channel.stats?.totalViews;
  const viewsValue = typeof viewsRaw === 'number' && Number.isFinite(viewsRaw) ? formatCompactNumber(viewsRaw) : '—';

  const videosRaw = channel.videoCount ?? channel.stats?.videoCount;
  const videosValue =
    typeof videosRaw === 'number' && Number.isFinite(videosRaw) ? videosRaw.toLocaleString() : '—';

  const lastUpload = useMemo(() => {
    const publishedDates = channelVideos
      .filter((v) => isPublishedOrAnalyzed(v.stage) || Boolean(v.youtubeVideoId))
      .map((v) => v.publishedAt || '')
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));
    return publishedDates[0] || '';
  }, [channelVideos]);

  const upcomingVideos = useMemo(
    () =>
      channelVideos
        .filter((v) => !isPublishedOrAnalyzed(v.stage) && Boolean(v.publishAt))
        .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || '')),
    [channelVideos]
  );

  const nextPlannedDate = upcomingVideos[0]?.publishAt || '';

  const recentWork = useMemo(
    () =>
      channelVideos
        .filter((v) => !isPublishedOrAnalyzed(v.stage))
        .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))
        .slice(0, 6),
    [channelVideos]
  );

  // Content pipeline overview derived directly from actual video stages
  const pipelineBuckets = useMemo(() => {
    const counts = {
      ideas: 0,
      researching: 0,
      scripting: 0,
      production: 0,
      ready: 0,
      published: 0,
    };
    for (const v of channelVideos) {
      switch (v.stage) {
        case 'Idea':
        case 'Approved':
          counts.ideas += 1;
          break;
        case 'Researching':
          counts.researching += 1;
          break;
        case 'Scripting':
        case 'Script Done':
          counts.scripting += 1;
          break;
        case 'Production':
        case 'Editing':
          counts.production += 1;
          break;
        case 'Ready':
        case 'Scheduled':
          counts.ready += 1;
          break;
        case 'Published':
        case 'Analyzed':
          counts.published += 1;
          break;
      }
    }
    return [
      { key: 'ideas', label: 'Ideas', count: counts.ideas, to: `/channel/${channel.id}/ideas?stage=Idea`, hint: 'Idea & Approved' },
      { key: 'researching', label: 'Researching', count: counts.researching, to: `/channel/${channel.id}/ideas?stage=Researching`, hint: 'Active research' },
      { key: 'scripting', label: 'Scripting', count: counts.scripting, to: `/channel/${channel.id}/ideas?stage=Scripting`, hint: 'Scripting & Done' },
      { key: 'production', label: 'Editing / Production', count: counts.production, to: `/channel/${channel.id}/ideas?stage=Editing`, hint: 'Production & Editing' },
      { key: 'ready', label: 'Ready', count: counts.ready, to: `/channel/${channel.id}/ideas?stage=Ready`, hint: 'Ready & Scheduled' },
      { key: 'published', label: 'Published', count: counts.published, to: `/channel/${channel.id}/videos`, hint: 'Published & Analyzed' },
    ];
  }, [channelVideos, channel.id]);

  // Strategy / Channel Bible — strictly existing supported fields only
  const strategyRows = useMemo<StrategyRow[]>(() => {
    const details = channel.bibleDetails || {};
    const rows: StrategyRow[] = [];
    const push = (label: string, value?: string, multiline = false) => {
      const clean = (value || '').trim();
      if (clean) rows.push({ label, value: clean, multiline });
    };

    push('Niche', channel.niche);
    push('Target audience', details.targetAudience);
    push('Language', details.language || channel.language);

    const scheduleParts: string[] = [];
    if (channel.uploadsPerWeek > 0) scheduleParts.push(`${channel.uploadsPerWeek}/week`);
    if (channel.uploadDays && channel.uploadDays.length > 0) {
      scheduleParts.push(channel.uploadDays.join(', '));
    }
    if (channel.preferredUploadTime) scheduleParts.push(`at ${channel.preferredUploadTime}`);
    if (scheduleParts.length > 0) {
      rows.push({ label: 'Publishing cadence', value: scheduleParts.join(' · ') });
    }

    push('Tone & brand voice', details.tone, true);
    push('Script structure', details.scriptStructure, true);
    push('Title style', details.titleStyle, true);
    push('Thumbnail style', details.thumbnailStyle, true);
    push('CTA template', details.ctaTemplate);
    push('Banned topics & rules', details.bannedTopics, true);
    if (details.extraNotes?.trim()) {
      push('Additional guidelines', details.extraNotes, true);
    } else if (channel.bible?.trim() && rows.length <= 4) {
      push('Channel bible notes', channel.bible, true);
    }
    return rows;
  }, [channel]);

  const pillars = Array.isArray(channel.pillars) ? channel.pillars.filter(Boolean) : [];
  const hasStrategy = strategyRows.length > 0 || pillars.length > 0 || Boolean(channel.keywords?.trim());

  const initials = channel.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const statItems = [
    { label: 'Subscribers', value: subsValue },
    { label: 'Total views', value: viewsValue },
    { label: 'Total videos', value: videosValue },
    { label: 'Last upload', value: lastUpload ? formatDateShort(lastUpload) : 'Unavailable' },
    { label: 'Next planned', value: nextPlannedDate ? formatDateShort(nextPlannedDate) : 'None' },
    { label: 'Last synced', value: channel.lastSyncedAt ? formatRelativeAge(channel.lastSyncedAt) : 'Never', title: channel.lastSyncedAt ? formatDateTime(channel.lastSyncedAt) : undefined },
  ];

  return (
    <div className="space-y-6">
      {/* Section A — Channel identity header */}
      <Card padding="none" className="overflow-hidden">
        <div
          className="h-28 sm:h-36 lg:h-40 w-full relative overflow-hidden bg-surface-secondary border-b border-line-subtle"
          style={
            !channel.bannerUrl || bannerFailed
              ? {
                  backgroundColor: 'var(--cs-surface-secondary)',
                  backgroundImage: channel.color
                    ? `linear-gradient(120deg, ${channel.color}28 0%, transparent 60%)`
                    : undefined,
                }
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

        <div className="p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0 flex-1">
              <div className="shrink-0 -mt-12 sm:-mt-14 relative z-10">
                {channel.avatarUrl && !avatarFailed ? (
                  <img
                    src={channel.avatarUrl}
                    alt={channel.name}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-[var(--cs-radius-card)] object-cover border-2 border-surface bg-surface-secondary shadow-[var(--cs-shadow-sm)]"
                  />
                ) : (
                  <div
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-[var(--cs-radius-card)] flex items-center justify-center font-display text-xl sm:text-2xl font-bold text-white border-2 border-surface shadow-[var(--cs-shadow-sm)] select-none"
                    style={{ backgroundColor: channel.color || 'var(--cs-accent)' }}
                    aria-label={channel.name}
                  >
                    {initials || 'C'}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="cs-page-title text-[22px] sm:text-[26px]">{channel.name}</h1>
                  <Badge variant={getStatusVariant(channel.status)} size="sm" className="capitalize">
                    {channel.status}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-secondary">
                  <span className="font-mono font-medium text-fg">{channel.handle}</span>
                  {channel.country && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{channel.country}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{subsValue === 'Hidden' ? 'Hidden subs' : `${subsValue} subs`}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{viewsValue} views</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{videosValue} videos</span>
                  {emailChip && (
                    <>
                      <span aria-hidden="true">·</span>
                      <a
                        href={emailChip.url}
                        className="inline-flex items-center gap-1 hover:text-fg transition-colors"
                      >
                        <Mail className="w-3 h-3" aria-hidden="true" />
                        <span>{emailChip.url.replace(/^mailto:/i, '')}</span>
                      </a>
                    </>
                  )}
                </div>

                {channel.description && (
                  <div className="max-w-3xl text-sm text-fg-secondary leading-relaxed">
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
                        className="mt-1 text-xs font-medium text-fg hover:underline"
                      >
                        {descExpanded ? 'Show less' : 'Show more'}
                      </button>
                    )}
                  </div>
                )}

                {linkChips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {linkChips.map((chip) => (
                      <a
                        key={chip.key}
                        href={chip.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-[var(--cs-radius-sm)] border border-line bg-surface-secondary/70 px-2.5 py-1 text-xs font-medium text-fg-secondary hover:text-fg hover:border-line-strong transition-colors"
                      >
                        <LinkIcon type={chip.type} />
                        <span>{chip.label}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Clear action hierarchy */}
            <div className="flex flex-wrap items-center gap-2 shrink-0 lg:pt-1">
              <Button
                variant="primary"
                size="sm"
                loading={syncing}
                leftIcon={<RefreshCw className={cn('w-3.5 h-3.5', syncing && 'animate-spin')} aria-hidden="true" />}
                onClick={() => void handleSyncNow()}
              >
                {syncing ? 'Syncing…' : 'Sync now'}
              </Button>
              <Link
                to={`/channel/${channel.id}/settings`}
                className="inline-flex items-center justify-center gap-1.5 h-[var(--cs-control-sm)] px-3 rounded-[var(--cs-radius-button)] border border-line bg-surface text-[13px] font-medium text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5 text-fg-secondary" aria-hidden="true" />
                Edit details
              </Link>
              <Link
                to={`/channel/${channel.id}/import`}
                className="inline-flex items-center justify-center gap-1.5 h-[var(--cs-control-sm)] px-3 rounded-[var(--cs-radius-button)] border border-line bg-surface text-[13px] font-medium text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors whitespace-nowrap"
              >
                <FileUp className="w-3.5 h-3.5 text-fg-secondary" aria-hidden="true" />
                Import Notion
              </Link>
              {safeChannelUrl && (
                <a
                  href={safeChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 h-[var(--cs-control-sm)] px-3 rounded-[var(--cs-radius-button)] text-[13px] font-medium text-fg-secondary hover:bg-surface-hover hover:text-fg transition-colors whitespace-nowrap"
                >
                  YouTube
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      </Card>

      {syncError && <ErrorBanner message={syncError} onRetry={() => void handleSyncNow()} />}

      {/* Section B — Channel performance summary */}
      <section aria-label="Channel performance summary" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {statItems.map((item) => (
          <Card key={item.label} padding="sm" className="space-y-1">
            <p className="text-[11px] font-medium text-fg-secondary truncate">{item.label}</p>
            <p
              title={item.title}
              className="font-mono text-base sm:text-lg font-semibold tabular-nums text-fg truncate"
            >
              {item.value}
            </p>
          </Card>
        ))}
      </section>

      {/* Section D — Content pipeline overview */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Content pipeline</CardTitle>
            <p className="text-xs text-fg-secondary mt-0.5">
              Live video counts grouped from your production workflow.
            </p>
          </div>
          <Link
            to={`/channel/${channel.id}/ideas`}
            className="inline-flex items-center gap-1 text-xs font-medium text-fg-secondary hover:text-fg transition-colors"
          >
            Open Ideas
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {pipelineBuckets.map((bucket) => (
            <Link
              key={bucket.key}
              to={bucket.to}
              className="group rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/50 px-3.5 py-3 hover:border-line-strong hover:bg-surface-elevated transition-colors"
            >
              <p className="text-xs font-medium text-fg-secondary group-hover:text-fg transition-colors truncate">
                {bucket.label}
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-fg">
                {bucket.count}
              </p>
              <p className="mt-0.5 text-[11px] text-fg-muted truncate">{bucket.hint}</p>
            </Link>
          ))}
        </div>
      </Card>

      {/* Sections C & E/F — Strategy + Schedule & Recent Work */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Section C — Channel Strategy / Channel Bible */}
        <Card padding="md" className="xl:col-span-7 space-y-4">
          <CardHeader className="items-center">
            <div className="min-w-0">
              <CardTitle>Channel strategy &amp; bible</CardTitle>
              <p className="text-xs text-fg-secondary mt-0.5">
                Positioning, voice, pillars, and editorial rules powering this channel.
              </p>
            </div>
            <Link
              to={`/channel/${channel.id}/settings`}
              className="inline-flex items-center gap-1.5 h-[var(--cs-control-sm)] px-3 rounded-[var(--cs-radius-button)] border border-line bg-surface text-xs font-medium text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors shrink-0 whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5 text-fg-secondary" aria-hidden="true" />
              Edit strategy
            </Link>
          </CardHeader>

          {!hasStrategy ? (
            <EmptyState
              title="No channel strategy recorded yet"
              description="Add tone, target audience, content pillars, script structure, and visual guidelines in Channel Settings."
            />
          ) : (
            <div className="space-y-4">
              {/* Brand identity strip */}
              <div className="flex flex-wrap items-center gap-4 pb-3 border-b border-line-subtle text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-fg-muted">Brand colour</span>
                  <span
                    className="w-4 h-4 rounded-[var(--cs-radius-xs)] border border-line shrink-0"
                    style={{ backgroundColor: channel.color || 'var(--cs-accent)' }}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-fg">{channel.color || 'Default'}</span>
                </div>
                {typeof channel.subscriberGoal === 'number' && channel.subscriberGoal > 0 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-fg-muted">Subscriber goal</span>
                    <span className="font-mono font-medium tabular-nums text-fg">
                      {formatCompactNumber(channel.subscriberGoal)}
                    </span>
                  </div>
                )}
                {typeof channel.monthlyUploadsGoal === 'number' && channel.monthlyUploadsGoal > 0 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-fg-muted">Monthly uploads goal</span>
                    <span className="font-mono font-medium tabular-nums text-fg">
                      {channel.monthlyUploadsGoal}
                    </span>
                  </div>
                )}
              </div>

              {/* Content pillars */}
              {pillars.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-fg-secondary">Content pillars</p>
                  <div className="flex flex-wrap gap-1.5">
                    {pillars.map((pillar) => (
                      <Badge key={pillar} variant="default" size="md">
                        {pillar}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Strategy fields */}
              {strategyRows.length > 0 && (
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4 pt-1">
                  {strategyRows.map((row) => (
                    <div
                      key={row.label}
                      className={cn(
                        'space-y-1 min-w-0',
                        row.multiline && row.value.length > 140 && 'sm:col-span-2'
                      )}
                    >
                      <dt className="text-xs font-medium text-fg-muted">{row.label}</dt>
                      <dd className="text-sm text-fg leading-relaxed whitespace-pre-line break-words">
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              {channel.keywords?.trim() && (
                <div className="pt-3 border-t border-line-subtle space-y-1">
                  <p className="text-xs font-medium text-fg-muted">Channel keywords</p>
                  <p className="text-xs text-fg-secondary leading-relaxed break-words">
                    {channel.keywords}
                  </p>
                </div>
              )}
            </div>
          )}
        </Card>

        {/* Right column: Upcoming publishing + Recent work */}
        <div className="xl:col-span-5 space-y-5">
          {/* Section E — Upcoming publishing */}
          <Card padding="md" className="space-y-3.5">
            <CardHeader className="items-center">
              <div className="min-w-0">
                <CardTitle>Upcoming publishing</CardTitle>
                <p className="text-xs text-fg-secondary mt-0.5">
                  Planned videos awaiting release.
                </p>
              </div>
              <Link
                to={`/channel/${channel.id}/calendar`}
                className="inline-flex items-center gap-1 text-xs font-medium text-fg-secondary hover:text-fg transition-colors shrink-0"
              >
                Calendar
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </CardHeader>

            {upcomingVideos.length === 0 ? (
              <div className="rounded-[var(--cs-radius-button)] border border-dashed border-line-strong bg-surface-secondary/40 px-4 py-6 text-center space-y-2">
                <p className="text-sm font-medium text-fg">No videos scheduled</p>
                <p className="text-xs text-fg-secondary">
                  Assign a planned date to an idea to see it in the upcoming release queue.
                </p>
                <div className="pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => setNewIdeaOpen(true)}
                  >
                    Create idea
                  </Button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-line-subtle">
                {upcomingVideos.slice(0, 6).map((v) => (
                  <Link
                    key={v.id}
                    to={`/channel/${channel.id}/ideas/${v.id}`}
                    className="group block py-3 first:pt-1 last:pb-0 hover:bg-surface-hover/50 -mx-2 px-2 rounded-[var(--cs-radius-sm)] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-fg group-hover:text-accent transition-colors line-clamp-1 min-w-0">
                        {v.title}
                      </p>
                      <span className="font-mono text-[11px] tabular-nums text-fg-secondary shrink-0 whitespace-nowrap">
                        {formatDateShort(v.publishAt)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge variant={getStageBadgeVariant(v.stage)} size="sm">
                        {v.stage}
                      </Badge>
                      <Badge variant={getPriorityVariant(v.priority)} size="sm" className="capitalize">
                        {v.priority}
                      </Badge>
                      {v.format && (
                        <Badge variant="default" size="sm" className="capitalize">
                          {v.format}
                        </Badge>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {/* Section F — Recent work */}
          <Card padding="md" className="space-y-3.5">
            <CardHeader className="items-center">
              <div className="min-w-0">
                <CardTitle>Recent work</CardTitle>
                <p className="text-xs text-fg-secondary mt-0.5">
                  Recently updated ideas and drafts in progress.
                </p>
              </div>
              <Link
                to={`/channel/${channel.id}/ideas`}
                className="inline-flex items-center gap-1 text-xs font-medium text-fg-secondary hover:text-fg transition-colors shrink-0"
              >
                All ideas
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </CardHeader>

            {recentWork.length === 0 ? (
              <div className="rounded-[var(--cs-radius-button)] border border-dashed border-line-strong bg-surface-secondary/40 px-4 py-6 text-center space-y-1">
                <p className="text-sm font-medium text-fg">No active ideas yet</p>
                <p className="text-xs text-fg-secondary">
                  Start capturing video ideas to track scripts, research, and production progress.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line-subtle">
                {recentWork.map((v) => (
                  <Link
                    key={v.id}
                    to={`/channel/${channel.id}/ideas/${v.id}`}
                    className="group flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0 hover:bg-surface-hover/50 -mx-2 px-2 rounded-[var(--cs-radius-sm)] transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-sm font-medium text-fg group-hover:text-accent transition-colors truncate">
                        {v.title}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-fg-muted">
                        <span>{v.stage}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {formatRelativeAge(v.updatedAt || v.createdAt)}
                        </span>
                      </div>
                    </div>
                    <Badge variant={getPriorityVariant(v.priority)} size="sm" className="capitalize">
                      {v.priority}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Section G — Quick actions */}
      <Card padding="md" className="space-y-3">
        <CardTitle>Quick actions</CardTitle>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => setNewIdeaOpen(true)}
            className="flex items-center gap-2.5 rounded-[var(--cs-radius-button)] border border-line bg-accent text-accent-fg px-3.5 py-2.5 text-sm font-medium hover:bg-accent-hover transition-colors text-left"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Create idea</span>
          </button>

          <Link
            to={`/channel/${channel.id}/ideas`}
            className="flex items-center gap-2.5 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/50 px-3.5 py-2.5 text-sm font-medium text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors"
          >
            <Lightbulb className="w-4 h-4 text-fg-secondary shrink-0" aria-hidden="true" />
            <span className="truncate">Open Ideas</span>
          </Link>

          <Link
            to={`/channel/${channel.id}/calendar`}
            className="flex items-center gap-2.5 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/50 px-3.5 py-2.5 text-sm font-medium text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors"
          >
            <CalendarDays className="w-4 h-4 text-fg-secondary shrink-0" aria-hidden="true" />
            <span className="truncate">Open Calendar</span>
          </Link>

          <Link
            to={`/channel/${channel.id}/competitors`}
            className="flex items-center gap-2.5 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/50 px-3.5 py-2.5 text-sm font-medium text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors"
          >
            <Users className="w-4 h-4 text-fg-secondary shrink-0" aria-hidden="true" />
            <span className="truncate">Open Competitors</span>
          </Link>

          <Link
            to={`/channel/${channel.id}/assets`}
            className="flex items-center gap-2.5 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/50 px-3.5 py-2.5 text-sm font-medium text-fg hover:bg-surface-elevated hover:border-line-strong transition-colors"
          >
            <FolderOpen className="w-4 h-4 text-fg-secondary shrink-0" aria-hidden="true" />
            <span className="truncate">Open Assets</span>
          </Link>
        </div>
      </Card>

      <NewIdeaModal
        open={newIdeaOpen}
        channelId={channel.id}
        onClose={() => setNewIdeaOpen(false)}
      />
    </div>
  );
}
