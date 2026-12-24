'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CalendarClock, LayoutGrid, Plus, RefreshCw, Search, X } from 'lucide-react';
import { formatCompactCount } from '@/data/competitorProvider';
import type { HomeChannel, HomePlannedVideo } from '@/data/homeProvider';
import { mapStageToDisplayStatus } from '@/data/ideasProvider';
import { createSupabaseRepositories } from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import { emitWorkspaceUpdated, onWorkspaceUpdated } from '@/lib/workspaceEvents';
import type { ResolvedYouTubeChannel } from '@/lib/youtube/channelResolver';
import { ChannelCard } from './ChannelCard';
import { GlobalCalendar } from './GlobalCalendar';

function toInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) ?? 'CH').toUpperCase();
}

const PRESET_COLORS = ['#0D9DA4', '#6E6AE8', '#D19052', '#16A34A', '#E11D48'];

export function HomeDashboardClient() {
  const supabaseConfigured = getSupabasePublicEnv().configured;
  const [channels, setChannels] = useState<HomeChannel[]>([]);
  const [plannedVideos, setPlannedVideos] = useState<HomePlannedVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [lookupInput, setLookupInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [resolvedChannel, setResolvedChannel] = useState<ResolvedYouTubeChannel | null>(null);
  const [alreadyOwnedName, setAlreadyOwnedName] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [newNiche, setNewNiche] = useState('');
  const [newColor, setNewColor] = useState(PRESET_COLORS[0]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!supabaseConfigured) {
      setChannels([]);
      setPlannedVideos([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const [dbChannels, dbVideos] = await Promise.all([
        repos.channels.list(),
        repos.videos.listAllActive(),
      ]);

      setChannels(
        dbChannels.map((ch) => ({
          id: ch.id,
          name: ch.name,
          handle: ch.handle,
          niche: ch.niche || 'YouTube channel',
          color: ch.color,
          avatarInitials: toInitials(ch.name),
        }))
      );

      setPlannedVideos(
        dbVideos
          .filter((v) => Boolean(v.publish_at && v.publish_at.trim()))
          .map((v) => {
            const display = mapStageToDisplayStatus(v.stage);
            const planningStatus: HomePlannedVideo['planningStatus'] =
              display === 'Published' ? 'Planned' : display;
            return {
              id: v.id,
              channelId: v.channel_id,
              title: v.title || v.working_title,
              publishAt: (v.publish_at ?? '').slice(0, 10),
              publishedAt: v.published_at,
              planningStatus,
            };
          })
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to load workspace data.'
      );
    } finally {
      setLoading(false);
    }
  }, [supabaseConfigured]);

  useEffect(() => {
    void loadDashboard();
    return onWorkspaceUpdated(() => {
      void loadDashboard();
    });
  }, [loadDashboard]);

  const handleLookupChannel = async () => {
    if (!lookupInput.trim() || lookingUp) return;
    setLookingUp(true);
    setLookupError(null);
    setAlreadyOwnedName(null);
    try {
      const res = await fetch('/api/integrations/youtube/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: lookupInput.trim() }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        channel?: ResolvedYouTubeChannel;
        alreadyOwned?: { id: string; name: string } | null;
        message?: string;
      };
      if (!res.ok || !payload.channel) {
        setResolvedChannel(null);
        setLookupError(payload.message || 'Could not resolve YouTube channel.');
        return;
      }
      setResolvedChannel(payload.channel);
      setNewName(payload.channel.title);
      setNewHandle(payload.channel.handle);
      if (payload.alreadyOwned) {
        setAlreadyOwnedName(payload.alreadyOwned.name);
      }
    } catch (err: unknown) {
      setResolvedChannel(null);
      setLookupError(
        err instanceof Error ? err.message : 'YouTube lookup failed.'
      );
    } finally {
      setLookingUp(false);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || creating || alreadyOwnedName) return;
    setCreating(true);
    setCreateError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      await repos.channels.create({
        name: newName,
        handle: newHandle,
        niche: newNiche,
        color: newColor,
        resolved: resolvedChannel,
      });
      setLookupInput('');
      setLookupError(null);
      setResolvedChannel(null);
      setAlreadyOwnedName(null);
      setNewName('');
      setNewHandle('');
      setNewNiche('');
      setAddOpen(false);
      emitWorkspaceUpdated();
      await loadDashboard();
    } catch (err: unknown) {
      setCreateError(
        err instanceof Error ? err.message : 'Unable to create channel.'
      );
    } finally {
      setCreating(false);
    }
  };

  const upcomingPlanned = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const channelMap = new Map(channels.map((c) => [c.id, c]));
    return plannedVideos
      .filter((v) => v.publishAt >= todayIso)
      .sort((a, b) => a.publishAt.localeCompare(b.publishAt))
      .slice(0, 5)
      .map((v) => ({ ...v, channel: channelMap.get(v.channelId) }));
  }, [channels, plannedVideos]);

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-3 border-b border-line-subtle pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">
              Workspace
            </h1>
            {!loading && (
              <span className="rounded-lg border border-line bg-surface px-2.5 py-0.5 font-mono text-[11px] text-fg-secondary">
                {channels.length} channel{channels.length === 1 ? '' : 's'} · {plannedVideos.length} planned
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-fg-secondary">
            Connected channels, upcoming planned content, and cross-channel calendar.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover active:bg-accent-active"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add channel
        </button>
      </header>

      {error ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] p-5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--cs-danger)]"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-fg">Failed to load Home Dashboard</p>
              <p className="mt-0.5 text-xs text-fg-secondary">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-surface-elevated"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="space-y-8" aria-busy="true" aria-label="Loading dashboard">
          <section className="space-y-3">
            <div className="h-5 w-36 animate-pulse rounded-lg bg-surface-elevated" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-36 animate-pulse rounded-2xl border border-line-subtle bg-surface p-4"
                />
              ))}
            </div>
          </section>
          <section className="space-y-3">
            <div className="h-5 w-40 animate-pulse rounded-lg bg-surface-elevated" />
            <div className="h-72 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
          </section>
        </div>
      ) : channels.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-line bg-surface px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <LayoutGrid className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-fg">No channels yet</h2>
          <p className="mt-1.5 max-w-md text-sm text-fg-secondary">
            Create your first YouTube channel workspace to start planning ideas, writing scripts, and scheduling your calendar.
          </p>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="mt-5 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create your first channel
          </button>
        </section>
      ) : (
        <>
          <section aria-labelledby="channels-section-heading" className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h2
                id="channels-section-heading"
                className="text-lg font-semibold tracking-tight text-fg"
              >
                Channels
              </h2>
              <span className="font-mono text-xs text-fg-muted">
                {channels.length} connected
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {channels.map((channel) => (
                <ChannelCard key={channel.id} channel={channel} />
              ))}
            </div>
          </section>

          {/* Upcoming Planned Content */}
          <section aria-labelledby="upcoming-planned-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2
                id="upcoming-planned-heading"
                className="text-lg font-semibold tracking-tight text-fg"
              >
                Upcoming Planned Content
              </h2>
              <span className="font-mono text-xs text-fg-muted">
                Next {upcomingPlanned.length}
              </span>
            </div>

            {upcomingPlanned.length === 0 ? (
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-4 text-xs text-fg-secondary">
                <CalendarClock className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  No upcoming planned dates yet. Open any idea and set a Planned date to see it here and on the Global Calendar.
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {upcomingPlanned.map((item) => (
                  <Link
                    key={item.id}
                    href={`/channel/${item.channelId}/ideas/${item.id}`}
                    className="flex min-h-[56px] items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 transition-colors hover:border-accent/60 hover:bg-surface-elevated"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.channel?.color ?? '#0D9DA4' }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-fg">{item.title}</p>
                        <p className="truncate font-mono text-[11px] text-fg-secondary">
                          {item.channel?.name ?? 'Channel'} · {item.planningStatus}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-fg-muted">
                      {item.publishAt}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <GlobalCalendar channels={channels} plannedVideos={plannedVideos} />
        </>
      )}

      {/* Add Channel Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
          onClick={() => setAddOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Create channel"
        >
          <form
            onSubmit={(e) => void handleCreateChannel(e)}
            onClick={(e) => e.stopPropagation()}
            className="cs-glass w-full max-w-md rounded-2xl p-6 text-fg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-fg">Add YouTube channel</h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-secondary hover:bg-surface-elevated hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError ? (
              <p className="mt-3 rounded-xl border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] p-2.5 text-xs text-fg">
                {createError}
              </p>
            ) : null}

            <div className="mt-4 space-y-3.5">
              {/* Public YouTube URL / @handle Lookup */}
              <div className="rounded-xl border border-line-subtle bg-canvas p-3">
                <label className="block text-xs font-medium text-fg-secondary">
                  Lookup by YouTube URL, @handle, or UC... ID
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleLookupChannel();
                      }
                    }}
                    placeholder="https://youtube.com/@handle or @handle"
                    className="h-9 flex-1 rounded-lg border border-line bg-surface px-2.5 text-xs text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => void handleLookupChannel()}
                    disabled={lookingUp || !lookupInput.trim()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-fg hover:border-accent/60 hover:text-accent disabled:opacity-50"
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    {lookingUp ? 'Looking up…' : 'Lookup'}
                  </button>
                </div>

                {lookupError ? (
                  <p className="mt-2 text-xs text-[var(--cs-danger)]">{lookupError}</p>
                ) : null}

                {resolvedChannel ? (
                  <div className="mt-2.5 rounded-lg border border-accent/40 bg-accent-soft p-2.5">
                    <p className="text-xs font-semibold text-fg">{resolvedChannel.title}</p>
                    <p className="font-mono text-[11px] text-fg-secondary">
                      {resolvedChannel.handle} ·{' '}
                      {resolvedChannel.hiddenSubscriberCount
                        ? 'Hidden subs'
                        : `${formatCompactCount(resolvedChannel.subscriberCount)} subs`}{' '}
                      · {formatCompactCount(resolvedChannel.viewCount)} views ·{' '}
                      {resolvedChannel.videoCount} videos
                    </p>
                    {alreadyOwnedName ? (
                      <p className="mt-1.5 text-xs font-medium text-[var(--cs-danger)]">
                        Already connected as &ldquo;{alreadyOwnedName}&rdquo;.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div>
                <label className="block text-xs font-medium text-fg-secondary">
                  Channel name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Mind Built"
                  className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-fg-secondary">
                  Handle
                </label>
                <input
                  type="text"
                  value={newHandle}
                  onChange={(e) => setNewHandle(e.target.value)}
                  placeholder="@mindbuilt29"
                  className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 font-mono text-xs text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-fg-secondary">
                  Niche (optional)
                </label>
                <input
                  type="text"
                  value={newNiche}
                  onChange={(e) => setNewNiche(e.target.value)}
                  placeholder="e.g. Psychology & Systems"
                  className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-fg-secondary">
                  Channel color
                </span>
                <div className="mt-2 flex items-center gap-2">
                  {PRESET_COLORS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewColor(preset)}
                      aria-label={`Select color ${preset}`}
                      className={`h-6 w-6 rounded-full transition-transform ${
                        newColor === preset
                          ? 'scale-110 ring-2 ring-fg ring-offset-2 ring-offset-surface'
                          : ''
                      }`}
                      style={{ backgroundColor: preset }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="min-h-[40px] rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-elevated"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || Boolean(alreadyOwnedName)}
                className="min-h-[40px] rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
              >
                {creating ? 'Creating…' : 'Create channel'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
