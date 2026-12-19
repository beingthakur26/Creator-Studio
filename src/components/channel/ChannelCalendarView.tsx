import { useMemo, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { cn, isSameDay } from '@/src/lib/utils';
import type { Video } from '@/src/types/models';

const DAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function ChannelCalendarView({
  scopedChannelId,
  allowAllToggle = true,
}: {
  scopedChannelId?: string;
  allowAllToggle?: boolean;
}) {
  const { channels, videos, updateVideo, createVideo, refreshAll, notify } = useStudio();
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [showAllChannels, setShowAllChannels] = useState(!scopedChannelId);
  const [cursor, setCursor] = useState(() => new Date());
  const [draggingVideoId, setDraggingVideoId] = useState<string | null>(null);
  const [dropDayKey, setDropDayKey] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newChannelId, setNewChannelId] = useState(scopedChannelId || channels[0]?.id || '');

  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);

  const visibleVideos = useMemo(() => {
    if (showAllChannels || !scopedChannelId) return videos;
    return videos.filter((v) => v.channelId === scopedChannelId);
  }, [videos, showAllChannels, scopedChannelId]);

  const unscheduledVideos = useMemo(
    () => visibleVideos.filter((v) => !v.publishAt),
    [visibleVideos]
  );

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

  function shift(dir: -1 | 1) {
    const next = new Date(cursor);
    if (viewMode === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setMonth(next.getMonth() + dir);
    setCursor(next);
  }

  async function scheduleVideoOnDate(video: Video, date: Date) {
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
    const vid = videos.find((v) => v.id === droppedId);
    if (!vid) return;
    if (vid.publishAt && isSameDay(new Date(vid.publishAt), date)) return;
    void scheduleVideoOnDate(vid, date);
  }

  async function handleCreateOnDay() {
    if (!selectedDay || !newTitle.trim()) return;
    const targetCh = newChannelId || scopedChannelId || channels[0]?.id;
    if (!targetCh) return;
    const scheduled = new Date(selectedDay);
    scheduled.setHours(14, 0, 0, 0);
    await createVideo({
      channelId: targetCh,
      title: newTitle.trim(),
      stage: 'Idea',
      priority: 'med',
      publishAt: scheduled.toISOString(),
    });
    setNewTitle('');
    setSelectedDay(null);
  }

  const label =
    viewMode === 'week'
      ? `${daysGrid[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${daysGrid[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-4">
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
          <span className="font-display text-sm font-semibold min-w-[140px] text-center">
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
            onClick={() => setCursor(new Date())}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Today
          </button>
        </div>

        <div className="flex items-center gap-3">
          {allowAllToggle && scopedChannelId && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showAllChannels}
                onChange={(e) => setShowAllChannels(e.target.checked)}
                className="rounded border-slate-300"
              />
              Show all channels
            </label>
          )}
          <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={cn(
                'px-3 py-1 text-xs font-medium rounded-md transition-colors',
                viewMode === 'month' ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              )}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={cn(
                'px-3 py-1 text-xs font-medium rounded-md transition-colors',
                viewMode === 'week' ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              )}
            >
              Week
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden">
        <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800">
          {DAY_HEADERS.map((d) => (
            <div key={d} className="px-2 py-2 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {daysGrid.map((day) => {
            const dayKey = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
            const isCurrentMonth = day.getMonth() === cursor.getMonth();
            const isToday = isSameDay(day, new Date());
            const isDropTarget = dropDayKey === dayKey;
            const dayVideos = visibleVideos.filter(
              (v) => v.publishAt && isSameDay(new Date(v.publishAt), day)
            );
            return (
              <div
                key={dayKey}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropDayKey !== dayKey) setDropDayKey(dayKey);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null) && dropDayKey === dayKey) {
                    setDropDayKey(null);
                  }
                }}
                onDrop={(e) => handleDropOnDay(e, day)}
                onClick={() => {
                  setSelectedDay(day);
                  setNewChannelId(scopedChannelId || channels[0]?.id || '');
                }}
                className={cn(
                  'border-b border-r border-slate-100 dark:border-slate-800/80 p-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors',
                  viewMode === 'week' ? 'min-h-[220px]' : 'min-h-[96px]',
                  !isCurrentMonth && viewMode === 'month' && 'opacity-45',
                  isDropTarget && 'bg-blue-50/60 dark:bg-blue-950/30 ring-1 ring-inset ring-blue-500'
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={cn(
                      'font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded',
                      isToday
                        ? 'bg-blue-600 text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400'
                    )}
                  >
                    {day.getDate()}
                  </span>
                </div>
                <div className="space-y-1">
                  {dayVideos.map((v) => {
                    const ch = channelMap.get(v.channelId);
                    return (
                      <Link
                        key={v.id}
                        to={`/video/${v.id}`}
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
                        className="block rounded px-1.5 py-1 text-[11px] font-medium text-white truncate hover:opacity-90 transition-opacity"
                        style={{ backgroundColor: ch?.color || '#2563EB' }}
                        title={`${ch?.name || ''} — ${v.title}`}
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

      {/* Day quick-schedule modal */}
      <Modal
        open={Boolean(selectedDay)}
        title={selectedDay ? `Schedule for ${selectedDay.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}
        onClose={() => setSelectedDay(null)}
        maxWidth="max-w-md"
      >
        <div className="space-y-5">
          {unscheduledVideos.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Schedule an existing unscheduled video
              </p>
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {unscheduledVideos.slice(0, 12).map((v) => (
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
                    <span className="truncate font-medium">{v.title}</span>
                    <span className="text-slate-400 shrink-0">{v.stage}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Or create a new video idea on this day
            </p>
            {!scopedChannelId && channels.length > 0 && (
              <select
                value={newChannelId}
                onChange={(e) => setNewChannelId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
              >
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>{ch.name}</option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Video working title"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={!newTitle.trim()}
              onClick={() => void handleCreateOnDay()}
              className="w-full py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Create & schedule
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
