import { useState, type FormEvent } from 'react';
import { ExternalLink, Plus, RefreshCw } from 'lucide-react';
import { EmptyState, Modal } from '@/src/components/ui/Primitives';
import { competitorRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { youtubeService } from '@/src/services/youtubeService';
import { formatCompactNumber, formatRelativeAge, isValidSafeUrl } from '@/src/lib/utils';

export function ChannelCompetitorsTab({ channelId }: { channelId: string }) {
  const { competitors, competitorVideos, refreshAll, notify } = useStudio();
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');

  const scoped = competitors.filter((c) => c.channelId === channelId);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    try {
      await competitorRepo.create({
        channelId,
        name: name.trim(),
        url: url.trim(),
        subscriberCount: 0,
        medianViews: 0,
      });
      await refreshAll();
      setName('');
      setUrl('');
      setAddOpen(false);
      notify('Competitor added. Live YouTube sync unlocks in Phase 2.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to add competitor.', 'error');
    }
  }

  async function handleStubRefresh() {
    try {
      await youtubeService.resolveChannelByHandleOrUrl('');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'YouTube sync is stubbed for Phase 2.', 'info');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Phase 2 live sync uses <span className="font-mono">channels.list</span> + uploads playlist (never <span className="font-mono">search.list</span>).
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleStubRefresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync (Phase 2)
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            Add competitor
          </button>
        </div>
      </div>

      {scoped.length === 0 ? (
        <EmptyState
          title="No competitors tracked"
          description="Add rival channels to track their median views and surface high-performing outlier videos."
          actionLabel="Add competitor"
          onAction={() => setAddOpen(true)}
        />
      ) : (
        <div className="space-y-4">
          {scoped.map((comp) => {
            const vids = competitorVideos.filter((v) => v.competitorId === comp.id);
            return (
              <div key={comp.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold">{comp.name}</h3>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {formatCompactNumber(comp.subscriberCount)} subs · {formatCompactNumber(comp.medianViews)} median views
                    </p>
                  </div>
                  {isValidSafeUrl(comp.url) && (
                    <a
                      href={comp.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-blue-600 dark:text-blue-400 inline-flex items-center gap-1 hover:underline"
                    >
                      Channel <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {vids.length > 0 && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800/80">
                    {vids.map((v) => (
                      <div key={v.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                        <span className="truncate font-medium">{v.title}</span>
                        <span className="font-mono tabular-nums shrink-0 text-slate-500">
                          {formatCompactNumber(v.views)} ·{' '}
                          <span className={v.outlierScore >= 3 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                            {v.outlierScore.toFixed(1)}×
                          </span>{' '}
                          · {formatRelativeAge(v.publishedAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={addOpen} title="Add competitor" onClose={() => setAddOpen(false)} maxWidth="max-w-md">
        <form onSubmit={(e) => void handleAdd(e)} className="space-y-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Competitor channel name"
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
            <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 text-sm rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white">Add</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
