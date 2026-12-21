import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Calendar, Download, Link2, Pencil, Plus, Upload } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Input,
  Modal,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from '@/src/components/ui/Primitives';
import { CommentMiningPanel } from '@/src/components/video/CommentMiningPanel';
import { ReviewAiCoachPanel } from '@/src/components/video/ReviewAiCoachPanel';
import { useAuth } from '@/src/contexts/AuthContext';
import { useNotifications } from '@/src/contexts/NotificationContext';
import { useStudio } from '@/src/contexts/StudioContext';
import { videoReviewRepo } from '@/src/data/repositories';
import { parseYouTubeStudioCsv } from '@/src/lib/youtubeStudioCsv';
import {
  extractYouTubeVideoId,
  fetchVideoWindowAnalytics,
  YouTubeAnalyticsAuthError,
} from '@/src/services/youtubeAnalyticsService';
import { formatCompactNumber, toDateInputValue } from '@/src/lib/utils';
import type { Channel, Video, VideoReview, VideoReviewWindow } from '@/src/types/models';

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
  const numStr = (val: number | undefined) =>
    typeof val === 'number' && Number.isFinite(val) ? String(val) : '';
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
    <div className="space-y-4" aria-busy="true" aria-label="Loading reviews">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export function VideoReviewsTab({
  channelId,
  videoId,
  video,
  channel,
}: {
  channelId: string;
  videoId: string;
  video?: Video;
  channel?: Channel;
}) {
  const { notify } = useStudio();
  const { refreshReviewsForAlerts } = useNotifications();
  const { youtubeAccessToken, connectYouTubeAnalytics, clearYouTubeAccessToken } = useAuth();
  const [reviews, setReviews] = useState<VideoReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeWindow, setActiveWindow] = useState<VideoReviewWindow | null>(null);
  const [form, setForm] = useState<ReviewFormState>(() => buildInitialForm(null));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [connectingYt, setConnectingYt] = useState(false);
  const [pullingYt, setPullingYt] = useState(false);
  const [ytStatusNote, setYtStatusNote] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const youtubeVideoId = useMemo(() => extractYouTubeVideoId(video), [video]);

  async function handleImportCsv(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    setYtStatusNote(null);
    try {
      const text = await file.text();
      const parsed = parseYouTubeStudioCsv(text, youtubeVideoId, video?.title);
      const numOrPrev = (next: number | undefined, prev: string) =>
        typeof next === 'number' && Number.isFinite(next) ? String(next) : prev;

      setForm((prev) => ({
        ...prev,
        views: numOrPrev(parsed.views, prev.views),
        impressions: numOrPrev(parsed.impressions, prev.impressions),
        ctr: numOrPrev(parsed.ctr, prev.ctr),
        avgViewDurationSec: numOrPrev(parsed.avgViewDurationSec, prev.avgViewDurationSec),
        avgPercentageViewed: numOrPrev(parsed.avgPercentageViewed, prev.avgPercentageViewed),
        watchTimeHours: numOrPrev(parsed.watchTimeHours, prev.watchTimeHours),
        subscribersGained: numOrPrev(parsed.subscribersGained, prev.subscribersGained),
        likes: numOrPrev(parsed.likes, prev.likes),
        comments: numOrPrev(parsed.comments, prev.comments),
        shares: numOrPrev(parsed.shares, prev.shares),
      }));

      const revSuffix = parsed.estimatedRevenue
        ? ` Detected revenue in CSV: ${parsed.estimatedRevenue}.`
        : '';
      const rowHint = parsed.title ? ` Matched "${parsed.title}".` : '';
      setYtStatusNote(
        `Imported metrics from ${file.name} (${parsed.matchedRowCount} row${parsed.matchedRowCount === 1 ? '' : 's'}).${rowHint}${revSuffix} Review values and click Save.`
      );
      notify('Studio CSV imported into review draft.', 'success');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to parse YouTube Studio CSV.');
    }
  }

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
    setYtStatusNote(null);
    setActiveWindow(win);
  }

  function closeModal() {
    if (saving || pullingYt) return;
    setActiveWindow(null);
    setFormError(null);
    setYtStatusNote(null);
  }

  async function handleConnectYouTube() {
    setConnectingYt(true);
    setLoadError(null);
    try {
      const token = await connectYouTubeAnalytics();
      if (token) {
        notify('Connected to YouTube Analytics.', 'success');
      } else {
        notify('Google did not return an Analytics access token. Please try again.', 'error');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to connect YouTube Analytics.';
      if (!msg.includes('popup-closed-by-user')) {
        notify(msg, 'error');
      }
    } finally {
      setConnectingYt(false);
    }
  }

  async function handlePullAnalytics() {
    if (!activeWindow || !youtubeVideoId) return;
    setPullingYt(true);
    setFormError(null);
    setYtStatusNote(null);
    try {
      let token = youtubeAccessToken;
      if (!token) {
        token = await connectYouTubeAnalytics();
      }
      if (!token) {
        setFormError('Connect YouTube Analytics first to pull metrics.');
        return;
      }

      const data = await fetchVideoWindowAnalytics({
        accessToken: token,
        videoId: youtubeVideoId,
        windowKey: activeWindow,
        publishedIso: video?.publishedAt || video?.publishAt,
      });

      if (!data.hasData) {
        setYtStatusNote(
          `No YouTube Analytics data returned yet for ${data.startDate} to ${data.endDate}.`
        );
        return;
      }

      const numOrPrev = (next: number | undefined, prev: string) =>
        typeof next === 'number' && Number.isFinite(next) ? String(next) : prev;

      setForm((prev) => ({
        ...prev,
        views: numOrPrev(data.views, prev.views),
        avgViewDurationSec: numOrPrev(data.avgViewDurationSec, prev.avgViewDurationSec),
        avgPercentageViewed: numOrPrev(data.avgPercentageViewed, prev.avgPercentageViewed),
        watchTimeHours: numOrPrev(data.watchTimeHours, prev.watchTimeHours),
        subscribersGained: numOrPrev(data.subscribersGained, prev.subscribersGained),
        likes: numOrPrev(data.likes, prev.likes),
        comments: numOrPrev(data.comments, prev.comments),
        shares: numOrPrev(data.shares, prev.shares),
        trafficSourceMix: data.trafficSourceMix || prev.trafficSourceMix,
        retentionObservations: data.retentionObservations || prev.retentionObservations,
      }));
      setYtStatusNote(
        `Pulled ${data.startDate} to ${data.endDate}. Impressions & CTR are not exposed by the API — enter them manually if needed, then click Save.`
      );
    } catch (err: unknown) {
      if (err instanceof YouTubeAnalyticsAuthError) {
        clearYouTubeAccessToken();
        setFormError(
          'Your YouTube Analytics session expired. Click Connect YouTube Analytics to reconnect.'
        );
      } else {
        setFormError(err instanceof Error ? err.message : 'Failed to pull YouTube Analytics.');
      }
    } finally {
      setPullingYt(false);
    }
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
      void refreshReviewsForAlerts();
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="cs-card-title">Post-publish reviews</h3>
          <p className="text-xs text-fg-secondary mt-0.5">
            Capture 48h, 7d, and 28d snapshots manually or pull supported metrics from YouTube Analytics. Impressions and CTR remain manual.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {youtubeAccessToken ? (
            <Badge variant="success" size="md">
              YouTube Analytics connected
            </Badge>
          ) : (
            <Button
              variant="outline"
              size="sm"
              loading={connectingYt}
              onClick={() => void handleConnectYouTube()}
              leftIcon={<Link2 className="w-3.5 h-3.5" />}
            >
              Connect YouTube Analytics
            </Button>
          )}
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} />}

      {/* 3 window cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {REVIEW_WINDOWS.map(({ key, label, subtitle }) => {
          const rev = byWindow.get(key);
          return (
            <Card key={key} padding="md" className="flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display text-base font-semibold text-fg">{label}</h4>
                    <p className="text-[11px] text-fg-secondary">{subtitle}</p>
                  </div>
                  {rev && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-fg-secondary whitespace-nowrap">
                      <Calendar className="w-3 h-3" />
                      {rev.reviewDate}
                    </span>
                  )}
                </div>

                {rev ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <span className="cs-label block">Views</span>
                        <span className="font-mono font-semibold tabular-nums text-fg">
                          {typeof rev.views === 'number' ? formatCompactNumber(rev.views) : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="cs-label block">CTR</span>
                        <span className="font-mono font-semibold tabular-nums text-fg">
                          {typeof rev.ctr === 'number' ? `${rev.ctr}%` : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="cs-label block">Avg % viewed</span>
                        <span className="font-mono font-semibold tabular-nums text-fg">
                          {typeof rev.avgPercentageViewed === 'number'
                            ? `${rev.avgPercentageViewed}%`
                            : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="cs-label block">Subs gained</span>
                        <span className="font-mono font-semibold tabular-nums text-fg">
                          {typeof rev.subscribersGained === 'number'
                            ? rev.subscribersGained > 0
                              ? `+${rev.subscribersGained}`
                              : String(rev.subscribersGained)
                            : '—'}
                        </span>
                      </div>
                    </div>
                    {rev.improvementAction && (
                      <p className="text-[11px] text-fg-secondary border-t border-line-subtle pt-2 line-clamp-2">
                        {rev.improvementAction}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-fg-muted py-4">
                    No {label} review recorded yet.
                  </p>
                )}
              </div>

              <Button
                variant={rev ? 'outline' : 'primary'}
                size="sm"
                onClick={() => openModal(key)}
                leftIcon={rev ? <Pencil className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                fullWidth
              >
                {rev ? 'Edit review' : 'Add review'}
              </Button>
            </Card>
          );
        })}
      </div>

      {/* Comparison table */}
      <Card padding="none" className="overflow-hidden">
        <div className="px-4 py-3 border-b border-line-subtle">
          <h4 className="cs-card-title">Window comparison</h4>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Metric</TableHead>
              {REVIEW_WINDOWS.map((w) => (
                <TableHead key={w.key} align="right">
                  {w.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="font-medium text-fg">Review date</TableCell>
              {REVIEW_WINDOWS.map((w) => (
                <TableCell key={w.key} align="right" mono className="text-fg-secondary">
                  {byWindow.get(w.key)?.reviewDate || '—'}
                </TableCell>
              ))}
            </TableRow>
            {NUMERIC_FIELDS.map((field) => (
              <TableRow key={field.key}>
                <TableCell className="font-medium text-fg">{field.label}</TableCell>
                {REVIEW_WINDOWS.map((w) => {
                  const value = byWindow.get(w.key)?.[field.key];
                  return (
                    <TableCell key={w.key} align="right" mono>
                      {typeof value === 'number' && Number.isFinite(value)
                        ? field.format(value)
                        : '—'}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
            <TableRow>
              <TableCell className="font-medium text-fg align-top">Traffic source mix</TableCell>
              {REVIEW_WINDOWS.map((w) => (
                <TableCell
                  key={w.key}
                  align="right"
                  className="text-fg-secondary max-w-[180px] break-words"
                >
                  {byWindow.get(w.key)?.trafficSourceMix || '—'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell className="font-medium text-fg align-top">
                Retention observations
              </TableCell>
              {REVIEW_WINDOWS.map((w) => (
                <TableCell
                  key={w.key}
                  align="right"
                  className="text-fg-secondary max-w-[180px] break-words"
                >
                  {byWindow.get(w.key)?.retentionObservations || '—'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell className="font-medium text-fg align-top">Hypothesis</TableCell>
              {REVIEW_WINDOWS.map((w) => (
                <TableCell
                  key={w.key}
                  align="right"
                  className="text-fg-secondary max-w-[180px] break-words"
                >
                  {byWindow.get(w.key)?.hypothesis || '—'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell className="font-medium text-fg align-top">Improvement action</TableCell>
              {REVIEW_WINDOWS.map((w) => (
                <TableCell
                  key={w.key}
                  align="right"
                  className="text-fg-secondary max-w-[180px] break-words"
                >
                  {byWindow.get(w.key)?.improvementAction || '—'}
                </TableCell>
              ))}
            </TableRow>
          </TableBody>
        </Table>
      </Card>

      {video && channel && (
        <ReviewAiCoachPanel video={video} channel={channel} reviews={reviews} />
      )}

      {video && <CommentMiningPanel video={video} />}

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
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="max-w-xs flex-1">
              <Input
                id="review-date"
                label="Review date"
                type="date"
                mono
                value={form.reviewDate}
                onChange={(e) => setForm((prev) => ({ ...prev, reviewDate: e.target.value }))}
                required
                disabled={saving || pullingYt}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => void handleImportCsv(e)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={saving || pullingYt}
                onClick={() => csvInputRef.current?.click()}
                leftIcon={<Upload className="w-3.5 h-3.5" />}
                title="Import Impressions, CTR, watch time, and engagement from a YouTube Studio CSV export"
              >
                Import Studio CSV
              </Button>

              {youtubeVideoId && (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={pullingYt}
                  disabled={saving}
                  onClick={() => void handlePullAnalytics()}
                  leftIcon={<Download className="w-3.5 h-3.5" />}
                >
                  {pullingYt ? 'Pulling…' : 'Pull from YouTube Analytics'}
                </Button>
              )}
            </div>
          </div>

          {!youtubeVideoId && video && (
            <p className="text-[11px] text-fg-secondary">
              Link a YouTube URL or Video ID in the Publishing section to enable YouTube Analytics import.
            </p>
          )}

          {ytStatusNote && (
            <p className="rounded-[var(--cs-radius-button)] border border-[var(--cs-info-border)] bg-info-soft px-3 py-2 text-xs text-fg">
              {ytStatusNote}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {NUMERIC_FIELDS.map((field) => (
              <Input
                key={field.key}
                id={`review-${field.key}`}
                label={field.label}
                type="number"
                mono
                step={field.step || 'any'}
                min={field.allowNegative ? undefined : 0}
                max={field.max}
                value={form[field.key]}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, [field.key]: e.target.value }))
                }
                placeholder={field.placeholder}
                disabled={saving}
              />
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Textarea
              id="review-traffic"
              label="Traffic source mix"
              rows={2}
              maxLength={2000}
              value={form.trafficSourceMix}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, trafficSourceMix: e.target.value }))
              }
              placeholder="e.g. Browse 52%, Suggested 31%, Search 12%"
              disabled={saving}
            />
            <Textarea
              id="review-retention"
              label="Retention observations"
              rows={2}
              maxLength={4000}
              value={form.retentionObservations}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, retentionObservations: e.target.value }))
              }
              placeholder="Hook drop-off, spikes, exit points…"
              disabled={saving}
            />
            <Textarea
              id="review-hypothesis"
              label="Hypothesis"
              rows={2}
              maxLength={2000}
              value={form.hypothesis}
              onChange={(e) => setForm((prev) => ({ ...prev, hypothesis: e.target.value }))}
              placeholder="Why did this video perform this way?"
              disabled={saving}
            />
            <Textarea
              id="review-action"
              label="Improvement action"
              rows={2}
              maxLength={2000}
              value={form.improvementAction}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, improvementAction: e.target.value }))
              }
              placeholder="What will you change on the next video?"
              disabled={saving}
            />
          </div>

          {formError && <ErrorBanner message={formError} />}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" disabled={saving} onClick={closeModal}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={saving}>
              {saving ? 'Saving…' : 'Save review'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
