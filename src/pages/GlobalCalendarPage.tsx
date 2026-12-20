import { useState } from 'react';
import { ChannelCalendarView } from '@/src/components/channel/ChannelCalendarView';
import { ChannelAvatar, EmptyState } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { cn } from '@/src/lib/utils';

export function GlobalCalendarPage() {
  const { channels, loading } = useStudio();
  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');

  if (!loading && channels.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl font-bold tracking-tight">Calendar</h1>
        <EmptyState
          title="No channels yet"
          description="Add a channel first to schedule videos across your master calendar."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Master Calendar</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Schedule and reschedule videos across all of your YouTube channels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter calendar by channel">
          <button
            type="button"
            onClick={() => setSelectedChannelId('all')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap',
              selectedChannelId === 'all'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                : 'bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
            )}
          >
            All channels
          </button>
          {channels.map((ch) => {
            const active = selectedChannelId === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setSelectedChannelId(ch.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap',
                  active
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                    : 'bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                )}
              >
                <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                <span className="max-w-[140px] truncate">{ch.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <ChannelCalendarView
        scopedChannelId={selectedChannelId === 'all' ? undefined : selectedChannelId}
      />
    </div>
  );
}
