import { useMemo, useState } from 'react';
import {
  HelpCircle,
  Lightbulb,
  Loader2,
  MessageSquare,
  RefreshCw,
  ThumbsUp,
} from 'lucide-react';
import { ErrorBanner } from '@/src/components/ui/Primitives';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import { extractYouTubeVideoId } from '@/src/services/youtubeAnalyticsService';
import {
  fetchVideoComments,
  YouTubeStudioAuthError,
  type YouTubeCommentItem,
} from '@/src/services/youtubeStudioService';
import { cn, formatDateShort } from '@/src/lib/utils';
import type { Video } from '@/src/types/models';

type CommentFilter = 'questions' | 'all' | 'top';

export function CommentMiningPanel({ video }: { video: Video }) {
  const { createVideo, notify } = useStudio();
  const { youtubeAccessToken, connectYouTubeAnalytics, clearYouTubeAccessToken } = useAuth();
  const [comments, setComments] = useState<YouTubeCommentItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CommentFilter>('questions');
  const [creatingId, setCreatingId] = useState<string | null>(null);

  const ytVideoId = useMemo(() => extractYouTubeVideoId(video), [video]);

  const filtered = useMemo(() => {
    const base =
      filter === 'questions'
        ? comments.filter((c) => c.isQuestion)
        : [...comments];
    if (filter === 'top') {
      base.sort((a, b) => b.likeCount - a.likeCount);
    }
    return base;
  }, [comments, filter]);

  const questionCount = useMemo(
    () => comments.filter((c) => c.isQuestion).length,
    [comments]
  );

  if (!ytVideoId) {
    return null;
  }

  async function handleFetch() {
    setLoading(true);
    setError(null);
    try {
      let token = youtubeAccessToken;
      if (!token) {
        token = await connectYouTubeAnalytics();
      }
      if (!token) {
        setError('Connect YouTube to load viewer comments.');
        return;
      }
      const items = await fetchVideoComments({
        accessToken: token,
        youtubeVideoId: ytVideoId!,
        maxResults: 50,
      });
      setComments(items);
      setLoaded(true);
      if (items.length === 0) {
        notify('No comments found on this video yet.', 'info');
      }
    } catch (err: unknown) {
      if (err instanceof YouTubeStudioAuthError) {
        clearYouTubeAccessToken();
        setError('Your YouTube session expired. Please reconnect and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load comments.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleTurnIntoIdea(comment: YouTubeCommentItem) {
    setCreatingId(comment.id);
    try {
      const shortTitle =
        comment.text.replace(/\s+/g, ' ').trim().slice(0, 95) ||
        'Follow-up from viewer comment';
      const created = await createVideo({
        channelId: video.channelId,
        title: shortTitle,
        hook: `Viewer question on "${video.title}": ${comment.text.slice(0, 260)}`,
        stage: 'Idea',
        priority: 'med',
        notes: `Mined from comment by ${comment.authorName} (${comment.likeCount} likes) on https://youtu.be/${ytVideoId}:\n\n${comment.text}`,
        source: 'comment',
      });
      if (created) {
        notify('Created new video idea from comment.', 'success');
      }
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to create idea.', 'error');
    } finally {
      setCreatingId(null);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div>
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Comment mining &amp; viewer questions
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Pull top comments from YouTube and turn recurring questions into new ideas in one click.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handleFetch()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          {loaded ? 'Refresh comments' : 'Fetch comments'}
        </button>
      </div>

      {error && (
        <div className="p-4 pb-0">
          <ErrorBanner message={error} onRetry={() => void handleFetch()} />
        </div>
      )}

      {loaded && (
        <div className="p-4 space-y-3">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-[#0B0D11]">
            {(
              [
                { key: 'questions', label: 'Questions', count: questionCount },
                { key: 'top', label: 'Top liked', count: comments.length },
                { key: 'all', label: 'All', count: comments.length },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={cn(
                  'px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors',
                  filter === tab.key
                    ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {tab.label} <span className="font-mono opacity-75 ml-0.5">{tab.count}</span>
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              {filter === 'questions'
                ? 'No question comments detected. Try switching to All or Top liked.'
                : 'No comments available on this video.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-80 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
              {filtered.map((comment) => (
                <div
                  key={comment.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {comment.authorName}
                      </span>
                      {comment.isQuestion && (
                        <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-medium">
                          <HelpCircle className="w-3 h-3" />
                          Question
                        </span>
                      )}
                      <span className="inline-flex items-center gap-0.5 font-mono tabular-nums">
                        <ThumbsUp className="w-3 h-3" />
                        {comment.likeCount}
                      </span>
                      {comment.publishedAt && (
                        <span className="font-mono">{formatDateShort(comment.publishedAt)}</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                      {comment.text}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={creatingId === comment.id}
                    onClick={() => void handleTurnIntoIdea(comment)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 shrink-0 disabled:opacity-50"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    {creatingId === comment.id ? 'Creating…' : 'Turn into Idea'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
