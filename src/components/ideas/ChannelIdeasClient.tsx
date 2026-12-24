'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  Columns3,
  LayoutList,
  Lightbulb,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  mapStageToDisplayStatus,
  USER_FACING_STATUSES,
  type UserFacingStatus,
} from '@/data/ideasProvider';
import {
  createSupabaseRepositories,
  type DbVideo,
} from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import { emitWorkspaceUpdated } from '@/lib/workspaceEvents';

interface ChannelIdeasClientProps {
  channelId: string;
}

type SortOption = 'updated' | 'publishAt' | 'title';

function getStatusBadgeClass(status: UserFacingStatus): string {
  switch (status) {
    case 'Idea':
      return 'border-line bg-surface-elevated text-fg-secondary';
    case 'In Progress':
      return 'border-accent/40 bg-accent-soft text-accent';
    case 'Ready':
      return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-500';
    case 'Planned':
      return 'border-amber-500/35 bg-amber-500/10 text-amber-500';
    case 'Published':
      return 'border-sky-500/35 bg-sky-500/10 text-sky-500';
  }
}

export function ChannelIdeasClient({ channelId }: ChannelIdeasClientProps) {
  const supabaseConfigured = getSupabasePublicEnv().configured;
  const [ideas, setIdeas] = useState<DbVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | UserFacingStatus>('All');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('updated');
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');

  const [newIdeaOpen, setNewIdeaOpen] = useState(false);
  const [newWorkingTitle, setNewWorkingTitle] = useState('');
  const [newYoutubeTitle, setNewYoutubeTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const loadIdeas = useCallback(async () => {
    if (!supabaseConfigured) {
      setIdeas([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const list = await repos.videos.listByChannel(channelId);
      setIdeas(list);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load ideas.');
    } finally {
      setLoading(false);
    }
  }, [channelId, supabaseConfigured]);

  useEffect(() => {
    void loadIdeas();
  }, [loadIdeas]);

  const filteredIdeas = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = ideas.filter((item) => {
      if (item.is_archived !== showArchived) return false;
      if (statusFilter !== 'All' && mapStageToDisplayStatus(item.stage) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.working_title.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.stage.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'title') {
        const aName = a.title || a.working_title;
        const bName = b.title || b.working_title;
        return aName.localeCompare(bName);
      }
      if (sortBy === 'publishAt') {
        if (!a.publish_at && !b.publish_at) return 0;
        if (!a.publish_at) return 1;
        if (!b.publish_at) return -1;
        return a.publish_at.localeCompare(b.publish_at);
      }
      return b.updated_at.localeCompare(a.updated_at);
    });
  }, [ideas, search, statusFilter, showArchived, sortBy]);

  const archivedCount = useMemo(
    () => ideas.filter((i) => i.is_archived).length,
    [ideas]
  );

  const handleCreateIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newWorkingTitle.trim();
    if (!trimmed || creating || !supabaseConfigured) return;
    setCreating(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      await repos.videos.create({
        channelId,
        workingTitle: trimmed,
        title: newYoutubeTitle.trim() || undefined,
        stage: 'Idea',
      });
      setNewWorkingTitle('');
      setNewYoutubeTitle('');
      setNewIdeaOpen(false);
      emitWorkspaceUpdated();
      await loadIdeas();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create idea.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleArchive = async (e: React.MouseEvent, item: DbVideo) => {
    e.preventDefault();
    e.stopPropagation();
    if (!supabaseConfigured) return;
    const supabase = createSupabaseBrowserClient();
    const repos = createSupabaseRepositories(supabase);
    const nextArchived = !item.is_archived;
    await repos.videos.update(item.id, {
      is_archived: nextArchived,
      archived_at: nextArchived ? new Date().toISOString() : null,
    });
    emitWorkspaceUpdated();
    await loadIdeas();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search working title, YouTube title, or stage..."
              aria-label="Search ideas"
              className="h-10 w-full rounded-xl border border-line bg-canvas pl-9 pr-3 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort ideas"
              className="h-10 rounded-xl border border-line bg-canvas px-3 text-xs font-medium text-fg focus:border-accent focus:outline-none"
            >
              <option value="updated">Sort: Recently updated</option>
              <option value="publishAt">Sort: Planned date</option>
              <option value="title">Sort: Title A–Z</option>
            </select>

            <button
              type="button"
              onClick={() => setShowArchived((prev) => !prev)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                showArchived
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-canvas text-fg-secondary hover:text-fg'
              }`}
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              Archive
              <span className="font-mono text-[11px]">({archivedCount})</span>
            </button>

            <div className="hidden sm:inline-flex items-center rounded-xl border border-line bg-canvas p-1">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  viewMode === 'list'
                    ? 'bg-accent text-accent-foreground'
                    : 'text-fg-secondary hover:text-fg'
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode('board')}
                aria-label="Board view"
                className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  viewMode === 'board'
                    ? 'bg-accent text-accent-foreground'
                    : 'text-fg-secondary hover:text-fg'
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
                Board
              </button>
            </div>

            <button
              type="button"
              onClick={() => setNewIdeaOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover active:bg-accent-active"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Idea
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-1" role="group" aria-label="Filter by status">
          {(['All', ...USER_FACING_STATUSES] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === status
                  ? 'bg-accent text-accent-foreground'
                  : 'border border-line-subtle bg-canvas text-fg-secondary hover:text-fg'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] p-4 text-xs text-fg"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-2xl border border-line-subtle bg-surface"
            />
          ))}
        </div>
      ) : filteredIdeas.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-surface px-6 py-14 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Lightbulb className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-fg">
            {showArchived ? 'No archived ideas' : 'No ideas yet'}
          </h2>
          <p className="mt-1 max-w-sm text-xs text-fg-secondary">
            {showArchived
              ? 'Archived ideas remain reversible and keep their original production stage.'
              : 'Click New Idea to add your first video concept and start scripting.'}
          </p>
        </div>
      ) : viewMode === 'board' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {USER_FACING_STATUSES.map((status) => {
            const columnItems = filteredIdeas.filter(
              (i) => mapStageToDisplayStatus(i.stage) === status
            );
            return (
              <div
                key={status}
                className="flex flex-col rounded-2xl border border-line bg-surface p-3"
              >
                <div className="flex items-center justify-between pb-2.5">
                  <span className="text-xs font-semibold text-fg">{status}</span>
                  <span className="font-mono text-[11px] text-fg-muted">
                    {columnItems.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {columnItems.map((item) => (
                    <Link
                      key={item.id}
                      href={`/channel/${channelId}/ideas/${item.id}`}
                      className="block rounded-xl border border-line-subtle bg-surface-elevated/60 p-3 transition-colors hover:border-accent/60 hover:bg-surface-hover"
                    >
                      <p className="line-clamp-2 text-xs font-semibold text-fg">
                        {item.title || item.working_title}
                      </p>
                      {item.title && item.working_title !== item.title ? (
                        <p className="mt-1 truncate text-[11px] text-fg-secondary">
                          Working: {item.working_title}
                        </p>
                      ) : null}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-fg-muted">
                          {item.stage}
                        </span>
                        {item.publish_at ? (
                          <span className="font-mono text-[10px] text-fg-muted">
                            {item.publish_at}
                          </span>
                        ) : null}
                      </div>
                    </Link>
                  ))}
                  {columnItems.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-fg-muted">Empty</p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredIdeas.map((item) => {
            const displayStatus = mapStageToDisplayStatus(item.stage);
            return (
              <div
                key={item.id}
                className="group flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-accent/60 hover:bg-surface-elevated/40 sm:flex-row sm:items-center"
              >
                <Link
                  href={`/channel/${channelId}/ideas/${item.id}`}
                  className="min-w-0 flex-1 focus-visible:outline-none"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(
                        displayStatus
                      )}`}
                    >
                      {displayStatus}
                    </span>
                    <span className="rounded-md bg-canvas px-2 py-0.5 font-mono text-[11px] text-fg-muted">
                      Stage: {item.stage}
                    </span>
                    {item.is_archived ? (
                      <span className="rounded-md border border-line px-2 py-0.5 font-mono text-[10px] text-fg-muted">
                        Archived
                      </span>
                    ) : null}
                  </div>

                  <h3 className="mt-2 truncate text-base font-semibold text-fg group-hover:text-accent">
                    {item.title || item.working_title}
                  </h3>

                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-secondary">
                    <span className="truncate">
                      Working title: <span className="text-fg">{item.working_title}</span>
                    </span>
                    {item.publish_at ? (
                      <span className="font-mono text-[11px] text-fg-muted">
                        Planned: {item.publish_at}
                      </span>
                    ) : null}
                  </div>
                </Link>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => void handleToggleArchive(e, item)}
                    aria-label={item.is_archived ? 'Unarchive idea' : 'Archive idea'}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg-secondary transition-colors hover:border-accent/60 hover:text-fg"
                  >
                    {item.is_archived ? (
                      <>
                        <ArchiveRestore className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        Unarchive
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        Archive
                      </>
                    )}
                  </button>

                  <Link
                    href={`/channel/${channelId}/ideas/${item.id}`}
                    className="inline-flex min-h-[40px] items-center rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
                  >
                    Open
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {newIdeaOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
          onClick={() => setNewIdeaOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Create new idea"
        >
          <form
            onSubmit={(e) => void handleCreateIdea(e)}
            onClick={(e) => e.stopPropagation()}
            className="cs-glass w-full max-w-md rounded-2xl p-6 text-fg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-fg">New Idea</h2>
              <button
                type="button"
                onClick={() => setNewIdeaOpen(false)}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-secondary hover:bg-surface-elevated hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-fg-secondary">
                  Working title (internal)
                </label>
                <input
                  type="text"
                  required
                  value={newWorkingTitle}
                  onChange={(e) => setNewWorkingTitle(e.target.value)}
                  placeholder="e.g. Friction design deep dive"
                  className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-fg-secondary">
                  Main YouTube title (optional)
                </label>
                <input
                  type="text"
                  value={newYoutubeTitle}
                  onChange={(e) => setNewYoutubeTitle(e.target.value)}
                  placeholder="e.g. Why Deep Work Systems Fail"
                  className="mt-1.5 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewIdeaOpen(false)}
                className="min-h-[40px] rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-elevated"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="min-h-[40px] rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
              >
                {creating ? 'Creating…' : 'Create Idea'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
