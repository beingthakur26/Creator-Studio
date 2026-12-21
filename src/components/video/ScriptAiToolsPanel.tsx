import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Gauge,
  Plus,
  Scissors,
  Sparkles,
} from 'lucide-react';
import {
  AiBadge,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorBanner,
} from '@/src/components/ui/Primitives';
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
      ? 'text-success-text'
      : score >= 6
      ? 'text-warning-text'
      : 'text-danger-text';

  return (
    <Card padding="md">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-fg-secondary" />
          <CardTitle>Script intelligence</CardTitle>
          <AiBadge />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={activeTool === 'analyzer' ? 'secondary' : 'outline'}
            size="sm"
            loading={analyzing}
            disabled={findingShorts}
            onClick={() => void handleAnalyze()}
            leftIcon={<Gauge className="w-3.5 h-3.5" />}
          >
            Analyze hook &amp; pacing
          </Button>
          <Button
            variant={activeTool === 'shorts' ? 'secondary' : 'outline'}
            size="sm"
            loading={findingShorts}
            disabled={analyzing}
            onClick={() => void handleFindShorts()}
            leftIcon={<Scissors className="w-3.5 h-3.5" />}
          >
            Find Shorts clips
          </Button>
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4">
        {error && <ErrorBanner message={error} />}

        {!analysis && shorts.length === 0 && !analyzing && !findingShorts && (
          <p className="text-xs text-fg-secondary">
            Audit your opening 30 seconds for retention drop-offs or pull standalone vertical Short ideas straight from this script.
          </p>
        )}

        {activeTool === 'analyzer' && analysis && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/40 p-3 text-center">
                <p className="cs-label">Overall</p>
                <p className={cn('font-mono text-2xl font-bold tabular-nums mt-1', scoreTone(analysis.overallScore))}>
                  {analysis.overallScore.toFixed(1)}
                  <span className="text-xs font-normal text-fg-muted">/10</span>
                </p>
              </div>
              <div className="rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/40 p-3 text-center">
                <p className="cs-label">Hook</p>
                <p className={cn('font-mono text-2xl font-bold tabular-nums mt-1', scoreTone(analysis.hookScore))}>
                  {analysis.hookScore.toFixed(1)}
                  <span className="text-xs font-normal text-fg-muted">/10</span>
                </p>
              </div>
              <div className="rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/40 p-3 text-center">
                <p className="cs-label">Pacing</p>
                <p className={cn('font-mono text-2xl font-bold tabular-nums mt-1', scoreTone(analysis.pacingScore))}>
                  {analysis.pacingScore.toFixed(1)}
                  <span className="text-xs font-normal text-fg-muted">/10</span>
                </p>
              </div>
            </div>

            <div className="rounded-[var(--cs-radius-card)] bg-surface-secondary/50 border border-line p-3.5 space-y-2">
              <p className="text-xs font-semibold text-fg">Hook verdict</p>
              <p className="text-xs text-fg-secondary leading-relaxed">{analysis.hookVerdict}</p>
              {analysis.rewrittenHook && (
                <div className="pt-2.5 border-t border-line-subtle space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="cs-label">Suggested rewrite</span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<ClipboardCopy className="w-3 h-3" />}
                        onClick={() => {
                          void navigator.clipboard.writeText(analysis.rewrittenHook);
                          notify('Copied rewritten hook.', 'success');
                        }}
                      >
                        Copy
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => onInsertHook(analysis.rewrittenHook)}
                      >
                        Prepend to script
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-fg whitespace-pre-wrap leading-relaxed">
                    {analysis.rewrittenHook}
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-2">
                <p className="text-xs font-semibold flex items-center gap-1.5 text-success-text">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Strengths
                </p>
                <ul className="space-y-1.5 text-xs text-fg-secondary list-disc pl-4">
                  {analysis.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold flex items-center gap-1.5 text-warning-text">
                  <AlertTriangle className="w-3.5 h-3.5" /> Drop-off risks
                </p>
                <div className="space-y-2">
                  {analysis.dropOffRisks.map((risk, i) => (
                    <div
                      key={i}
                      className="rounded-[var(--cs-radius-button)] border border-[var(--cs-warning-border)] bg-warning-soft p-2.5 text-xs space-y-1"
                    >
                      <p className="font-medium text-fg">{risk.section}</p>
                      <p className="text-fg-secondary">{risk.reason}</p>
                      <p className="text-info-text font-medium">Fix: {risk.fix}</p>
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
                  className="rounded-[var(--cs-radius-card)] border border-line bg-surface p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-fg">{clip.title}</p>
                      <Badge variant="default" size="sm" mono>
                        ~{Math.round(clip.estimatedDurationSec)}s
                      </Badge>
                    </div>
                    <p className="text-info-text font-medium">
                      &ldquo;{clip.hookLine}&rdquo;
                    </p>
                    <p className="text-fg-secondary leading-relaxed">{clip.whyItWorks}</p>
                    {clip.sourceExcerpt && (
                      <p className="text-[11px] text-fg-muted border-l-2 border-line-strong pl-2 line-clamp-3">
                        {clip.sourceExcerpt}
                      </p>
                    )}
                  </div>
                  <Button
                    variant={added ? 'outline' : 'secondary'}
                    size="sm"
                    disabled={added}
                    onClick={() => void handleCreateShortIdea(clip, idx)}
                    leftIcon={added ? <CheckCircle2 className="w-3.5 h-3.5 text-success" /> : <Plus className="w-3.5 h-3.5" />}
                    fullWidth
                  >
                    {added ? 'Added to Ideas' : 'Create Short idea'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
