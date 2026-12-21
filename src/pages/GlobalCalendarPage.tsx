import { useState } from 'react';
import { ChannelCalendarView } from '@/src/components/channel/ChannelCalendarView';
import { ChannelAvatar, EmptyState, SectionHeader } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { cn } from '@/src/lib/utils';

export function GlobalCalendarPage() {
  const { channels, loading } = useStudio();
  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');

  if (!loading && channels.length === 0) {
    return (
      <div className="space-y-5">
        <SectionHeader
          size="page"
          title="Global Calendar"
          description="Schedule and reschedule videos across all of your YouTube channels."
        />
        <EmptyState
          title="No channels yet"
          description="Add a channel first to schedule videos across your master calendar."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        size="page"
        title="Global Calendar"
        description="Schedule and reschedule videos across all of your YouTube channels."
        actions={
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter calendar by channel"
          >
            <button
              type="button"
              onClick={() => setSelectedChannelId('all')}
              className={cn(
                'h-8 px-3 rounded-[var(--cs-radius-button)] text-xs font-medium border transition-colors whitespace-nowrap',
                selectedChannelId === 'all'
                  ? 'bg-fg text-canvas border-fg'
                  : 'bg-surface text-fg-secondary border-line hover:bg-surface-hover hover:text-fg hover:border-line-strong'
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
                    'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[var(--cs-radius-button)] text-xs font-medium border transition-colors whitespace-nowrap',
                    active
                      ? 'bg-fg text-canvas border-fg'
                      : 'bg-surface text-fg-secondary border-line hover:bg-surface-hover hover:text-fg hover:border-line-strong'
                  )}
                >
                  <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                  <span className="max-w-[140px] truncate">{ch.name}</span>
                </button>
              );
            })}
          </div>
        }
      />

      <ChannelCalendarView
        scopedChannelId={selectedChannelId === 'all' ? undefined : selectedChannelId}
      />
    </div>
  );
}
