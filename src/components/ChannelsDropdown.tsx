'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, Plus, X } from 'lucide-react';
import type { DevChannelFixture } from '@/data/phase1Fixtures';

interface ChannelsDropdownProps {
  open: boolean;
  onClose: () => void;
  channels: DevChannelFixture[];
  onCreateChannel: (input: {
    name: string;
    handle: string;
    color: string;
  }) => Promise<void>;
}

const PRESET_COLORS = ['#0D9DA4', '#6E6AE8', '#D19052', '#16A34A', '#E11D48'];

export function ChannelsDropdown({
  open,
  onClose,
  channels,
  onCreateChannel,
}: ChannelsDropdownProps) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSelectChannel = (id: string) => {
    onClose();
    router.push(`/channel/${id}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onCreateChannel({
        name: trimmedName,
        handle: handle.trim(),
        color,
      });
      setName('');
      setHandle('');
      setAdding(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create channel.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="cs-glass absolute right-0 top-[calc(100%+10px)] z-50 w-[300px] sm:w-[320px] rounded-2xl p-3 text-fg"
      role="dialog"
      aria-label="Your channels"
    >
      <div className="flex items-center justify-between px-1 pb-2.5">
        <span className="text-sm font-semibold text-fg">Your channels</span>
        <span className="font-mono text-xs text-fg-muted">
          {channels.length} connected
        </span>
      </div>

      {channels.length === 0 ? (
        <p className="rounded-xl border border-line-subtle bg-surface px-3 py-4 text-center text-xs text-fg-secondary">
          No channels yet. Add your first channel below.
        </p>
      ) : (
        <div className="max-h-64 space-y-1.5 overflow-y-auto">
          {channels.map((channel) => (
            <button
              key={channel.id}
              type="button"
              onClick={() => handleSelectChannel(channel.id)}
              className="flex w-full min-h-[44px] items-center gap-3 rounded-xl border border-line-subtle bg-surface px-3 py-2 text-left transition-colors hover:border-line hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-[#111619]"
                style={{ backgroundColor: channel.color }}
                aria-hidden="true"
              >
                {channel.avatarInitials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-fg">{channel.name}</p>
                <p className="truncate font-mono text-xs text-fg-secondary">{channel.handle}</p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      <div className="mt-2.5 border-t border-line-subtle pt-2.5">
        {!adding ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex w-full min-h-[44px] items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add a channel
          </button>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2 rounded-xl border border-line-subtle bg-surface p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-muted">
                New channel
              </span>
              <button
                type="button"
                onClick={() => setAdding(false)}
                aria-label="Cancel add channel"
                className="rounded-md p-1 text-fg-muted hover:text-fg"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {error ? (
              <p className="text-[11px] text-[var(--cs-danger)]">{error}</p>
            ) : null}
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Channel name"
              aria-label="Channel name"
              className="h-9 w-full rounded-lg border border-line bg-canvas px-2.5 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
              autoFocus
            />
            <input
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@handle"
              aria-label="Channel handle"
              className="h-9 w-full rounded-lg border border-line bg-canvas px-2.5 font-mono text-xs text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
            />
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1.5">
                {PRESET_COLORS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setColor(preset)}
                    aria-label={`Select color ${preset}`}
                    className={`h-5 w-5 rounded-full transition-transform ${
                      color === preset ? 'scale-110 ring-2 ring-fg ring-offset-1 ring-offset-surface' : ''
                    }`}
                    style={{ backgroundColor: preset }}
                  />
                ))}
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover active:bg-accent-active disabled:opacity-60"
              >
                {submitting ? 'Adding…' : 'Add'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
