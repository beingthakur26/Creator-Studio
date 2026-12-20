import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Check,
  Columns3,
  LayoutGrid,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import { EmptyState, ErrorBanner } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { thumbnailRepo } from '@/src/data/repositories';
import { IDEA_STAGES, PRIORITY_OPTIONS } from '@/src/lib/constants';
import { cn, formatDateShort, isValidSafeUrl } from '@/src/lib/utils';
import type { Channel, PipelineStage, PriorityLevel, ThumbnailOption, Video } from '@/src/types/models';
import { ChannelVideosTab } from './ChannelVideosTab';
import { NewIdeaModal } from './NewIdeaModal';

type IdeasViewMode = 'cards' | 'board';
type IdeasSortOption = 'newest' | 'priority' | 'plannedDate' | 'score';

const VIEW_STORAGE_KEY = 'cs_channel_ideas_view';

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  high: 3,
  med: 2,
  low: 1,
};

function readInitialView(): IdeasViewMode {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'board' ? 'board' : 'cards';
  } catch {
    return 'cards';
  }
}

function getPriorityBadge(priority: PriorityLevel): { label: string; className: string } {
  if (priority === 'high') {
    return {
      label: 'High',
      className: 'bg-red-500/12 text-red-700 dark:text-red-300',
    };
  }
  if (priority === 'low') {
    return {
      label: 'Low',
      className: 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
    };
  }
  return {
    label: 'Med',
    className: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
  };
}

function getStageBadgeClass(stage: PipelineStage): string {
  if (stage === 'Scheduled' || stage === 'Ready') {
    return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';
  }
  if (stage === 'Editing' || stage === 'Production') {
    return 'bg-violet-500/12 text-violet-700 dark:text-violet-300';
  }
  if (stage === 'Scripting' || stage === 'Script Done' || stage === 'Researching') {
    return 'bg-blue-500/12 text-blue-700 dark:text-blue-300';
  }
  if (stage === 'Approved') {
    return 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300';
  }
  return 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
}

function IdeasSkeleton() {
  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 animate-pulse"
      aria-busy="true"
      aria-label="Loading ideas"
    >
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden"
        >
          <div className="aspect-video w-full bg-slate-200 dark:bg-slate-800" />
          <div className="p-3.5 space-y-2.5">
            <div className="h-4 w-11/12 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="flex gap-2 pt-1">
              <div className="h-5 w-16 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-5 w-12 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function IdeaCard({
  video,
  channelColor,
  thumbnailUrl,
}: {
  video: Video;
  channelColor: string;
  thumbnailUrl?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeThumb = thumbnailUrl && isValidSafeUrl(thumbnailUrl) && !imgFailed ? thumbnailUrl : '';
  const priority = getPriorityBadge(video.priority);

  const steps = [
    { key: 'script', label: 'Script', done: Boolean(video.checklist.scriptDone) },
    { key: 'thumb', label: 'Thumb', done: Boolean(video.checklist.thumbnailDone) },
    { key: 'edit', label: 'Edit', done: Boolean(video.checklist.videoFileLinked) },
    {
      key: 'ready',
      label: 'Ready',
      done: Boolean(
        video.checklist.titleFinal &&
          video.checklist.descriptionDone &&
          video.checklist.tagsDone &&
          video.checklist.uploadScheduled
      ),
    },
  ];

  return (
    <Link
      to={`/channel/${video.channelId}/ideas/${video.id}`}
      className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden flex flex-col hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500"
    >
      {/* Thumbnail preview or colored header */}
      {safeThumb ? (
        <div className="relative aspect-video w-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <img
            src={safeThumb}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
          />
          {video.format && (
            <span className="absolute top-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white">
              {video.format}
            </span>
          )}
          {typeof video.score === 'number' && (
            <span className="absolute top-2 right-2 inline-flex items-center gap-0.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-mono font-medium text-amber-300">
              <Star className="w-2.5 h-2.5 fill-current" />
              {video.score}
            </span>
          )}
        </div>
      ) : (
        <div
          className="h-14 w-full px-3 flex items-center justify-between relative overflow-hidden"
          style={{
            background: `linear-gradient(135deg, ${channelColor}, ${channelColor}CC)`,
          }}
        >
          <div className="flex items-center gap-1.5">
            {video.format && (
              <span className="rounded bg-white/20 backdrop-blur-sm px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white">
                {video.format}
              </span>
            )}
          </div>
          {typeof video.score === 'number' && (
            <span className="inline-flex items-center gap-0.5 rounded bg-black/25 backdrop-blur-sm px-1.5 py-0.5 text-[10px] font-mono font-medium text-white">
              <Star className="w-2.5 h-2.5 fill-amber-300 text-amber-300" />
              {video.score}/5
            </span>
          )}
        </div>
      )}

      <div className="p-3.5 flex-1 flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
          {video.title}
        </h3>

        {video.summary ? (
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
            {video.summary}
          </p>
        ) : null}

        {video.hook ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 italic truncate">
            {video.hook}
          </p>
        ) : null}

        <div className="mt-auto pt-2 space-y-2.5">
          {/* Badges & planned date */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn('px-1.5 py-0.5 rounded text-[11px] font-medium', getStageBadgeClass(video.stage))}>
              {video.stage}
            </span>
            <span className={cn('px-1.5 py-0.5 rounded text-[11px] font-medium', priority.className)}>
              {priority.label}
            </span>
            {video.pillar && (
              <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 truncate max-w-[140px]" title={video.pillar}>
                {video.pillar}
              </span>
            )}
            {video.publishAt && (
              <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <Calendar className="w-3 h-3" />
                {formatDateShort(video.publishAt)}
              </span>
            )}
          </div>

          {/* Compact checklist progress row */}
          <div className="grid grid-cols-4 gap-1 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            {steps.map((step) => (
              <div
                key={step.key}
                className={cn(
                  'flex items-center justify-center gap-1 rounded py-1 text-[10px] font-medium',
                  step.done
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500'
                )}
              >
                {step.done && <Check className="w-2.5 h-2.5 shrink-0" />}
                <span className="truncate">{step.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Link>
  );
}

