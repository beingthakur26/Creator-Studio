import { useRef, useState } from 'react';
import { Check, Plus, Sparkles, Square, Trash2 } from 'lucide-react';
import { AiBadge, ErrorBanner } from '@/src/components/ui/Primitives';
import { activityRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService } from '@/src/services/aiService';
import type { Channel, Video } from '@/src/types/models';

export function VideoTitlesTab({
  video,
  channel,
  onUpdated,
}: {
  video: Video;
  channel: Channel;
  onUpdated: (patch: Partial<Video>) => Promise<void>;
}) {
  const { notify } = useStudio();
  const [newTitle, setNewTitle] = useState('');
  const [hook, setHook] = useState(video.hook || '');
  const [aiHooks, setAiHooks] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState<'titles' | 'hooks' | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const options = video.titleOptions?.length ? video.titleOptions : [video.title];

  async function addTitleOption() {
    const clean = newTitle.trim();
    if (!clean) return;
    const next = Array.from(new Set([...options, clean])).slice(0, 50);
    await onUpdated({ titleOptions: next });
    setNewTitle('');
  }

  async function selectFinalTitle(t: string) {
    await onUpdated({ title: t });
    notify('Final title updated.', 'success');
  }

  async function removeOption(t: string) {
    if (options.length <= 1) return;
    const next = options.filter((o) => o !== t);
    await onUpdated({ titleOptions: next });
  }

  async function runAi(kind: 'titles' | 'hooks') {
    setAiError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setAiLoading(kind);
    try {
      const items = await aiService.generate(kind, {
        channel,
        title: video.title,
        hook,
        notes: video.notes,
        signal: controller.signal,
      });
      if (kind === 'titles') {
        const merged = Array.from(new Set([...options, ...items])).slice(0, 50);
        await onUpdated({ titleOptions: merged });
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
    <div className="space-y-6 max-w-3xl">
      {aiError && <ErrorBanner message={aiError} />}

      {/* Title options */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold">Title options</h3>
            <p className="text-xs text-slate-500">Flagged when over 60 characters for mobile truncation.</p>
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
            const isSelected = t === video.title;
            const tooLong = t.length > 60;
            return (
              <div key={t} className="flex items-center justify-between gap-3 py-2.5">
                <button
                  type="button"
                  onClick={() => void selectFinalTitle(t)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                >
                  <span
                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {isSelected && <Check className="w-3 h-3" />}
                  </span>
                  <span className={`text-sm truncate ${isSelected ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'}`}>
                    {t}
                  </span>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`font-mono tabular-nums text-xs ${tooLong ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-400'}`}>
                    {t.length}/60
                  </span>
                  {options.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void removeOption(t)}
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
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void addTitleOption();
              }
            }}
            placeholder="Add another title option…"
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => void addTitleOption()}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
      </section>

      {/* Hooks */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold">Opening hook</h3>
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
          value={hook}
          onChange={(e) => setHook(e.target.value)}
          rows={3}
          placeholder="First 15–30 seconds of the video…"
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={() => {
            void onUpdated({ hook });
            notify('Hook saved.', 'success');
          }}
          className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900"
        >
          Save hook
        </button>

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
                  setHook(h);
                  void onUpdated({ hook: h });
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
    </div>
  );
}
