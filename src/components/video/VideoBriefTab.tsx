import { useRef, useState } from 'react';
import { Check, ExternalLink, Plus, Sparkles, Square, Star, Trash2 } from 'lucide-react';
import { AiBadge, ErrorBanner } from '@/src/components/ui/Primitives';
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
        channel,
        title: draft.title || video.title,
        hook: draft.hook,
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

  const inputClass =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500';
  const labelClass = 'block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5';

  return (
    <div className="space-y-6 max-w-4xl">
      {aiError && <ErrorBanner message={aiError} />}

      {/* Title options */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Title options
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select the final title. Warnings appear above 60 characters for mobile truncation.
            </p>
          </div>
          {aiLoading === 'titles' ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-300 text-red-600"
            >
              <Square className="w-3 h-3" /> Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void runAi('titles')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Generate 10 titles
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-y border-slate-100 dark:border-slate-800/80">
          {options.map((t) => {
            const isSelected = t === draft.title;
            const tooLong = t.length > 60;
            return (
              <div key={t} className="flex items-center justify-between gap-3 py-2.5">
                <button
                  type="button"
                  onClick={() => selectFinalTitle(t)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                >
                  <span
                    className={cn(
                      'w-5 h-5 rounded-full border flex items-center justify-center shrink-0',
                      isSelected
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    )}
                  >
                    {isSelected && <Check className="w-3 h-3" />}
                  </span>
                  <span
                    className={cn(
                      'text-sm truncate',
                      isSelected
                        ? 'font-semibold text-slate-900 dark:text-white'
                        : 'text-slate-700 dark:text-slate-300'
                    )}
                  >
                    {t}
                  </span>
                  {isSelected && (
                    <span className="hidden sm:inline-flex text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-500/12 text-blue-700 dark:text-blue-300 shrink-0">
                      Final
                    </span>
                  )}
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={cn(
                      'font-mono tabular-nums text-xs',
                      tooLong
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : 'text-slate-400'
                    )}
                    title={tooLong ? 'Over 60 characters — may truncate on mobile' : undefined}
                  >
                    {t.length}/60{tooLong ? ' · long' : ''}
                  </span>
                  {options.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeOption(t)}
                      aria-label="Remove title option"
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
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
            className={cn(inputClass, 'flex-1')}
          />
          <button
            type="button"
            onClick={addTitleOption}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
      </section>

      {/* Hook */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Opening hook
          </h3>
          {aiLoading === 'hooks' ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-300 text-red-600"
            >
              <Square className="w-3 h-3" /> Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void runAi('hooks')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Generate 5 hooks
            </button>
          )}
        </div>

        <textarea
          value={draft.hook}
          maxLength={2000}
          onChange={(e) => onChange({ hook: e.target.value })}
          rows={3}
          placeholder="First 15–30 seconds of the video…"
          className={inputClass}
        />

        {aiHooks.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-xs font-medium text-slate-500 flex items-center gap-2">
              <AiBadge /> Click a generated hook to use it
            </p>
            {aiHooks.map((h, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  onChange({ hook: h.slice(0, 2000) });
                  notify('Applied AI hook.', 'success');
                }}
                className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-sm text-slate-700 dark:text-slate-300 transition-colors"
              >
                {h}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Core brief fields */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Concept brief
        </h3>

        <div>
          <label htmlFor="brief-summary" className={labelClass}>
            Summary
          </label>
          <textarea
            id="brief-summary"
            rows={3}
            maxLength={2000}
            value={draft.summary}
            onChange={(e) => onChange({ summary: e.target.value })}
            placeholder="Core takeaway and audience promise…"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="brief-angle" className={labelClass}>
              Angle
            </label>
            <input
              id="brief-angle"
              type="text"
              maxLength={500}
              value={draft.angle}
              onChange={(e) => onChange({ angle: e.target.value })}
              placeholder="e.g., Contrarian breakdown, case study"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="brief-cta" className={labelClass}>
              CTA
            </label>
            <input
              id="brief-cta"
              type="text"
              maxLength={500}
              value={draft.cta}
              onChange={(e) => onChange({ cta: e.target.value })}
              placeholder="e.g., Download checklist or watch next video"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="brief-pillar" className={labelClass}>
            Pillar
          </label>
          {channelPillars.length > 0 ? (
            <div className="space-y-2">
              <select
                id="brief-pillar"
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
              {(customPillarMode || (draft.pillar && !hasPresetMatch)) && (
                <input
                  type="text"
                  aria-label="Custom pillar"
                  maxLength={60}
                  value={draft.pillar}
                  onChange={(e) => onChange({ pillar: e.target.value })}
                  placeholder="Enter a pillar name…"
                  className={inputClass}
                />
              )}
            </div>
          ) : (
            <input
              id="brief-pillar"
              type="text"
              maxLength={60}
              value={draft.pillar}
              onChange={(e) => onChange({ pillar: e.target.value })}
              placeholder="e.g., Tutorials, Deep dives"
              className={inputClass}
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="brief-format" className={labelClass}>
              Format
            </label>
            <select
              id="brief-format"
              value={draft.format}
              onChange={(e) => onChange({ format: e.target.value as '' | VideoFormat })}
              className={inputClass}
            >
              <option value="">Not set</option>
              <option value="long">Long</option>
              <option value="short">Short</option>
            </select>
          </div>
          <div>
            <label htmlFor="brief-length" className={labelClass}>
              Target length (min)
            </label>
            <input
              id="brief-length"
              type="number"
              min={0}
              max={1440}
              step="0.5"
              value={draft.targetLength}
              onChange={(e) => onChange({ targetLength: e.target.value })}
              placeholder="e.g., 12"
              className={cn(inputClass, 'font-mono tabular-nums')}
            />
          </div>
          <div>
            <span className={labelClass}>Score (1–5)</span>
            <div className="flex items-center gap-1 h-[38px]">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onChange({ score: draft.score === n ? null : n })}
                  aria-label={`Score ${n} out of 5`}
                  aria-pressed={draft.score === n}
                  className={cn(
                    'p-1.5 rounded-md border transition-colors',
                    draft.score !== null && n <= draft.score
                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-500'
                      : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-amber-500'
                  )}
                >
                  <Star className={cn('w-4 h-4', draft.score !== null && n <= draft.score && 'fill-current')} />
                </button>
              ))}
              {draft.score !== null && (
                <button
                  type="button"
                  onClick={() => onChange({ score: null })}
                  className="ml-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="brief-keywords" className={labelClass}>
              Keywords / tags <span className="font-normal text-slate-400">(comma separated)</span>
            </label>
            <input
              id="brief-keywords"
              type="text"
              value={draft.keywordsText}
              onChange={(e) => onChange({ keywordsText: e.target.value })}
              placeholder="oled burn-in, display tech, monitor test"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="brief-ref" className={labelClass}>
              Reference URL
            </label>
            <div className="flex gap-2">
              <input
                id="brief-ref"
                type="url"
                maxLength={500}
                value={draft.referenceUrl}
                onChange={(e) => onChange({ referenceUrl: e.target.value })}
                placeholder="https://..."
                className={cn(inputClass, 'flex-1', refUrlInvalid && 'border-red-400 dark:border-red-600')}
              />
              {refUrlValid && (
                <a
                  href={draft.referenceUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open reference URL"
                  className="px-3 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
            {refUrlInvalid && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                URL must start with https:// or http://
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
