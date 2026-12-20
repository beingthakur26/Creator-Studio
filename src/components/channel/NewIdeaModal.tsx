import { useEffect, useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import { Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { IDEA_STAGES, PRIORITY_OPTIONS } from '@/src/lib/constants';
import { cn, isValidSafeUrl } from '@/src/lib/utils';
import type { PipelineStage, PriorityLevel, VideoFormat } from '@/src/types/models';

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

export function NewIdeaModal({
  open,
  channelId,
  onClose,
}: {
  open: boolean;
  channelId: string;
  onClose: () => void;
}) {
  const { channels, createVideo, notify } = useStudio();
  const channel = channels.find((c) => c.id === channelId);
  const channelPillars = channel?.pillars || [];

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [hook, setHook] = useState('');
  const [angle, setAngle] = useState('');
  const [cta, setCta] = useState('');
  const [pillar, setPillar] = useState('');
  const [customPillarMode, setCustomPillarMode] = useState(false);
  const [stage, setStage] = useState<PipelineStage>('Idea');
  const [priority, setPriority] = useState<PriorityLevel>('med');
  const [format, setFormat] = useState<'' | VideoFormat>('');
  const [targetLength, setTargetLength] = useState('');
  const [score, setScore] = useState<number | null>(null);
  const [publishAt, setPublishAt] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setSummary('');
    setHook('');
    setAngle('');
    setCta('');
    setPillar('');
    setCustomPillarMode(false);
    setStage('Idea');
    setPriority('med');
    setFormat('');
    setTargetLength('');
    setScore(null);
    setPublishAt('');
    setKeywordsText('');
    setReferenceUrl('');
  }, [open, channelId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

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

    setSaving(true);
    try {
      await createVideo({
        channelId,
        title: cleanTitle,
        hook: hook.trim(),
        summary: summary.trim() || undefined,
        angle: angle.trim() || undefined,
        cta: cta.trim() || undefined,
        stage,
        priority,
        format: format || undefined,
        targetLength: parsedLength,
        score: score ?? undefined,
        publishAt: publishAt ? new Date(`${publishAt}T12:00:00`).toISOString() : '',
        keywords: keywords.length > 0 ? keywords : undefined,
        referenceUrl: cleanRef || undefined,
        pillar: pillar.trim().slice(0, 60) || undefined,
      });
      onClose();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to create idea.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500';
  const labelClass = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

  return (
    <Modal open={open} title="New idea" onClose={onClose} maxWidth="max-w-2xl">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="ni-title" className={labelClass}>
            Working title
          </label>
          <input
            id="ni-title"
            type="text"
            autoFocus
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Why Modern OLED Panels Age Differently"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="ni-summary" className={labelClass}>
            Summary <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <textarea
            id="ni-summary"
            rows={2}
            maxLength={2000}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Core takeaway and why viewers will care..."
            className={cn(inputClass, 'resize-none')}
          />
        </div>

        <div>
          <label htmlFor="ni-hook" className={labelClass}>
            Opening hook <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <textarea
            id="ni-hook"
            rows={2}
            maxLength={2000}
            value={hook}
            onChange={(e) => setHook(e.target.value)}
            placeholder="First 15 seconds visual moment or tension..."
            className={cn(inputClass, 'resize-none')}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ni-angle" className={labelClass}>
              Angle <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="ni-angle"
              type="text"
              maxLength={500}
              value={angle}
              onChange={(e) => setAngle(e.target.value)}
              placeholder="e.g., Myth-busting benchmark"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="ni-cta" className={labelClass}>
              Call to action <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="ni-cta"
              type="text"
              maxLength={500}
              value={cta}
              onChange={(e) => setCta(e.target.value)}
              placeholder="e.g., Watch the comparison playlist next"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="ni-pillar" className={labelClass}>
            Pillar <span className="font-normal text-slate-400">(optional)</span>
          </label>
          {channelPillars.length > 0 ? (
            <div className="space-y-2">
              <select
                id="ni-pillar"
                value={customPillarMode ? '__custom__' : pillar}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__custom__') {
                    setCustomPillarMode(true);
                    setPillar('');
                  } else {
                    setCustomPillarMode(false);
                    setPillar(val);
                  }
                }}
                className={inputClass}
              >
                <option value="">None</option>
                {channelPillars.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
                <option value="__custom__">Custom…</option>
              </select>
              {customPillarMode && (
                <input
                  type="text"
                  aria-label="Custom pillar"
                  maxLength={60}
                  value={pillar}
                  onChange={(e) => setPillar(e.target.value)}
                  placeholder="Enter a pillar name…"
                  className={inputClass}
                />
              )}
            </div>
          ) : (
            <input
              id="ni-pillar"
              type="text"
              maxLength={60}
              value={pillar}
              onChange={(e) => setPillar(e.target.value)}
              placeholder="e.g., Tutorials, Deep dives"
              className={inputClass}
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="ni-stage" className={labelClass}>
              Stage
            </label>
            <select
              id="ni-stage"
              value={stage}
              onChange={(e) => setStage(e.target.value as PipelineStage)}
              className={inputClass}
            >
              {IDEA_STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ni-priority" className={labelClass}>
              Priority
            </label>
            <select
              id="ni-priority"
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
            <label htmlFor="ni-format" className={labelClass}>
              Format <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <select
              id="ni-format"
              value={format}
              onChange={(e) => setFormat(e.target.value as '' | VideoFormat)}
              className={inputClass}
            >
              <option value="">Not set</option>
              <option value="long">Long</option>
              <option value="short">Short</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="ni-length" className={labelClass}>
              Target length (min)
            </label>
            <input
              id="ni-length"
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
            <label htmlFor="ni-publish" className={labelClass}>
              Planned date
            </label>
            <input
              id="ni-publish"
              type="date"
              value={publishAt}
              onChange={(e) => setPublishAt(e.target.value)}
              className={cn(inputClass, 'font-mono')}
            />
          </div>
          <div>
            <span className={labelClass}>Score (1–5)</span>
            <div className="flex items-center gap-1 h-[38px]">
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
                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-500'
                      : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-amber-500'
                  )}
                >
                  <Star className={cn('w-4 h-4', score !== null && n <= score && 'fill-current')} />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ni-keywords" className={labelClass}>
              Keywords <span className="font-normal text-slate-400">(comma separated)</span>
            </label>
            <input
              id="ni-keywords"
              type="text"
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
              placeholder="oled burn-in, display tech, monitor test"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="ni-ref" className={labelClass}>
              Reference URL <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="ni-ref"
              type="url"
              maxLength={500}
              value={referenceUrl}
              onChange={(e) => setReferenceUrl(e.target.value)}
              placeholder="https://..."
              className={inputClass}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {saving ? 'Saving…' : 'Create idea'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
