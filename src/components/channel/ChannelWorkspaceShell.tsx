'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  FileUp,
  FolderOpen,
  LayoutGrid,
  Lightbulb,
  Mail,
  Pencil,
  RefreshCw,
  Settings,
  Users,
  X,
} from 'lucide-react';
import {
  createSupabaseRepositories,
  type DbChannel,
} from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import { emitWorkspaceUpdated, onWorkspaceUpdated } from '@/lib/workspaceEvents';

interface ChannelWorkspaceShellProps {
  channelId: string;
  children: ReactNode;
}

function toInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) ?? 'CH').toUpperCase();
}

export function ChannelWorkspaceShell({
  channelId,
  children,
}: ChannelWorkspaceShellProps) {
  const pathname = usePathname();
  const supabaseConfigured = getSupabasePublicEnv().configured;

  const [channel, setChannel] = useState<DbChannel | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  // Edit Details form fields
  const [editName, setEditName] = useState('');
  const [editHandle, setEditHandle] = useState('');
  const [editNiche, setEditNiche] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editUrl, setEditUrl] = useState('');

  const loadChannel = useCallback(async () => {
    if (!supabaseConfigured) {
      setChannel(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const found = await repos.channels.get(channelId);
      setChannel(found);
      if (found) {
        setEditName(found.name);
        setEditHandle(found.handle);
        setEditNiche(found.niche);
        setEditDescription(found.description ?? '');
        setEditEmail(found.business_email ?? '');
        setEditUrl(found.url ?? '');
      }
    } finally {
      setLoading(false);
    }
  }, [channelId, supabaseConfigured]);

  useEffect(() => {
    void loadChannel();
    return onWorkspaceUpdated(() => {
      void loadChannel();
    });
  }, [loadChannel]);

  useEffect(() => {
    if (!actionMessage) return;
    const timer = window.setTimeout(() => setActionMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [actionMessage]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel || !editName.trim() || savingEdit) return;
    setSavingEdit(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const rawHandle = editHandle.trim() || channel.handle;
      const normalizedHandle = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
      const updated = await repos.channels.update(channel.id, {
        name: editName.trim(),
        handle: normalizedHandle,
        niche: editNiche.trim(),
        description: editDescription.trim() || null,
        business_email: editEmail.trim() || null,
        url: editUrl.trim() || null,
      });
      setChannel(updated);
      setEditOpen(false);
      emitWorkspaceUpdated();
      setActionMessage('Channel details saved to Supabase.');
    } catch (err: unknown) {
      setActionMessage(
        err instanceof Error ? err.message : 'Failed to update channel details.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading channel workspace">
        <div className="h-52 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
        <div className="h-12 animate-pulse rounded-xl border border-line-subtle bg-surface" />
        <div className="h-64 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
      </div>
    );
  }

  if (!channel) {
    return (
      <div className="space-y-4">
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-fg-secondary transition-colors hover:text-fg"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Workspace
        </Link>
        <div className="rounded-2xl border border-line bg-surface px-6 py-14 text-center">
          <h1 className="text-lg font-semibold text-fg">Channel not found</h1>
          <p className="mt-1 text-sm text-fg-secondary">
            This channel does not exist in your workspace or you do not have access to it.
          </p>
        </div>
      </div>
    );
  }

  const navItems = [
    {
      label: 'Overview',
      href: `/channel/${channel.id}`,
      icon: LayoutGrid,
      active: pathname === `/channel/${channel.id}`,
    },
    {
      label: 'Ideas',
      href: `/channel/${channel.id}/ideas`,
      icon: Lightbulb,
      active: pathname.startsWith(`/channel/${channel.id}/ideas`),
    },
    {
      label: 'Calendar',
      href: `/channel/${channel.id}/calendar`,
      icon: CalendarDays,
      active: pathname.startsWith(`/channel/${channel.id}/calendar`),
    },
    {
      label: 'Competitors',
      href: `/channel/${channel.id}/competitors`,
      icon: Users,
      active: pathname.startsWith(`/channel/${channel.id}/competitors`),
    },
    {
      label: 'Settings',
      href: `/channel/${channel.id}/settings`,
      icon: Settings,
      active: pathname.startsWith(`/channel/${channel.id}/settings`),
    },
  ];

  const youtubeHref =
    channel.url || `https://www.youtube.com/${channel.handle}`;

  return (
    <div className="space-y-6">
      <section
        aria-label="Channel header"
        className="overflow-hidden rounded-2xl border border-line bg-surface"
      >
        <div
          className="relative h-28 w-full sm:h-36"
          style={{
            background: `linear-gradient(120deg, ${channel.color}38 0%, rgba(17, 22, 25, 0.72) 65%, ${channel.color}22 100%)`,
          }}
        >
          <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-3 sm:px-6">
            <Link
              href="/"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-surface/85 px-2.5 py-1 text-xs font-medium text-fg backdrop-blur-sm transition-colors hover:bg-surface"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              All channels
            </Link>
            <span className="rounded-lg bg-surface/85 px-2.5 py-1 font-mono text-[11px] text-fg-secondary backdrop-blur-sm">
              Channel workspace
            </span>
          </div>
        </div>

        <div className="px-4 pb-5 sm:px-6 sm:pb-6">
          <div className="-mt-9 flex flex-col gap-4 sm:-mt-10 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:gap-4">
              <div
                className="flex h-18 w-18 shrink-0 items-center justify-center rounded-2xl border-4 border-surface text-xl font-bold text-[#111619] shadow-sm sm:h-20 sm:w-20"
                style={{ backgroundColor: channel.color }}
                aria-hidden="true"
              >
                {toInitials(channel.name)}
              </div>

              <div className="min-w-0 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="truncate text-xl font-semibold tracking-tight text-fg sm:text-2xl">
                    {channel.name}
                  </h1>
                  <span className="rounded-lg border border-line bg-surface-elevated px-2 py-0.5 font-mono text-xs text-fg-secondary">
                    {channel.handle}
                  </span>
                </div>
                {channel.business_email ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs text-fg-secondary">
                    <Mail className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    {channel.business_email}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={youtubeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-3 py-2 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:bg-surface-hover"
              >
                YouTube
                <ExternalLink className="h-3.5 w-3.5 text-fg-secondary" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={async () => {
                  if (!channel) return;
                  setActionMessage('Syncing channel from YouTube…');
                  try {
                    const res = await fetch('/api/integrations/youtube/sync-channel', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ channelId: channel.id }),
                    });
                    const data = (await res.json().catch(() => ({}))) as {
                      ok?: boolean;
                      subscribers?: number;
                      videoCount?: number;
                      message?: string;
                    };
                    if (!res.ok) {
                      setActionMessage(data.message || 'YouTube sync failed.');
                      return;
                    }
                    emitWorkspaceUpdated();
                    await loadChannel();
                    setActionMessage(
                      `Synced from YouTube: ${data.subscribers ?? 0} subscribers, ${data.videoCount ?? 0} videos.`
                    );
                  } catch (err) {
                    setActionMessage(
                      err instanceof Error ? err.message : 'YouTube sync failed.'
                    );
                  }
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-3 py-2 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:bg-surface-hover"
              >
                <RefreshCw className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                Sync
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (!channel) return;
                  if (channel.drive_folder_url) {
                    window.open(channel.drive_folder_url, '_blank', 'noopener,noreferrer');
                    return;
                  }
                  setActionMessage('Organizing channel Drive folders…');
                  const res = await fetch('/api/integrations/drive/ensure-channel', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ channelId: channel.id }),
                  });
                  const data = (await res.json().catch(() => ({}))) as {
                    channelFolderUrl?: string;
                    message?: string;
                  };
                  if (!res.ok) {
                    setActionMessage(data.message || 'Could not link Drive folder.');
                    return;
                  }
                  await loadChannel();
                  setActionMessage('Channel Drive folders organized (Ideas, Scripts, Assets, Exports).');
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-3 py-2 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:bg-surface-hover"
              >
                <FolderOpen className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                {channel.drive_folder_url ? 'Drive Folder' : 'Setup Drive Folder'}
              </button>

              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-3 py-2 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:bg-surface-hover"
              >
                <Pencil className="h-3.5 w-3.5 text-fg-secondary" aria-hidden="true" />
                Edit Details
              </button>

              <Link
                href={`/channel/${channel.id}/import`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover active:bg-accent-active"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                Import Notion
              </Link>
            </div>
          </div>

          {channel.description ? (
            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-fg-secondary">
              {channel.description}
            </p>
          ) : (
            <p className="mt-4 text-xs text-fg-muted">
              No channel description yet — click Edit Details to add one.
            </p>
          )}
        </div>

        <nav
          aria-label="Channel sections"
          className="flex items-center gap-1 overflow-x-auto border-t border-line-subtle bg-surface-elevated/40 px-3 py-2 sm:px-6"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? 'page' : undefined}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  item.active
                    ? 'bg-accent text-accent-foreground'
                    : 'text-fg-secondary hover:bg-surface-elevated hover:text-fg'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </section>

      {actionMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent-soft px-4 py-2.5 text-xs sm:text-sm text-fg"
        >
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            aria-label="Dismiss notification"
            className="rounded-md p-1 text-fg-secondary hover:text-fg"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div>{children}</div>

      {/* Edit Details Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
          onClick={() => setEditOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Edit channel details"
        >
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            onClick={(e) => e.stopPropagation()}
            className="cs-glass w-full max-w-md rounded-2xl p-6 text-fg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-fg">Edit Details</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-secondary hover:bg-surface-elevated hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-fg-secondary">Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary">Handle</label>
                <input
                  type="text"
                  required
                  value={editHandle}
                  onChange={(e) => setEditHandle(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 font-mono text-xs text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary">Niche</label>
                <input
                  type="text"
                  value={editNiche}
                  onChange={(e) => setEditNiche(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary">Business email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="optional@domain.com"
                  className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 font-mono text-xs text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary">YouTube URL</label>
                <input
                  type="url"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  placeholder="https://www.youtube.com/@handle"
                  className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 font-mono text-xs text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary">Description</label>
                <textarea
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-surface p-3 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="min-h-[40px] rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-elevated"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="min-h-[40px] rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
              >
                {savingEdit ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
          onClick={() => setImportOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Import from Notion"
        >
          <div
            className="cs-glass w-full max-w-md rounded-2xl p-6 text-fg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-fg">Import Notion</h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-secondary hover:bg-surface-elevated hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-sm text-fg-secondary">
              The AI-assisted Notion export importer for{' '}
              <span className="font-medium text-fg">{channel.name}</span> connects in Phase 8.
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="min-h-[40px] rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
