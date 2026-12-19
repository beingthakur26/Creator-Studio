import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock, Globe, Mail } from 'lucide-react';
import { ChannelAvatar } from '@/src/components/ui/Primitives';
import { formatCompactNumber, formatDateShort, formatSubscriberCount } from '@/src/lib/utils';
import type { AutoChannelLink, Channel, ChannelLinkPlatform, ManualChannelLink } from '@/src/types/models';

export interface ChannelCardMetrics {
  lastUploadIso?: string;
  nextScheduledIso?: string;
  stuckCount: number;
  overdueCount: number;
}

function isSafeExternalHref(url: string): boolean {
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

function formatLastUpload(iso?: string): string {
  if (!iso) return 'None yet';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'None yet';
  const days = Math.floor((Date.now() - ts) / 86_400_000);
  if (days < 0) return formatDateShort(iso);
  if (days === 0) return 'Today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months === 1) return '1 month ago';
  if (months < 12) return `${months} months ago`;
  const years = Math.floor(months / 12);
  return years === 1 ? '1 year ago' : `${years} years ago`;
}

function PlatformIcon({ type }: { type: ChannelLinkPlatform }) {
  switch (type) {
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="0.8" className="fill-current stroke-none" />
        </svg>
      );
    case 'discord':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
          <path d="M19.3 5.3A16 16 0 0 0 15.4 4l-.2.4a14 14 0 0 1 3.4 1.2 13 13 0 0 0-13.2 0A14 14 0 0 1 8.8 4.4L8.6 4a16 16 0 0 0-3.9 1.3C2.2 9 1.5 12.6 1.8 16.2a16 16 0 0 0 4.8 2.4l1-1.6a10 10 0 0 1-1.6-.8l.4-.3a11.5 11.5 0 0 0 11.2 0l.4.3a10 10 0 0 1-1.6.8l1 1.6a16 16 0 0 0 4.8-2.4c.4-4.1-.7-7.7-2.9-10.9ZM8.7 14c-.9 0-1.7-.9-1.7-1.9s.7-1.9 1.7-1.9 1.7.9 1.7 1.9-.7 1.9-1.7 1.9Zm6.6 0c-.9 0-1.7-.9-1.7-1.9s.7-1.9 1.7-1.9 1.7.9 1.7 1.9-.7 1.9-1.7 1.9Z" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
          <path d="M18.2 3h3.1l-6.8 7.8L22.5 21h-6.3l-4.9-6.4L5.7 21H2.6l7.3-8.3L2 3h6.4l4.4 5.9L18.2 3Zm-1.1 16.1h1.7L7.5 4.8H5.7l11.4 14.3Z" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
          <path d="M14 8.5V7c0-.8.5-1 1-1h2V2.5h-2.8C11.2 2.5 10 4.3 10 6.8v1.7H7.5V12H10v9.5h4V12h2.8l.4-3.5H14Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
          <path d="M16.5 3h-2.9v11.8a2.6 2.6 0 1 1-2-2.5V9.3a5.5 5.5 0 1 0 4.9 5.5V8.6a6.7 6.7 0 0 0 3.9 1.2V6.9a3.9 3.9 0 0 1-3.9-3.9Z" />
        </svg>
      );
    case 'email':
      return <Mail className="w-3.5 h-3.5" aria-hidden="true" />;
    default:
      return <Globe className="w-3.5 h-3.5" aria-hidden="true" />;
  }
}

const PLATFORM_LABELS: Record<ChannelLinkPlatform, string> = {
  instagram: 'Instagram',
  discord: 'Discord',
  x: 'X / Twitter',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  website: 'Website',
  email: 'Email',
};

function inferPlatformFromUrl(url: string): ChannelLinkPlatform {
  const lower = url.toLowerCase();
  if (lower.startsWith('mailto:')) return 'email';
  if (lower.includes('instagram.com') || lower.includes('instagr.am')) return 'instagram';
  if (lower.includes('discord.gg') || lower.includes('discord.com')) return 'discord';
  if (lower.includes('x.com') || lower.includes('twitter.com')) return 'x';
  if (lower.includes('facebook.com') || lower.includes('fb.com')) return 'facebook';
  if (lower.includes('tiktok.com')) return 'tiktok';
  return 'website';
}

