import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calendar, Pencil, Plus } from 'lucide-react';
import { ErrorBanner, Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { videoReviewRepo } from '@/src/data/repositories';
import { formatCompactNumber, toDateInputValue } from '@/src/lib/utils';
import type { VideoReview, VideoReviewWindow } from '@/src/types/models';

type NumericReviewField =
  | 'views'
  | 'impressions'
  | 'ctr'
  | 'avgViewDurationSec'
  | 'avgPercentageViewed'
  | 'watchTimeHours'
  | 'subscribersGained'
  | 'likes'
  | 'comments'
  | 'shares';

const REVIEW_WINDOWS: { key: VideoReviewWindow; label: string; subtitle: string }[] = [
  { key: '48h', label: '48h', subtitle: '48 hours after publish' },
  { key: '7d', label: '7d', subtitle: '7 days after publish' },
  { key: '28d', label: '28d', subtitle: '28 days after publish' },
];

const NUMERIC_FIELDS: {
  key: NumericReviewField;
  label: string;
  placeholder: string;
  step?: string;
  allowNegative?: boolean;
  max?: number;
  format: (value: number) => string;
}[] = [
  { key: 'views', label: 'Views', placeholder: 'e.g. 12500', step: '1', format: (v) => formatCompactNumber(v) },
  { key: 'impressions', label: 'Impressions', placeholder: 'e.g. 140000', step: '1', format: (v) => formatCompactNumber(v) },
  { key: 'ctr', label: 'CTR (%)', placeholder: 'e.g. 6.4', step: '0.1', max: 100, format: (v) => `${v}%` },
  { key: 'avgViewDurationSec', label: 'Avg view duration (sec)', placeholder: 'e.g. 245', step: '1', format: (v) => `${v}s` },
  { key: 'avgPercentageViewed', label: 'Avg % viewed', placeholder: 'e.g. 48.5', step: '0.1', format: (v) => `${v}%` },
  { key: 'watchTimeHours', label: 'Watch time (hrs)', placeholder: 'e.g. 812.5', step: '0.1', format: (v) => `${v}` },
  { key: 'subscribersGained', label: 'Subscribers gained', placeholder: 'e.g. 95', step: '1', allowNegative: true, format: (v) => (v > 0 ? `+${v}` : `${v}`) },
  { key: 'likes', label: 'Likes', placeholder: 'e.g. 640', step: '1', format: (v) => formatCompactNumber(v) },
  { key: 'comments', label: 'Comments', placeholder: 'e.g. 58', step: '1', format: (v) => formatCompactNumber(v) },
  { key: 'shares', label: 'Shares', placeholder: 'e.g. 42', step: '1', format: (v) => formatCompactNumber(v) },
];

type ReviewFormState = {
  reviewDate: string;
} & Record<NumericReviewField, string> & {
  trafficSourceMix: string;
  retentionObservations: string;
  hypothesis: string;
  improvementAction: string;
};

function buildInitialForm(existing?: VideoReview | null): ReviewFormState {
  const numStr = (val: number | undefined) => (typeof val === 'number' && Number.isFinite(val) ? String(val) : '');
  return {
    reviewDate: existing?.reviewDate || toDateInputValue(new Date().toISOString()),
    views: numStr(existing?.views),
    impressions: numStr(existing?.impressions),
    ctr: numStr(existing?.ctr),
    avgViewDurationSec: numStr(existing?.avgViewDurationSec),
    avgPercentageViewed: numStr(existing?.avgPercentageViewed),
    watchTimeHours: numStr(existing?.watchTimeHours),
    subscribersGained: numStr(existing?.subscribersGained),
    likes: numStr(existing?.likes),
    comments: numStr(existing?.comments),
    shares: numStr(existing?.shares),
    trafficSourceMix: existing?.trafficSourceMix || '',
    retentionObservations: existing?.retentionObservations || '',
    hypothesis: existing?.hypothesis || '',
    improvementAction: existing?.improvementAction || '',
  };
}

function ReviewsSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading reviews">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]"
          />
        ))}
      </div>
      <div className="h-48 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]" />
    </div>
  );
}

