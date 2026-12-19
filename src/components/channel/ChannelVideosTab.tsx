import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import { Columns3, GripVertical, Plus, Table2 } from 'lucide-react';
import { EmptyState } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { PIPELINE_STAGES } from '@/src/lib/constants';
import { cn, formatDateShort, getChecklistProgress } from '@/src/lib/utils';
import type { Channel, PipelineStage, PriorityLevel, Video } from '@/src/types/models';

interface TouchDragPreview {
  videoId: string;
  title: string;
  x: number;
  y: number;
}

interface TouchOrigin {
  videoId: string;
  title: string;
  startX: number;
  startY: number;
}

const LONG_PRESS_MS = 180;
const MOVE_CANCEL_PX = 10;
const AUTO_SCROLL_EDGE_PX = 48;

export function ChannelVideosTab({
  channel,
  videos,
  initialStageFilter = 'all',
  embedded = false,
  stages = PIPELINE_STAGES,
}: {
  channel: Channel;
  videos: Video[];
  initialStageFilter?: string;
  embedded?: boolean;
  stages?: readonly PipelineStage[];
}) {
  const { moveVideoStage, openQuickAdd, notify } = useStudio();
  const [view, setView] = useState<'kanban' | 'table'>('kanban');
  const [stageFilter, setStageFilter] = useState<string>(initialStageFilter);
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropStage, setDropStage] = useState<PipelineStage | null>(null);
  const [touchDrag, setTouchDrag] = useState<TouchDragPreview | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const videosRef = useRef(videos);
  videosRef.current = videos;
  const touchTimerRef = useRef<number | null>(null);
  const touchOriginRef = useRef<TouchOrigin | null>(null);
  const touchDraggingRef = useRef(false);
  const dropStageRef = useRef<PipelineStage | null>(null);
  const suppressClickRef = useRef(false);

  const batchTags = useMemo(() => {
    const set = new Set<string>();
    videos.forEach((v) => {
      if (v.batchTag?.trim()) set.add(v.batchTag.trim());
    });
    return Array.from(set).sort();
  }, [videos]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos.filter((v) => {
      if (stageFilter !== 'all' && v.stage !== stageFilter) return false;
      if (priorityFilter !== 'all' && v.priority !== priorityFilter) return false;
      if (batchFilter !== 'all' && (v.batchTag || '') !== batchFilter) return false;
      if (q && !v.title.toLowerCase().includes(q) && !(v.hook || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [videos, stageFilter, priorityFilter, batchFilter, query]);

  const moveVideoToStage = useCallback(
    async (videoId: string, stage: PipelineStage) => {
      const vid = videosRef.current.find((v) => v.id === videoId);
      if (!vid || vid.stage === stage) return;
      try {
        await moveVideoStage(vid.id, stage);
        notify(`Moved to ${stage}.`, 'success');
      } catch {
        // handled in context
      }
    },
    [moveVideoStage, notify]
  );

  const clearTouchTimer = useCallback(() => {
    if (touchTimerRef.current !== null) {
      window.clearTimeout(touchTimerRef.current);
      touchTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    function findStageAtPoint(x: number, y: number): PipelineStage | null {
      const el = document.elementFromPoint(x, y);
      const stageEl = el?.closest('[data-stage]') as HTMLElement | null;
      const stage = stageEl?.dataset.stage;
      return stage && stages.includes(stage as PipelineStage)
        ? (stage as PipelineStage)
        : null;
    }

    function handleTouchMove(e: globalThis.TouchEvent) {
      const origin = touchOriginRef.current;
      if (!origin || e.touches.length === 0) return;
      const touch = e.touches[0];

      if (!touchDraggingRef.current) {
        if (Math.hypot(touch.clientX - origin.startX, touch.clientY - origin.startY) > MOVE_CANCEL_PX) {
          clearTouchTimer();
          touchOriginRef.current = null;
        }
        return;
      }

      e.preventDefault();
      setTouchDrag({ videoId: origin.videoId, title: origin.title, x: touch.clientX, y: touch.clientY });

      const target = findStageAtPoint(touch.clientX, touch.clientY);
      if (target !== dropStageRef.current) {
        dropStageRef.current = target;
        setDropStage(target);
      }

      const scroller = scrollContainerRef.current;
      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        if (touch.clientX < rect.left + AUTO_SCROLL_EDGE_PX) {
          scroller.scrollLeft -= 14;
        } else if (touch.clientX > rect.right - AUTO_SCROLL_EDGE_PX) {
          scroller.scrollLeft += 14;
        }
      }
    }

    function finishTouch(commit: boolean) {
      clearTouchTimer();
      const origin = touchOriginRef.current;
      const wasDragging = touchDraggingRef.current;
      const target = dropStageRef.current;

      touchOriginRef.current = null;
      touchDraggingRef.current = false;
      dropStageRef.current = null;

      if (!wasDragging) return;

      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 300);

      setTouchDrag(null);
      setDraggingId(null);
      setDropStage(null);

      if (commit && origin && target) {
        void moveVideoToStage(origin.videoId, target);
      }
    }

    const onTouchEnd = () => finishTouch(true);
    const onTouchCancel = () => finishTouch(false);

    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchCancel);
    return () => {
      clearTouchTimer();
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [clearTouchTimer, moveVideoToStage, stages]);

  function activateTouchDrag(origin: TouchOrigin) {
    touchDraggingRef.current = true;
    dropStageRef.current = null;
    setDraggingId(origin.videoId);
    setTouchDrag({ videoId: origin.videoId, title: origin.title, x: origin.startX, y: origin.startY });
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(15);
    }
  }

  function handleCardTouchStart(e: TouchEvent<HTMLElement>, video: Video, immediate: boolean) {
    if (e.touches.length !== 1) return;
    clearTouchTimer();
    const touch = e.touches[0];
    const origin: TouchOrigin = {
      videoId: video.id,
      title: video.title,
      startX: touch.clientX,
      startY: touch.clientY,
    };
    touchOriginRef.current = origin;
    if (immediate) {
      e.stopPropagation();
      activateTouchDrag(origin);
    } else {
      touchTimerRef.current = window.setTimeout(() => {
        if (touchOriginRef.current === origin) {
          activateTouchDrag(origin);
        }
      }, LONG_PRESS_MS);
    }
  }

  async function handleDrop(stage: PipelineStage, e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDropStage(null);
    const droppedId = e.dataTransfer.getData('text/plain') || draggingId;
    setDraggingId(null);
    if (!droppedId) return;
    await moveVideoToStage(droppedId, stage);
  }

  const activeStages = embedded ? stages : stages.filter((s) => stageFilter === 'all' || s === stageFilter);
  const displayedVideos = embedded ? videos : filtered;

  return (
    <div className="space-y-4">
      {!embedded && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => setView('kanban')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap',
                view === 'kanban'
                  ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              )}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Board
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap',
                view === 'table'
                  ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              )}
            >
              <Table2 className="w-3.5 h-3.5" />
              Table
            </button>
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter title…"
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-xs w-40"
          />

          <select
            aria-label="Filter by stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-xs"
          >
            <option value="all">All stages</option>
            {PIPELINE_STAGES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-xs"
          >
            <option value="all">All priorities</option>
            <option value="high">High</option>
            <option value="med">Medium</option>
            <option value="low">Low</option>
          </select>

          {batchTags.length > 0 && (
            <select
              aria-label="Filter by batch"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] text-xs"
            >
              <option value="all">All batches</option>
              {batchTags.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={() => openQuickAdd(channel.id)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          New video
        </button>
      </div>
      )}

      {!embedded && videos.length === 0 ? (
        <EmptyState
          title="No videos in this channel yet"
          description="Capture your first video idea to start moving it through the 11-stage production pipeline."
          actionLabel="New video"
          onAction={() => openQuickAdd(channel.id)}
        />
      ) : embedded || view === 'kanban' ? (
        <>
          <div
            ref={scrollContainerRef}
            className={cn(
              'flex gap-3 overflow-x-auto pb-3',
              !touchDrag && 'snap-x'
            )}
          >
            {activeStages.map((stage) => {
              const stageVideos = displayedVideos.filter((v) => v.stage === stage);
              const isOver = dropStage === stage;
              return (
                <div
                  key={stage}
                  data-stage={stage}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    setDropStage(stage);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null) && dropStage === stage) {
                      setDropStage(null);
                    }
                  }}
                  onDrop={(e) => void handleDrop(stage, e)}
                  className={cn(
                    'w-64 shrink-0 rounded-xl border p-2.5 flex flex-col gap-2 min-h-[220px] transition-colors',
                    !touchDrag && 'snap-start',
                    isOver
                      ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-[#101318]'
                  )}
                >
                  <div className="flex items-center justify-between px-1 py-0.5">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                      {stage}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      {stageVideos.length}
                    </span>
                  </div>

                  <div className="space-y-2 flex-1">
                    {stageVideos.map((v) => {
                      const prog = getChecklistProgress(v.checklist);
                      return (
                        <Link
                          key={v.id}
                          to={`/video/${v.id}`}
                          draggable
                          onClick={(e) => {
                            if (suppressClickRef.current) {
                              e.preventDefault();
                              e.stopPropagation();
                            }
                          }}
                          onContextMenu={(e) => {
                            if (touchDraggingRef.current) e.preventDefault();
                          }}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', v.id);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggingId(v.id);
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDropStage(null);
                          }}
                          onTouchStart={(e) => handleCardTouchStart(e, v, false)}
                          className={cn(
                            'block rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-grab active:cursor-grabbing select-none',
                            draggingId === v.id && 'opacity-40'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 flex-1 min-w-0">
                              {v.title}
                            </p>
                            <button
                              type="button"
                              data-drag-handle
                              aria-label={`Drag ${v.title}`}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                              }}
                              onTouchStart={(e) => handleCardTouchStart(e, v, true)}
                              className="p-0.5 -mr-1 -mt-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 touch-none cursor-grab active:cursor-grabbing shrink-0"
                            >
                              <GripVertical className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span className={v.priority === 'high' ? 'text-red-600 dark:text-red-400 font-medium' : ''}>
                              {v.priority as PriorityLevel}
                              {v.batchTag ? ` · ${v.batchTag}` : ''}
                            </span>
                            <span className="font-mono tabular-nums">{prog.done}/{prog.total}</span>
                          </div>
                          {v.publishAt && (
                            <p className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500">
                              {formatDateShort(v.publishAt)}
                            </p>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {touchDrag && (
            <div
              className="fixed z-50 pointer-events-none w-56 rounded-lg border-2 border-blue-500 bg-white dark:bg-[#13161C] p-3 shadow-2xl opacity-95 -translate-x-1/2 -translate-y-1/2"
              style={{ left: touchDrag.x, top: touchDrag.y }}
            >
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                {touchDrag.title}
              </p>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">Title</th>
                <th className="text-left font-medium px-4 py-2.5">Stage</th>
                <th className="text-left font-medium px-4 py-2.5">Priority</th>
                <th className="text-left font-medium px-4 py-2.5">Batch</th>
                <th className="text-left font-medium px-4 py-2.5">Publish</th>
                <th className="text-right font-medium px-4 py-2.5">Checklist</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.map((v) => {
                const prog = getChecklistProgress(v.checklist);
                return (
                  <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 max-w-sm">
                      <Link to={`/video/${v.id}`} className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate block">
                        {v.title}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <select
                        aria-label={`Stage for ${v.title}`}
                        value={v.stage}
                        onChange={(e) => void moveVideoStage(v.id, e.target.value as PipelineStage)}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs"
                      >
                        {PIPELINE_STAGES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {v.priority}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                      {v.batchTag || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateShort(v.publishAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                      {prog.done}/{prog.total}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
