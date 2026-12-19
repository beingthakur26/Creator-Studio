import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Sparkles } from 'lucide-react';
import { AiBadge, EmptyState, ErrorBanner } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService } from '@/src/services/aiService';
import { formatCompactNumber } from '@/src/lib/utils';

export function StatsPage() {
  const { channels, videos } = useStudio();
  const [review, setReview] = useState<string>('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const totals = useMemo(() => {
    const visibleChannels = channels.filter((c) => !c.hiddenSubscriberCount);
    const allSubsHidden = channels.length > 0 && visibleChannels.length === 0;
    const subs = visibleChannels.reduce((s, c) => s + (c.subscriberCount ?? c.stats.subscribers), 0);
    const views = channels.reduce((s, c) => s + (c.viewCount ?? c.stats.totalViews), 0);
    const published = videos.filter((v) => v.stage === 'Published' || v.stage === 'Analyzed').length;
    return { subs, allSubsHidden, views, published };
  }, [channels, videos]);

  const chartData = useMemo(
    () =>
      channels
        .filter((c) => !c.hiddenSubscriberCount)
        .map((c) => ({ name: c.name, subscribers: c.subscriberCount ?? c.stats.subscribers, views: c.viewCount ?? c.stats.totalViews })),
    [channels]
  );

  async function runWeeklyReview() {
    if (!channels[0]) return;
    setAiError(null);
    setLoadingAi(true);
    try {
      const summary = [
        `Channels: ${channels.map((c) => (c.hiddenSubscriberCount ? `${c.name} (Hidden subs)` : `${c.name} (${c.subscriberCount ?? c.stats.subscribers} subs)`)).join(', ')}`,
        `Total videos in workspace: ${videos.length}`,
        `Ideas: ${videos.filter((v) => v.stage === 'Idea').length}`,
        `In Editing/Production: ${videos.filter((v) => v.stage === 'Editing' || v.stage === 'Production').length}`,
        `Scheduled: ${videos.filter((v) => v.stage === 'Scheduled').length}`,
        `Published/Analyzed: ${totals.published}`,
      ].join('\n');
      const text = await aiService.generate('weeklyReview', {
        channel: channels[0],
        weeklySummary: summary,
      });
      setReview(text);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Could not generate review.');
    } finally {
      setLoadingAi(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Studio Stats</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Combined reach across all {channels.length} channels.
          </p>
        </div>
        {channels.length > 0 && (
          <button
            type="button"
            disabled={loadingAi}
            onClick={() => void runWeeklyReview()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {loadingAi ? 'Drafting review…' : 'Weekly AI review'}
          </button>
        )}
      </div>

      {aiError && <ErrorBanner message={aiError} />}

      {channels.length === 0 ? (
        <EmptyState title="No stats yet" description="Add channels or load demo data in Settings to view aggregate studio metrics." />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5">
              <p className="text-xs text-slate-500">Total subscribers</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold">
                {totals.allSubsHidden ? 'Hidden' : formatCompactNumber(totals.subs)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5">
              <p className="text-xs text-slate-500">Total views</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold">{formatCompactNumber(totals.views)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5">
              <p className="text-xs text-slate-500">Published / analyzed</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold">{totals.published}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold">Subscribers by channel</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" tickFormatter={(v) => formatCompactNumber(Number(v))} />
                  <Tooltip
                    formatter={(v) => formatCompactNumber(Number(v))}
                    contentStyle={{ backgroundColor: '#13161C', border: '1px solid #334155', borderRadius: 8, color: '#f1f5f9', fontSize: 12 }}
                  />
                  <Bar dataKey="subscribers" fill="#2563EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {review && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-2">
              <div className="flex items-center gap-2">
                <AiBadge />
                <h2 className="font-display text-sm font-semibold">Weekly studio review</h2>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                {review}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
