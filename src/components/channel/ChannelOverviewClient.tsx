'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { formatCompactCount } from '@/data/competitorProvider';
import { mapStageToDisplayStatus } from '@/data/ideasProvider';
import {
  createSupabaseRepositories,
  type DbChannel,
  type DbVideo,
} from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import { onWorkspaceUpdated } from '@/lib/workspaceEvents';

interface ChannelOverviewClientProps {
  channelId: string;
}

export function ChannelOverviewClient({ channelId }: ChannelOverviewClientProps) {
  const supabaseConfigured = getSupabasePublicEnv().configured;
  const [channel, setChannel] = useState<DbChannel | null>(null);
  const [plannedVideos, setPlannedVideos] = useState<DbVideo[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const [ch, vids] = await Promise.all([
        repos.channels.get(channelId),
        repos.videos.listByChannel(channelId),
      ]);
      setChannel(ch);
      setPlannedVideos(
        vids
          .filter((v) => !v.is_archived && Boolean(v.publish_at))
          .sort((a, b) => (a.publish_at ?? '').localeCompare(b.publish_at ?? ''))
      );
    } finally {
      setLoading(false);
    }
  }, [channelId, supabaseConfigured]);

  useEffect(() => {
    void loadData();
    return onWorkspaceUpdated(() => {
      void loadData();
    });
  }, [loadData]);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading channel overview">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-2xl border border-line-subtle bg-surface"
            />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
      </div>
    );
  }

  if (!channel) return null;

  const primaryMetrics = [
    { label: 'Subscribers', value: formatCompactCount(channel.subscriber_count) },
    { label: 'Total Views', value: formatCompactCount(channel.view_count) },
    { label: 'Total Videos', value: String(channel.video_count) },
    {
      label: 'Last Upload',
      value: channel.last_synced_at ? channel.last_synced_at.slice(0, 10) : 'Not synced',
    },
  ];

  const bible = channel.bible_details as {
    category?: string;
    targetAudience?: string;
  };
  const keywordsList = (channel.keywords ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Exactly Four Primary Metrics */}
      <section aria-labelledby="channel-metrics-heading">
        <h2 id="channel-metrics-heading" className="sr-only">
          Channel metrics
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {primaryMetrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-2xl border border-line bg-surface p-4"
            >
              <p className="text-xs font-medium text-fg-secondary">{metric.label}</p>
              <p className="mt-2 font-mono text-2xl font-medium tracking-tight text-fg">
                {metric.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Channel Blueprint */}
      <section
        aria-labelledby="channel-blueprint-heading"
        className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3.5">
          <div>
            <h2
              id="channel-blueprint-heading"
              className="text-base font-semibold tracking-tight text-fg"
            >
              Channel Blueprint
            </h2>
            <p className="mt-0.5 text-xs text-fg-secondary">
              Core editorial positioning, cadence, and targeting for {channel.name}.
            </p>
          </div>
          <Link
            href={`/channel/${channel.id}/settings`}
            className="text-xs font-medium text-accent hover:underline"
          >
            Edit Blueprint
          </Link>
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">Niche</dt>
            <dd className="mt-1 text-sm font-medium text-fg">{channel.niche || 'Not set'}</dd>
          </div>

          <div>
            <dt className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">Category</dt>
            <dd className="mt-1 text-sm font-medium text-fg">{bible?.category || 'Not set'}</dd>
          </div>

          <div>
            <dt className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">Primary Language</dt>
            <dd className="mt-1 text-sm font-medium text-fg">{channel.language || 'English'}</dd>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">Target Audience</dt>
            <dd className="mt-1 text-sm text-fg">
              {bible?.targetAudience || 'Not set — configure in Channel Settings.'}
            </dd>
          </div>

          <div>
            <dt className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">Videos Per Week</dt>
            <dd className="mt-1 font-mono text-sm font-medium text-fg">
              {channel.uploads_per_week} / week
            </dd>
          </div>

          <div>
            <dt className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">
              Preferred Publishing Days
            </dt>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {channel.upload_days.length > 0 ? (
                channel.upload_days.map((day) => (
                  <span
                    key={day}
                    className="rounded-lg border border-line bg-surface-elevated px-2.5 py-0.5 font-mono text-xs text-fg"
                  >
                    {day}
                  </span>
                ))
              ) : (
                <span className="text-xs text-fg-muted">None selected</span>
              )}
            </dd>
          </div>

          <div>
            <dt className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">Target Regions</dt>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {channel.target_regions.length > 0 ? (
                channel.target_regions.map((region) => (
                  <span
                    key={region}
                    className="rounded-lg border border-line-subtle bg-canvas px-2 py-0.5 text-xs text-fg-secondary"
                  >
                    {region}
                  </span>
                ))
              ) : (
                <span className="text-xs text-fg-muted">None selected</span>
              )}
            </dd>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">Content Pillars</dt>
            <dd className="mt-1.5 flex flex-wrap gap-2">
              {channel.pillars.length > 0 ? (
                channel.pillars.map((pillar) => (
                  <span
                    key={pillar}
                    className="rounded-lg border border-accent/35 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
                  >
                    {pillar}
                  </span>
                ))
              ) : (
                <span className="text-xs text-fg-muted">No pillars defined yet</span>
              )}
            </dd>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">Primary Keywords</dt>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {keywordsList.length > 0 ? (
                keywordsList.map((kw) => (
                  <span
                    key={kw}
                    className="rounded-lg border border-line-subtle bg-surface-elevated px-2.5 py-1 font-mono text-xs text-fg-secondary"
                  >
                    {kw}
                  </span>
                ))
              ) : (
                <span className="text-xs text-fg-muted">No keywords added yet</span>
              )}
            </dd>
          </div>
        </dl>
      </section>

      {/* Channel Calendar Preview */}
      <section
        aria-labelledby="channel-calendar-preview-heading"
        className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3.5">
          <div>
            <h2
              id="channel-calendar-preview-heading"
              className="text-base font-semibold tracking-tight text-fg"
            >
              Channel Calendar Preview
            </h2>
            <p className="mt-0.5 text-xs text-fg-secondary">
              Upcoming planned publishing dates for {channel.name}.
            </p>
          </div>
          <Link
            href={`/channel/${channel.id}/calendar`}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-line bg-surface-elevated px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:text-accent"
          >
            Open Calendar
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {plannedVideos.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <CalendarDays className="h-5 w-5 text-fg-muted" aria-hidden="true" />
            <p className="mt-2 text-sm text-fg-secondary">
              No planned videos on the calendar for this channel yet.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {plannedVideos.map((video) => (
              <Link
                key={video.id}
                href={`/channel/${channel.id}/ideas/${video.id}`}
                className="flex min-h-[52px] items-center justify-between gap-3 rounded-xl border border-line-subtle bg-surface-elevated/60 px-3.5 py-2.5 transition-colors hover:border-accent/60 hover:bg-surface-hover"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: channel.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-fg">
                      {video.title || video.working_title}
                    </p>
                    <p className="font-mono text-[11px] text-fg-secondary">
                      {mapStageToDisplayStatus(video.stage)} · Planned
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs text-fg-muted">
                  {video.publish_at}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