export function ChannelIdeasPage({
  channel,
  channelVideos,
  initialStageFilter = 'all',
}: {
  channel: Channel;
  channelVideos: Video[];
  initialStageFilter?: string;
}) {
  const { loading, error, refreshAll, searchQuery, setSearchQuery } = useStudio();

  const [view, setView] = useState<IdeasViewMode>(readInitialView);
  const [stageFilter, setStageFilter] = useState<string>(() =>
    initialStageFilter !== 'all' && IDEA_STAGES.includes(initialStageFilter as PipelineStage)
      ? initialStageFilter
      : 'all'
  );
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<IdeasSortOption>('newest');
  const [newIdeaOpen, setNewIdeaOpen] = useState(false);
  const [chosenThumbs, setChosenThumbs] = useState<Map<string, string>>(() => new Map());

  useEffect(() => {
    setStageFilter(
      initialStageFilter !== 'all' && IDEA_STAGES.includes(initialStageFilter as PipelineStage)
        ? initialStageFilter
        : 'all'
    );
  }, [initialStageFilter, channel.id]);

  // Load chosen thumbnails in one user-scoped query for preview cards
  useEffect(() => {
    let active = true;
    thumbnailRepo
      .listAll()
      .then((rows: ThumbnailOption[]) => {
        if (!active) return;
        const map = new Map<string, string>();
        for (const t of rows) {
          if (t.chosen && t.imageUrl) {
            map.set(t.videoId, t.imageUrl);
          }
        }
        setChosenThumbs(map);
      })
      .catch(() => {
        // Non-blocking: fall back to video.thumbnailUrl or colored header
      });
    return () => {
      active = false;
    };
  }, [channel.id]);

  function changeView(next: IdeasViewMode) {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }

  const ideas = useMemo(
    () => channelVideos.filter((v) => v.stage !== 'Published' && v.stage !== 'Analyzed'),
    [channelVideos]
  );

  const visibleIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = ideas.filter((v) => {
      if (stageFilter !== 'all' && v.stage !== stageFilter) return false;
      if (priorityFilter !== 'all' && v.priority !== priorityFilter) return false;
      if (formatFilter !== 'all' && v.format !== formatFilter) return false;
      if (q) {
        const inTitle = v.title.toLowerCase().includes(q);
        const inSummary = (v.summary || '').toLowerCase().includes(q);
        const inHook = (v.hook || '').toLowerCase().includes(q);
        const inAngle = (v.angle || '').toLowerCase().includes(q);
        const inKeywords = (v.keywords || []).some((k) => k.toLowerCase().includes(q));
        if (!inTitle && !inSummary && !inHook && !inAngle && !inKeywords) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'priority') {
        const diff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
        if (diff !== 0) return diff;
        return b.updatedAt.localeCompare(a.updatedAt);
      }
      if (sortBy === 'plannedDate') {
        if (a.publishAt && b.publishAt) return a.publishAt.localeCompare(b.publishAt);
        if (a.publishAt) return -1;
        if (b.publishAt) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      }
      if (sortBy === 'score') {
        const diff = (b.score ?? -1) - (a.score ?? -1);
        if (diff !== 0) return diff;
        return b.createdAt.localeCompare(a.createdAt);
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [ideas, stageFilter, priorityFilter, formatFilter, searchQuery, sortBy]);

  const hasActiveFilters =
    stageFilter !== 'all' ||
    priorityFilter !== 'all' ||
    formatFilter !== 'all' ||
    Boolean(searchQuery.trim());

  const boardStages = useMemo(
    () => (stageFilter === 'all' ? IDEA_STAGES : [stageFilter as PipelineStage]),
    [stageFilter]
  );

  function clearFilters() {
    setStageFilter('all');
    setPriorityFilter('all');
    setFormatFilter('all');
    setSearchQuery('');
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Cards / Board toggle */}
          <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => changeView('cards')}
              aria-pressed={view === 'cards'}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap',
                view === 'cards'
                  ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => changeView('board')}
              aria-pressed={view === 'board'}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap',
                view === 'board'
                  ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Board
            </button>
          </div>

          {/* Scoped search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search ideas in this channel"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ideas…"
              className="h-9 pl-8 pr-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-xs w-44 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute right-2 top-1/2 -translate-y-1/2"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Stage filter */}
          <select
            aria-label="Filter by stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All stages</option>
            {IDEA_STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {/* Priority filter */}
          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All priorities</option>
            {PRIORITY_OPTIONS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>

          {/* Format filter */}
          <select
            aria-label="Filter by format"
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All formats</option>
            <option value="long">Long</option>
            <option value="short">Short</option>
          </select>

          {/* Sort */}
          <select
            aria-label="Sort ideas"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as IdeasSortOption)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="newest">Newest</option>
            <option value="priority">Priority</option>
            <option value="plannedDate">Planned date</option>
            <option value="score">Score</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline px-1.5"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {ideas.length > 0 && (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {visibleIdeas.length} of {ideas.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => setNewIdeaOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New idea
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void refreshAll()} />}

      {/* Content */}
      {loading && ideas.length === 0 ? (
        <IdeasSkeleton />
      ) : ideas.length === 0 ? (
        <EmptyState
          title="No ideas yet"
          description="Capture your next video concept with a hook, summary, angle, target length, and score."
          actionLabel="New idea"
          onAction={() => setNewIdeaOpen(true)}
        />
      ) : visibleIdeas.length === 0 ? (
        <EmptyState
          title="No matching ideas"
          description="Try adjusting your stage, priority, format, or search filter."
          actionLabel="Clear filters"
          onAction={clearFilters}
        />
      ) : view === 'board' ? (
        <ChannelVideosTab
          channel={channel}
          videos={visibleIdeas}
          stages={boardStages}
          embedded
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visibleIdeas.map((video) => (
            <IdeaCard
              key={video.id}
              video={video}
              channelColor={channel.color}
              thumbnailUrl={chosenThumbs.get(video.id) || video.thumbnailUrl}
            />
          ))}
        </div>
      )}

      <NewIdeaModal
        open={newIdeaOpen}
        channelId={channel.id}
        onClose={() => setNewIdeaOpen(false)}
      />
    </div>
  );
}
