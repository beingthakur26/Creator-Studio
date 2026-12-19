import { ChannelCalendarView } from '@/src/components/channel/ChannelCalendarView';

export function CalendarPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Calendar</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          All channels color-coded. Drag videos between dates or click any day to schedule.
        </p>
      </div>
      <ChannelCalendarView allowAllToggle={false} />
    </div>
  );
}
