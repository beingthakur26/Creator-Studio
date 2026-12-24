'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatCompactCount } from '@/data/competitorProvider';
import {
  createSupabaseRepositories,
  type DbCompetitor,
} from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import type { ResolvedYouTubeChannel } from '@/lib/youtube/channelResolver';

interface CompetitorListClientProps {
  channelId: string;
}

type CompetitorWithCount = DbCompetitor & { trackedVideoCount: number };
type SortKey = 'subscribers' | 'medianViews' | 'recent' | 'name';

function toInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) ?? 'CP').toUpperCase();
}

export function CompetitorListClient({ channelId }: CompetitorListClientProps) {
  const supabaseConfigured = getSupabasePublicEnv().configured;
  const [competitors, setCompetitors] = useState<CompetitorWithCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('medianViews');
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [lookupInput, setLookupInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [resolvedComp, setResolvedComp] = useState<ResolvedYouTubeChannel | null>(null);
  const [alreadyTracked, setAlreadyTracked] = useState(false);
  const [newName, setNewName] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [adding, setAdding] = useState(false);

  const loadCompetitors = useCallback(async () => {
    if (!supabaseConfigured) {
      setCompetitors([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const list = await repos.competitors.listByChannel(channelId);
      setCompetitors(list);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to load competitors.'
      );
    } finally {
      setLoading(false);
    }
  }, [channelId, supabaseConfigured]);

  useEffect(() => {
    void loadCompetitors();
  }, [loadCompetitors]);

  const handleLookupCompetitor = async () => {
    if (!lookupInput.trim() || lookingUp) return;
    setLookingUp(true);
    setLookupError(null);
    setAlreadyTracked(false);
    try {
      const res = await fetch('/api/integrations/youtube/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: lookupInput.trim(),
          ownedChannelId: channelId,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        channel?: ResolvedYouTubeChannel;
        alreadyCompetitor?: boolean;
        message?: string;
      };
      if (!res.ok || !payload.channel) {
        setResolvedComp(null);
        setLookupError(payload.message || 'Could not resolve competitor channel.');
        return;
      }
      setResolvedComp(payload.channel);
      setNewName(payload.channel.title);
      setNewHandle(payload.channel.handle);
      setNewUrl(payload.channel.url);
      setAlreadyTracked(Boolean(payload.alreadyCompetitor));
    } catch (err: unknown) {
      setResolvedComp(null);
      setLookupError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleAddCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || adding || alreadyTracked || !supabaseConfigured) return;
    setAdding(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      await repos.competitors.create({
        channelId,
        name: newName,
        handle: newHandle,
        url: newUrl,
        resolved: resolvedComp,
      });
      setLookupInput('');
      setLookupError(null);
      setResolvedComp(null);
      setAlreadyTracked(false);
      setNewName('');
      setNewHandle('');
      setNewUrl('');
      setAddOpen(false);
      await loadCompetitors();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to add competitor.'
      );
    } finally {
      setAdding(false);
    }
  };

  const handleRefreshCompetitor = async (
    e: React.MouseEvent,
    competitorId: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setRefreshingId(competitorId);
    setError(null);
    try {
      const res = await fetch('/api/integrations/youtube/refresh-competitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competitorId }),
      });
      const payload = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setError(payload.message || 'Refresh failed.');
        return;
      }
      await loadCompetitors();
    } finally {
      setRefreshingId(null);
    }
  };

  const handleRemoveCompetitor = async (
    e: React.MouseEvent,
    comp: CompetitorWithCount
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm(`Remove "${comp.name}" from this channel's competitors?`)) return;
    const supabase = createSupabaseBrowserClient();
    const repos = createSupabaseRepositories(supabase);
    await repos.competitors.remove(comp.id);
    await loadCompetitors();
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = competitors.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.handle ?? '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'subscribers') return b.subscriber_count - a.subscriber_count;
      if (sortBy === 'medianViews') return b.median_views - a.median_views;
      if (sortBy === 'recent') {
        return (b.last_checked_at ?? '').localeCompare(a.last_checked_at ?? '');
      }
      return a.name.localeCompare(b.name);
    });
  }, [competitors, search, sortBy]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tracked competitors..."
            aria-label="Search competitors"
            className="h-10 w-full rounded-xl border border-line bg-canvas pl-9 pr-3 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sort competitors"
            className="h-10 rounded-xl border border-line bg-canvas px-3 text-xs font-medium text-fg focus:border-accent focus:outline-none"
          >
            <option value="medianViews">Sort: Median views</option>
            <option value="subscribers">Sort: Subscribers</option>
            <option value="recent">Sort: Last refreshed</option>
            <option value="name">Sort: Name A–Z</option>
          </select>

          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Competitor
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] p-5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--cs-danger)]"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-fg">Competitor notice</p>
              <p className="mt-0.5 text-xs text-fg-secondary">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadCompetitors()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-2.5" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-2xl border border-line-subtle bg-surface"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-surface px-6 py-14 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-fg">No competitors tracked yet</h2>
          <p className="mt-1 max-w-sm text-xs text-fg-secondary">
            Click Add Competitor and paste a YouTube channel URL or @handle to track public profile stats.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((comp) => {
            const isRefreshing = refreshingId === comp.id;
            return (
              <div
                key={comp.id}
                className="group flex flex-col justify-between gap-4 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-accent/60 hover:bg-surface-elevated/50 lg:flex-row lg:items-center"
              >
                <Link
                  href={`/channel/${channelId}/competitors/${comp.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3.5"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
                    {toInitials(comp.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-fg group-hover:text-accent">
                      {comp.name}
                    </p>
                    <p className="truncate font-mono text-xs text-fg-secondary">
                      {comp.handle || comp.url || 'No handle'}
                    </p>
                  </div>
                </Link>

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:flex lg:items-center lg:gap-6">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                      Subscribers
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-medium text-fg">
                      {formatCompactCount(comp.subscriber_count)}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                      Median views
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-medium text-fg">
                      {formatCompactCount(comp.median_views)}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                      Last refreshed
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-fg-secondary">
                      {comp.last_checked_at ? comp.last_checked_at.slice(0, 10) : 'Never'}
                    </p>
                  </div>

                  <div className="col-span-2 flex items-center justify-end gap-2 sm:col-span-4 lg:col-span-1">
                    <button
                      type="button"
                      disabled={isRefreshing}
                      onClick={(e) => void handleRefreshCompetitor(e, comp.id)}
                      aria-label={`Refresh ${comp.name}`}
                      title="Refresh public profile & stats"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-canvas px-2.5 py-1.5 text-xs font-medium text-fg-secondary hover:border-accent/60 hover:text-fg disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-accent' : ''}`}
                        aria-hidden="true"
                      />
                      Refresh
                    </button>

                    <button
                      type="button"
                      onClick={(e) => void handleRemoveCompetitor(e, comp)}
                      aria-label={`Remove ${comp.name}`}
                      title="Remove competitor from this channel"
                      className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-line bg-canvas px-2.5 py-1.5 text-xs text-fg-secondary hover:border-[var(--cs-danger)]/50 hover:text-[var(--cs-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <Link
                      href={`/channel/${channelId}/competitors/${comp.id}`}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:text-accent"
                    >
                      Details
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
          onClick={() => setAddOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Add competitor"
        >
          <form
            onSubmit={(e) => void handleAddCompetitor(e)}
            onClick={(e) => e.stopPropagation()}
            className="cs-glass w-full max-w-md rounded-2xl p-6 text-fg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-fg">Add Competitor</h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-secondary hover:bg-surface-elevated hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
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
                        void handleLookupCompetitor();
                      }
                    }}
                    placeholder="https://youtube.com/@handle or @handle"
                    className="h-9 flex-1 rounded-lg border border-line bg-surface px-2.5 text-xs text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => void handleLookupCompetitor()}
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

                {resolvedComp ? (
                  <div className="mt-2.5 rounded-lg border border-accent/40 bg-accent-soft p-2.5">
                    <p className="text-xs font-semibold text-fg">{resolvedComp.title}</p>
                    <p className="font-mono text-[11px] text-fg-secondary">
                      {resolvedComp.handle} ·{' '}
                      {resolvedComp.hiddenSubscriberCount
                        ? 'Hidden subs'
                        : `${formatCompactCount(resolvedComp.subscriberCount)} subs`}{' '}
                      · {formatCompactCount(resolvedComp.viewCount)} views ·{' '}
                      {resolvedComp.videoCount} videos
                    </p>
                    {alreadyTracked ? (
                      <p className="mt-1.5 text-xs font-medium text-[var(--cs-danger)]">
                        Already tracked on this channel.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div>
                <label className="block text-xs font-medium text-fg-secondary">Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Focus Architecture"
                  className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary">Handle</label>
                <input
                  type="text"
                  value={newHandle}
                  onChange={(e) => setNewHandle(e.target.value)}
                  placeholder="@focusarchitecture"
                  className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 font-mono text-xs text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary">YouTube URL</label>
                <input
                  type="url"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://www.youtube.com/@handle"
                  className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 font-mono text-xs text-fg focus:border-accent focus:outline-none"
                />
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
                disabled={adding || alreadyTracked}
                className="min-h-[40px] rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
              >
                {adding ? 'Adding…' : 'Add Competitor'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