export function VideoReviewsTab({
  channelId,
  videoId,
}: {
  channelId: string;
  videoId: string;
}) {
  const { notify } = useStudio();
  const [reviews, setReviews] = useState<VideoReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeWindow, setActiveWindow] = useState<VideoReviewWindow | null>(null);
  const [form, setForm] = useState<ReviewFormState>(() => buildInitialForm(null));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    videoReviewRepo
      .listByVideo(videoId)
      .then((rows) => {
        if (!active) return;
        setReviews(rows);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load reviews.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [videoId]);

  const byWindow = useMemo(() => {
    const map = new Map<VideoReviewWindow, VideoReview>();
    for (const r of reviews) {
      map.set(r.window, r);
    }
    return map;
  }, [reviews]);

  const editingReview = activeWindow ? byWindow.get(activeWindow) || null : null;

  function openModal(win: VideoReviewWindow) {
    const existing = byWindow.get(win) || null;
    setForm(buildInitialForm(existing));
    setFormError(null);
    setActiveWindow(win);
  }

  function closeModal() {
    if (saving) return;
    setActiveWindow(null);
    setFormError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeWindow || saving) return;

    const cleanDate = form.reviewDate.trim();
    if (!cleanDate) {
      setFormError('Select a review date.');
      return;
    }

    const numericValues: Partial<Record<NumericReviewField, number>> = {};
    const clearKeys: string[] = [];

    for (const field of NUMERIC_FIELDS) {
      const raw = form[field.key].trim();
      if (raw === '') {
        if (editingReview && typeof editingReview[field.key] === 'number') {
          clearKeys.push(field.key);
        }
        continue;
      }
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        setFormError(`${field.label} must be a valid number.`);
        return;
      }
      if (!field.allowNegative && parsed < 0) {
        setFormError(`${field.label} cannot be negative.`);
        return;
      }
      if (typeof field.max === 'number' && parsed > field.max) {
        setFormError(`${field.label} cannot exceed ${field.max}.`);
        return;
      }
      numericValues[field.key] = parsed;
    }

    const textPatch = {
      trafficSourceMix: form.trafficSourceMix.trim().slice(0, 2000),
      retentionObservations: form.retentionObservations.trim().slice(0, 4000),
      hypothesis: form.hypothesis.trim().slice(0, 2000),
      improvementAction: form.improvementAction.trim().slice(0, 2000),
    };

    setSaving(true);
    setFormError(null);
    try {
      if (editingReview) {
        await videoReviewRepo.update(
          editingReview.id,
          {
            reviewDate: cleanDate,
            ...numericValues,
            ...textPatch,
          },
          clearKeys
        );
        setReviews((prev) =>
          prev.map((r) => {
            if (r.id !== editingReview.id) return r;
            const next: VideoReview = {
              ...r,
              reviewDate: cleanDate,
              ...textPatch,
              updatedAt: new Date().toISOString(),
            };
            for (const field of NUMERIC_FIELDS) {
              if (field.key in numericValues) {
                next[field.key] = numericValues[field.key];
              } else {
                delete next[field.key];
              }
            }
            return next;
          })
        );
        notify(`${activeWindow} review updated.`, 'success');
      } else {
        const created = await videoReviewRepo.create({
          channelId,
          videoId,
          window: activeWindow,
          reviewDate: cleanDate,
          ...numericValues,
          ...textPatch,
        });
        setReviews((prev) => [...prev.filter((r) => r.window !== activeWindow), created]);
        notify(`${activeWindow} review saved.`, 'success');
      }
      setActiveWindow(null);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save review.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <ReviewsSkeleton />;
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Post-publish reviews
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Capture 48h, 7d, and 28d snapshots manually. Leave any unavailable metric blank so it stays empty instead of saving 0.
        </p>
      </div>

      {loadError && <ErrorBanner message={loadError} />}

      {/* 3 window cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {REVIEW_WINDOWS.map(({ key, label, subtitle }) => {
          const rev = byWindow.get(key);
          return (
            <section
              key={key}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      {label}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>
                  </div>
                  {rev && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      <Calendar className="w-3 h-3" />
                      {rev.reviewDate}
                    </span>
                  )}
                </div>

                {rev ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[11px] text-slate-400 block">Views</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {typeof rev.views === 'number' ? formatCompactNumber(rev.views) : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">CTR</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {typeof rev.ctr === 'number' ? `${rev.ctr}%` : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">Avg % viewed</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {typeof rev.avgPercentageViewed === 'number' ? `${rev.avgPercentageViewed}%` : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">Subs gained</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {typeof rev.subscribersGained === 'number'
                            ? rev.subscribersGained > 0
                              ? `+${rev.subscribersGained}`
                              : String(rev.subscribersGained)
                            : '—'}
                        </span>
                      </div>
                    </div>
                    {rev.improvementAction && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-2 line-clamp-2">
                        {rev.improvementAction}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 dark:text-slate-500 py-4">
                    No {label} review recorded yet.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => openModal(key)}
                className={
                  rev
                    ? 'inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    : 'inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700'
                }
              >
                {rev ? (
                  <>
                    <Pencil className="w-3.5 h-3.5" />
                    Edit review
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    Add review
                  </>
                )}
              </button>
            </section>
          );
        })}
      </div>

      {/* Comparison table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Window comparison
          </h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">Metric</th>
                {REVIEW_WINDOWS.map((w) => (
                  <th key={w.key} className="text-right font-medium px-4 py-2.5 font-mono">
                    {w.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              <tr>
                <td className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300">Review date</td>
                {REVIEW_WINDOWS.map((w) => (
                  <td key={w.key} className="px-4 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {byWindow.get(w.key)?.reviewDate || '—'}
                  </td>
                ))}
              </tr>
              {NUMERIC_FIELDS.map((field) => (
                <tr key={field.key}>
                  <td className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300">
                    {field.label}
                  </td>
                  {REVIEW_WINDOWS.map((w) => {
                    const value = byWindow.get(w.key)?.[field.key];
                    return (
                      <td
                        key={w.key}
                        className="px-4 py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200"
                      >
                        {typeof value === 'number' && Number.isFinite(value)
                          ? field.format(value)
                          : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <td className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300 align-top">
                  Traffic source mix
                </td>
                {REVIEW_WINDOWS.map((w) => (
                  <td key={w.key} className="px-4 py-2 text-right text-slate-600 dark:text-slate-300 max-w-[180px] break-words">
                    {byWindow.get(w.key)?.trafficSourceMix || '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300 align-top">
                  Retention observations
                </td>
                {REVIEW_WINDOWS.map((w) => (
                  <td key={w.key} className="px-4 py-2 text-right text-slate-600 dark:text-slate-300 max-w-[180px] break-words">
                    {byWindow.get(w.key)?.retentionObservations || '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300 align-top">
                  Hypothesis
                </td>
                {REVIEW_WINDOWS.map((w) => (
                  <td key={w.key} className="px-4 py-2 text-right text-slate-600 dark:text-slate-300 max-w-[180px] break-words">
                    {byWindow.get(w.key)?.hypothesis || '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium text-slate-700 dark:text-slate-300 align-top">
                  Improvement action
                </td>
                {REVIEW_WINDOWS.map((w) => (
                  <td key={w.key} className="px-4 py-2 text-right text-slate-600 dark:text-slate-300 max-w-[180px] break-words">
                    {byWindow.get(w.key)?.improvementAction || '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit Review Modal */}
      <Modal
        open={Boolean(activeWindow)}
        title={
          activeWindow
            ? editingReview
              ? `Edit ${activeWindow} review`
              : `Add ${activeWindow} review`
            : 'Review'
        }
        onClose={closeModal}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="max-w-xs">
            <label htmlFor="review-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Review date
            </label>
            <input
              id="review-date"
              type="date"
              value={form.reviewDate}
              onChange={(e) => setForm((prev) => ({ ...prev, reviewDate: e.target.value }))}
              required
              disabled={saving}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {NUMERIC_FIELDS.map((field) => (
              <div key={field.key}>
                <label
                  htmlFor={`review-${field.key}`}
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {field.label}
                </label>
                <input
                  id={`review-${field.key}`}
                  type="number"
                  step={field.step || 'any'}
                  min={field.allowNegative ? undefined : 0}
                  max={field.max}
                  value={form[field.key]}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  placeholder={field.placeholder}
                  disabled={saving}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm font-mono"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="review-traffic" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Traffic source mix
              </label>
              <textarea
                id="review-traffic"
                rows={2}
                maxLength={2000}
                value={form.trafficSourceMix}
                onChange={(e) => setForm((prev) => ({ ...prev, trafficSourceMix: e.target.value }))}
                placeholder="e.g. Browse 52%, Suggested 31%, Search 12%"
                disabled={saving}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="review-retention" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Retention observations
              </label>
              <textarea
                id="review-retention"
                rows={2}
                maxLength={4000}
                value={form.retentionObservations}
                onChange={(e) => setForm((prev) => ({ ...prev, retentionObservations: e.target.value }))}
                placeholder="Hook drop-off, spikes, exit points…"
                disabled={saving}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="review-hypothesis" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Hypothesis
              </label>
              <textarea
                id="review-hypothesis"
                rows={2}
                maxLength={2000}
                value={form.hypothesis}
                onChange={(e) => setForm((prev) => ({ ...prev, hypothesis: e.target.value }))}
                placeholder="Why did this video perform this way?"
                disabled={saving}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="review-action" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Improvement action
              </label>
              <textarea
                id="review-action"
                rows={2}
                maxLength={2000}
                value={form.improvementAction}
                onChange={(e) => setForm((prev) => ({ ...prev, improvementAction: e.target.value }))}
                placeholder="What will you change on the next video?"
                disabled={saving}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              />
            </div>
          </div>

          {formError && <ErrorBanner message={formError} />}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={closeModal}
              className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save review'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
