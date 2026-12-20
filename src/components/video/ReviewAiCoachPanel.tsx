import { useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Loader2,
  Plus,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { AiBadge, ErrorBanner } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService, type PostMortemResult } from '@/src/services/aiService';
import type { Channel, Video, VideoReview } from '@/src/types/models';

function formatReviewsForPrompt(reviews: VideoReview[]): string {
  const sorted = [...reviews].sort((a, b) => {
    const order = { '48h': 0, '7d': 1, '28d': 2 };
    return order[a.window] - order[b.window];
  });
  return sorted
    .map((r) => {
      const lines: string[] = [`Window: ${r.window} (review date: ${r.reviewDate})`];
      if (typeof r.views === 'number') lines.push(`- Views: ${r.views}`);
      if (typeof r.impressions === 'number') lines.push(`- Impressions: ${r.impressions}`);
      if (typeof r.ctr === 'number') lines.push(`- CTR: ${r.ctr}%`);
      if (typeof r.avgViewDurationSec === 'number')
        lines.push(`- Avg view duration: ${r.avgViewDurationSec}s`);
      if (typeof r.avgPercentageViewed === 'number')
        lines.push(`- Avg % viewed: ${r.avgPercentageViewed}%`);
      if (typeof r.watchTimeHours === 'number') lines.push(`- Watch time (hours): ${r.watchTimeHours}`);
      if (typeof r.subscribersGained === 'number')
        lines.push(`- Subscribers gained: ${r.subscribersGained}`);
      if (typeof r.likes === 'number') lines.push(`- Likes: ${r.likes}`);
      if (typeof r.comments === 'number') lines.push(`- Comments: ${r.comments}`);
      if (typeof r.shares === 'number') lines.push(`- Shares: ${r.shares}`);
      if (r.trafficSourceMix) lines.push(`- Traffic mix: ${r.trafficSourceMix}`);
      if (r.retentionObservations) lines.push(`- Retention notes: ${r.retentionObservations}`);
      if (r.hypothesis) lines.push(`- Hypothesis: ${r.hypothesis}`);
      if (r.improvementAction) lines.push(`- Improvement action: ${r.improvementAction}`);
      return lines.join('\n');
    })
    .join('\n\n');
}

export function ReviewAiCoachPanel({
  video,
  channel,
  reviews,
}: {
  video: Video;
  channel: Channel;
  reviews: VideoReview[];
}) {
  const { createTask, createVideo, notify } = useStudio();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PostMortemResult | null>(null);
  const [savedTasks, setSavedTasks] = useState<Set<number>>(new Set());
  const [experimentIdeaAdded, setExperimentIdeaAdded] = useState(false);

  async function handleRunCoach() {
    if (reviews.length === 0) {
      setError('Add at least one 48h, 7d, or 28d review snapshot first.');
      return;
    }
    setLoading(true);
    setError(null);
    setSavedTasks(new Set());
    setExperimentIdeaAdded(false);
    try {
      const data = await aiService.generate('postMortemCoach', {
        channel,
        title: video.title,
        hook: video.hook,
        notes: formatReviewsForPrompt(reviews),
      });
      setResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Post-mortem coaching failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveActionTask(action: string, idx: number) {
    try {
      await createTask(action.slice(0, 180), channel.id, video.id);
      setSavedTasks((prev) => new Set(prev).add(idx));
      notify('Added action item to Tasks.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to create task.', 'error');
    }
  }

  async function handleCreateFollowupIdea() {
    if (!result) return;
    try {
      await createVideo({
        channelId: channel.id,
        title: `Follow-up: ${video.title}`.slice(0, 180),
        stage: 'Idea',
        source: 'repurpose',
        notes: [
          `Post-mortem experiment from "${video.title}":`,
          `Hypothesis: ${result.experimentIdea.hypothesis}`,
          `Change to test: ${result.experimentIdea.change}`,
          `Metric to watch: ${result.experimentIdea.metric}`,
        ].join('\n'),
      });
      setExperimentIdeaAdded(true);
      notify('Created follow-up experiment idea.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to create idea.', 'error');
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Post-mortem AI coach
          </h4>
          <AiBadge />
        </div>
        <button
          type="button"
          disabled={loading || reviews.length === 0}
          onClick={() => void handleRunCoach()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          {loading ? 'Analyzing…' : result ? 'Re-run diagnosis' : 'Analyze performance'}
        </button>
      </div>

      {error && <ErrorBanner message={error} />}

      {!result && !loading && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Turns your recorded 48h / 7d / 28d metrics into concrete CTR &amp; retention diagnoses, action tasks, and one testable experiment for the next upload.
        </p>
      )}

      {result && (
        <div className="space-y-4">
          <div className="rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-3.5 space-y-1">
            <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">
              Verdict: {result.verdict}
            </p>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {result.summary}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Packaging &amp; CTR
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {result.ctrDiagnosis}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Retention &amp; Pacing
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {result.retentionDiagnosis}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">What worked</p>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                {result.whatWorked.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-1.5">
              <p className="font-semibold text-amber-700 dark:text-amber-400">What to improve</p>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                {result.whatToImprove.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Next video action items
            </p>
            <div className="space-y-1.5">
              {result.nextVideoActions.map((action, idx) => {
                const done = savedTasks.has(idx);
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                  >
                    <span className="text-slate-700 dark:text-slate-200">{action}</span>
                    <button
                      type="button"
                      disabled={done}
                      onClick={() => void handleSaveActionTask(action, idx)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 shrink-0 text-[11px] font-medium"
                    >
                      {done ? (
                        <>
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" /> Added
                        </>
                      ) : (
                        <>
                          <Plus className="w-3 h-3" /> Add task
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/15 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-indigo-800 dark:text-indigo-200 flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5" />
                Recommended next experiment
              </p>
              <button
                type="button"
                disabled={experimentIdeaAdded}
                onClick={() => void handleCreateFollowupIdea()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {experimentIdeaAdded ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" /> Idea created
                  </>
                ) : (
                  <>
                    <Plus className="w-3 h-3" /> Create follow-up idea
                  </>
                )}
              </button>
            </div>
            <div className="text-xs space-y-1 text-slate-700 dark:text-slate-300">
              <p>
                <strong>Hypothesis:</strong> {result.experimentIdea.hypothesis}
              </p>
              <p>
                <strong>Change:</strong> {result.experimentIdea.change}
              </p>
              <p>
                <strong>Metric:</strong> {result.experimentIdea.metric}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
