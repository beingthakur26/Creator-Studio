import { useRef, useState } from 'react';
import { Check, ExternalLink, Plus, Sparkles, Square, Star, Trash2 } from 'lucide-react';
import {
  AiBadge,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorBanner,
  IconButton,
  Input,
  Select,
  Textarea,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { activityRepo } from '@/src/data/repositories';
import { aiService } from '@/src/services/aiService';
import { cn, isValidSafeUrl } from '@/src/lib/utils';
import type { Channel, Video, VideoFormat } from '@/src/types/models';

export interface VideoBriefDraft {
  title: string;
  titleOptions: string[];
  summary: string;
  hook: string;
  cta: string;
  angle: string;
  targetLength: string;
  format: '' | VideoFormat;
  keywordsText: string;
  referenceUrl: string;
  score: number | null;
  pillar: string;
}

export function VideoBriefTab({
  video,
  channel,
  draft,
  onChange,
}: {
  video: Video;
  channel: Channel;
  draft: VideoBriefDraft;
  onChange: (patch: Partial<VideoBriefDraft>) => void;
}) {
  const { notify } = useStudio();
  const [newTitle, setNewTitle] = useState('');
  const [aiHooks, setAiHooks] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState<'titles' | 'hooks' | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const options = draft.titleOptions.length > 0 ? draft.titleOptions : [draft.title || video.title];
  const channelPillars = channel.pillars || [];
  const hasPresetMatch = channelPillars.includes(draft.pillar);
  const [customPillarMode, setCustomPillarMode] = useState(
    () => Boolean(draft.pillar) && channelPillars.length > 0 && !channelPillars.includes(draft.pillar)
  );
  const refUrlValid = Boolean(draft.referenceUrl.trim()) && isValidSafeUrl(draft.referenceUrl.trim());
  const refUrlInvalid = Boolean(draft.referenceUrl.trim()) && !refUrlValid;

  function addTitleOption() {
    const clean = newTitle.trim().slice(0, 200);
    if (!clean) return;
    const next = Array.from(new Set([...options, clean])).slice(0, 50);
    onChange({ titleOptions: next });
    setNewTitle('');
  }

  function selectFinalTitle(t: string) {
    onChange({ title: t });
    notify('Final title selected.', 'success');
  }

  function removeOption(t: string) {
    if (options.length <= 1) return;
    const next = options.filter((o) => o !== t);
    onChange({ titleOptions: next });
  }

  async function runAi(kind: 'titles' | 'hooks') {
    setAiError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setAiLoading(kind);
    try {
      const items = await aiService.generate(kind, {
        channel: {
          name: channel.name,
          niche: channel.niche,
          language: channel.language,
          bible: channel.bible,
          bibleDetails: channel.bibleDetails,
          description: channel.description,
          pillars: channel.pillars,
        },
        title: draft.title || video.title,
        hook: draft.hook,
        summary: video.summary,
        angle: video.angle,
        keywords: video.keywords,
        notes: video.notes,
        signal: controller.signal,
      });
      if (kind === 'titles') {
        const merged = Array.from(new Set([...options, ...items.map((i) => i.slice(0, 200))])).slice(0, 50);
        onChange({ titleOptions: merged });
        await activityRepo.log(video.id, 'ai', `Generated ${items.length} title ideas`);
        notify(`Added ${items.length} AI title options.`, 'success');
      } else {
        setAiHooks(items);
        await activityRepo.log(video.id, 'ai', `Generated ${items.length} hook ideas`);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        notify('AI generation canceled.', 'info');
      } else {
        setAiError(err instanceof Error ? err.message : 'AI request failed.');
      }
    } finally {
      setAiLoading(null);
      abortRef.current = null;
    }
  }

  return (
    <div className="space-y-5">
      {aiError && <ErrorBanner message={aiError} />}

      {/* Title options */}
      <Card padding="md">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Title options</CardTitle>
            <CardDescription>
              Select the final title. Warnings appear above 60 characters for mobile truncation.
            </CardDescription>
          </div>
          {aiLoading === 'titles' ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => abortRef.current?.abort()}
              leftIcon={<Square className="w-3 h-3" />}
              className="border-[var(--cs-error-border)] text-danger-text hover:bg-danger-soft"
            >
              Cancel
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void runAi('titles')}
              leftIcon={<Sparkles className="w-3.5 h-3.5" />}
            >
              Generate 10 titles
            </Button>
          )}
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          <div className="divide-y divide-line-subtle border-y border-line-subtle">
            {options.map((t) => {
              const isSelected = t === draft.title;
              const tooLong = t.length > 60;
              return (
                <div key={t} className="flex items-center justify-between gap-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => selectFinalTitle(t)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                  >
                    <span
                      className={cn(
                        'w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors',
                        isSelected
                          ? 'bg-accent border-accent text-accent-fg'
                          : 'border-line-strong group-hover:border-fg-secondary'
                      )}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                    <span
                      className={cn(
                        'text-sm truncate',
                        isSelected ? 'font-semibold text-fg' : 'text-fg-secondary group-hover:text-fg'
                      )}
                    >
                      {t}
                    </span>
                    {isSelected && (
                      <Badge variant="accent" size="sm" className="hidden sm:inline-flex">
                        Final
                      </Badge>
                    )}
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={cn(
                        'font-mono tabular-nums text-xs',
                        tooLong ? 'text-warning-text font-semibold' : 'text-fg-muted'
                      )}
                      title={tooLong ? 'Over 60 characters — may truncate on mobile' : undefined}
                    >
                      {t.length}/60{tooLong ? ' · long' : ''}
                    </span>
                    {options.length > 1 && (
                      <IconButton
                        label="Remove title option"
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => removeOption(t)}
                        className="text-fg-muted hover:text-danger-text hover:bg-danger-soft"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-2">
            <Input
              size="md"
              value={newTitle}
              maxLength={200}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTitleOption();
                }
              }}
              placeholder="Add another title option…"
              wrapperClassName="flex-1"
            />
            <Button
              variant="outline"
              size="md"
              onClick={addTitleOption}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
            >
              Add
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Opening hook */}
      <Card padding="md">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Opening hook</CardTitle>
            <CardDescription>First 15–30 seconds that earn attention.</CardDescription>
          </div>
          {aiLoading === 'hooks' ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => abortRef.current?.abort()}
              leftIcon={<Square className="w-3 h-3" />}
              className="border-[var(--cs-error-border)] text-danger-text hover:bg-danger-soft"
            >
              Cancel
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void runAi('hooks')}
              leftIcon={<Sparkles className="w-3.5 h-3.5" />}
            >
              Generate 5 hooks
            </Button>
          )}
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          <Textarea
            value={draft.hook}
            maxLength={2000}
            onChange={(e) => onChange({ hook: e.target.value })}
            rows={3}
            placeholder="First 15–30 seconds of the video…"
          />

          {aiHooks.length > 0 && (
            <div className="pt-3 border-t border-line-subtle space-y-2">
              <p className="text-xs font-medium text-fg-secondary flex items-center gap-2">
                <AiBadge /> Click a generated hook to apply it
              </p>
              {aiHooks.map((h, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    onChange({ hook: h.slice(0, 2000) });
                    notify('Applied AI hook.', 'success');
                  }}
                  className="w-full text-left p-3 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/40 hover:border-line-strong hover:bg-surface-hover text-sm text-fg transition-colors"
                >
                  {h}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Concept brief */}
      <Card padding="md">
        <CardHeader>
          <CardTitle>Concept brief</CardTitle>
          <CardDescription>Core promise, angle, target format, and references.</CardDescription>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          <Textarea
            id="brief-summary"
            label="Summary"
            rows={3}
            maxLength={2000}
            value={draft.summary}
            onChange={(e) => onChange({ summary: e.target.value })}
            placeholder="Core takeaway and audience promise…"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              id="brief-angle"
              label="Angle"
              maxLength={500}
              value={draft.angle}
              onChange={(e) => onChange({ angle: e.target.value })}
              placeholder="e.g., Contrarian breakdown, case study"
            />
            <Input
              id="brief-cta"
              label="CTA"
              maxLength={500}
              value={draft.cta}
              onChange={(e) => onChange({ cta: e.target.value })}
              placeholder="e.g., Download checklist or watch next video"
            />
          </div>

          <div className="space-y-2">
            {channelPillars.length > 0 ? (
              <>
                <Select
                  id="brief-pillar"
                  label="Pillar"
                  value={customPillarMode || (draft.pillar && !hasPresetMatch) ? '__custom__' : draft.pillar}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__custom__') {
                      setCustomPillarMode(true);
                      if (hasPresetMatch) onChange({ pillar: '' });
                    } else {
                      setCustomPillarMode(false);
                      onChange({ pillar: val });
                    }
                  }}
                  options={[
                    { value: '', label: 'None' },
                    ...channelPillars.map((p) => ({ value: p, label: p })),
                    { value: '__custom__', label: 'Custom…' },
                  ]}
                />
                {(customPillarMode || (draft.pillar && !hasPresetMatch)) && (
                  <Input
                    aria-label="Custom pillar"
                    maxLength={60}
                    value={draft.pillar}
                    onChange={(e) => onChange({ pillar: e.target.value })}
                    placeholder="Enter a pillar name…"
                  />
                )}
              </>
            ) : (
              <Input
                id="brief-pillar"
                label="Pillar"
                maxLength={60}
                value={draft.pillar}
                onChange={(e) => onChange({ pillar: e.target.value })}
                placeholder="e.g., Tutorials, Deep dives"
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Select
              id="brief-format"
              label="Format"
              value={draft.format}
              onChange={(e) => onChange({ format: e.target.value as '' | VideoFormat })}
              options={[
                { value: '', label: 'Not set' },
                { value: 'long', label: 'Long' },
                { value: 'short', label: 'Short' },
              ]}
            />
            <Input
              id="brief-length"
              label="Target length (min)"
              type="number"
              mono
              min={0}
              max={1440}
              step="0.5"
              value={draft.targetLength}
              onChange={(e) => onChange({ targetLength: e.target.value })}
              placeholder="e.g., 12"
            />
            <div className="space-y-1.5">
              <span className="block text-[13px] font-medium text-fg leading-snug">
                Score (1–5)
              </span>
              <div className="flex items-center gap-1 h-[var(--cs-control-md)]">
                {[1, 2, 3, 4, 5].map((n) => {
                  const active = draft.score !== null && n <= draft.score;
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => onChange({ score: draft.score === n ? null : n })}
                      aria-label={`Score ${n} out of 5`}
                      aria-pressed={draft.score === n}
                      className={cn(
                        'p-1.5 rounded-[var(--cs-radius-sm)] border transition-colors',
                        active
                          ? 'border-[var(--cs-warning-border)] bg-warning-soft text-warning-text'
                          : 'border-line text-fg-muted hover:text-warning-text hover:border-line-strong'
                      )}
                    >
                      <Star className={cn('w-4 h-4', active && 'fill-current')} />
                    </button>
                  );
                })}
                {draft.score !== null && (
                  <button
                    type="button"
                    onClick={() => onChange({ score: null })}
                    className="ml-1.5 text-xs text-fg-secondary hover:text-fg transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              id="brief-keywords"
              label="Keywords / tags"
              hint="Comma separated."
              value={draft.keywordsText}
              onChange={(e) => onChange({ keywordsText: e.target.value })}
              placeholder="oled burn-in, display tech, monitor test"
            />
            <div className="flex items-start gap-2">
              <Input
                id="brief-ref"
                label="Reference URL"
                type="url"
                maxLength={500}
                value={draft.referenceUrl}
                onChange={(e) => onChange({ referenceUrl: e.target.value })}
                placeholder="https://..."
                error={refUrlInvalid ? 'URL must start with https:// or http://' : undefined}
                wrapperClassName="flex-1"
              />
              {refUrlValid && (
                <a
                  href={draft.referenceUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open reference URL"
                  className="mt-[25px] h-[var(--cs-control-md)] w-[var(--cs-control-md)] rounded-[var(--cs-radius-button)] border border-line bg-surface flex items-center justify-center text-fg-secondary hover:text-fg hover:bg-surface-hover shrink-0 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
