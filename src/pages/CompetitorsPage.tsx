import { useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Sparkles } from 'lucide-react';
import { AiBadge, EmptyState, ErrorBanner, Modal } from '@/src/components/ui/Primitives';
import { competitorRepo, competitorVideoRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService } from '@/src/services/aiService';
import { youtubeService } from '@/src/services/youtubeService';
import { formatCompactNumber, formatRelativeAge } from '@/src/lib/utils';

export function CompetitorsPage() {
  const { channels, competitors, competitorVideos, createVideo, refreshAll, notify } = useStudio();
  const [addOpen, setAddOpen] = useState(false);
  const [channelId, setChannelId] = useState(channels[0]?.id || '');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [explainingId, setExplainingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const targetCh = channelId || channels[0]?.id;
    if (!targetCh || !name.trim() || !url.trim()) return;
    await competitorRepo.create({
      channelId: targetCh,
      name: name.trim(),
      url: url.trim(),
      subscriberCount: 0,
      medianViews: 0,
    });
    setName('');
    setUrl('');
    setAddOpen(false);
    await refreshAll();
    notify('Competitor added. Use Phase 2 YouTube sync to fetch uploads.', 'success');
  }

  async function handleExplain(cvId: string) {
    const cv = competitorVideos.find((v) => v.id === cvId);
    if (!cv) return;
    const comp = competitors.find((c) => c.id === cv.competitorId);
    const ch = channels.find((c) => c.id === comp?.channelId) || channels[0];
    if (!ch) return;

    setError(null);
    setExplainingId(cv.id);
    try {
      const explanation = await aiService.generate('outlierExplanation', {
        channel: ch,
        competitorTitle: cv.title,
        views: cv.views,
        outlierScore: cv.outlierScore,
      });
      await competitorVideoRepo.update(cv.id, { aiExplanation: explanation });
      await refreshAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to explain outlier.');
    } finally {
      setExplainingId(null);
    }
  }

  async function handleTurnIntoIdea(cvId: string) {
    const cv = competitorVideos.find((v) => v.id === cvId);
    if (!cv) return;
    const comp = competitors.find((c) => c.id === cv.competitorId);
    const targetChannel = comp?.channelId || channels[0]?.id;
    if (!targetChannel) return;
    await createVideo({
      channelId: targetChannel,
      title: cv.title,
      hook: `Inspired by ${cv.outlierScore.toFixed(1)}× outlier on ${comp?.name || 'competitor'}`,
      stage: 'Idea',
      priority: 'med',
    });
  }

  async function handleRefreshAllStub() {
    try {
      await youtubeService.fetchRecentUploads('');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Live refresh is stubbed for Phase 2.', 'info');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Competitors</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Outlier feed sorted by views / 20-video median. Flagged at 3.0× or higher.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefreshAllStub()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh all (Phase 2)
          </button>
          <button
            type="button"
            onClick={() => {
              setChannelId(channels[0]?.id || '');
              setAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            Add competitor
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {competitorVideos.length === 0 ? (
        <EmptyState
          title="No outlier videos yet"
          description="Load demo data in Settings to preview the outlier feed, or add competitors manually while Phase 2 YouTube API sync is pending."
          actionLabel="Add competitor"
          onAction={() => setAddOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {competitorVideos.map((cv) => {
            const comp = competitors.find((c) => c.id === cv.competitorId);
            const ch = channels.find((c) => c.id === comp?.channelId);
            const isOutlier = cv.outlierScore >= 3;
            return (
              <div key={cv.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 truncate">
                      {comp?.name || 'Competitor'} · {ch?.name || 'Channel'} · {formatRelativeAge(cv.publishedAt)}
                    </p>
                    <h3 className="mt-0.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {cv.title}
                    </h3>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <p className={`text-sm font-bold ${isOutlier ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}>
                      {cv.outlierScore.toFixed(1)}×
                    </p>
                    <p className="text-[11px] text-slate-500">{formatCompactNumber(cv.views)}</p>
                  </div>
                </div>

                {cv.aiExplanation && (
                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200/70 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    <div className="mb-1.5"><AiBadge /></div>
                    {cv.aiExplanation}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 mt-auto">
                  <button
                    type="button"
                    disabled={explainingId === cv.id}
                    onClick={() => void handleExplain(cv.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    {explainingId === cv.id ? 'Analyzing…' : 'Explain with AI'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTurnIntoIdea(cv.id)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90"
                  >
                    Turn into idea
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={addOpen} title="Add competitor" onClose={() => setAddOpen(false)} maxWidth="max-w-md">
        <form onSubmit={(e) => void handleAdd(e)} className="space-y-4">
          <select
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          >
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>{ch.name}</option>
            ))}
          </select>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Competitor name"
            required
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://youtube.com/@handle"
            required
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 text-sm">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
