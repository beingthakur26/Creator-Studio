import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Camera,
  Clock,
  Lock,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AiBadge,
  EmptyState,
  ErrorBanner,
} from '@/src/components/ui/Primitives';
import { getVideoFormat } from '@/src/components/channel/videoFormat';
import { snapshotRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService } from '@/src/services/aiService';
import { PIPELINE_STAGES, WEEKDAYS } from '@/src/lib/constants';
import {
  cn,
  daysSince,
  formatCompactNumber,
  formatDateShort,
  formatDateTime,
  formatSubscriberCount,
  isLegacyVideo,
  toDateInputValue,
} from '@/src/lib/utils';
import type { Channel, ChannelSnapshot, PipelineStage, Video } from '@/src/types/models';

const DAY_MS = 86_400_000;
const SHORT_WEEKDAYS_FROM_SUNDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#13161C',
  border: '1px solid #334155',
  borderRadius: 8,
  color: '#f1f5f9',
  fontSize: 12,
};

function isPublishedStage(stage: PipelineStage): boolean {
  return stage === 'Published' || stage === 'Analyzed';
}

function monthKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function monthLabel(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}

function AnalyticsSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading analytics">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-2.5"
          >
            <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-6 w-24 rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>
      <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]" />
        <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]" />
      </div>
    </div>
  );
}

