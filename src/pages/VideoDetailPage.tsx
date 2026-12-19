import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { AiBadge, ChannelAvatar, EmptyState, LoadingRows } from '@/src/components/ui/Primitives';
import { VideoEditNotesTab } from '@/src/components/video/VideoEditNotesTab';
import { VideoIdeaDetailsTab } from '@/src/components/video/VideoIdeaDetailsTab';
import { VideoMetricsTab } from '@/src/components/video/VideoMetricsTab';
import { VideoPublishTab } from '@/src/components/video/VideoPublishTab';
import { VideoScriptTab } from '@/src/components/video/VideoScriptTab';
import { VideoThumbnailTab } from '@/src/components/video/VideoThumbnailTab';
import { VideoTitlesTab } from '@/src/components/video/VideoTitlesTab';
import { activityRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { PIPELINE_STAGES } from '@/src/lib/constants';
import { cn, formatDateShort, formatDateTime, getChecklistProgress } from '@/src/lib/utils';
import type { ActivityLog, PipelineStage, Video } from '@/src/types/models';

type VideoTab = 'details' | 'script' | 'thumbnail' | 'titles' | 'edit' | 'publish' | 'metrics' | 'activity';

const VIDEO_TABS: { key: VideoTab; label: string }[] = [
  { key: 'details', label: 'Details' },
  { key: 'script', label: 'Script' },
  { key: 'thumbnail', label: 'Thumbnail' },
  { key: 'titles', label: 'Titles & Hooks' },
  { key: 'edit', label: 'Edit notes' },
  { key: 'publish', label: 'Publish' },
  { key: 'metrics', label: 'Metrics' },
  { key: 'activity', label: 'Activity' },
];

export function VideoDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { videos, channels, loading, updateVideo, moveVideoStage, deleteVideo, notify } = useStudio();
  const [tab, setTab] = useState<VideoTab>('script');
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  const video = useMemo(() => videos.find((v) => v.id === id), [videos, id]);
  const channel = useMemo(
    () => channels.find((c) => c.id === video?.channelId),
    [channels, video?.channelId]
  );

  useEffect(() => {
    if (!video || tab !== 'activity') return;
    activityRepo.listByVideo(video.id).then(setLogs).catch(() => {});
  }, [video, tab]);

  if (loading && !video) return <LoadingRows count={5} />;
  if (!video || !channel) {
    return (
      <div className="space-y-4">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" /> Dashboard
        </Link>
        <EmptyState title="Video not found" description="This video may have been deleted." />
      </div>
    );
  }

  const progress = getChecklistProgress(video.checklist);

  async function handlePatch(patch: Partial<Video>) {
    if (!video) return;
    await updateVideo(video.id, patch);
  }

  async function handleStageChange(next: PipelineStage) {
    if (!video || next === video.stage) return;
    await moveVideoStage(video.id, next);
    await activityRepo.log(video.id, 'stage', `Moved from ${video.stage} to ${next}`);
    notify(`Stage changed to ${next}.`, 'success');
  }

  async function handleDelete() {
    if (!video) return;
    await deleteVideo(video.id);
    navigate(`/channel/${channel?.id || ''}`);
  }

  return (
    <div className="space-y-5">
      {/* Sticky header */}
      <div className="sticky top-[68px] z-20 -mx-4 md:-mx-6 px-4 md:px-6 pt-3 pb-0 bg-[#F7F8FA]/95 dark:bg-[#0B0D11]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <Link
              to={`/channel/${channel.id}/ideas`}
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
            >
              <ChannelAvatar src={channel.avatarUrl} name={channel.name} color={channel.color} size="xs" />
              <span>{channel.name}</span>
              <span>·</span>
              <span>Publish: {formatDateShort(video.publishAt)}</span>
            </Link>
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-snug">
              {video.title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Video pipeline stage"
              value={video.stage}
              onChange={(e) => void handleStageChange(e.target.value as PipelineStage)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-3 py-1.5 text-xs font-medium"
            >
              {PIPELINE_STAGES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleDelete()}
              aria-label="Delete video"
              className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Checklist progress bar */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{ width: `${progress.pct}%`, backgroundColor: channel.color }}
            />
          </div>
          <span className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
            {progress.done}/{progress.total} checklist
          </span>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 overflow-x-auto">
          {VIDEO_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'px-3 py-2 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0',
                tab === t.key
                  ? 'border-blue-600 text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div>
        {tab === 'details' && <VideoIdeaDetailsTab video={video} onUpdated={handlePatch} />}
        {tab === 'script' && <VideoScriptTab video={video} channel={channel} />}
        {tab === 'thumbnail' && <VideoThumbnailTab video={video} channel={channel} />}
        {tab === 'titles' && <VideoTitlesTab video={video} channel={channel} onUpdated={handlePatch} />}
        {tab === 'edit' && <VideoEditNotesTab video={video} onUpdated={handlePatch} />}
        {tab === 'publish' && <VideoPublishTab video={video} onUpdated={handlePatch} />}
        {tab === 'metrics' && <VideoMetricsTab video={video} onUpdated={handlePatch} />}
        {tab === 'activity' && (
          <div className="max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80">
            {logs.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">
                No activity recorded yet. Stage moves, AI drafts, and metric logs appear here.
              </p>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    {l.type === 'ai' && <AiBadge />}
                    <span className="text-slate-800 dark:text-slate-200 truncate">{l.message}</span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                    {formatDateTime(l.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
