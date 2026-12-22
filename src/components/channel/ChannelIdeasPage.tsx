import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Check,
  ClipboardPaste,
  Columns3,
  LayoutGrid,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  Select,
  Skeleton,
  Tabs,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { thumbnailRepo } from '@/src/data/repositories';
import { IDEA_STAGES, PRIORITY_OPTIONS } from '@/src/lib/constants';
import { cn, formatDateShort, isValidSafeUrl } from '@/src/lib/utils';
import type { Channel, PipelineStage, PriorityLevel, ThumbnailOption, Video } from '@/src/types/models';
import { ChannelVideosTab } from './ChannelVideosTab';
import { NewIdeaModal } from './NewIdeaModal';
import { ChatGptImportModal } from '@/src/components/ideas/ChatGptImportModal';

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

function getPriorityVariant(priority: PriorityLevel): 'error' | 'warning' | 'default' {
  if (priority === 'high') return 'error';
  if (priority === 'med') return 'warning';
  return 'default';
}

function getPriorityLabel(priority: PriorityLevel): string {
  if (priority === 'high') return 'High';
  if (priority === 'low') return 'Low';
  return 'Med';
}

function getStageVariant(stage: PipelineStage): 'success' | 'warning' | 'info' | 'default' {
  if (stage === 'Scheduled' || stage === 'Ready') return 'success';
  if (stage === 'Editing' || stage === 'Production') return 'warning';
  if (stage === 'Scripting' || stage === 'Script Done' || stage === 'Researching' || stage === 'Approved') {
    return 'info';
  }
  return 'default';
}

function IdeasSkeleton() {
  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
      aria-busy="true"
      aria-label="Loading ideas"
    >
      {Array.from({ length: 8 }).map((_, i) => (
        <Card key={i} padding="none" className="overflow-hidden">
          <Skeleton className="aspect-video w-full rounded-none" />
          <div className="p-3.5 space-y-2.5">
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-3/4" />
            <div className="flex gap-2 pt-1">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-5 w-12" />
            </div>
          </div>
        </Card>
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
      className="group rounded-[var(--cs-radius-card)] border border-line bg-surface overflow-hidden flex flex-col hover:border-line-strong hover:bg-surface-elevated transition-[background-color,border-color] duration-[var(--cs-duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-focus-ring)]"
    >
      {safeThumb ? (
        <div className="relative aspect-video w-full bg-surface-secondary overflow-hidden border-b border-line-subtle">
          <img
            src={safeThumb}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
          />
          {video.format && (
            <span className="absolute top-2 left-2 rounded-[var(--cs-radius-xs)] bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide text-white">
              {video.format}
            </span>
          )}
          {typeof video.score === 'number' && (
            <span className="absolute top-2 right-2 inline-flex items-center gap-0.5 rounded-[var(--cs-radius-xs)] bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
              <Star className="w-2.5 h-2.5 fill-current text-warning" aria-hidden="true" />
              {video.score}
            </span>
          )}
        </div>
      ) : (
        <div
          className="h-11 w-full px-3.5 flex items-center justify-between border-b border-line-subtle bg-surface-secondary/70"
          style={{
            borderTop: `2px solid ${channelColor || 'var(--cs-accent)'}`,
          }}
        >
          <div className="flex items-center gap-1.5">
            {video.format ? (
              <span className="font-mono text-[10px] font-medium uppercase tracking-wide text-fg-secondary">
                {video.format}
              </span>
            ) : (
              <span className="font-mono text-[10px] uppercase tracking-wide text-fg-muted">
                Idea
              </span>
            )}
          </div>
          {typeof video.score === 'number' && (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-fg-secondary">
              <Star className="w-3 h-3 fill-current text-warning" aria-hidden="true" />
              {video.score}/5
            </span>
          )}
        </div>
      )}

      <div className="p-3.5 flex-1 flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-fg leading-snug line-clamp-2 group-hover:text-accent transition-colors">
          {video.title}
        </h3>

        {video.summary && (
          <p className="text-xs text-fg-secondary leading-relaxed line-clamp-2">
            {video.summary}
          </p>
        )}

        {video.hook && (
          <p className="text-xs text-fg-muted italic truncate">
            {video.hook}
          </p>
        )}

        <div className="mt-auto pt-2 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={getStageVariant(video.stage)} size="sm">
              {video.stage}
            </Badge>
            <Badge variant={getPriorityVariant(video.priority)} size="sm">
              {getPriorityLabel(video.priority)}
            </Badge>
            {video.pillar && (
              <Badge variant="default" size="sm" className="max-w-[130px] truncate" title={video.pillar}>
                {video.pillar}
              </Badge>
            )}
            {video.publishAt && (
              <span className="ml-auto inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-fg-secondary">
                <Calendar className="w-3 h-3" aria-hidden="true" />
                {formatDateShort(video.publishAt)}
              </span>
            )}
          </div>

          {/* Compact checklist progress row */}
          <div className="grid grid-cols-4 gap-1 pt-2 border-t border-line-subtle">
            {steps.map((step) => (
              <div
                key={step.key}
                className={cn(
                  'flex items-center justify-center gap-0.5 rounded-[var(--cs-radius-xs)] py-1 text-[10px] font-medium border',
                  step.done
                    ? 'bg-success-soft text-success-text border-[var(--cs-success-border)]'
                    : 'bg-surface-secondary text-fg-muted border-transparent'
                )}
              >
                {step.done && <Check className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />}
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
  const [importOpen, setImportOpen] = useState(false);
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
        // Non-blocking: fall back to video.thumbnailUrl or neutral header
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
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs<IdeasViewMode>
            variant="segmented"
            ariaLabel="Ideas view mode"
            value={view}
            onChange={changeView}
            items={[
              { value: 'cards', label: 'Cards', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
              { value: 'board', label: 'Board', icon: <Columns3 className="w-3.5 h-3.5" /> },
            ]}
          />

          <div className="w-44 sm:w-52">
            <Input
              type="search"
              size="sm"
              aria-label="Search ideas in this channel"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ideas…"
              leftAddon={<Search className="w-3.5 h-3.5" />}
              rightAddon={
                searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="text-fg-muted hover:text-fg"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>

          <div className="w-36">
            <Select
              size="sm"
              aria-label="Filter by stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All stages' },
                ...IDEA_STAGES.map((s) => ({ value: s, label: s })),
              ]}
            />
          </div>

          <div className="w-36">
            <Select
              size="sm"
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All priorities' },
                ...PRIORITY_OPTIONS.map((p) => ({ value: p.value, label: p.label })),
              ]}
            />
          </div>

          <div className="w-32">
            <Select
              size="sm"
              aria-label="Filter by format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All formats' },
                { value: 'long', label: 'Long' },
                { value: 'short', label: 'Short' },
              ]}
            />
          </div>

          <div className="w-36">
            <Select
              size="sm"
              aria-label="Sort ideas"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as IdeasSortOption)}
              options={[
                { value: 'newest', label: 'Newest' },
                { value: 'priority', label: 'Priority' },
                { value: 'plannedDate', label: 'Planned date' },
                { value: 'score', label: 'Score' },
              ]}
            />
          </div>

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear
            </Button>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
          {ideas.length > 0 && (
            <span className="font-mono text-xs tabular-nums text-fg-secondary mr-0.5">
              {visibleIdeas.length} of {ideas.length}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => setImportOpen(true)}
          >
            Import
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => setNewIdeaOpen(true)}
          >
            New idea
          </Button>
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

      <ChatGptImportModal
        open={importOpen}
        defaultChannelId={channel.id}
        onClose={() => setImportOpen(false)}
      />
    </div>
  );
}