function collectLinks(channel: Channel): { key: string; url: string; label: string; type: ChannelLinkPlatform }[] {
  const seen = new Set<string>();
  const items: { key: string; url: string; label: string; type: ChannelLinkPlatform }[] = [];

  const push = (url: string, label: string, type: ChannelLinkPlatform) => {
    if (!isSafeExternalHref(url)) return;
    const norm = url.trim().toLowerCase();
    if (seen.has(norm)) return;
    seen.add(norm);
    items.push({ key: norm, url: url.trim(), label, type });
  };

  for (const link of (channel.autoLinks || []) as AutoChannelLink[]) {
    push(link.url, PLATFORM_LABELS[link.type] || 'Link', link.type);
  }
  for (const link of (channel.manualLinks || []) as ManualChannelLink[]) {
    push(link.url, link.label || 'Link', inferPlatformFromUrl(link.url));
  }

  return items;
}

export function ChannelCard({
  channel,
  metrics,
}: {
  channel: Channel;
  metrics: ChannelCardMetrics;
}) {
  const navigate = useNavigate();
  const [bannerFailed, setBannerFailed] = useState(false);

  const links = collectLinks(channel);
  const subsText = formatSubscriberCount(
    channel.subscriberCount ?? channel.stats.subscribers,
    channel.hiddenSubscriberCount
  );
  const viewsText = formatCompactNumber(channel.viewCount ?? channel.stats.totalViews);
  const videosCount = channel.videoCount ?? channel.stats.videoCount;

  function openChannel() {
    navigate(`/channel/${channel.id}/overview`);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openChannel();
    }
  }

  function stopBubble(e: MouseEvent<HTMLAnchorElement> | KeyboardEvent<HTMLAnchorElement>) {
    e.stopPropagation();
  }

  return (
    <article
      role="link"
      tabIndex={0}
      onClick={openChannel}
      onKeyDown={handleKeyDown}
      aria-label={`Open ${channel.name}`}
      className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm transition-all overflow-hidden flex flex-col cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
    >
      {/* Banner strip */}
      <div
        className="h-16 w-full shrink-0 bg-slate-200 dark:bg-slate-800 overflow-hidden"
        style={!channel.bannerUrl || bannerFailed ? { backgroundColor: channel.color || '#2563EB' } : undefined}
      >
        {channel.bannerUrl && !bannerFailed && (
          <img
            src={channel.bannerUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="w-full h-full object-cover"
          />
        )}
      </div>

      {/* Body */}
      <div className="px-4 pb-4 flex-1 flex flex-col gap-3">
        {/* Identity */}
        <div className="flex items-end gap-3 -mt-6">
          <div className="rounded-lg ring-2 ring-white dark:ring-[#13161C] shrink-0 bg-white dark:bg-[#13161C]">
            <ChannelAvatar src={channel.avatarUrl} name={channel.name} color={channel.color} size="md" />
          </div>
          <div className="min-w-0 flex-1 pt-7">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
              {channel.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {channel.handle}
              {channel.country ? ` · ${channel.country}` : ''}
            </p>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-slate-100 dark:border-slate-800/80">
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Subscribers</p>
            <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {subsText}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Views</p>
            <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {viewsText}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Videos</p>
            <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {videosCount.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Links */}
        {links.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {links.map((link) => (
              <a
                key={link.key}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                title={link.label}
                aria-label={`${link.label} for ${channel.name}`}
                onClick={stopBubble}
                onKeyDown={stopBubble}
                className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600 flex items-center justify-center transition-colors"
              >
                <PlatformIcon type={link.type} />
              </a>
            ))}
          </div>
        )}

        {/* Schedule + health badges */}
        <div className="mt-auto space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Last: {formatLastUpload(metrics.lastUploadIso)}</span>
            <span className="truncate shrink-0">
              Next: {metrics.nextScheduledIso ? formatDateShort(metrics.nextScheduledIso) : 'None'}
            </span>
          </div>

          {(metrics.stuckCount > 0 || metrics.overdueCount > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {metrics.stuckCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 text-amber-700 dark:text-amber-300 text-[11px] font-medium font-mono tabular-nums">
                  <Clock className="w-3 h-3 shrink-0" />
                  {metrics.stuckCount} stuck
                </span>
              )}
              {metrics.overdueCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/12 text-red-700 dark:text-red-300 text-[11px] font-medium font-mono tabular-nums">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  {metrics.overdueCount} overdue
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
