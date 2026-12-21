import { useEffect, useState, type FormEvent } from 'react';
import { deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ExternalLink, Save, Star } from 'lucide-react';
import { useStudio } from '@/src/contexts/StudioContext';
import { isPermissionDeniedError, logPermissionDenied } from '@/src/data/firestoreDebug';
import { PRIORITY_OPTIONS } from '@/src/lib/constants';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import { cn, isValidSafeUrl, toDateInputValue } from '@/src/lib/utils';
import type { PriorityLevel, Video, VideoFormat } from '@/src/types/models';

function parseKeywords(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    )
  ).slice(0, 50);
}

export function VideoIdeaDetailsTab({
  video,
  onUpdated,
}: {
  video: Video;
  onUpdated: (patch: Partial<Video>) => Promise<void>;
}) {
  const { notify, refreshAll } = useStudio();

  const [title, setTitle] = useState(video.title);
  const [summary, setSummary] = useState(video.summary || '');
  const [hook, setHook] = useState(video.hook || '');
  const [angle, setAngle] = useState(video.angle || '');
  const [cta, setCta] = useState(video.cta || '');
  const [priority, setPriority] = useState<PriorityLevel>(video.priority);
  const [format, setFormat] = useState<'' | VideoFormat>(video.format || '');
  const [targetLength, setTargetLength] = useState(
    typeof video.targetLength === 'number' ? String(video.targetLength) : ''
  );
  const [score, setScore] = useState<number | null>(
    typeof video.score === 'number' ? video.score : null
  );
  const [publishAt, setPublishAt] = useState(toDateInputValue(video.publishAt));
  const [keywordsText, setKeywordsText] = useState((video.keywords || []).join(', '));
  const [referenceUrl, setReferenceUrl] = useState(video.referenceUrl || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitle(video.title);
    setSummary(video.summary || '');
    setHook(video.hook || '');
    setAngle(video.angle || '');
    setCta(video.cta || '');
    setPriority(video.priority);
    setFormat(video.format || '');
    setTargetLength(typeof video.targetLength === 'number' ? String(video.targetLength) : '');
    setScore(typeof video.score === 'number' ? video.score : null);
    setPublishAt(toDateInputValue(video.publishAt));
    setKeywordsText((video.keywords || []).join(', '));
    setReferenceUrl(video.referenceUrl || '');
  }, [video.id, video]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      notify('Title is required.', 'error');
      return;
    }

    const cleanRef = referenceUrl.trim();
    if (cleanRef && !isValidSafeUrl(cleanRef)) {
      notify('Reference URL must start with https:// or http://.', 'error');
      return;
    }

    let parsedLength: number | undefined;
    if (targetLength.trim() !== '') {
      const n = Number(targetLength);
      if (!Number.isFinite(n) || n < 0 || n > 1440) {
        notify('Target length must be between 0 and 1440 minutes.', 'error');
        return;
      }
      parsedLength = n;
    }

    const keywords = parseKeywords(keywordsText);
    const nextPublishAt = publishAt ? new Date(`${publishAt}T12:00:00`).toISOString() : '';

    const needsDeleteField =
      (video.targetLength !== undefined && parsedLength === undefined) ||
      (video.format !== undefined && !format) ||
      (video.score !== undefined && score === null);

    setSaving(true);
    try {
      const basePatch: Record<string, unknown> = {
        title: cleanTitle.slice(0, 200),
        summary: summary.trim().slice(0, 2000),
        hook: hook.trim().slice(0, 2000),
        angle: angle.trim().slice(0, 500),
        cta: cta.trim().slice(0, 500),
        priority,
        publishAt: nextPublishAt,
        keywords,
        referenceUrl: cleanRef.slice(0, 500),
      };

      if (needsDeleteField) {
        const firestorePatch: Record<string, unknown> = {
          ...basePatch,
          targetLength: parsedLength !== undefined ? parsedLength : deleteField(),
          format: format ? format : deleteField(),
          score: score !== null ? score : deleteField(),
          updatedAt: serverTimestamp(),
        };
        try {
          await updateDoc(doc(db, 'videos', video.id), firestorePatch);
        } catch (error) {
          let summary: string | undefined;
          if (isPermissionDeniedError(error)) {
            summary = logPermissionDenied({
              collection: 'videos',
              documentId: video.id,
              operation: 'update',
              data: firestorePatch,
            }).summary;
          }
          handleFirestoreError(
            error,
            OperationType.UPDATE,
            `videos/${video.id}`,
            Object.keys(firestorePatch),
            summary
          );
        }
        await refreshAll();
      } else {
        const patch: Partial<Video> = {
          ...(basePatch as Partial<Video>),
          ...(parsedLength !== undefined ? { targetLength: parsedLength } : {}),
          ...(format ? { format } : {}),
          ...(score !== null ? { score } : {}),
        };
        await onUpdated(patch);
      }
      notify('Idea details saved.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to save details.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    'w-full rounded-[var(--cs-radius-input)] border border-line bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted hover:border-line-strong focus:border-[var(--cs-focus-ring)] focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--cs-focus-ring)] transition-colors';
  const labelClass = 'block text-xs font-medium text-fg-secondary mb-1.5';

  return (
    <form onSubmit={(e) => void handleSave(e)} className="max-w-3xl space-y-5">
      <div className="rounded-[var(--cs-radius-card)] border border-line bg-surface p-5 space-y-4">
        <div>
          <label htmlFor="vd-title" className={labelClass}>
            Working title
          </label>
          <input
            id="vd-title"
            type="text"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="vd-summary" className={labelClass}>
            Summary
          </label>
          <textarea
            id="vd-summary"
            rows={3}
            maxLength={2000}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Core takeaway and audience promise…"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="vd-hook" className={labelClass}>
            Opening hook
          </label>
          <textarea
            id="vd-hook"
            rows={2}
            maxLength={2000}
            value={hook}
            onChange={(e) => setHook(e.target.value)}
            placeholder="First 15–30 seconds visual moment or tension…"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="vd-angle" className={labelClass}>
              Angle
            </label>
            <input
              id="vd-angle"
              type="text"
              maxLength={500}
              value={angle}
              onChange={(e) => setAngle(e.target.value)}
              placeholder="e.g., Contrarian breakdown, case study"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="vd-cta" className={labelClass}>
              Call to action
            </label>
            <input
              id="vd-cta"
              type="text"
              maxLength={500}
              value={cta}
              onChange={(e) => setCta(e.target.value)}
              placeholder="e.g., Download checklist or watch next video"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="vd-priority" className={labelClass}>
              Priority
            </label>
            <select
              id="vd-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as PriorityLevel)}
              className={inputClass}
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="vd-format" className={labelClass}>
              Format
            </label>
            <select
              id="vd-format"
              value={format}
              onChange={(e) => setFormat(e.target.value as '' | VideoFormat)}
              className={inputClass}
            >
              <option value="">Not set</option>
              <option value="long">Long</option>
              <option value="short">Short</option>
            </select>
          </div>
          <div>
            <label htmlFor="vd-length" className={labelClass}>
              Target length (min)
            </label>
            <input
              id="vd-length"
              type="number"
              min={0}
              max={1440}
              step="0.5"
              value={targetLength}
              onChange={(e) => setTargetLength(e.target.value)}
              placeholder="e.g., 12"
              className={cn(inputClass, 'font-mono tabular-nums')}
            />
          </div>
          <div>
            <label htmlFor="vd-publish" className={labelClass}>
              Planned date
            </label>
            <input
              id="vd-publish"
              type="date"
              value={publishAt}
              onChange={(e) => setPublishAt(e.target.value)}
              className={cn(inputClass, 'font-mono')}
            />
          </div>
        </div>

        <div>
          <span className={labelClass}>Score (1–5)</span>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setScore((prev) => (prev === n ? null : n))}
                aria-label={`Score ${n} out of 5`}
                aria-pressed={score === n}
                className={cn(
                  'p-1.5 rounded-md border transition-colors',
                  score !== null && n <= score
                    ? 'border-[var(--cs-warning-border)] bg-warning-soft text-warning-text'
                    : 'border-line text-fg-muted hover:text-warning-text hover:border-line-strong'
                )}
              >
                <Star className={cn('w-4 h-4', score !== null && n <= score && 'fill-current')} aria-hidden="true" />
              </button>
            ))}
            {score !== null && (
              <button
                type="button"
                onClick={() => setScore(null)}
                className="ml-2 text-xs text-fg-secondary hover:text-fg transition-colors"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="vd-keywords" className={labelClass}>
            Keywords <span className="font-normal text-fg-muted">(comma separated)</span>
          </label>
          <input
            id="vd-keywords"
            type="text"
            value={keywordsText}
            onChange={(e) => setKeywordsText(e.target.value)}
            placeholder="oled burn-in, display tech, monitor test"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="vd-ref" className={labelClass}>
            Reference URL
          </label>
          <div className="flex gap-2">
            <input
              id="vd-ref"
              type="url"
              maxLength={500}
              value={referenceUrl}
              onChange={(e) => setReferenceUrl(e.target.value)}
              placeholder="https://..."
              className={cn(inputClass, 'flex-1')}
            />
            {isValidSafeUrl(referenceUrl) && (
              <a
                href={referenceUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open reference URL"
                className="px-3 rounded-[var(--cs-radius-button)] border border-line bg-surface flex items-center text-fg-secondary hover:bg-surface-hover hover:text-fg transition-colors"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 h-[var(--cs-control-md)] px-4 text-sm font-medium rounded-[var(--cs-radius-button)] bg-accent text-accent-fg hover:bg-accent-hover disabled:opacity-50 transition-colors"
        >
          <Save className="w-4 h-4" aria-hidden="true" />
          {saving ? 'Saving…' : 'Save details'}
        </button>
      </div>
    </form>
  );
}
