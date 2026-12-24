'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronLeft, ChevronRight, List } from 'lucide-react';
import type { HomeChannel, HomePlannedVideo } from '@/data/homeProvider';

interface GlobalCalendarProps {
  channels: HomeChannel[];
  plannedVideos: HomePlannedVideo[];
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatReadableDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function GlobalCalendar({ channels, plannedVideos }: GlobalCalendarProps) {
  const [currentMonth, setCurrentMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [viewMode, setViewMode] = useState<'month' | 'list'>('month');

  const channelMap = useMemo(
    () => new Map(channels.map((ch) => [ch.id, ch])),
    [channels]
  );

  const monthLabel = currentMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const todayKey = toDateKey(new Date());

  const monthPrefix = `${currentMonth.getFullYear()}-${String(
    currentMonth.getMonth() + 1
  ).padStart(2, '0')}`;

  const monthEvents = useMemo(() => {
    return plannedVideos
      .filter((v) => v.publishAt.startsWith(monthPrefix))
      .sort((a, b) => a.publishAt.localeCompare(b.publishAt));
  }, [plannedVideos, monthPrefix]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, HomePlannedVideo[]>();
    for (const item of monthEvents) {
      const list = map.get(item.publishAt) ?? [];
      list.push(item);
      map.set(item.publishAt, list);
    }
    return map;
  }, [monthEvents]);

  // Build Monday-first calendar grid cells
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    const cells: Array<{ dateKey: string; dayNum: number; inMonth: boolean }> = [];
    for (let i = 0; i < totalCells; i++) {
      const cellDate = new Date(year, month, 1 - startOffset + i);
      cells.push({
        dateKey: toDateKey(cellDate),
        dayNum: cellDate.getDate(),
        inMonth: cellDate.getMonth() === month,
      });
    }
    return cells;
  }, [currentMonth]);

  const goPrevMonth = () => {
    setCurrentMonth(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
    );
  };

  const goNextMonth = () => {
    setCurrentMonth(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
    );
  };

  const goToday = () => {
    const now = new Date();
    setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
  };

  return (
    <section aria-labelledby="global-calendar-heading" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="global-calendar-heading"
            className="text-lg font-semibold tracking-tight text-fg"
          >
            Global Calendar
          </h2>
          <p className="text-xs text-fg-secondary">
            Internal planned publishing dates across all channels (not YouTube-scheduled).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-line bg-surface p-1">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-secondary transition-colors hover:bg-surface-elevated hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="min-w-[130px] px-2.5 py-1 text-center font-mono text-xs font-medium text-fg transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {monthLabel}
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-secondary transition-colors hover:bg-surface-elevated hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="hidden md:inline-flex items-center rounded-xl border border-line bg-surface p-1">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                viewMode === 'month'
                  ? 'bg-accent text-accent-foreground'
                  : 'text-fg-secondary hover:text-fg'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                viewMode === 'list'
                  ? 'bg-accent text-accent-foreground'
                  : 'text-fg-secondary hover:text-fg'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              Agenda
            </button>
          </div>
        </div>
      </div>

      {monthEvents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-surface px-6 py-12 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-fg">
            No planned videos in {monthLabel}
          </h3>
          <p className="mt-1 max-w-sm text-xs text-fg-secondary">
            Assign an internal planned publish date to any idea to see it scheduled on the Global Calendar.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop / Tablet Month Grid (hidden on <md or when Agenda selected) */}
          {viewMode === 'month' && (
            <div className="hidden md:block overflow-hidden rounded-2xl border border-line bg-surface">
              <div className="grid grid-cols-7 border-b border-line-subtle bg-surface-elevated/60">
                {WEEKDAYS.map((day) => (
                  <div
                    key={day}
                    className="px-3 py-2.5 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-muted"
                  >
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7">
                {calendarDays.map((cell, index) => {
                  const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
                  const isToday = cell.dateKey === todayKey;
                  const isLastRow = index >= calendarDays.length - 7;
                  const isLastCol = (index + 1) % 7 === 0;

                  return (
                    <div
                      key={cell.dateKey}
                      className={`min-h-[112px] p-2 ${
                        !isLastRow ? 'border-b border-line-subtle' : ''
                      } ${!isLastCol ? 'border-r border-line-subtle' : ''} ${
                        cell.inMonth ? 'bg-surface' : 'bg-canvas/50 opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 font-mono text-xs ${
                            isToday
                              ? 'bg-accent font-semibold text-accent-foreground'
                              : 'text-fg-secondary'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                      </div>

                      <div className="mt-1.5 space-y-1">
                        {dayEvents.map((ev) => {
                          const channel = channelMap.get(ev.channelId);
                          const color = channel?.color ?? '#0D9DA4';

                          return (
                            <Link
                              key={ev.id}
                              href={`/channel/${ev.channelId}/ideas/${ev.id}`}
                              title={`${ev.title} · ${channel?.name ?? 'Channel'} · Planned ${ev.publishAt}`}
                              className="group block rounded-lg border border-line-subtle bg-surface-elevated/80 px-2 py-1.5 transition-colors hover:border-accent/60 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: color }}
                                  aria-hidden="true"
                                />
                                <span className="truncate font-mono text-[10px] text-fg-secondary">
                                  {channel?.name ?? 'Channel'}
                                </span>
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug text-fg group-hover:text-accent">
                                {ev.title}
                              </p>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Agenda List (always shown on <md mobile, or on desktop when Agenda selected) */}
          <div className={viewMode === 'list' ? 'space-y-2.5' : 'space-y-2.5 md:hidden'}>
            {monthEvents.map((ev) => {
              const channel = channelMap.get(ev.channelId);
              const color = channel?.color ?? '#0D9DA4';

              return (
                <Link
                  key={ev.id}
                  href={`/channel/${ev.channelId}/ideas/${ev.id}`}
                  className="flex min-h-[56px] items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5 transition-colors hover:border-accent/60 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className="mt-1 h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-fg">{ev.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-fg-secondary">
                        <span className="font-medium text-fg-secondary">
                          {channel?.name ?? 'Channel'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">{channel?.handle}</span>
                        <span aria-hidden="true">·</span>
                        <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] text-accent">
                          Planned
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-mono text-xs font-medium text-fg">
                      {formatReadableDate(ev.publishAt)}
                    </p>
                    <p className="font-mono text-[11px] text-fg-muted">{ev.publishAt}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
