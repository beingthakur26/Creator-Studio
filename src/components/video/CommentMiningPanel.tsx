import { useMemo, useState } from 'react';
import {
  HelpCircle,
  Lightbulb,
  MessageSquare,
  RefreshCw,
  ThumbsUp,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Tabs,
} from '@/src/components/ui/Primitives';
import { useAuth } from '@/src/contexts/AuthContext';
import { useStudio } from '@/src/contexts/StudioContext';
import { extractYouTubeVideoId } from '@/src/services/youtubeAnalyticsService';
import {
  fetchVideoComments,
  YouTubeStudioAuthError,
  type YouTubeCommentItem,
} from '@/src/services/youtubeStudioService';
import { formatDateShort } from '@/src/lib/utils';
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
    <Card padding="none" className="overflow-hidden">
      <div className="px-5 py-3.5 border-b border-line-subtle flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-fg-secondary shrink-0" />
          <div>
            <h4 className="cs-card-title">Comment mining &amp; viewer questions</h4>
            <p className="text-[11px] text-fg-secondary">
              Pull top comments from YouTube and turn recurring questions into new ideas in one click.
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          loading={loading}
          onClick={() => void handleFetch()}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          {loaded ? 'Refresh comments' : 'Fetch comments'}
        </Button>
      </div>

      {error && (
        <div className="p-4 pb-0">
          <ErrorBanner message={error} onRetry={() => void handleFetch()} />
        </div>
      )}

      {loaded && (
        <div className="p-4 space-y-3">
          <Tabs<CommentFilter>
            variant="segmented"
            ariaLabel="Filter comments"
            value={filter}
            onChange={setFilter}
            items={[
              { value: 'questions', label: 'Questions', count: questionCount },
              { value: 'top', label: 'Top liked', count: comments.length },
              { value: 'all', label: 'All', count: comments.length },
            ]}
          />

          {filtered.length === 0 ? (
            <p className="text-xs text-fg-secondary py-4 text-center">
              {filter === 'questions'
                ? 'No question comments detected. Try switching to All or Top liked.'
                : 'No comments available on this video.'}
            </p>
          ) : (
            <div className="divide-y divide-line-subtle max-h-80 overflow-y-auto rounded-[var(--cs-radius-card)] border border-line bg-surface">
              {filtered.map((comment) => (
                <div
                  key={comment.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-fg-secondary">
                      <span className="font-semibold text-fg">{comment.authorName}</span>
                      {comment.isQuestion && (
                        <Badge variant="warning" size="sm" icon={<HelpCircle className="w-3 h-3" />}>
                          Question
                        </Badge>
                      )}
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <ThumbsUp className="w-3 h-3" />
                        {comment.likeCount}
                      </span>
                      {comment.publishedAt && (
                        <span className="font-mono">{formatDateShort(comment.publishedAt)}</span>
                      )}
                    </div>
                    <p className="text-xs text-fg leading-relaxed whitespace-pre-wrap break-words">
                      {comment.text}
                    </p>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    loading={creatingId === comment.id}
                    onClick={() => void handleTurnIntoIdea(comment)}
                    leftIcon={<Lightbulb className="w-3.5 h-3.5" />}
                  >
                    {creatingId === comment.id ? 'Creating…' : 'Turn into Idea'}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
