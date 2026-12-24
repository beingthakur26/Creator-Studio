import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { HomeChannel } from '@/data/homeProvider';

interface ChannelCardProps {
  channel: HomeChannel;
}

export function ChannelCard({ channel }: ChannelCardProps) {
  return (
    <Link
      href={`/channel/${channel.id}`}
      className="group relative flex flex-col justify-between rounded-2xl border border-line bg-surface p-4 transition-all hover:-translate-y-0.5 hover:border-accent/60 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      {/* Top channel-specific color accent bar */}
      <span
        className="mb-3.5 block h-1 w-10 rounded-full transition-all group-hover:w-14"
        style={{ backgroundColor: channel.color }}
        aria-hidden="true"
      />

      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-[#111619] ring-2 ring-surface"
            style={{ backgroundColor: channel.color }}
            aria-hidden="true"
          >
            {channel.avatarInitials}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-fg transition-colors group-hover:text-accent">
              {channel.name}
            </h3>
            <p className="truncate font-mono text-xs text-fg-secondary">{channel.handle}</p>
          </div>
        </div>

        <ArrowUpRight
          className="h-4 w-4 shrink-0 text-fg-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
          aria-hidden="true"
        />
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-line-subtle pt-3">
        <span className="truncate text-xs text-fg-secondary">{channel.niche}</span>
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: channel.color }}
          title={`Channel color ${channel.color}`}
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}