export function ChannelAnalyticsTab({
  channel,
  videos,
  snapshots,
}: {
  channel: Channel;
  videos: Video[];
  snapshots: ChannelSnapshot[];
}) {
  const { loading, refreshAll, updateChannel, notify } = useStudio();

  const [excludeLegacy, setExcludeLegacy] = useState(true);
  const [growthMetric, setGrowthMetric] = useState<'subscribers' | 'totalViews'>('subscribers');
  const [takingSnapshot, setTakingSnapshot] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [generatingReview, setGeneratingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const legacyCount = useMemo(
    () => videos.filter((v) => isLegacyVideo(v)).length,
    [videos]
  );

  const filteredVideos = useMemo(
    () => (excludeLegacy ? videos.filter((v) => !isLegacyVideo(v)) : videos),
    [videos, excludeLegacy]
  );

  const nowMs = useMemo(() => Date.now(), [filteredVideos.length, snapshots.length]);

  const sortedSnapshots = useMemo(
    () => [...snapshots].sort((a, b) => a.date.localeCompare(b.date)),
    [snapshots]
  );

  // --- 1. KPI Computations ---
  const subscribers = channel.subscriberCount ?? channel.stats.subscribers;
  const totalViews = channel.viewCount ?? channel.stats.totalViews;

  const viewsGained28d = useMemo(() => {
    if (sortedSnapshots.length < 2) return null;
    const latest = sortedSnapshots[sortedSnapshots.length - 1];
    const latestTime = Date.parse(latest.date);
    if (!Number.isFinite(latestTime)) return null;
    const cutoff = latestTime - 28 * DAY_MS;

    let baseline: ChannelSnapshot | null = null;
    for (let i = sortedSnapshots.length - 2; i >= 0; i--) {
      const t = Date.parse(sortedSnapshots[i].date);
      if (Number.isFinite(t) && t <= cutoff) {
        baseline = sortedSnapshots[i];
        break;
      }
    }
    if (!baseline) {
      baseline = sortedSnapshots[0];
    }
    if (!baseline || baseline.date === latest.date) return null;
    return {
      delta: latest.totalViews - baseline.totalViews,
      sinceDate: baseline.date,
    };
  }, [sortedSnapshots]);

  const videosWithViews = useMemo(
    () =>
      filteredVideos.filter(
        (v) => v.performance && typeof v.performance.views === 'number' && Number.isFinite(v.performance.views) && v.performance.views >= 0
      ),
    [filteredVideos]
  );

  const avgViewsLast10 = useMemo(() => {
    if (videosWithViews.length === 0) return null;
    const recent10 = [...videosWithViews]
      .sort((a, b) => {
        const tA = Date.parse(a.publishedAt || a.createdAt) || 0;
        const tB = Date.parse(b.publishedAt || b.createdAt) || 0;
        return tB - tA;
      })
      .slice(0, 10);
    const sum = recent10.reduce((acc, v) => acc + (v.performance?.views || 0), 0);
    return {
      avg: Math.round(sum / recent10.length),
      count: recent10.length,
    };
  }, [videosWithViews]);

  const uploads30d = useMemo(() => {
    const cutoff = nowMs - 30 * DAY_MS;
    const count = filteredVideos.filter((v) => {
      if (!isPublishedStage(v.stage)) return false;
      const t = Date.parse(v.publishedAt || '');
      return Number.isFinite(t) && t >= cutoff && t <= nowMs + DAY_MS;
    }).length;
    const target = Math.round(((channel.uploadsPerWeek || 0) * 30) / 7);
    return { count, target };
  }, [filteredVideos, channel.uploadsPerWeek, nowMs]);

  // --- 3. Video Performance Computations ---
  const top10Videos = useMemo(
    () =>
      [...videosWithViews]
        .sort((a, b) => (b.performance?.views || 0) - (a.performance?.views || 0))
        .slice(0, 10),
    [videosWithViews]
  );

  const bottom5Last90Days = useMemo(() => {
    const cutoff = nowMs - 90 * DAY_MS;
    return videosWithViews
      .filter((v) => {
        const t = Date.parse(v.publishedAt || v.createdAt);
        return Number.isFinite(t) && t >= cutoff && t <= nowMs + DAY_MS;
      })
      .sort((a, b) => (a.performance?.views || 0) - (b.performance?.views || 0))
      .slice(0, 5);
  }, [videosWithViews, nowMs]);

  const weekdayData = useMemo(() => {
    const buckets = new Map<string, { sum: number; count: number }>();
    for (const day of WEEKDAYS) buckets.set(day, { sum: 0, count: 0 });

    let totalPoints = 0;
    for (const v of videosWithViews) {
      const iso = v.publishedAt || '';
      if (!iso) continue;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) continue;
      const label = SHORT_WEEKDAYS_FROM_SUNDAY[d.getDay()];
      const entry = buckets.get(label);
      if (!entry) continue;
      entry.sum += v.performance?.views || 0;
      entry.count += 1;
      totalPoints += 1;
    }

    return {
      hasData: totalPoints > 0,
      rows: WEEKDAYS.map((day) => {
        const b = buckets.get(day)!;
        return {
          day,
          avgViews: b.count > 0 ? Math.round(b.sum / b.count) : 0,
          videos: b.count,
        };
      }),
    };
  }, [videosWithViews]);

  const titleLengthScatter = useMemo(
    () =>
      videosWithViews.map((v) => ({
        titleLength: v.title.trim().length,
        views: v.performance?.views || 0,
        title: v.title,
      })),
    [videosWithViews]
  );

  const formatComparison = useMemo(() => {
    let longSum = 0;
    let longCount = 0;
    let shortSum = 0;
    let shortCount = 0;

    for (const v of videosWithViews) {
      const fmt = getVideoFormat(v.duration);
      const views = v.performance?.views || 0;
      if (fmt === 'Long') {
        longSum += views;
        longCount += 1;
      } else if (fmt === 'Short') {
        shortSum += views;
        shortCount += 1;
      }
    }

    return {
      hasData: longCount > 0 || shortCount > 0,
      longAvg: longCount > 0 ? Math.round(longSum / longCount) : 0,
      longCount,
      shortAvg: shortCount > 0 ? Math.round(shortSum / shortCount) : 0,
      shortCount,
      rows: [
        { format: 'Long (>3:00)', avgViews: longCount > 0 ? Math.round(longSum / longCount) : 0, count: longCount },
        { format: 'Short (≤3:00)', avgViews: shortCount > 0 ? Math.round(shortSum / shortCount) : 0, count: shortCount },
      ],
    };
  }, [videosWithViews]);

  // --- 4. Pipeline Analytics Computations ---
  const stageCounts = useMemo(() => {
    const map = new Map<PipelineStage, number>();
    for (const s of PIPELINE_STAGES) map.set(s, 0);
    for (const v of filteredVideos) {
      map.set(v.stage, (map.get(v.stage) || 0) + 1);
    }
    return PIPELINE_STAGES.map((stage) => ({
      stage,
      count: map.get(stage) || 0,
    }));
  }, [filteredVideos]);

  const stageDurationStats = useMemo(() => {
    const totals = new Map<PipelineStage, { sumDays: number; samples: number }>();
    for (const s of PIPELINE_STAGES) totals.set(s, { sumDays: 0, samples: 0 });
    let videosWithHistory = 0;

    for (const v of filteredVideos) {
      const history = v.stageHistory?.length
        ? [...v.stageHistory].sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0))
        : [];

      if (history.length > 0) {
        videosWithHistory += 1;
        for (let i = 0; i < history.length; i++) {
          const entry = history[i];
          const startMs = Date.parse(entry.at);
          if (!Number.isFinite(startMs)) continue;
          const next = history[i + 1];
          if (next) {
            const endMs = Date.parse(next.at);
            if (Number.isFinite(endMs) && endMs >= startMs) {
              const slot = totals.get(entry.stage);
              if (slot) {
                slot.sumDays += (endMs - startMs) / DAY_MS;
                slot.samples += 1;
              }
            }
          } else if (!isPublishedStage(entry.stage) && nowMs >= startMs) {
            const slot = totals.get(entry.stage);
            if (slot) {
              slot.sumDays += (nowMs - startMs) / DAY_MS;
              slot.samples += 1;
            }
          }
        }
      } else if (!isPublishedStage(v.stage)) {
        const sinceIso = v.stageChangedAt || v.updatedAt;
        const startMs = Date.parse(sinceIso);
        if (Number.isFinite(startMs) && nowMs >= startMs) {
          const slot = totals.get(v.stage);
          if (slot) {
            slot.sumDays += (nowMs - startMs) / DAY_MS;
            slot.samples += 1;
          }
        }
      }
    }

    return {
      videosWithHistory,
      rows: PIPELINE_STAGES.map((stage) => {
        const slot = totals.get(stage)!;
        return {
          stage,
          avgDays: slot.samples > 0 ? Number((slot.sumDays / slot.samples).toFixed(1)) : null,
          samples: slot.samples,
        };
      }),
    };
  }, [filteredVideos, nowMs]);

  const stuckVideos = useMemo(
    () =>
      filteredVideos
        .filter((v) => !isPublishedStage(v.stage) && daysSince(v.stageChangedAt || v.updatedAt) > 5)
        .sort((a, b) => daysSince(b.stageChangedAt || b.updatedAt) - daysSince(a.stageChangedAt || a.updatedAt)),
    [filteredVideos]
  );

  const monthlyPubVsPlanned = useMemo(() => {
    const now = new Date(nowMs);
    const months: { key: string; label: string; published: number; planned: number }[] = [];
    for (let offset = -3; offset <= 2; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      months.push({
        key: monthKey(d),
        label: monthLabel(d),
        published: 0,
        planned: 0,
      });
    }
    const byKey = new Map(months.map((m) => [m.key, m]));

    let totalPlotted = 0;
    for (const v of filteredVideos) {
      if (isPublishedStage(v.stage)) {
        if (!v.publishedAt) continue;
        const d = new Date(v.publishedAt);
        if (Number.isNaN(d.getTime())) continue;
        const bucket = byKey.get(monthKey(d));
        if (bucket) {
          bucket.published += 1;
          totalPlotted += 1;
        }
      } else if (v.publishAt) {
        const d = new Date(v.publishAt);
        if (Number.isNaN(d.getTime())) continue;
        const bucket = byKey.get(monthKey(d));
        if (bucket) {
          bucket.planned += 1;
          totalPlotted += 1;
        }
      }
    }

    return { hasData: totalPlotted > 0, rows: months };
  }, [filteredVideos, nowMs]);

  // --- Actions ---
  async function handleTakeSnapshot() {
    if (takingSnapshot) return;
    setTakingSnapshot(true);
    setSnapshotError(null);
    try {
      const todayKey = toDateInputValue(new Date().toISOString());
      const action = await snapshotRepo.upsertDaily(channel.id, todayKey, {
        subscribers: channel.hiddenSubscriberCount ? 0 : Math.max(0, subscribers),
        totalViews: Math.max(0, totalViews),
        videoCount: Math.max(0, channel.videoCount ?? channel.stats.videoCount),
      });
      await refreshAll();
      notify(
        action === 'created'
          ? `Snapshot recorded for ${todayKey}.`
          : `Updated today's snapshot (${todayKey}).`,
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save snapshot.';
      setSnapshotError(msg);
      notify(msg, 'error');
    } finally {
      setTakingSnapshot(false);
    }
  }

  async function handleWeeklyAiReview() {
    if (generatingReview) return;
    setGeneratingReview(true);
    setReviewError(null);
    try {
      // Strictly aggregated metrics only — no raw video documents, titles, URLs, or IDs.
      const bestWeekday = [...weekdayData.rows]
        .filter((r) => r.videos > 0)
        .sort((a, b) => b.avgViews - a.avgViews)[0];

      const stageCountLine = stageCounts
        .filter((r) => r.count > 0)
        .map((r) => `${r.stage}: ${r.count}`)
        .join(', ');

      const avgDaysLine = stageDurationStats.rows
        .filter((r) => r.avgDays !== null)
        .map((r) => `${r.stage}: ${r.avgDays}d (n=${r.samples})`)
        .join(', ');

      const currentMonthKey = monthKey(new Date(nowMs));
      const thisMonth = monthlyPubVsPlanned.rows.find((m) => m.key === currentMonthKey);

      const aggregatedSummary = [
        `Subscribers: ${channel.hiddenSubscriberCount ? 'Hidden' : subscribers.toLocaleString()}`,
        `Total channel views: ${totalViews.toLocaleString()}`,
        `Views gained (last 28d from snapshots): ${viewsGained28d ? `${viewsGained28d.delta >= 0 ? '+' : ''}${viewsGained28d.delta.toLocaleString()} (since ${viewsGained28d.sinceDate})` : 'Insufficient snapshot data'}`,
        `Average views (last ${avgViewsLast10?.count ?? 0} videos): ${avgViewsLast10 ? avgViewsLast10.avg.toLocaleString() : 'N/A'}`,
        `Uploads last 30 days vs target: ${uploads30d.count} / ${uploads30d.target > 0 ? uploads30d.target : 'No target set'}`,
        `Average views by format (approximate): Long=${formatComparison.longAvg.toLocaleString()} (n=${formatComparison.longCount}), Short=${formatComparison.shortAvg.toLocaleString()} (n=${formatComparison.shortCount})`,
        `Best publish weekday by avg views: ${bestWeekday ? `${bestWeekday.day} (${bestWeekday.avgViews.toLocaleString()} avg views, n=${bestWeekday.videos})` : 'N/A'}`,
        `Total tracked videos: ${filteredVideos.length}${excludeLegacy && legacyCount > 0 ? ` (${legacyCount} legacy excluded)` : ''}`,
        `Pipeline counts by stage: ${stageCountLine || 'None'}`,
        `Average days per stage: ${avgDaysLine || 'Insufficient history'}`,
        `Videos stuck > 5 days in same stage: ${stuckVideos.length}`,
        `Current month pipeline: ${thisMonth?.published ?? 0} published, ${thisMonth?.planned ?? 0} planned`,
        `Snapshots stored: ${sortedSnapshots.length}`,
      ].join('\n');

      const reviewText = await aiService.generate('weeklyReview', {
        channel: {
          name: channel.name,
          niche: channel.niche,
          language: channel.language,
          bible: channel.bible || '',
          bibleDetails: channel.bibleDetails,
        },
        weeklySummary: aggregatedSummary,
      });

      const bounded = reviewText.trim().slice(0, 8000);
      const savedAt = new Date().toISOString();
      await updateChannel(channel.id, {
        weeklyAiReview: bounded,
        weeklyAiReviewAt: savedAt,
      });
      notify('Weekly AI review saved.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to generate weekly AI review.';
      setReviewError(msg);
      notify(msg, 'error');
    } finally {
      setGeneratingReview(false);
    }
  }

  if (loading && videos.length === 0 && snapshots.length === 0) {
    return <AnalyticsSkeleton />;
  }

  const uploadsPct =
    uploads30d.target > 0 ? Math.min(100, Math.round((uploads30d.count / uploads30d.target) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <label className="inline-flex items-center gap-2 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#13161C] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={excludeLegacy}
            onChange={(e) => setExcludeLegacy(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          Exclude legacy{legacyCount > 0 ? ` (${legacyCount})` : ''}
        </label>
      </div>

      {/* 1. KPI Cards */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Subscribers</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatSubscriberCount(subscribers, channel.hiddenSubscriberCount)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total views</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCompactNumber(totalViews)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Views gained (28d)</p>
          <p
            className={cn(
              'mt-1 font-mono text-2xl font-semibold tabular-nums',
              viewsGained28d && viewsGained28d.delta > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : viewsGained28d && viewsGained28d.delta < 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-slate-100'
            )}
          >
            {viewsGained28d
              ? `${viewsGained28d.delta >= 0 ? '+' : ''}${formatCompactNumber(viewsGained28d.delta)}`
              : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 font-mono truncate">
            {viewsGained28d ? `Since ${viewsGained28d.sinceDate}` : 'Needs 2+ snapshots'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg views (last 10)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {avgViewsLast10 ? formatCompactNumber(avgViewsLast10.avg) : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 font-mono">
            {avgViewsLast10 ? `${avgViewsLast10.count} video${avgViewsLast10.count === 1 ? '' : 's'}` : 'No view stats yet'}
          </p>
        </div>

        <div className="col-span-2 md:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Uploads (30d vs target)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {uploads30d.count}
            <span className="text-sm font-normal text-slate-400">
              {' '}
              / {uploads30d.target > 0 ? uploads30d.target : '—'}
            </span>
          </p>
          {uploads30d.target > 0 ? (
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all',
                  uploads30d.count >= uploads30d.target ? 'bg-emerald-500' : 'bg-blue-500'
                )}
                style={{ width: `${uploadsPct}%` }}
              />
            </div>
          ) : (
            <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
              Set uploads/week in Settings
            </p>
          )}
        </div>
      </section>

      {/* 2. Growth Chart */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Channel growth
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {sortedSnapshots.length} snapshot{sortedSnapshots.length === 1 ? '' : 's'} recorded
              {sortedSnapshots.length > 0 ? ` · latest ${sortedSnapshots[sortedSnapshots.length - 1].date}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setGrowthMetric('subscribers')}
                className={cn(
                  'px-3 py-1 text-xs font-medium rounded-md transition-colors',
                  growthMetric === 'subscribers'
                    ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                )}
              >
                Subscribers
              </button>
              <button
                type="button"
                onClick={() => setGrowthMetric('totalViews')}
                className={cn(
                  'px-3 py-1 text-xs font-medium rounded-md transition-colors',
                  growthMetric === 'totalViews'
                    ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                )}
              >
                Total views
              </button>
            </div>
            <button
              type="button"
              disabled={takingSnapshot}
              onClick={() => void handleTakeSnapshot()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              {takingSnapshot ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              {takingSnapshot ? 'Saving…' : 'Take snapshot now'}
            </button>
          </div>
        </div>

        {snapshotError && <ErrorBanner message={snapshotError} />}

        {growthMetric === 'subscribers' && channel.hiddenSubscriberCount ? (
          <EmptyState
            title="Subscribers are hidden"
            description="YouTube hides the subscriber count for this channel. Switch to Total views to track growth."
          />
        ) : sortedSnapshots.length < 2 ? (
          <EmptyState
            title="Growth appears after a few days of snapshots"
            description={
              sortedSnapshots.length === 1
                ? `You have 1 snapshot (${sortedSnapshots[0].date}). Take another snapshot on a future day to plot growth over time.`
                : 'No snapshots recorded yet. Click "Take snapshot now" (at most one per day) and check back after a few days to see subscribers and total views trends.'
            }
          />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sortedSnapshots} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <YAxis
                  tick={{ fontSize: 11 }}
                  stroke="#94a3b8"
                  tickFormatter={(v) => formatCompactNumber(Number(v ?? 0))}
                />
                <Tooltip
                  formatter={(v) => formatCompactNumber(Number(v ?? 0))}
                  contentStyle={CHART_TOOLTIP_STYLE}
                />
                <Line
                  type="monotone"
                  dataKey={growthMetric}
                  name={growthMetric === 'subscribers' ? 'Subscribers' : 'Total views'}
                  stroke={channel.color || '#2563EB'}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* 3. Video Performance */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Video performance
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Based on {videosWithViews.length} video{videosWithViews.length === 1 ? '' : 's'} with recorded views
          </span>
        </div>

        {/* Top 10 & Bottom 5 (last 90 days) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h4 className="font-display text-sm font-semibold">Top 10 by views</h4>
            </div>
            {top10Videos.length === 0 ? (
              <EmptyState
                title="No view data yet"
                description="Sync uploads from YouTube or log performance stats to see your top performers."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {top10Videos.map((v, idx) => (
                  <div key={v.id} className="py-2 flex items-center gap-3 text-xs">
                    <span className="w-5 font-mono tabular-nums text-slate-400 shrink-0">
                      {idx + 1}.
                    </span>
                    <Link
                      to={`/channel/${channel.id}/ideas/${v.id}`}
                      className="min-w-0 flex-1 font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate"
                    >
                      {v.title}
                    </Link>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {formatDateShort(v.publishedAt)}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0 w-14 text-right">
                      {formatCompactNumber(v.performance?.views || 0)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h4 className="font-display text-sm font-semibold">Bottom 5 (last 90 days)</h4>
            </div>
            {bottom5Last90Days.length === 0 ? (
              <EmptyState
                title="No videos in last 90 days"
                description="Videos published within the last 90 days with recorded views appear here."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {bottom5Last90Days.map((v, idx) => (
                  <div key={v.id} className="py-2 flex items-center gap-3 text-xs">
                    <span className="w-5 font-mono tabular-nums text-slate-400 shrink-0">
                      {idx + 1}.
                    </span>
                    <Link
                      to={`/channel/${channel.id}/ideas/${v.id}`}
                      className="min-w-0 flex-1 font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate"
                    >
                      {v.title}
                    </Link>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {formatDateShort(v.publishedAt)}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300 shrink-0 w-14 text-right">
                      {formatCompactNumber(v.performance?.views || 0)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Performance Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Average views by publish weekday */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
            <div>
              <h4 className="font-display text-sm font-semibold">Avg views by publish weekday</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">Mon–Sun publish day</p>
            </div>
            {!weekdayData.hasData ? (
              <EmptyState
                title="No dated videos"
                description="Need videos with publish dates and view counts to compare weekdays."
              />
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekdayData.rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      stroke="#94a3b8"
                      tickFormatter={(v) => formatCompactNumber(Number(v ?? 0))}
                    />
                    <Tooltip
                      formatter={(v) => formatCompactNumber(Number(v ?? 0))}
                      contentStyle={CHART_TOOLTIP_STYLE}
                    />
                    <Bar dataKey="avgViews" name="Avg views" fill={channel.color || '#2563EB'} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Scatter: Title length vs views */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
            <div>
              <h4 className="font-display text-sm font-semibold">Title length vs views</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">Characters vs views</p>
            </div>
            {titleLengthScatter.length === 0 ? (
              <EmptyState
                title="No scatter data yet"
                description="Need videos with view counts to compare title lengths."
              />
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis
                      type="number"
                      dataKey="titleLength"
                      name="Title chars"
                      tick={{ fontSize: 11 }}
                      stroke="#94a3b8"
                    />
                    <YAxis
                      type="number"
                      dataKey="views"
                      name="Views"
                      tick={{ fontSize: 11 }}
                      stroke="#94a3b8"
                      tickFormatter={(v) => formatCompactNumber(Number(v ?? 0))}
                    />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      contentStyle={CHART_TOOLTIP_STYLE}
                      formatter={(value, name) =>
                        name === 'Views'
                          ? formatCompactNumber(Number(value ?? 0))
                          : `${value ?? 0} chars`
                      }
                    />
                    <Scatter name="Videos" data={titleLengthScatter} fill={channel.color || '#2563EB'} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Long vs Short */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
            <div>
              <h4 className="font-display text-sm font-semibold">Avg views: Long vs Short</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Approximate (Short ≤ 3:00, Long &gt; 3:00)
              </p>
            </div>
            {!formatComparison.hasData ? (
              <EmptyState
                title="No duration metadata"
                description="Sync videos from YouTube to populate durations for Short vs Long comparison."
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5 text-center">
                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200/70 dark:border-slate-800 p-2.5">
                    <p className="text-[11px] text-slate-500">Long ({formatComparison.longCount})</p>
                    <p className="font-mono text-base font-semibold tabular-nums">
                      {formatCompactNumber(formatComparison.longAvg)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200/70 dark:border-slate-800 p-2.5">
                    <p className="text-[11px] text-slate-500">Short ({formatComparison.shortCount})</p>
                    <p className="font-mono text-base font-semibold tabular-nums">
                      {formatCompactNumber(formatComparison.shortAvg)}
                    </p>
                  </div>
                </div>
                <div className="h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={formatComparison.rows} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                      <XAxis dataKey="format" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        stroke="#94a3b8"
                        tickFormatter={(v) => formatCompactNumber(Number(v ?? 0))}
                      />
                      <Tooltip
                        formatter={(v) => formatCompactNumber(Number(v ?? 0))}
                        contentStyle={CHART_TOOLTIP_STYLE}
                      />
                      <Bar dataKey="avgViews" name="Avg views" fill="#059669" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 4. Pipeline Analytics */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Pipeline analytics
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Computed from this channel&apos;s {filteredVideos.length} stored video{filteredVideos.length === 1 ? '' : 's'}
            {excludeLegacy && legacyCount > 0 ? ` (${legacyCount} legacy excluded)` : ''}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Count of videos per stage */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
            <h4 className="font-display text-sm font-semibold">Videos per stage</h4>
            {filteredVideos.length === 0 ? (
              <EmptyState
                title="No videos in pipeline"
                description="Add ideas or sync published videos to see stage distribution."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stageCounts}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis type="category" dataKey="stage" width={88} tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="count" name="Videos" fill="#2563EB" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Published vs Planned per month */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
            <div>
              <h4 className="font-display text-sm font-semibold">Published vs planned per month</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">6-month rolling window</p>
            </div>
            {!monthlyPubVsPlanned.hasData ? (
              <EmptyState
                title="No dated schedule or uploads"
                description="Set planned dates on ideas or publish videos to track monthly cadence."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyPubVsPlanned.rows} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="published" name="Published" fill="#059669" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="planned" name="Planned" fill="#D97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Average days spent per stage */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h4 className="font-display text-sm font-semibold">Average days per stage</h4>
              </div>
            </div>
            <p className="text-[11px] rounded-lg border border-blue-200/60 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 px-3 py-2 text-blue-900 dark:text-blue-200">
              Stage change history (<span className="font-mono">stageHistory</span>) is now recorded automatically on every stage change from now on.{' '}
              {stageDurationStats.videosWithHistory === 0
                ? 'Showing current in-stage durations from stageChangedAt until transitions accumulate.'
                : `Tracking history on ${stageDurationStats.videosWithHistory} video${stageDurationStats.videosWithHistory === 1 ? '' : 's'}.`}
            </p>
            {stageDurationStats.rows.every((r) => r.avgDays === null) ? (
              <EmptyState
                title="No stage timing data yet"
                description="Move videos through pipeline stages to accumulate duration averages."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="text-left font-medium py-2 pr-3">Stage</th>
                      <th className="text-right font-medium py-2 px-3">Avg days</th>
                      <th className="text-right font-medium py-2 pl-3">Samples</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {stageDurationStats.rows
                      .filter((r) => r.avgDays !== null)
                      .map((r) => (
                        <tr key={r.stage}>
                          <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-200">{r.stage}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{r.avgDays}d</td>
                          <td className="py-2 pl-3 text-right font-mono tabular-nums text-slate-400">{r.samples}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Videos stuck > 5 days */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h4 className="font-display text-sm font-semibold">Stuck &gt; 5 days</h4>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {stuckVideos.length} video{stuckVideos.length === 1 ? '' : 's'}
              </span>
            </div>
            {stuckVideos.length === 0 ? (
              <EmptyState
                title="No stuck videos"
                description="All active videos have moved stage within the last 5 days."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {stuckVideos.map((v) => {
                  const days = daysSince(v.stageChangedAt || v.updatedAt);
                  return (
                    <div key={v.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <Link
                        to={`/channel/${channel.id}/ideas/${v.id}`}
                        className="min-w-0 flex-1 font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate"
                      >
                        {v.title}
                      </Link>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        {v.stage}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                        {days}d
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5. Weekly AI Review */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Weekly AI review
              </h3>
              <AiBadge />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sends only aggregated channel metrics (no raw video documents) and saves the latest review on this channel.
              {channel.weeklyAiReviewAt && (
                <span className="ml-1 font-mono tabular-nums text-slate-400">
                  · Last saved {formatDateTime(channel.weeklyAiReviewAt)}
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={generatingReview}
            onClick={() => void handleWeeklyAiReview()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className={cn('w-3.5 h-3.5', generatingReview && 'animate-pulse')} />
            {generatingReview ? 'Generating…' : 'Weekly AI review'}
          </button>
        </div>

        {reviewError && <ErrorBanner message={reviewError} />}

        {channel.weeklyAiReview ? (
          <div className="rounded-lg border border-blue-200/70 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/20 p-4 prose prose-sm dark:prose-invert max-w-none text-slate-800 dark:text-slate-200">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {channel.weeklyAiReview}
            </ReactMarkdown>
          </div>
        ) : (
          <EmptyState
            title="No weekly AI review yet"
            description='Click "Weekly AI review" to generate pacing feedback and next-week priorities from your aggregated channel metrics.'
          />
        )}
      </section>

      {/* 6. Disabled Private Analytics Card */}
      <section
        aria-disabled="true"
        className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B0D11]/50 p-5 opacity-75 select-none"
      >
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
              Private analytics (watch time, retention, traffic sources, revenue) — connect channel later
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Requires private YouTube Analytics OAuth connection (planned for a later phase).
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
