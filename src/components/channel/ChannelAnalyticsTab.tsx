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
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  ErrorBanner,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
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
  backgroundColor: 'var(--cs-surface-elevated)',
  border: '1px solid var(--cs-border)',
  borderRadius: 'var(--cs-radius-button)',
  color: 'var(--cs-text)',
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
    <div className="space-y-6" aria-busy="true" aria-label="Loading analytics">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i} padding="sm" className="h-24 space-y-2.5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-24" />
          </Card>
        ))}
      </div>
      <Skeleton className="h-72 rounded-[var(--cs-radius-card)]" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Skeleton className="h-64 rounded-[var(--cs-radius-card)]" />
        <Skeleton className="h-64 rounded-[var(--cs-radius-card)]" />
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
        (v) =>
          v.performance &&
          typeof v.performance.views === 'number' &&
          Number.isFinite(v.performance.views) &&
          v.performance.views >= 0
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
        <label className="inline-flex items-center gap-2 h-[var(--cs-control-sm)] px-3 rounded-[var(--cs-radius-input)] border border-line bg-surface text-xs font-medium text-fg-secondary hover:text-fg hover:border-line-strong cursor-pointer select-none whitespace-nowrap transition-colors">
          <input
            type="checkbox"
            checked={excludeLegacy}
            onChange={(e) => setExcludeLegacy(e.target.checked)}
            className="rounded border-line accent-[var(--cs-accent)]"
          />
          Exclude legacy{legacyCount > 0 ? ` (${legacyCount})` : ''}
        </label>
      </div>

      {/* 1. KPI Cards */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <Card padding="sm">
          <p className="text-xs text-fg-secondary">Subscribers</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-fg">
            {formatSubscriberCount(subscribers, channel.hiddenSubscriberCount)}
          </p>
        </Card>

        <Card padding="sm">
          <p className="text-xs text-fg-secondary">Total views</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-fg">
            {formatCompactNumber(totalViews)}
          </p>
        </Card>

        <Card padding="sm">
          <p className="text-xs text-fg-secondary">Views gained (28d)</p>
          <p
            className={cn(
              'mt-1 font-mono text-2xl font-semibold tabular-nums',
              viewsGained28d && viewsGained28d.delta > 0
                ? 'text-success-text'
                : viewsGained28d && viewsGained28d.delta < 0
                ? 'text-danger-text'
                : 'text-fg'
            )}
          >
            {viewsGained28d
              ? `${viewsGained28d.delta >= 0 ? '+' : ''}${formatCompactNumber(viewsGained28d.delta)}`
              : '—'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-fg-muted truncate">
            {viewsGained28d ? `Since ${viewsGained28d.sinceDate}` : 'Needs 2+ snapshots'}
          </p>
        </Card>

        <Card padding="sm">
          <p className="text-xs text-fg-secondary">Avg views (last 10)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-fg">
            {avgViewsLast10 ? formatCompactNumber(avgViewsLast10.avg) : '—'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-fg-muted">
            {avgViewsLast10 ? `${avgViewsLast10.count} video${avgViewsLast10.count === 1 ? '' : 's'}` : 'No view stats yet'}
          </p>
        </Card>

        <Card padding="sm" className="col-span-2 md:col-span-1">
          <p className="text-xs text-fg-secondary">Uploads (30d vs target)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-fg">
            {uploads30d.count}
            <span className="text-sm font-normal text-fg-muted">
              {' '}
              / {uploads30d.target > 0 ? uploads30d.target : '—'}
            </span>
          </p>
          {uploads30d.target > 0 ? (
            <div className="mt-2 h-1.5 w-full rounded-full bg-surface-secondary overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all',
                  uploads30d.count >= uploads30d.target ? 'bg-success' : 'bg-accent'
                )}
                style={{ width: `${uploadsPct}%` }}
              />
            </div>
          ) : (
            <p className="mt-0.5 text-[11px] text-fg-muted">
              Set uploads/week in Settings
            </p>
          )}
        </Card>
      </section>

      {/* 2. Growth Chart */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Channel growth</CardTitle>
            <p className="text-xs text-fg-secondary mt-0.5">
              {sortedSnapshots.length} snapshot{sortedSnapshots.length === 1 ? '' : 's'} recorded
              {sortedSnapshots.length > 0 ? ` · latest ${sortedSnapshots[sortedSnapshots.length - 1].date}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Tabs<'subscribers' | 'totalViews'>
              variant="segmented"
              ariaLabel="Growth metric"
              value={growthMetric}
              onChange={setGrowthMetric}
              items={[
                { value: 'subscribers', label: 'Subscribers' },
                { value: 'totalViews', label: 'Total views' },
              ]}
            />
            <Button
              variant="outline"
              size="sm"
              loading={takingSnapshot}
              leftIcon={
                takingSnapshot ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                )
              }
              onClick={() => void handleTakeSnapshot()}
            >
              {takingSnapshot ? 'Saving…' : 'Take snapshot now'}
            </Button>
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
                <CartesianGrid strokeDasharray="3 3" stroke="var(--cs-border-subtle)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }} stroke="var(--cs-border)" />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }}
                  stroke="var(--cs-border)"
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
                  stroke={channel.color || '#0D9DA4'}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* 3. Video Performance */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="cs-section-title text-base">Video performance</h3>
          <span className="text-xs text-fg-secondary">
            Based on {videosWithViews.length} video{videosWithViews.length === 1 ? '' : 's'} with recorded views
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card padding="md" className="space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-success-text" aria-hidden="true" />
              <CardTitle>Top 10 by views</CardTitle>
            </div>
            {top10Videos.length === 0 ? (
              <EmptyState
                title="No view data yet"
                description="Sync uploads from YouTube or log performance stats to see your top performers."
              />
            ) : (
              <div className="divide-y divide-line-subtle">
                {top10Videos.map((v, idx) => (
                  <div key={v.id} className="py-2 flex items-center gap-3 text-xs">
                    <span className="w-5 font-mono tabular-nums text-fg-muted shrink-0">
                      {idx + 1}.
                    </span>
                    <Link
                      to={`/channel/${channel.id}/ideas/${v.id}`}
                      className="min-w-0 flex-1 font-medium text-fg hover:text-accent truncate transition-colors"
                    >
                      {v.title}
                    </Link>
                    <span className="font-mono tabular-nums text-fg-muted shrink-0">
                      {formatDateShort(v.publishedAt)}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-success-text shrink-0 w-14 text-right">
                      {formatCompactNumber(v.performance?.views || 0)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card padding="md" className="space-y-3">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-warning-text" aria-hidden="true" />
              <CardTitle>Bottom 5 (last 90 days)</CardTitle>
            </div>
            {bottom5Last90Days.length === 0 ? (
              <EmptyState
                title="No videos in last 90 days"
                description="Videos published within the last 90 days with recorded views appear here."
              />
            ) : (
              <div className="divide-y divide-line-subtle">
                {bottom5Last90Days.map((v, idx) => (
                  <div key={v.id} className="py-2 flex items-center gap-3 text-xs">
                    <span className="w-5 font-mono tabular-nums text-fg-muted shrink-0">
                      {idx + 1}.
                    </span>
                    <Link
                      to={`/channel/${channel.id}/ideas/${v.id}`}
                      className="min-w-0 flex-1 font-medium text-fg hover:text-accent truncate transition-colors"
                    >
                      {v.title}
                    </Link>
                    <span className="font-mono tabular-nums text-fg-muted shrink-0">
                      {formatDateShort(v.publishedAt)}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-fg-secondary shrink-0 w-14 text-right">
                      {formatCompactNumber(v.performance?.views || 0)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Performance Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card padding="md" className="space-y-3">
            <div>
              <CardTitle>Avg views by publish weekday</CardTitle>
              <p className="text-xs text-fg-secondary">Mon–Sun publish day</p>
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
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--cs-border-subtle)" />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }} stroke="var(--cs-border)" />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }}
                      stroke="var(--cs-border)"
                      tickFormatter={(v) => formatCompactNumber(Number(v ?? 0))}
                    />
                    <Tooltip
                      formatter={(v) => formatCompactNumber(Number(v ?? 0))}
                      contentStyle={CHART_TOOLTIP_STYLE}
                    />
                    <Bar dataKey="avgViews" name="Avg views" fill={channel.color || '#0D9DA4'} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card padding="md" className="space-y-3">
            <div>
              <CardTitle>Title length vs views</CardTitle>
              <p className="text-xs text-fg-secondary">Characters vs views</p>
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
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--cs-border-subtle)" />
                    <XAxis
                      type="number"
                      dataKey="titleLength"
                      name="Title chars"
                      tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }}
                      stroke="var(--cs-border)"
                    />
                    <YAxis
                      type="number"
                      dataKey="views"
                      name="Views"
                      tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }}
                      stroke="var(--cs-border)"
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
                    <Scatter name="Videos" data={titleLengthScatter} fill={channel.color || '#0D9DA4'} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card padding="md" className="space-y-3">
            <div>
              <CardTitle>Avg views: Long vs Short</CardTitle>
              <p className="text-xs text-fg-secondary">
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
                  <div className="rounded-[var(--cs-radius-button)] bg-surface-secondary border border-line-subtle p-2.5">
                    <p className="text-[11px] text-fg-secondary">Long ({formatComparison.longCount})</p>
                    <p className="font-mono text-base font-semibold tabular-nums text-fg">
                      {formatCompactNumber(formatComparison.longAvg)}
                    </p>
                  </div>
                  <div className="rounded-[var(--cs-radius-button)] bg-surface-secondary border border-line-subtle p-2.5">
                    <p className="text-[11px] text-fg-secondary">Short ({formatComparison.shortCount})</p>
                    <p className="font-mono text-base font-semibold tabular-nums text-fg">
                      {formatCompactNumber(formatComparison.shortAvg)}
                    </p>
                  </div>
                </div>
                <div className="h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={formatComparison.rows} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--cs-border-subtle)" />
                      <XAxis dataKey="format" tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }} stroke="var(--cs-border)" />
                      <YAxis
                        tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }}
                        stroke="var(--cs-border)"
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
          </Card>
        </div>
      </section>

      {/* 4. Pipeline Analytics */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="cs-section-title text-base">Pipeline analytics</h3>
          <span className="text-xs text-fg-secondary">
            Computed from this channel&apos;s {filteredVideos.length} stored video{filteredVideos.length === 1 ? '' : 's'}
            {excludeLegacy && legacyCount > 0 ? ` (${legacyCount} legacy excluded)` : ''}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card padding="md" className="space-y-3">
            <CardTitle>Videos per stage</CardTitle>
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
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--cs-border-subtle)" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }} stroke="var(--cs-border)" />
                    <YAxis type="category" dataKey="stage" width={88} tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }} stroke="var(--cs-border)" />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="count" name="Videos" fill={channel.color || '#0D9DA4'} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card padding="md" className="space-y-3">
            <div>
              <CardTitle>Published vs planned per month</CardTitle>
              <p className="text-xs text-fg-secondary">6-month rolling window</p>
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
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--cs-border-subtle)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }} stroke="var(--cs-border)" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--cs-text-muted)' }} stroke="var(--cs-border)" />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="published" name="Published" fill="#059669" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="planned" name="Planned" fill="#D97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card padding="md" className="space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-info-text shrink-0" aria-hidden="true" />
              <CardTitle>Average days per stage</CardTitle>
            </div>
            <p className="text-xs rounded-[var(--cs-radius-sm)] border border-[var(--cs-info-border)] bg-info-soft px-3 py-2 text-info-text leading-relaxed">
              Stage change history (<span className="font-mono">stageHistory</span>) is recorded automatically on every transition.{' '}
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
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Stage</TableHead>
                    <TableHead align="right">Avg days</TableHead>
                    <TableHead align="right">Samples</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stageDurationStats.rows
                    .filter((r) => r.avgDays !== null)
                    .map((r) => (
                      <TableRow key={r.stage}>
                        <TableCell className="font-medium">{r.stage}</TableCell>
                        <TableCell align="right" mono>{r.avgDays}d</TableCell>
                        <TableCell align="right" mono muted>{r.samples}</TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            )}
          </Card>

          <Card padding="md" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-warning-text" aria-hidden="true" />
                <CardTitle>Stuck &gt; 5 days</CardTitle>
              </div>
              <Badge variant={stuckVideos.length > 0 ? 'warning' : 'default'} mono>
                {stuckVideos.length} video{stuckVideos.length === 1 ? '' : 's'}
              </Badge>
            </div>
            {stuckVideos.length === 0 ? (
              <EmptyState
                title="No stuck videos"
                description="All active videos have moved stage within the last 5 days."
              />
            ) : (
              <div className="divide-y divide-line-subtle">
                {stuckVideos.map((v) => {
                  const days = daysSince(v.stageChangedAt || v.updatedAt);
                  return (
                    <div key={v.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <Link
                        to={`/channel/${channel.id}/ideas/${v.id}`}
                        className="min-w-0 flex-1 font-medium text-fg hover:text-accent truncate transition-colors"
                      >
                        {v.title}
                      </Link>
                      <Badge variant="default" size="sm">
                        {v.stage}
                      </Badge>
                      <span className="font-mono font-semibold tabular-nums text-warning-text shrink-0">
                        {days}d
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </section>

      {/* 5. Weekly AI Review */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <CardTitle>Weekly AI review</CardTitle>
              <AiBadge />
            </div>
            <p className="text-xs text-fg-secondary">
              Sends only aggregated channel metrics (no raw video documents) and saves the latest review on this channel.
              {channel.weeklyAiReviewAt && (
                <span className="ml-1 font-mono tabular-nums text-fg-muted">
                  · Last saved {formatDateTime(channel.weeklyAiReviewAt)}
                </span>
              )}
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            loading={generatingReview}
            leftIcon={<Sparkles className={cn('w-3.5 h-3.5', generatingReview && 'animate-pulse')} aria-hidden="true" />}
            onClick={() => void handleWeeklyAiReview()}
          >
            {generatingReview ? 'Generating…' : 'Weekly AI review'}
          </Button>
        </div>

        {reviewError && <ErrorBanner message={reviewError} />}

        {channel.weeklyAiReview ? (
          <div className="rounded-[var(--cs-radius-button)] border border-[var(--cs-info-border)] bg-info-soft p-4 prose prose-sm dark:prose-invert max-w-none text-fg">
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
      </Card>

      {/* 6. Disabled Private Analytics Card */}
      <div
        aria-disabled="true"
        className="rounded-[var(--cs-radius-card)] border border-dashed border-line-strong bg-surface-secondary/50 p-5 opacity-75 select-none"
      >
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-[var(--cs-radius-button)] bg-surface-secondary border border-line text-fg-muted shrink-0">
            <Lock className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="cs-card-title text-fg-secondary">
              Private analytics (watch time, retention, traffic sources, revenue) — connect channel later
            </h3>
            <p className="text-xs text-fg-muted">
              Requires private YouTube Analytics OAuth connection (planned for a later phase).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
