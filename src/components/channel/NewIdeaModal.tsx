import { useEffect, useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import {
  Button,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/src/components/ui/Primitives';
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

  return (
    <Modal open={open} title="New idea" onClose={onClose} maxWidth="max-w-2xl">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <Input
          id="ni-title"
          label="Working title"
          type="text"
          autoFocus
          required
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g., Why Modern OLED Panels Age Differently"
        />

        <Textarea
          id="ni-summary"
          label="Summary (optional)"
          rows={2}
          maxLength={2000}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="Core takeaway and why viewers will care..."
        />

        <Textarea
          id="ni-hook"
          label="Opening hook (optional)"
          rows={2}
          maxLength={2000}
          value={hook}
          onChange={(e) => setHook(e.target.value)}
          placeholder="First 15 seconds visual moment or tension..."
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            id="ni-angle"
            label="Angle (optional)"
            type="text"
            maxLength={500}
            value={angle}
            onChange={(e) => setAngle(e.target.value)}
            placeholder="e.g., Myth-busting benchmark"
          />
          <Input
            id="ni-cta"
            label="Call to action (optional)"
            type="text"
            maxLength={500}
            value={cta}
            onChange={(e) => setCta(e.target.value)}
            placeholder="e.g., Watch the comparison playlist next"
          />
        </div>

        <div className="space-y-2">
          {channelPillars.length > 0 ? (
            <>
              <Select
                id="ni-pillar"
                label="Pillar (optional)"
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
                options={[
                  { value: '', label: 'None' },
                  ...channelPillars.map((p) => ({ value: p, label: p })),
                  { value: '__custom__', label: 'Custom…' },
                ]}
              />
              {customPillarMode && (
                <Input
                  type="text"
                  aria-label="Custom pillar"
                  maxLength={60}
                  value={pillar}
                  onChange={(e) => setPillar(e.target.value)}
                  placeholder="Enter a pillar name…"
                />
              )}
            </>
          ) : (
            <Input
              id="ni-pillar"
              label="Pillar (optional)"
              type="text"
              maxLength={60}
              value={pillar}
              onChange={(e) => setPillar(e.target.value)}
              placeholder="e.g., Tutorials, Deep dives"
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Select
            id="ni-stage"
            label="Stage"
            value={stage}
            onChange={(e) => setStage(e.target.value as PipelineStage)}
            options={IDEA_STAGES.map((s) => ({ value: s, label: s }))}
          />
          <Select
            id="ni-priority"
            label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as PriorityLevel)}
            options={PRIORITY_OPTIONS.map((p) => ({ value: p.value, label: p.label }))}
          />
          <Select
            id="ni-format"
            label="Format (optional)"
            value={format}
            onChange={(e) => setFormat(e.target.value as '' | VideoFormat)}
            options={[
              { value: '', label: 'Not set' },
              { value: 'long', label: 'Long' },
              { value: 'short', label: 'Short' },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input
            id="ni-length"
            label="Target length (min)"
            type="number"
            mono
            min={0}
            max={1440}
            step="0.5"
            value={targetLength}
            onChange={(e) => setTargetLength(e.target.value)}
            placeholder="e.g., 12"
          />
          <Input
            id="ni-publish"
            label="Planned date"
            type="date"
            mono
            value={publishAt}
            onChange={(e) => setPublishAt(e.target.value)}
          />
          <div className="space-y-1.5">
            <span className="block text-[13px] font-medium text-fg leading-snug">
              Score (1–5)
            </span>
            <div className="flex items-center gap-1 h-[var(--cs-control-md)]">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setScore((prev) => (prev === n ? null : n))}
                  aria-label={`Score ${n} out of 5`}
                  aria-pressed={score === n}
                  className={cn(
                    'p-1.5 rounded-[var(--cs-radius-sm)] border transition-colors',
                    score !== null && n <= score
                      ? 'border-[var(--cs-warning-border)] bg-warning-soft text-warning-text'
                      : 'border-line text-fg-muted hover:text-warning-text hover:border-line-strong'
                  )}
                >
                  <Star className={cn('w-4 h-4', score !== null && n <= score && 'fill-current')} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            id="ni-keywords"
            label="Keywords (comma separated)"
            type="text"
            value={keywordsText}
            onChange={(e) => setKeywordsText(e.target.value)}
            placeholder="oled burn-in, display tech, monitor test"
          />
          <Input
            id="ni-ref"
            label="Reference URL (optional)"
            type="url"
            maxLength={500}
            value={referenceUrl}
            onChange={(e) => setReferenceUrl(e.target.value)}
            placeholder="https://..."
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-line-subtle">
          <Button variant="outline" size="md" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={saving}
            disabled={!title.trim()}
          >
            {saving ? 'Saving…' : 'Create idea'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
