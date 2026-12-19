import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GripVertical,
  Plus,
  X,
} from 'lucide-react';
import { ErrorBanner, LoadingRows, Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { cn, formatDateShort, isSameDay } from '@/src/lib/utils';
import type { Video } from '@/src/types/models';
import { getVideoYouTubeHref } from './videoFormat';

const DAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

type CalendarTone = 'published' | 'scheduled' | 'overdue' | 'unscheduled';

function isPublished(video: Video): boolean {
  return video.stage === 'Published' || video.stage === 'Analyzed';
}

function getCalendarDateIso(video: Video): string | undefined {
  if (isPublished(video)) {
    return video.publishedAt || video.publishAt;
  }
  return video.publishAt;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function getDayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function getVideoTone(video: Video, todayStart: Date): CalendarTone {
  if (isPublished(video)) return 'published';
  if (!video.publishAt) return 'unscheduled';
  const d = new Date(video.publishAt);
  if (Number.isNaN(d.getTime())) return 'unscheduled';
  return startOfLocalDay(d) < todayStart ? 'overdue' : 'scheduled';
}

function getToneClasses(tone: CalendarTone): string {
  if (tone === 'published') {
    return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 hover:bg-emerald-500/25';
  }
  if (tone === 'overdue') {
    return 'bg-red-500/15 text-red-800 dark:text-red-200 border border-red-500/30 hover:bg-red-500/25';
  }
  if (tone === 'scheduled') {
    return 'bg-amber-400/20 text-amber-900 dark:text-amber-200 border border-amber-500/35 hover:bg-amber-400/30';
  }
  return 'bg-slate-200/75 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300/80 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700/80';
}

function normalizeUploadDays(uploadDays?: string[]): Set<number> {
  const set = new Set<number>();
  if (!Array.isArray(uploadDays)) return set;
  for (const raw of uploadDays) {
    const prefix = raw.trim().slice(0, 3).toLowerCase();
    const idx = DAY_HEADERS.findIndex((d) => d.toLowerCase() === prefix);
    if (idx >= 0) set.add(idx);
  }
  return set;
}

export function ChannelCalendarView({
  scopedChannelId,
  allowAllToggle: _allowAllToggle,
}: {
  scopedChannelId?: string;
  allowAllToggle?: boolean;
}) {
  const { channels, videos, loading, error, updateVideo, createVideo, refreshAll, notify } = useStudio();
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [draggingVideoId, setDraggingVideoId] = useState<string | null>(null);
  const [dropDayKey, setDropDayKey] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [openPopoverKey, setOpenPopoverKey] = useState<string | null>(null);
  const [expandedAgendaKeys, setExpandedAgendaKeys] = useState<Set<string>>(() => new Set());
  const calendarRootRef = useRef<HTMLDivElement | null>(null);

  const todayStart = useMemo(() => startOfLocalDay(new Date()), []);

  const activeChannel = useMemo(
    () => (scopedChannelId ? channels.find((c) => c.id === scopedChannelId) : undefined),
    [channels, scopedChannelId]
  );

  const uploadDayIndexes = useMemo(
    () => normalizeUploadDays(activeChannel?.uploadDays),
    [activeChannel?.uploadDays]
  );

  // Strictly scoped to this channel when scopedChannelId is provided (no all-channels toggle)
  const channelVideos = useMemo(() => {
    if (!scopedChannelId) return videos;
    return videos.filter((v) => v.channelId === scopedChannelId);
  }, [videos, scopedChannelId]);

  const unscheduledVideos = useMemo(
    () =>
      channelVideos
        .filter((v) => !isPublished(v) && !v.publishAt)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [channelVideos]
  );

  const videosByDayKey = useMemo(() => {
    const map = new Map<string, Video[]>();
    for (const v of channelVideos) {
      const iso = getCalendarDateIso(v);
      if (!iso) continue;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) continue;
      const key = getDayKey(d);
      const list = map.get(key);
      if (list) list.push(v);
      else map.set(key, [v]);
    }
    return map;
  }, [channelVideos]);

  const daysGrid = useMemo(() => {
    if (viewMode === 'week') {
      const start = new Date(cursor);
      start.setDate(start.getDate() - start.getDay());
      start.setHours(0, 0, 0, 0);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor, viewMode]);

  const agendaDays = useMemo(() => {
    const inPeriod =
      viewMode === 'week'
        ? daysGrid
        : daysGrid.filter((d) => d.getMonth() === cursor.getMonth());
    if (viewMode === 'week') return inPeriod;
    return inPeriod.filter((d) => {
      const key = getDayKey(d);
      return (
        isSameDay(d, todayStart) ||
        (videosByDayKey.get(key)?.length ?? 0) > 0
      );
    });
  }, [daysGrid, viewMode, cursor, todayStart, videosByDayKey]);

  // Close published-videos popover on outside click or Escape
  useEffect(() => {
    if (!openPopoverKey) return;
    function handleMouseDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-published-popover]')) {
        setOpenPopoverKey(null);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenPopoverKey(null);
    }
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPopoverKey]);

  function shift(dir: -1 | 1) {
    setOpenPopoverKey(null);
    const next = new Date(cursor);
    if (viewMode === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setMonth(next.getMonth() + dir);
    setCursor(next);
  }

  async function scheduleVideoOnDate(video: Video, date: Date) {
    if (isPublished(video)) return;
    const scheduled = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 14, 0, 0, 0);
    const iso = scheduled.toISOString();
    try {
      await updateVideo(video.id, { publishAt: iso });
      notify(`Scheduled "${video.title}" for ${scheduled.toLocaleDateString()}.`, 'success');
    } catch {
      notify('Could not save the new date. Refreshing…', 'error');
      await refreshAll();
    }
  }

  function handleDropOnDay(e: DragEvent<HTMLDivElement>, date: Date) {
    e.preventDefault();
    e.stopPropagation();
    setDropDayKey(null);
    const droppedId = e.dataTransfer.getData('text/plain') || draggingVideoId;
    setDraggingVideoId(null);
    if (!droppedId) return;
    const vid = channelVideos.find((v) => v.id === droppedId);
    if (!vid || isPublished(vid)) return;
    if (vid.publishAt && isSameDay(new Date(vid.publishAt), date)) return;
    void scheduleVideoOnDate(vid, date);
  }

  async function handleCreateOnDay() {
    if (!selectedDay || !newTitle.trim() || creating) return;
    const targetCh = scopedChannelId || channels[0]?.id;
    if (!targetCh) return;
    const scheduled = new Date(
      selectedDay.getFullYear(),
      selectedDay.getMonth(),
      selectedDay.getDate(),
      14,
      0,
      0,
      0
    );
    setCreating(true);
    try {
      await createVideo({
        channelId: targetCh,
        title: newTitle.trim(),
        stage: 'Idea',
        priority: 'med',
        publishAt: scheduled.toISOString(),
      });
      setNewTitle('');
      setSelectedDay(null);
    } finally {
      setCreating(false);
    }
  }

  function toggleAgendaPublished(dayKey: string) {
    setExpandedAgendaKeys((prev) => {
      const next = new Set(prev);
      if (next.has(dayKey)) next.delete(dayKey);
      else next.add(dayKey);
      return next;
    });
  }

  const label =
    viewMode === 'week'
      ? `${daysGrid[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${daysGrid[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  function getIdeaHref(video: Video): string {
    return `/channel/${video.channelId}/ideas/${video.id}`;
  }

  if (loading && channelVideos.length === 0) {
    return <LoadingRows count={6} />;
  }

  return (
    <div ref={calendarRootRef} className="space-y-4">
      {error && <ErrorBanner message={error} onRetry={() => void refreshAll()} />}
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shift(-1)}
            aria-label="Previous period"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-display text-sm font-semibold min-w-[148px] text-center text-slate-900 dark:text-slate-100">
            {label}
          </span>
          <button
            type="button"
            onClick={() => shift(1)}
            aria-label="Next period"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setOpenPopoverKey(null);
              setCursor(new Date());
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            Today
          </button>
        </div>

        <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
          <button
            type="button"
            onClick={() => {
              setOpenPopoverKey(null);
              setViewMode('month');
            }}
            aria-pressed={viewMode === 'month'}
            className={cn(
              'px-3 py-1 text-xs font-medium rounded-md transition-colors',
              viewMode === 'month'
                ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            )}
          >
            Month
          </button>
          <button
            type="button"
            onClick={() => {
              setOpenPopoverKey(null);
              setViewMode('week');
            }}
            aria-pressed={viewMode === 'week'}
            className={cn(
              'px-3 py-1 text-xs font-medium rounded-md transition-colors',
              viewMode === 'week'
                ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            )}
          >
            Week
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" aria-hidden="true" />
          Published
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" aria-hidden="true" />
          Scheduled / planned
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-500" aria-hidden="true" />
          Overdue
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-400" aria-hidden="true" />
          Unscheduled idea
        </span>
        {uploadDayIndexes.size > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500/35 ring-1 ring-blue-500/50" aria-hidden="true" />
            Upload day
          </span>
        )}
      </div>

      {/* Main layout: Calendar + right-side Unscheduled panel */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <div className="flex-1 min-w-0 w-full">
          {/* Desktop / Tablet Grid (>= 768px) */}
          <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]">
            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 rounded-t-xl overflow-hidden">
              {DAY_HEADERS.map((d, i) => {
                const isUploadWeekday = uploadDayIndexes.has(i);
                return (
                  <div
                    key={d}
                    className={cn(
                      'px-2 py-2 text-center text-[11px] font-medium flex items-center justify-center gap-1',
                      isUploadWeekday
                        ? 'bg-blue-500/[0.06] dark:bg-blue-400/[0.08] text-blue-700 dark:text-blue-300'
                        : 'text-slate-500 dark:text-slate-400'
                    )}
                  >
                    <span>{d}</span>
                    {isUploadWeekday && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-blue-500/60"
                        title="Channel upload schedule day"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-7">
              {daysGrid.map((day, idx) => {
                const dayKey = getDayKey(day);
                const dayStart = startOfLocalDay(day);
                const isPast = dayStart < todayStart;
                const isToday = isSameDay(day, todayStart);
                const isCurrentMonth = day.getMonth() === cursor.getMonth();
                const isUploadDay = uploadDayIndexes.has(day.getDay());
                const isDropTarget = dropDayKey === dayKey;
                const colIdx = idx % 7;
                const rowIdx = Math.floor(idx / 7);
                const totalRows = viewMode === 'week' ? 1 : 6;
                const openUpward = viewMode === 'month' && rowIdx >= totalRows - 2;
                const alignRight = colIdx >= 4;

                const dayVideos = videosByDayKey.get(dayKey) || [];
                const publishedOnDay = dayVideos.filter(isPublished);
                const nonPublishedOnDay = dayVideos.filter((v) => !isPublished(v));
                const collapsePublished = isPast && publishedOnDay.length > 0;
                const popoverOpen = openPopoverKey === dayKey;

                return (
                  <div
                    key={dayKey}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dropDayKey !== dayKey) setDropDayKey(dayKey);
                    }}
                    onDragLeave={(e) => {
                      if (
                        !e.currentTarget.contains(e.relatedTarget as Node | null) &&
                        dropDayKey === dayKey
                      ) {
                        setDropDayKey(null);
                      }
                    }}
                    onDrop={(e) => handleDropOnDay(e, day)}
                    onClick={() => {
                      setOpenPopoverKey(null);
                      setSelectedDay(day);
                    }}
                    className={cn(
                      'relative border-b border-r border-slate-100 dark:border-slate-800/80 p-1.5 cursor-pointer transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/30',
                      colIdx === 6 && 'border-r-0',
                      rowIdx === totalRows - 1 && 'border-b-0',
                      viewMode === 'week' ? 'min-h-[260px]' : 'min-h-[104px]',
                      !isCurrentMonth && viewMode === 'month' && 'opacity-45',
                      isUploadDay && !isToday && 'bg-blue-500/[0.035] dark:bg-blue-400/[0.05]',
                      isToday && 'bg-blue-50/55 dark:bg-blue-950/25 ring-1 ring-inset ring-blue-500/45',
                      isDropTarget && 'bg-blue-100/70 dark:bg-blue-950/50 ring-2 ring-inset ring-blue-500'
                    )}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={cn(
                          'font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded leading-none',
                          isToday
                            ? 'bg-blue-600 text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        )}
                      >
                        {day.getDate()}
                      </span>
                      {isUploadDay && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-blue-500/45"
                          title="Scheduled upload day"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <div className="space-y-1">
                      {/* Collapsed past published chip */}
                      {collapsePublished && (
                        <div className="relative" data-published-popover>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenPopoverKey((prev) => (prev === dayKey ? null : dayKey));
                            }}
                            className={cn(
                              'w-full text-left rounded px-1.5 py-1 text-[11px] font-medium truncate transition-colors',
                              getToneClasses('published')
                            )}
                          >
                            {publishedOnDay.length} published
                          </button>

                          {popoverOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                'absolute z-30 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#13161C] shadow-xl p-2.5 space-y-2',
                                openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
                                alignRight ? 'right-0' : 'left-0'
                              )}
                            >
                              <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100 dark:border-slate-800">
                                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                  {publishedOnDay.length} published · {formatDateShort(day.toISOString())}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Close published videos popover"
                                  onClick={() => setOpenPopoverKey(null)}
                                  className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="max-h-48 overflow-y-auto space-y-1">
                                {publishedOnDay.map((v) => {
                                  const ytHref = getVideoYouTubeHref(v);
                                  return ytHref ? (
                                    <a
                                      key={v.id}
                                      href={ytHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                    >
                                      <span className="truncate">{v.title}</span>
                                      <ExternalLink className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    </a>
                                  ) : (
                                    <Link
                                      key={v.id}
                                      to={getIdeaHref(v)}
                                      className="block px-2 py-1.5 rounded-lg text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 truncate"
                                    >
                                      {v.title}
                                    </Link>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Today/future published videos (not draggable) */}
                      {!collapsePublished &&
                        publishedOnDay.map((v) => {
                          const ytHref = getVideoYouTubeHref(v);
                          return ytHref ? (
                            <a
                              key={v.id}
                              href={ytHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              draggable={false}
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                'flex items-center justify-between gap-1 rounded px-1.5 py-1 text-[11px] font-medium truncate transition-colors',
                                getToneClasses('published')
                              )}
                              title={`Published: ${v.title}`}
                            >
                              <span className="truncate">{v.title}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                            </a>
                          ) : (
                            <Link
                              key={v.id}
                              to={getIdeaHref(v)}
                              draggable={false}
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                'block rounded px-1.5 py-1 text-[11px] font-medium truncate transition-colors',
                                getToneClasses('published')
                              )}
                              title={`Published: ${v.title}`}
                            >
                              {v.title}
                            </Link>
                          );
                        })}

                      {/* Non-published videos (draggable to reschedule) */}
                      {nonPublishedOnDay.map((v) => {
                        const tone = getVideoTone(v, todayStart);
                        return (
                          <Link
                            key={v.id}
                            to={getIdeaHref(v)}
                            draggable
                            onClick={(e) => e.stopPropagation()}
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', v.id);
                              e.dataTransfer.effectAllowed = 'move';
                              setDraggingVideoId(v.id);
                            }}
                            onDragEnd={() => {
                              setDraggingVideoId(null);
                              setDropDayKey(null);
                            }}
                            className={cn(
                              'block rounded px-1.5 py-1 text-[11px] font-medium truncate transition-opacity cursor-grab active:cursor-grabbing',
                              getToneClasses(tone),
                              draggingVideoId === v.id && 'opacity-40'
                            )}
                            title={`${v.stage} — ${v.title}`}
                          >
                            {v.title}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mobile Agenda List (< 768px) */}
          <div className="md:hidden space-y-2.5">
            {agendaDays.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-[#13161C]/60 p-6 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No scheduled or published videos in this period.
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedDay(new Date(cursor))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Schedule an idea
                </button>
              </div>
            ) : (
              agendaDays.map((day) => {
                const dayKey = getDayKey(day);
                const dayStart = startOfLocalDay(day);
                const isPast = dayStart < todayStart;
                const isToday = isSameDay(day, todayStart);
                const isUploadDay = uploadDayIndexes.has(day.getDay());
                const dayVideos = videosByDayKey.get(dayKey) || [];
                const publishedOnDay = dayVideos.filter(isPublished);
                const nonPublishedOnDay = dayVideos.filter((v) => !isPublished(v));
                const collapsePublished = isPast && publishedOnDay.length > 0;
                const isExpanded = expandedAgendaKeys.has(dayKey);

                return (
                  <div
                    key={dayKey}
                    className={cn(
                      'rounded-xl border bg-white dark:bg-[#13161C] p-3 space-y-2',
                      isToday
                        ? 'border-blue-500/60 ring-1 ring-blue-500/20 bg-blue-50/30 dark:bg-blue-950/15'
                        : isUploadDay
                        ? 'border-blue-200 dark:border-blue-900/50 bg-blue-500/[0.025]'
                        : 'border-slate-200 dark:border-slate-800'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={cn(
                            'text-xs font-semibold',
                            isToday
                              ? 'text-blue-700 dark:text-blue-300'
                              : 'text-slate-900 dark:text-slate-100'
                          )}
                        >
                          {day.toLocaleDateString(undefined, {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                        {isToday && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-600 text-white">
                            Today
                          </span>
                        )}
                        {isUploadDay && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-500/12 text-blue-700 dark:text-blue-300">
                            Upload day
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        aria-label={`Schedule video for ${day.toLocaleDateString()}`}
                        className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    {dayVideos.length === 0 ? (
                      <p className="text-xs text-slate-400">Nothing scheduled</p>
                    ) : (
                      <div className="space-y-1.5">
                        {collapsePublished && (
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => toggleAgendaPublished(dayKey)}
                              className={cn(
                                'w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium',
                                getToneClasses('published')
                              )}
                            >
                              <span>{publishedOnDay.length} published</span>
                              <span className="text-[11px] opacity-80">
                                {isExpanded ? 'Hide' : 'View'}
                              </span>
                            </button>
                            {isExpanded && (
                              <div className="pl-2 space-y-1">
                                {publishedOnDay.map((v) => {
                                  const ytHref = getVideoYouTubeHref(v);
                                  return ytHref ? (
                                    <a
                                      key={v.id}
                                      href={ytHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200"
                                    >
                                      <span className="truncate">{v.title}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </a>
                                  ) : (
                                    <Link
                                      key={v.id}
                                      to={getIdeaHref(v)}
                                      className="block rounded-lg px-2.5 py-1.5 text-xs bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 truncate"
                                    >
                                      {v.title}
                                    </Link>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {!collapsePublished &&
                          publishedOnDay.map((v) => {
                            const ytHref = getVideoYouTubeHref(v);
                            return ytHref ? (
                              <a
                                key={v.id}
                                href={ytHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={cn(
                                  'flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium',
                                  getToneClasses('published')
                                )}
                              >
                                <span className="truncate">{v.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <Link
                                key={v.id}
                                to={getIdeaHref(v)}
                                className={cn(
                                  'block rounded-lg px-2.5 py-1.5 text-xs font-medium truncate',
                                  getToneClasses('published')
                                )}
                              >
                                {v.title}
                              </Link>
                            );
                          })}

                        {nonPublishedOnDay.map((v) => {
                          const tone = getVideoTone(v, todayStart);
                          return (
                            <Link
                              key={v.id}
                              to={getIdeaHref(v)}
                              className={cn(
                                'flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium',
                                getToneClasses(tone)
                              )}
                            >
                              <span className="truncate">{v.title}</span>
                              <span className="text-[10px] opacity-80 shrink-0">{v.stage}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right-side Unscheduled panel */}
        <aside className="w-full lg:w-72 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Unscheduled
            </h3>
            <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {unscheduledVideos.length}
            </span>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Drag an idea onto a calendar day to set its planned date without changing its stage.
          </p>

          {unscheduledVideos.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              All ideas have a planned date.
            </p>
          ) : (
            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-0.5">
              {unscheduledVideos.map((v) => (
                <Link
                  key={v.id}
                  to={getIdeaHref(v)}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', v.id);
                    e.dataTransfer.effectAllowed = 'move';
                    setDraggingVideoId(v.id);
                  }}
                  onDragEnd={() => {
                    setDraggingVideoId(null);
                    setDropDayKey(null);
                  }}
                  className={cn(
                    'flex items-start gap-2 rounded-lg p-2.5 text-xs transition-opacity cursor-grab active:cursor-grabbing',
                    getToneClasses('unscheduled'),
                    draggingVideoId === v.id && 'opacity-40'
                  )}
                >
                  <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-medium text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">
                      {v.title}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {v.stage}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Day quick-schedule modal */}
      <Modal
        open={Boolean(selectedDay)}
        title={
          selectedDay
            ? `Schedule for ${selectedDay.toLocaleDateString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}`
            : ''
        }
        onClose={() => setSelectedDay(null)}
        maxWidth="max-w-md"
      >
        <div className="space-y-5">
          {unscheduledVideos.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Schedule an existing unscheduled idea
              </p>
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {unscheduledVideos.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      if (selectedDay) {
                        void scheduleVideoOnDate(v, selectedDay);
                        setSelectedDay(null);
                      }
                    }}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {v.title}
                    </span>
                    <span className="text-slate-400 shrink-0">{v.stage}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Or create a new idea for this date
            </p>
            <input
              type="text"
              aria-label="New idea title"
              value={newTitle}
              maxLength={200}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newTitle.trim()) {
                  e.preventDefault();
                  void handleCreateOnDay();
                }
              }}
              placeholder="Video working title"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              disabled={!newTitle.trim() || creating}
              onClick={() => void handleCreateOnDay()}
              className="w-full py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {creating ? 'Creating…' : 'Create & schedule'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
