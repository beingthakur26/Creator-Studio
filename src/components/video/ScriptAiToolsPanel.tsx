import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Gauge,
  Loader2,
  Plus,
  Scissors,
  Sparkles,
} from 'lucide-react';
import { AiBadge, ErrorBanner } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import {
  aiService,
  type ScriptAnalysisResult,
  type ShortClipIdea,
} from '@/src/services/aiService';
import { cn } from '@/src/lib/utils';
import type { Channel, Video } from '@/src/types/models';

export function ScriptAiToolsPanel({
  video,
  channel,
  scriptBody,
  onInsertHook,
}: {
  video: Video;
  channel: Channel;
  scriptBody: string;
  onInsertHook: (hookText: string) => void;
}) {
  const { createVideo, notify } = useStudio();
  const [activeTool, setActiveTool] = useState<'analyzer' | 'shorts'>('analyzer');
  const [analyzing, setAnalyzing] = useState(false);
  const [findingShorts, setFindingShorts] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ScriptAnalysisResult | null>(null);
  const [shorts, setShorts] = useState<ShortClipIdea[]>([]);
  const [createdIndexes, setCreatedIndexes] = useState<Set<number>>(new Set());

  const hasScript = scriptBody.trim().length >= 40;

  async function handleAnalyze() {
    if (!hasScript) {
      setError('Write or generate at least a short draft before analyzing pacing and hook.');
      return;
    }
    setActiveTool('analyzer');
    setAnalyzing(true);
    setError(null);
    try {
      const result = await aiService.generate('scriptAnalyze', {
        channel,
        title: video.title,
        hook: video.hook,
        currentScript: scriptBody,
      });
      setAnalysis(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Hook & pacing analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleFindShorts() {
    if (!hasScript) {
      setError('Write or generate a script before extracting Shorts clip ideas.');
      return;
    }
    setActiveTool('shorts');
    setFindingShorts(true);
    setError(null);
    setCreatedIndexes(new Set());
    try {
      const result = await aiService.generate('scriptToShorts', {
        channel,
        title: video.title,
        currentScript: scriptBody,
      });
      setShorts(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to extract Shorts clips.');
    } finally {
      setFindingShorts(false);
    }
  }

  async function handleCreateShortIdea(clip: ShortClipIdea, idx: number) {
    try {
      const created = await createVideo({
        channelId: channel.id,
        title: clip.title.slice(0, 180),
        hook: clip.hookLine.slice(0, 1500),
        format: 'short',
        stage: 'Idea',
        source: 'repurpose',
        notes: [
          `Repurposed Short from: ${video.title} (${video.id})`,
          `Est. duration: ~${Math.round(clip.estimatedDurationSec)}s`,
          `Why it works: ${clip.whyItWorks}`,
          clip.cta ? `CTA: ${clip.cta}` : '',
          '',
          `Source excerpt:\n${clip.sourceExcerpt}`,
        ]
          .filter(Boolean)
          .join('\n'),
      });
      if (created) {
        setCreatedIndexes((prev) => new Set(prev).add(idx));
        notify(`Created Short idea "${clip.title}".`, 'success');
      }
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to create Short idea.', 'error');
    }
  }

  const scoreTone = (score: number) =>
    score >= 8
      ? 'text-emerald-600 dark:text-emerald-400'
      : score >= 6
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-red-600 dark:text-red-400';

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Script intelligence
          </h4>
          <AiBadge />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={analyzing || findingShorts}
            onClick={() => void handleAnalyze()}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors disabled:opacity-50',
              activeTool === 'analyzer'
                ? 'border-blue-300 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300'
                : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            )}
          >
            {analyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Gauge className="w-3.5 h-3.5" />
            )}
            Analyze hook &amp; pacing
          </button>
          <button
            type="button"
            disabled={analyzing || findingShorts}
            onClick={() => void handleFindShorts()}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors disabled:opacity-50',
              activeTool === 'shorts'
                ? 'border-blue-300 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300'
                : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            )}
          >
            {findingShorts ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Scissors className="w-3.5 h-3.5" />
            )}
            Find Shorts clips
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {!analysis && shorts.length === 0 && !analyzing && !findingShorts && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Audit your opening 30 seconds for retention drop-offs or pull standalone vertical Short ideas straight from this script.
        </p>
      )}

      {activeTool === 'analyzer' && analysis && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-center">
              <p className="text-[11px] text-slate-500">Overall</p>
              <p className={cn('font-mono text-2xl font-bold tabular-nums', scoreTone(analysis.overallScore))}>
                {analysis.overallScore.toFixed(1)}<span className="text-xs font-normal text-slate-400">/10</span>
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-center">
              <p className="text-[11px] text-slate-500">Hook</p>
              <p className={cn('font-mono text-2xl font-bold tabular-nums', scoreTone(analysis.hookScore))}>
                {analysis.hookScore.toFixed(1)}<span className="text-xs font-normal text-slate-400">/10</span>
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-center">
              <p className="text-[11px] text-slate-500">Pacing</p>
              <p className={cn('font-mono text-2xl font-bold tabular-nums', scoreTone(analysis.pacingScore))}>
                {analysis.pacingScore.toFixed(1)}<span className="text-xs font-normal text-slate-400">/10</span>
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-slate-800 p-3 space-y-2">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Hook verdict</p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{analysis.hookVerdict}</p>
            {analysis.rewrittenHook && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                    Suggested rewrite
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(analysis.rewrittenHook);
                        notify('Copied rewritten hook.', 'success');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800"
                    >
                      <ClipboardCopy className="w-3 h-3" /> Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => onInsertHook(analysis.rewrittenHook)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-blue-600 text-white hover:bg-blue-700"
                    >
                      Prepend to script
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {analysis.rewrittenHook}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-2">
              <p className="text-xs font-semibold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" /> Strengths
              </p>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                {analysis.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5" /> Drop-off risks
              </p>
              <div className="space-y-2">
                {analysis.dropOffRisks.map((risk, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/15 p-2.5 text-xs space-y-1"
                  >
                    <p className="font-medium text-slate-900 dark:text-slate-100">{risk.section}</p>
                    <p className="text-slate-600 dark:text-slate-300">{risk.reason}</p>
                    <p className="text-blue-700 dark:text-blue-300 font-medium">Fix: {risk.fix}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTool === 'shorts' && shorts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {shorts.map((clip, idx) => {
            const added = createdIndexes.has(idx);
            return (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{clip.title}</p>
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                      ~{Math.round(clip.estimatedDurationSec)}s
                    </span>
                  </div>
                  <p className="text-blue-700 dark:text-blue-300 font-medium">
                    &ldquo;{clip.hookLine}&rdquo;
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{clip.whyItWorks}</p>
                  {clip.sourceExcerpt && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 border-l-2 border-slate-300 dark:border-slate-700 pl-2 line-clamp-3">
                      {clip.sourceExcerpt}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={added}
                  onClick={() => void handleCreateShortIdea(clip, idx)}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors',
                    added
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 cursor-default'
                      : 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90'
                  )}
                >
                  {added ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Added to Ideas
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" /> Create Short idea
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
