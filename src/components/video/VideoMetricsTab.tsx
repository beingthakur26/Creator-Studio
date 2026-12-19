import { useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { activityRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { formatCompactNumber, formatDateTime } from '@/src/lib/utils';
import type { Video, VideoPerformance } from '@/src/types/models';

export function VideoMetricsTab({
  video,
  onUpdated,
}: {
  video: Video;
  onUpdated: (patch: Partial<Video>) => Promise<void>;
}) {
  const { notify } = useStudio();
  const [views, setViews] = useState(String(video.performance?.views ?? ''));
  const [likes, setLikes] = useState(String(video.performance?.likes ?? ''));
  const [comments, setComments] = useState(String(video.performance?.comments ?? ''));
  const [ctr, setCtr] = useState(String(video.performance?.ctr ?? ''));
  const [avd, setAvd] = useState(video.performance?.avgViewDuration ?? '');
  const [saving, setSaving] = useState(false);

  const history = video.performanceHistory || (video.performance ? [video.performance] : []);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const entry: VideoPerformance = {
      views: Math.max(0, Number(views) || 0),
      likes: Math.max(0, Number(likes) || 0),
      comments: Math.max(0, Number(comments) || 0),
      ctr: Math.max(0, Number(ctr) || 0),
      avgViewDuration: avd.trim() || '00:00',
      capturedAt: new Date().toISOString(),
    };
    const nextHistory = [entry, ...history].slice(0, 50);
    setSaving(true);
    try {
      await onUpdated({ performance: entry, performanceHistory: nextHistory });
      await activityRepo.log(video.id, 'metric', `Logged metrics snapshot (${formatCompactNumber(entry.views)} views)`);
      notify('Metrics snapshot saved.', 'success');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4"
      >
        <h3 className="font-display text-sm font-semibold">Log performance snapshot</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Views</label>
            <input
              type="number"
              min={0}
              value={views}
              onChange={(e) => setViews(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Likes</label>
            <input
              type="number"
              min={0}
              value={likes}
              onChange={(e) => setLikes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Comments</label>
            <input
              type="number"
              min={0}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">CTR (%)</label>
            <input
              type="number"
              step="0.1"
              min={0}
              max={100}
              value={ctr}
              onChange={(e) => setCtr(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Avg view duration</label>
            <input
              type="text"
              value={avd}
              onChange={(e) => setAvd(e.target.value)}
              placeholder="08:24"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving…' : 'Record snapshot'}
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            <tr>
              <th className="text-left font-medium px-4 py-2.5">Captured</th>
              <th className="text-right font-medium px-4 py-2.5">Views</th>
              <th className="text-right font-medium px-4 py-2.5">Likes</th>
              <th className="text-right font-medium px-4 py-2.5">Comments</th>
              <th className="text-right font-medium px-4 py-2.5">CTR</th>
              <th className="text-right font-medium px-4 py-2.5">AVD</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {history.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-5 text-sm text-slate-500 text-center">
                  No metrics recorded yet.
                </td>
              </tr>
            ) : (
              history.map((h, i) => (
                <tr key={i}>
                  <td className="px-4 py-2.5 text-xs font-mono tabular-nums text-slate-500">{formatDateTime(h.capturedAt)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatCompactNumber(h.views)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatCompactNumber(h.likes)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatCompactNumber(h.comments)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{h.ctr}%</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{h.avgViewDuration}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
