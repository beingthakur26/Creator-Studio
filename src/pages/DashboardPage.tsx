import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Line, LineChart, ResponsiveContainer } from 'recharts';
import { ArrowRight, CheckSquare, Inbox, Square } from 'lucide-react';
import { ChannelAvatar, EmptyState, ErrorBanner, LoadingRows } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { PIPELINE_STAGES } from '@/src/lib/constants';
import { daysSince, formatCompactNumber, formatDateShort, formatRelativeAge, formatSubscriberCount } from '@/src/lib/utils';

export function DashboardPage() {
  const {
    channels,
    videos,
    tasks,
    snapshots,
    competitors,
    competitorVideos,
    loading,
    error,
    refreshAll,
    openQuickAdd,
    toggleTask,
  } = useStudio();
  const [stageFilterChannel, setStageFilterChannel] = useState<string>('all');

  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  const ideasCount = useMemo(() => videos.filter((v) => v.stage === 'Idea').length, [videos]);

  const thisWeekVideos = useMemo(() => {
    const now = Date.now();
    const inSevenDays = now + 7 * 86_400_000;
    return videos
      .filter((v) => {
        if (!v.publishAt) return false;
        const ts = new Date(v.publishAt).getTime();
        return ts >= now - 86_400_000 && ts <= inSevenDays;
      })
      .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''));
  }, [videos]);

  const pipelineCounts = useMemo(() => {
    const filtered = stageFilterChannel === 'all'
      ? videos
      : videos.filter((v) => v.channelId === stageFilterChannel);
    return PIPELINE_STAGES.map((stage) => ({
      stage,
      count: filtered.filter((v) => v.stage === stage).length,
    }));
  }, [videos, stageFilterChannel]);

  const stuckVideos = useMemo(
    () =>
      videos.filter(
        (v) =>
          v.stage !== 'Published' &&
          v.stage !== 'Analyzed' &&
          v.stage !== 'Idea' &&
          daysSince(v.stageChangedAt || v.updatedAt) > 5
      ),
    [videos]
  );

  const missingAssetsScheduled = useMemo(
    () =>
      videos.filter(
        (v) =>
          v.stage === 'Scheduled' &&
          (!v.checklist.thumbnailDone || !v.checklist.scriptDone)
      ),
    [videos]
  );

  const overdueTasks = useMemo(
    () =>
      tasks.filter(
        (t) => !t.done && t.dueDate && new Date(t.dueDate).getTime() < Date.now()
      ),
    [tasks]
  );

  const topOutliers = useMemo(
    () => [...competitorVideos].sort((a, b) => b.outlierScore - a.outlierScore).slice(0, 5),
    [competitorVideos]
  );

  if (loading && channels.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-bold tracking-tight">Dashboard</h1>
        <LoadingRows count={5} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {channels.length} channels · {videos.length} videos tracked
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <Link
            to={channels[0] ? `/channel/${channels[0].id}/ideas?stage=Idea` : '/settings'}
            className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium whitespace-nowrap"
          >
            <Inbox className="w-4 h-4" />
            Ideas inbox
            <span className="font-mono tabular-nums text-slate-500">({ideasCount})</span>
          </Link>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refreshAll()} />}

      {channels.length === 0 ? (
        <EmptyState
          title="Your studio is empty"
          description="Add your first YouTube channel or open Settings to load realistic demo data (5 channels, 15 videos across all stages, 6 competitors)."
          actionLabel="Open Settings"
          onAction={() => { window.location.assign('/settings'); }}
        />
      ) : (
        <>
          {/* Channel cards with sparklines */}
          <section className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Channels
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {channels.map((ch) => {
                const chSnaps = snapshots.filter((s) => s.channelId === ch.id);
                const chVideos = videos.filter((v) => v.channelId === ch.id);
                const lastUpload = chVideos
                  .filter((v) => v.publishedAt)
                  .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''))[0];
                const nextScheduled = chVideos
                  .filter((v) => v.publishAt && new Date(v.publishAt).getTime() >= Date.now() - 86_400_000 && v.stage !== 'Published' && v.stage !== 'Analyzed')
                  .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''))[0];

                return (
                  <Link
                    key={ch.id}
                    to={`/channel/${ch.id}`}
                    className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {ch.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {ch.handle} · {ch.status}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Subscribers</p>
                          <p className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                            {formatSubscriberCount(ch.subscriberCount ?? ch.stats.subscribers, ch.hiddenSubscriberCount)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Views</p>
                          <p className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                            {formatCompactNumber(ch.stats.totalViews)}
                          </p>
                        </div>
                      </div>
                      <div className="w-24 h-10 shrink-0">
                        {!ch.hiddenSubscriberCount && chSnaps.length >= 2 ? (
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={chSnaps}>
                              <Line
                                type="monotone"
                                dataKey="subscribers"
                                stroke={ch.color}
                                strokeWidth={2}
                                dot={false}
                                isAnimationActive={false}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        ) : (
                          <div className="h-full flex items-end justify-end text-[11px] text-slate-400">
                            {ch.hiddenSubscriberCount ? 'Hidden' : 'No snapshots'}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Last: {lastUpload ? formatDateShort(lastUpload.publishedAt) : '—'}</span>
                      <span>Next: {nextScheduled ? formatDateShort(nextScheduled.publishAt) : 'Unscheduled'}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* This Week & Needs Attention */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  This week ({thisWeekVideos.length})
                </h2>
                <Link to="/calendar" className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1">
                  Full calendar <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80">
                {thisWeekVideos.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500 dark:text-slate-400">
                    Nothing scheduled for the next 7 days.
                  </p>
                ) : (
                  thisWeekVideos.map((v) => {
                    const ch = channelMap.get(v.channelId);
                    return (
                      <Link
                        key={v.id}
                        to={`/video/${v.id}`}
                        className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: ch?.color || '#64748b' }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {v.title}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {ch?.name || 'Channel'} · {v.stage}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                          {formatDateShort(v.publishAt)}
                        </span>
                      </Link>
                    );
                  })
                )}
              </div>
            </section>

            <section className="lg:col-span-5 space-y-3">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Needs attention
              </h2>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80">
                {stuckVideos.length === 0 && missingAssetsScheduled.length === 0 && overdueTasks.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500 dark:text-slate-400">
                    All pipelines and deadlines are clear.
                  </p>
                ) : (
                  <>
                    {missingAssetsScheduled.map((v) => (
                      <Link
                        key={`miss-${v.id}`}
                        to={`/video/${v.id}`}
                        className="block px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <p className="text-xs font-medium text-red-600 dark:text-red-400">
                          Scheduled missing {!v.checklist.thumbnailDone ? 'thumbnail' : 'script'}
                        </p>
                        <p className="text-sm text-slate-900 dark:text-slate-100 truncate">{v.title}</p>
                      </Link>
                    ))}
                    {stuckVideos.slice(0, 4).map((v) => (
                      <Link
                        key={`stuck-${v.id}`}
                        to={`/video/${v.id}`}
                        className="block px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          Stuck in {v.stage} · {daysSince(v.stageChangedAt || v.updatedAt)}d
                        </p>
                        <p className="text-sm text-slate-900 dark:text-slate-100 truncate">{v.title}</p>
                      </Link>
                    ))}
                    {overdueTasks.slice(0, 4).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void toggleTask(t)}
                        className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 flex items-start gap-2.5"
                      >
                        {t.done ? (
                          <CheckSquare className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-red-600 dark:text-red-400">
                            Overdue task · {formatDateShort(t.dueDate)}
                          </p>
                          <p className="text-sm text-slate-900 dark:text-slate-100 truncate">{t.title}</p>
                        </div>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </section>
          </div>

          {/* Pipeline summary */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pipeline summary
              </h2>
              <select
                aria-label="Filter pipeline by channel"
                value={stageFilterChannel}
                onChange={(e) => setStageFilterChannel(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <option value="all">All channels</option>
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>{ch.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-11 gap-2">
              {pipelineCounts.map(({ stage, count }) => (
                <div
                  key={stage}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] px-3 py-2.5"
                >
                  <p className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {count}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {stage}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Competitor outliers preview */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Competitor outliers
              </h2>
              <Link to="/competitors" className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1">
                View all <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-x-auto">
              {topOutliers.length === 0 ? (
                <div className="p-5 flex items-center justify-between gap-4">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No competitor videos tracked yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => openQuickAdd()}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Add an idea
                  </button>
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="text-left font-medium px-4 py-2.5">Title</th>
                      <th className="text-left font-medium px-4 py-2.5">Competitor</th>
                      <th className="text-right font-medium px-4 py-2.5">Views</th>
                      <th className="text-right font-medium px-4 py-2.5">Outlier</th>
                      <th className="text-right font-medium px-4 py-2.5">Age</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {topOutliers.map((cv) => {
                      const comp = competitors.find((c) => c.id === cv.competitorId);
                      return (
                        <tr key={cv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100 max-w-sm truncate">
                            {cv.title}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {comp?.name || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatCompactNumber(cv.views)}
                          </td>
                          <td className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${cv.outlierScore >= 3 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}>
                            {cv.outlierScore.toFixed(1)}×
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                            {formatRelativeAge(cv.publishedAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
