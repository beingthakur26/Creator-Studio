'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Flame,
  Lightbulb,
  Play,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatCompactCount } from '@/data/competitorProvider';
import {
  createSupabaseRepositories,
  type DbCompetitor,
  type DbCompetitorVideo,
} from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import { emitWorkspaceUpdated } from '@/lib/workspaceEvents';
import { runAiTask } from '@/services/aiClient';

interface CompetitorDetailClientProps {
  channelId: string;
  competitorId: string;
}

type VideoFilter = 'all' | 'outliers' | 'trending';
type VideoSort = 'outlier' | 'views' | 'velocity' | 'newest';

function toInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) ?? 'CP').toUpperCase();
}

export function CompetitorDetailClient({
  channelId,
  competitorId,
}: CompetitorDetailClientProps) {
  const supabaseConfigured = getSupabasePublicEnv().configured;
  const [competitor, setCompetitor] = useState<DbCompetitor | null>(null);
  const [videos, setVideos] = useState<DbCompetitorVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<VideoFilter>('all');
  const [sortBy, setSortBy] = useState<VideoSort>('outlier');
  const [addedIdeaIds, setAddedIdeaIds] = useState<Record<string, string>>({});
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({});
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);
  const [syncingComp, setSyncingComp] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const res = await repos.competitors.getDetail(channelId, competitorId);
      setCompetitor(res?.competitor ?? null);
      setVideos(res?.videos ?? []);
    } finally {
      setLoading(false);
    }
  }, [channelId, competitorId, supabaseConfigured]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = videos.filter((v) => {
      if (filter === 'outliers' && !v.is_outlier) return false;
      if (filter === 'trending' && !v.is_trending) return false;
      if (!q) return true;
      return v.title.toLowerCase().includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'views') return b.views - a.views;
      if (sortBy === 'velocity') return Number(b.views_per_day) - Number(a.views_per_day);
      if (sortBy === 'newest') return b.published_at.localeCompare(a.published_at);
      return Number(b.outlier_score) - Number(a.outlier_score);
    });
  }, [videos, search, filter, sortBy]);

  const handleAddToMyIdeas = async (video: DbCompetitorVideo) => {
    if (addedIdeaIds[video.id] || !supabaseConfigured) return;
    const supabase = createSupabaseBrowserClient();
    const repos = createSupabaseRepositories(supabase);
    const created = await repos.videos.create({
      channelId,
      workingTitle: `Inspired by: ${video.title}`,
      title: video.title,
      stage: 'Idea',
    });
    setAddedIdeaIds((prev) => ({ ...prev, [video.id]: created.id }));
    emitWorkspaceUpdated();
  };

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-28 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
        <div className="h-44 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
      </div>
    );
  }

  if (!competitor) {
    return (
      <div className="space-y-4">
        <Link
          href={`/channel/${channelId}/competitors`}
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-fg-secondary hover:text-fg"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Competitors
        </Link>
        <div className="rounded-2xl border border-line bg-surface px-6 py-14 text-center">
          <h1 className="text-lg font-semibold text-fg">Competitor not found</h1>
          <p className="mt-1 text-sm text-fg-secondary">
            This competitor does not exist in your workspace.
          </p>
        </div>
      </div>
    );
  }

  const youtubeChannelUrl =
    competitor.url ||
    (competitor.handle
      ? `https://www.youtube.com/${competitor.handle}`
      : 'https://www.youtube.com');

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <Link
          href={`/channel/${channelId}/competitors`}
          className="inline-flex min-h-[34px] items-center gap-1.5 text-xs font-medium text-fg-secondary transition-colors hover:text-fg"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All competitors
        </Link>

        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent">
              {toInitials(competitor.name)}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-fg">
                {competitor.name}
              </h2>
              <p className="truncate font-mono text-xs text-fg-secondary">
                {competitor.handle || 'No handle'} ·{' '}
                {formatCompactCount(competitor.subscriber_count)} subs ·{' '}
                {formatCompactCount(competitor.median_views)} median views
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingComp}
              onClick={async () => {
                setSyncingComp(true);
                setSyncMessage(null);
                try {
                  const res = await fetch('/api/integrations/youtube/refresh-competitor', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ competitorId: competitor.id }),
                  });
                  const payload = (await res.json().catch(() => ({}))) as {
                    subscriberCount?: number;
                    viewCount?: number;
                    message?: string;
                  };
                  if (!res.ok) {
                    setSyncMessage(payload.message || 'Competitor refresh failed.');
                    return;
                  }
                  await loadDetail();
                  setSyncMessage(
                    `Refreshed profile: ${formatCompactCount(payload.subscriberCount ?? 0)} subscribers · ${formatCompactCount(payload.viewCount ?? 0)} views.`
                  );
                } finally {
                  setSyncingComp(false);
                }
              }}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {syncingComp ? 'Refreshing…' : 'Refresh Profile'}
            </button>

            <a
              href={youtubeChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:text-accent"
            >
              Open YouTube
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
        {syncMessage ? (
          <p className="mt-3 rounded-xl border border-accent/40 bg-accent-soft px-3.5 py-2 text-xs text-fg">
            {syncMessage}
          </p>
        ) : null}
      </section>

      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tracked videos..."
            aria-label="Search tracked competitor videos"
            className="h-10 w-full rounded-xl border border-line bg-canvas pl-9 pr-3 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-line bg-canvas p-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'outliers', label: 'Outliers (≥3×)' },
                { id: 'trending', label: 'Trending' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`h-8 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  filter === opt.id
                    ? 'bg-accent text-accent-foreground'
                    : 'text-fg-secondary hover:text-fg'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as VideoSort)}
            aria-label="Sort tracked videos"
            className="h-10 rounded-xl border border-line bg-canvas px-3 text-xs font-medium text-fg focus:border-accent focus:outline-none"
          >
            <option value="outlier">Sort: Outlier score</option>
            <option value="views">Sort: Total views</option>
            <option value="velocity">Sort: Views / day</option>
            <option value="newest">Sort: Publish date</option>
          </select>
        </div>
      </div>

      {filteredVideos.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface px-6 py-12 text-center">
          <p className="text-sm font-semibold text-fg">No tracked videos yet</p>
          <p className="mt-1 text-xs text-fg-secondary">
            Live YouTube competitor upload syncing connects in Phase 8.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredVideos.map((video) => {
            const createdIdeaId = addedIdeaIds[video.id];
            const explanation = aiExplanations[video.id];
            const isLoadingAi = aiLoadingId === video.id;
            const ytUrl = video.youtube_video_id
              ? `https://www.youtube.com/watch?v=${video.youtube_video_id}`
              : youtubeChannelUrl;

            return (
              <article
                key={video.id}
                className="rounded-2xl border border-line bg-surface p-4 transition-colors"
              >
                <div className="flex flex-col gap-4 md:flex-row">
                  <div className="relative flex aspect-video w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line-subtle bg-surface-elevated md:w-56">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface/85 text-fg shadow-sm">
                      <Play className="h-4 w-4 translate-x-0.5" aria-hidden="true" />
                    </div>
                    <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-white">
                      {Number(video.outlier_score).toFixed(1)}× median
                    </span>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {video.is_outlier ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-500">
                            <Flame className="h-3 w-3" aria-hidden="true" />
                            Outlier {Number(video.outlier_score).toFixed(1)}×
                          </span>
                        ) : null}
                        {video.is_trending ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
                            <TrendingUp className="h-3 w-3" aria-hidden="true" />
                            Trending
                          </span>
                        ) : null}
                      </div>

                      <h3 className="mt-2 text-base font-semibold leading-snug text-fg">
                        {video.title}
                      </h3>

                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-fg-secondary">
                        <span>{formatCompactCount(video.views)} views</span>
                        <span>
                          {formatCompactCount(Math.round(Number(video.views_per_day)))} / day
                        </span>
                        <span>Published {video.published_at.slice(0, 10)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={ytUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:text-accent"
                      >
                        Open YouTube
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>

                      {createdIdeaId ? (
                        <Link
                          href={`/channel/${channelId}/ideas/${createdIdeaId}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Added — Open Idea
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleAddToMyIdeas(video)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
                        >
                          <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                          Add to My Ideas
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isLoadingAi}
                        onClick={async () => {
                          setAiLoadingId(video.id);
                          try {
                            const res = await runAiTask('outlierExplanation', {
                              competitorName: competitor.name,
                              competitorVideoTitle: video.title,
                              competitorViews: video.views,
                              competitorMedianViews: video.median_views,
                              competitorOutlierScore: Number(video.outlier_score),
                            });
                            setAiExplanations((prev) => ({
                              ...prev,
                              [video.id]: res.text,
                            }));
                          } catch (err) {
                            setAiExplanations((prev) => ({
                              ...prev,
                              [video.id]:
                                err instanceof Error ? err.message : 'AI request failed.',
                            }));
                          } finally {
                            setAiLoadingId(null);
                          }
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg-secondary transition-colors hover:border-accent/60 hover:text-fg disabled:opacity-60"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        {isLoadingAi ? 'Analyzing…' : 'AI Explanation'}
                      </button>
                    </div>

                    {explanation && (
                      <div
                        role="status"
                        className="flex items-start justify-between gap-3 rounded-xl border border-accent/40 bg-accent-soft px-3.5 py-2.5 text-xs leading-relaxed text-fg"
                      >
                        <span className="whitespace-pre-wrap">{explanation}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setAiExplanations((prev) => {
                              const next = { ...prev };
                              delete next[video.id];
                              return next;
                            })
                          }
                          aria-label="Dismiss explanation"
                          className="rounded p-0.5 text-fg-secondary hover:text-fg"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
