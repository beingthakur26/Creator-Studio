import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GripVertical,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  ChannelAvatar,
  ErrorBanner,
  IconButton,
  Input,
  LoadingRows,
  Modal,
  Select,
  Tabs,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { cn, formatDateShort, isSameDay } from '@/src/lib/utils';
import type { Video } from '@/src/types/models';
import { getVideoYouTubeHref } from './videoFormat';

const DAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MAX_VISIBLE_PER_CELL = 3;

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
    return 'bg-success-soft text-success-text border border-[var(--cs-success-border)] hover:opacity-90';
  }
  if (tone === 'overdue') {
    return 'bg-danger-soft text-danger-text border border-[var(--cs-error-border)] hover:opacity-90';
  }
  if (tone === 'scheduled') {
    return 'bg-warning-soft text-warning-text border border-[var(--cs-warning-border)] hover:opacity-90';
  }
  return 'bg-surface-secondary text-fg border border-line hover:bg-surface-hover hover:border-line-strong';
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
  const { channels, videos, loading, error, updateVideo, createVideo, refreshAll, notify } =
    useStudio();
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [draggingVideoId, setDraggingVideoId] = useState<string | null>(null);
  const [dropDayKey, setDropDayKey] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newChannelId, setNewChannelId] = useState('');
  const [creating, setCreating] = useState(false);
  const [openPopoverKey, setOpenPopoverKey] = useState<string | null>(null);
  const [expandedAgendaKeys, setExpandedAgendaKeys] = useState<Set<string>>(() => new Set());
  const [unscheduledQuery, setUnscheduledQuery] = useState('');
  const calendarRootRef = useRef<HTMLDivElement | null>(null);

  const todayStart = useMemo(() => startOfLocalDay(new Date()), []);
  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  const activeChannel = useMemo(
    () => (scopedChannelId ? channels.find((c) => c.id === scopedChannelId) : undefined),
    [channels, scopedChannelId]
  );

  useEffect(() => {
    setNewChannelId(scopedChannelId || channels[0]?.id || '');
  }, [scopedChannelId, channels, selectedDay]);

  const uploadDayIndexes = useMemo(
    () => normalizeUploadDays(activeChannel?.uploadDays),
    [activeChannel?.uploadDays]
  );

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

  const filteredUnscheduledVideos = useMemo(() => {
    const q = unscheduledQuery.trim().toLowerCase();
    if (!q) return unscheduledVideos;
    return unscheduledVideos.filter((v) => {
      const chName = channelMap.get(v.channelId)?.name.toLowerCase() || '';
      return (
        v.title.toLowerCase().includes(q) ||
        v.stage.toLowerCase().includes(q) ||
        chName.includes(q)
      );
    });
  }, [unscheduledVideos, unscheduledQuery, channelMap]);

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
      return isSameDay(d, todayStart) || (videosByDayKey.get(key)?.length ?? 0) > 0;
    });
  }, [daysGrid, viewMode, cursor, todayStart, videosByDayKey]);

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
    const targetCh = scopedChannelId || newChannelId || channels[0]?.id;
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

  const selectedDayVideos = useMemo(() => {
    if (!selectedDay) return [];
    return videosByDayKey.get(getDayKey(selectedDay)) || [];
  }, [selectedDay, videosByDayKey]);

  if (loading && channelVideos.length === 0) {
    return <LoadingRows count={6} />;
  }

  return (
    <div ref={calendarRootRef} className="space-y-4">
      {error && <ErrorBanner message={error} onRetry={() => void refreshAll()} />}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconButton
            label="Previous period"
            variant="outline"
            size="sm"
            onClick={() => shift(-1)}
            icon={<ChevronLeft className="w-4 h-4" aria-hidden="true" />}
          />
          <span className="font-display text-sm font-semibold min-w-[152px] text-center text-fg">
            {label}
          </span>
          <IconButton
            label="Next period"
            variant="outline"
            size="sm"
            onClick={() => shift(1)}
            icon={<ChevronRight className="w-4 h-4" aria-hidden="true" />}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setOpenPopoverKey(null);
              setCursor(new Date());
            }}
          >
            Today
          </Button>
        </div>

        <Tabs<'month' | 'week'>
          variant="segmented"
          ariaLabel="Calendar view mode"
          value={viewMode}
          onChange={(next) => {
            setOpenPopoverKey(null);
            setViewMode(next);
          }}
          items={[
            { value: 'month', label: 'Month' },
            { value: 'week', label: 'Week' },
          ]}
        />
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-fg-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-success" aria-hidden="true" />
          Published
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-warning" aria-hidden="true" />
          Scheduled / planned
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-danger" aria-hidden="true" />
          Overdue
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-fg-muted" aria-hidden="true" />
          Unscheduled idea
        </span>
        {uploadDayIndexes.size > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full bg-info-soft ring-1 ring-[var(--cs-info-border)]"
              aria-hidden="true"
            />
            Upload day
          </span>
        )}
      </div>

      {/* Main layout: Calendar + Unscheduled sidebar */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <div className="flex-1 min-w-0 w-full">
          {/* Desktop / Tablet Grid */}
          <Card padding="none" className="hidden md:block overflow-visible">
            <div className="grid grid-cols-7 border-b border-line rounded-t-[var(--cs-radius-card)] overflow-hidden">
              {DAY_HEADERS.map((d, i) => {
                const isUploadWeekday = uploadDayIndexes.has(i);
                return (
                  <div
                    key={d}
                    className={cn(
                      'px-2 py-2.5 text-center font-mono text-[11px] font-medium flex items-center justify-center gap-1',
                      isUploadWeekday ? 'bg-info-soft text-info-text' : 'text-fg-secondary'
                    )}
                  >
                    <span>{d}</span>
                    {isUploadWeekday && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-info"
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

                // Cap visible items per desktop month cell at 3 (+N more)
                const reservedForPublishedChip = collapsePublished ? 1 : 0;
                const maxExpanded =
                  viewMode === 'week'
                    ? 50
                    : Math.max(0, MAX_VISIBLE_PER_CELL - reservedForPublishedChip);

                const allExpandableItems: Array<{ kind: 'published' | 'active'; video: Video }> = [
                  ...(!collapsePublished
                    ? publishedOnDay.map((video) => ({ kind: 'published' as const, video }))
                    : []),
                  ...nonPublishedOnDay.map((video) => ({ kind: 'active' as const, video })),
                ];

                const visibleItems = allExpandableItems.slice(0, maxExpanded);
                const hiddenCount = Math.max(0, allExpandableItems.length - visibleItems.length);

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
                      'relative border-b border-r border-line-subtle p-1.5 cursor-pointer transition-colors hover:bg-surface-hover/60',
                      colIdx === 6 && 'border-r-0',
                      rowIdx === totalRows - 1 && 'border-b-0',
                      viewMode === 'week' ? 'min-h-[260px]' : 'min-h-[112px]',
                      !isCurrentMonth && viewMode === 'month' && 'opacity-45 bg-surface-secondary/35',
                      isUploadDay && !isToday && 'bg-info-soft/45',
                      isToday && 'bg-accent-soft ring-1 ring-inset ring-[var(--cs-accent-border)]',
                      isDropTarget && 'bg-accent-soft ring-2 ring-inset ring-accent'
                    )}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={cn(
                          'font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-[var(--cs-radius-xs)] leading-none',
                          isToday ? 'bg-accent text-accent-fg font-semibold' : 'text-fg-secondary'
                        )}
                      >
                        {day.getDate()}
                      </span>
                      {isUploadDay && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-info"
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
                              'w-full text-left rounded-[var(--cs-radius-xs)] px-1.5 py-1 text-[11px] font-medium truncate transition-opacity',
                              getToneClasses('published')
                            )}
                          >
                            {publishedOnDay.length} published
                          </button>

                          {popoverOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                'absolute z-[var(--cs-z-dropdown)] w-64 rounded-[var(--cs-radius-card)] border border-line bg-surface shadow-[var(--cs-shadow-lg)] p-2.5 space-y-2',
                                openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
                                alignRight ? 'right-0' : 'left-0'
                              )}
                            >
                              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-line-subtle">
                                <span className="font-mono text-[11px] font-medium text-fg">
                                  {publishedOnDay.length} published · {formatDateShort(day.toISOString())}
                                </span>
                                <IconButton
                                  label="Close published videos popover"
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 w-6"
                                  onClick={() => setOpenPopoverKey(null)}
                                  icon={<X className="w-3.5 h-3.5" aria-hidden="true" />}
                                />
                              </div>
                              <div className="max-h-48 overflow-y-auto space-y-1">
                                {publishedOnDay.map((v) => {
                                  const ytHref = getVideoYouTubeHref(v);
                                  const ch = channelMap.get(v.channelId);
                                  return ytHref ? (
                                    <a
                                      key={v.id}
                                      href={ytHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[var(--cs-radius-sm)] text-xs text-fg hover:bg-success-soft transition-colors"
                                    >
                                      <span className="truncate">
                                        {!scopedChannelId && ch ? `${ch.name}: ` : ''}
                                        {v.title}
                                      </span>
                                      <ExternalLink
                                        className="w-3 h-3 text-success-text shrink-0"
                                        aria-hidden="true"
                                      />
                                    </a>
                                  ) : (
                                    <Link
                                      key={v.id}
                                      to={getIdeaHref(v)}
                                      className="block px-2 py-1.5 rounded-[var(--cs-radius-sm)] text-xs text-fg hover:bg-surface-hover truncate"
                                    >
                                      {!scopedChannelId && ch ? `${ch.name}: ` : ''}
                                      {v.title}
                                    </Link>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Visible scheduled / today-published items */}
                      {visibleItems.map(({ kind, video: v }) => {
                        const ch = channelMap.get(v.channelId);
                        const dot = !scopedChannelId && ch ? (
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: ch.color || 'var(--cs-accent)' }}
                            aria-hidden="true"
                          />
                        ) : null;

                        if (kind === 'published') {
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
                                'flex items-center justify-between gap-1 rounded-[var(--cs-radius-xs)] px-1.5 py-1 text-[11px] font-medium truncate transition-opacity',
                                getToneClasses('published')
                              )}
                              title={`Published${ch ? ` (${ch.name})` : ''}: ${v.title}`}
                            >
                              <span className="inline-flex items-center gap-1 min-w-0 truncate">
                                {dot}
                                <span className="truncate">{v.title}</span>
                              </span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" aria-hidden="true" />
                            </a>
                          ) : (
                            <Link
                              key={v.id}
                              to={getIdeaHref(v)}
                              draggable={false}
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                'flex items-center gap-1 rounded-[var(--cs-radius-xs)] px-1.5 py-1 text-[11px] font-medium truncate transition-opacity',
                                getToneClasses('published')
                              )}
                              title={`Published${ch ? ` (${ch.name})` : ''}: ${v.title}`}
                            >
                              {dot}
                              <span className="truncate">{v.title}</span>
                            </Link>
                          );
                        }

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
                              'flex items-center gap-1 rounded-[var(--cs-radius-xs)] px-1.5 py-1 text-[11px] font-medium truncate transition-opacity cursor-grab active:cursor-grabbing',
                              getToneClasses(tone),
                              draggingVideoId === v.id && 'opacity-40'
                            )}
                            title={`${ch && !scopedChannelId ? `${ch.name} · ` : ''}${v.stage} — ${v.title}`}
                          >
                            {dot}
                            <span className="truncate">{v.title}</span>
                          </Link>
                        );
                      })}

                      {hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenPopoverKey(null);
                            setSelectedDay(day);
                          }}
                          className="w-full text-left px-1.5 py-0.5 font-mono text-[10px] font-medium text-fg-secondary hover:text-fg transition-colors"
                        >
                          +{hiddenCount} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Mobile Agenda List */}
          <div className="md:hidden space-y-2.5">
            {agendaDays.length === 0 ? (
              <div className="rounded-[var(--cs-radius-card)] border border-dashed border-line-strong bg-surface p-6 text-center space-y-3">
                <p className="text-sm text-fg-secondary">
                  No scheduled or published videos in this period.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() => setSelectedDay(new Date(cursor))}
                >
                  Schedule an idea
                </Button>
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
                  <Card
                    key={dayKey}
                    padding="sm"
                    className={cn(
                      'space-y-2',
                      isToday && 'border-[var(--cs-accent-border)] bg-accent-soft',
                      !isToday && isUploadDay && 'border-[var(--cs-info-border)] bg-info-soft/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-fg">
                          {day.toLocaleDateString(undefined, {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                        {isToday && (
                          <Badge variant="accent" size="sm">
                            Today
                          </Badge>
                        )}
                        {isUploadDay && (
                          <Badge variant="info" size="sm">
                            Upload day
                          </Badge>
                        )}
                      </div>
                      <IconButton
                        label={`Schedule video for ${day.toLocaleDateString()}`}
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedDay(day)}
                        icon={<Plus className="w-4 h-4" aria-hidden="true" />}
                      />
                    </div>

                    {dayVideos.length === 0 ? (
                      <p className="text-xs text-fg-muted">Nothing scheduled</p>
                    ) : (
                      <div className="space-y-1.5">
                        {collapsePublished && (
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => toggleAgendaPublished(dayKey)}
                              className={cn(
                                'w-full flex items-center justify-between rounded-[var(--cs-radius-button)] px-2.5 py-1.5 text-xs font-medium',
                                getToneClasses('published')
                              )}
                            >
                              <span>{publishedOnDay.length} published</span>
                              <span className="font-mono text-[11px] opacity-80">
                                {isExpanded ? 'Hide' : 'View'}
                              </span>
                            </button>
                            {isExpanded && (
                              <div className="pl-2 space-y-1">
                                {publishedOnDay.map((v) => {
                                  const ytHref = getVideoYouTubeHref(v);
                                  const ch = channelMap.get(v.channelId);
                                  return ytHref ? (
                                    <a
                                      key={v.id}
                                      href={ytHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center justify-between gap-2 rounded-[var(--cs-radius-button)] px-2.5 py-1.5 text-xs bg-success-soft text-success-text"
                                    >
                                      <span className="truncate">
                                        {!scopedChannelId && ch ? `${ch.name}: ` : ''}
                                        {v.title}
                                      </span>
                                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    </a>
                                  ) : (
                                    <Link
                                      key={v.id}
                                      to={getIdeaHref(v)}
                                      className="block rounded-[var(--cs-radius-button)] px-2.5 py-1.5 text-xs bg-success-soft text-success-text truncate"
                                    >
                                      {!scopedChannelId && ch ? `${ch.name}: ` : ''}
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
                            const ch = channelMap.get(v.channelId);
                            return ytHref ? (
                              <a
                                key={v.id}
                                href={ytHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={cn(
                                  'flex items-center justify-between gap-2 rounded-[var(--cs-radius-button)] px-2.5 py-1.5 text-xs font-medium',
                                  getToneClasses('published')
                                )}
                              >
                                <span className="truncate">
                                  {!scopedChannelId && ch ? `${ch.name}: ` : ''}
                                  {v.title}
                                </span>
                                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              </a>
                            ) : (
                              <Link
                                key={v.id}
                                to={getIdeaHref(v)}
                                className={cn(
                                  'block rounded-[var(--cs-radius-button)] px-2.5 py-1.5 text-xs font-medium truncate',
                                  getToneClasses('published')
                                )}
                              >
                                {!scopedChannelId && ch ? `${ch.name}: ` : ''}
                                {v.title}
                              </Link>
                            );
                          })}

                        {nonPublishedOnDay.map((v) => {
                          const tone = getVideoTone(v, todayStart);
                          const ch = channelMap.get(v.channelId);
                          return (
                            <Link
                              key={v.id}
                              to={getIdeaHref(v)}
                              className={cn(
                                'flex items-center justify-between gap-2 rounded-[var(--cs-radius-button)] px-2.5 py-1.5 text-xs font-medium',
                                getToneClasses(tone)
                              )}
                            >
                              <span className="truncate">
                                {!scopedChannelId && ch ? `${ch.name}: ` : ''}
                                {v.title}
                              </span>
                              <span className="font-mono text-[10px] opacity-80 shrink-0">
                                {v.stage}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                );
              })
            )}
          </div>
        </div>

        {/* Right-side Unscheduled panel */}
        <Card padding="sm" className="w-full lg:w-72 shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="cs-card-title">Unscheduled</h3>
            <Badge variant="default" size="sm" mono>
              {unscheduledVideos.length}
            </Badge>
          </div>

          <p className="text-[11px] text-fg-secondary leading-relaxed">
            Drag an idea onto a calendar day to set its planned date without changing its stage.
          </p>

          {unscheduledVideos.length > 0 && (
            <Input
              size="sm"
              type="search"
              value={unscheduledQuery}
              onChange={(e) => setUnscheduledQuery(e.target.value)}
              placeholder="Filter unscheduled…"
              aria-label="Search unscheduled ideas"
              leftAddon={<Search className="w-3.5 h-3.5" />}
            />
          )}

          {filteredUnscheduledVideos.length === 0 ? (
            <p className="text-xs text-fg-muted py-4 text-center">
              {unscheduledVideos.length === 0
                ? 'All ideas have a planned date.'
                : 'No unscheduled ideas match your search.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-0.5">
              {filteredUnscheduledVideos.map((v) => {
                const ch = channelMap.get(v.channelId);
                return (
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
                      'flex items-start gap-2 rounded-[var(--cs-radius-button)] p-2.5 text-xs transition-opacity cursor-grab active:cursor-grabbing',
                      getToneClasses('unscheduled'),
                      draggingVideoId === v.id && 'opacity-40'
                    )}
                  >
                    <GripVertical className="w-3.5 h-3.5 text-fg-muted shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-medium text-fg leading-snug line-clamp-2">{v.title}</p>
                      <div className="flex items-center gap-1.5 text-[10px] text-fg-secondary">
                        {!scopedChannelId && ch && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <ChannelAvatar
                              src={ch.avatarUrl}
                              name={ch.name}
                              color={ch.color}
                              size="xs"
                            />
                            <span className="truncate max-w-[100px]">{ch.name}</span>
                          </span>
                        )}
                        <span className="font-mono shrink-0">{v.stage}</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Day quick-schedule & overflow modal */}
      <Modal
        open={Boolean(selectedDay)}
        title={
          selectedDay
            ? selectedDay.toLocaleDateString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : ''
        }
        onClose={() => setSelectedDay(null)}
        maxWidth="max-w-md"
      >
        <div className="space-y-5">
          {selectedDayVideos.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-fg-secondary">
                Scheduled & published on this day ({selectedDayVideos.length})
              </p>
              <div className="max-h-44 overflow-y-auto space-y-1.5">
                {selectedDayVideos.map((v) => {
                  const tone = getVideoTone(v, todayStart);
                  const ch = channelMap.get(v.channelId);
                  return (
                    <Link
                      key={v.id}
                      to={getIdeaHref(v)}
                      onClick={() => setSelectedDay(null)}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-[var(--cs-radius-button)] px-2.5 py-2 text-xs font-medium',
                        getToneClasses(tone)
                      )}
                    >
                      <span className="truncate">
                        {!scopedChannelId && ch ? `${ch.name}: ` : ''}
                        {v.title}
                      </span>
                      <span className="font-mono text-[10px] opacity-80 shrink-0">{v.stage}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {unscheduledVideos.length > 0 && (
            <div
              className={cn(
                'space-y-2',
                selectedDayVideos.length > 0 && 'pt-3 border-t border-line-subtle'
              )}
            >
              <p className="text-xs font-medium text-fg-secondary">
                Schedule an existing unscheduled idea
              </p>
              <div className="max-h-44 overflow-y-auto divide-y divide-line-subtle rounded-[var(--cs-radius-button)] border border-line">
                {unscheduledVideos.map((v) => {
                  const ch = channelMap.get(v.channelId);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        if (selectedDay) {
                          void scheduleVideoOnDate(v, selectedDay);
                          setSelectedDay(null);
                        }
                      }}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-surface-hover flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate font-medium text-fg">
                        {!scopedChannelId && ch ? `${ch.name}: ` : ''}
                        {v.title}
                      </span>
                      <span className="font-mono text-[10px] text-fg-muted shrink-0">{v.stage}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-3 pt-3 border-t border-line-subtle">
            <p className="text-xs font-medium text-fg-secondary">
              Or create a new idea for this date
            </p>
            {!scopedChannelId && channels.length > 0 && (
              <Select
                size="sm"
                aria-label="Channel for new idea"
                value={newChannelId}
                onChange={(e) => setNewChannelId(e.target.value)}
              >
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name}
                  </option>
                ))}
              </Select>
            )}
            <Input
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
            />
            <Button
              variant="primary"
              fullWidth
              loading={creating}
              disabled={!newTitle.trim()}
              onClick={() => void handleCreateOnDay()}
            >
              Create & schedule
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
