'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderSync,
  GitCompare,
  History,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { computeScriptLineDiff } from '@/lib/scriptDiff';
import {
  ALL_INTERNAL_STAGES,
  mapStageToDisplayStatus,
  type PipelineStage,
} from '@/data/ideasProvider';
import {
  createSupabaseRepositories,
  type DbScriptVersion,
  type DbVideo,
} from '@/data/supabase/repositories';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSupabasePublicEnv } from '@/lib/supabase/config';
import { emitWorkspaceUpdated } from '@/lib/workspaceEvents';
import { runAiTask } from '@/services/aiClient';

interface IdeaWorkspaceClientProps {
  channelId: string;
  videoId: string;
}

type SaveState = 'saved' | 'unsaved' | 'saving' | 'error';

export function IdeaWorkspaceClient({
  channelId,
  videoId,
}: IdeaWorkspaceClientProps) {
  const router = useRouter();
  const supabaseConfigured = getSupabasePublicEnv().configured;
  const [idea, setIdea] = useState<DbVideo | null>(null);
  const [loading, setLoading] = useState(true);

  const [workingTitle, setWorkingTitle] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [stage, setStage] = useState<PipelineStage>('Idea');
  const [publishAt, setPublishAt] = useState('');

  const [scriptBody, setScriptBody] = useState('');
  const [versions, setVersions] = useState<DbScriptVersion[]>([]);
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [compareVersionId, setCompareVersionId] = useState<string | null>(null);
  const [versionLabel, setVersionLabel] = useState('');

  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveStatus, setDriveStatus] = useState<'idle' | 'synced' | 'error'>('idle');
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveIdeaUrl, setDriveIdeaUrl] = useState<string | null>(null);
  const [driveScriptUrl, setDriveScriptUrl] = useState<string | null>(null);

  const hydratedRef = useRef(false);
  const lastSavedMetaRef = useRef<string>('');
  const lastSavedScriptRef = useRef<string>('');

  const loadWorkspace = useCallback(async () => {
    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const [found, scriptList] = await Promise.all([
        repos.videos.get(channelId, videoId),
        repos.scriptVersions.listByVideo(videoId),
      ]);
      if (found) {
        setIdea(found);
        setWorkingTitle(found.working_title);
        setTitle(found.title);
        setDescription(found.description);
        setStage(found.stage);
        setPublishAt(found.publish_at ?? '');
        const latestScript = scriptList[0]?.body ?? '';
        setScriptBody(latestScript);
        setVersions(scriptList);
        lastSavedMetaRef.current = JSON.stringify({
          workingTitle: found.working_title,
          title: found.title,
          description: found.description,
          stage: found.stage,
          publishAt: found.publish_at ?? '',
        });
        lastSavedScriptRef.current = latestScript;
        setDriveStatus(found.drive_sync_status ?? 'idle');
        setDriveError(found.drive_sync_error ?? null);
        setDriveIdeaUrl(found.drive_idea_file_url ?? null);
        setDriveScriptUrl(found.drive_script_file_url ?? null);
        setSaveState('saved');
        hydratedRef.current = true;
      } else {
        setIdea(null);
      }
    } finally {
      setLoading(false);
    }
  }, [channelId, videoId, supabaseConfigured]);

  useEffect(() => {
    hydratedRef.current = false;
    void loadWorkspace();
  }, [loadWorkspace]);

  const currentMetaSnapshot = useMemo(
    () =>
      JSON.stringify({
        workingTitle,
        title,
        description,
        stage,
        publishAt,
      }),
    [workingTitle, title, description, stage, publishAt]
  );

  const performAutosave = useCallback(async () => {
    if (!hydratedRef.current || !idea || !supabaseConfigured) return;
    const metaChanged = currentMetaSnapshot !== lastSavedMetaRef.current;
    const scriptChanged = scriptBody !== lastSavedScriptRef.current;
    if (!metaChanged && !scriptChanged) return;

    setSaveState('saving');
    setSaveError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);

      if (metaChanged) {
        const updated = await repos.videos.update(idea.id, {
          working_title: workingTitle.trim() || idea.working_title,
          title: title.trim(),
          description,
          stage,
          publish_at: publishAt.trim() || null,
        });
        setIdea(updated);
        lastSavedMetaRef.current = currentMetaSnapshot;
        emitWorkspaceUpdated();
      }

      if (scriptChanged) {
        const savedVer = await repos.scriptVersions.save({
          videoId: idea.id,
          body: scriptBody,
          label: 'Autosave',
          source: 'manual',
        });
        setVersions((prev) => [savedVer, ...prev]);
        lastSavedScriptRef.current = scriptBody;
      }

      setSaveState('saved');
    } catch (err: unknown) {
      setSaveState('error');
      setSaveError(
        err instanceof Error ? err.message : 'Network or database error during autosave.'
      );
    }
  }, [
    currentMetaSnapshot,
    scriptBody,
    idea,
    workingTitle,
    title,
    description,
    stage,
    publishAt,
    supabaseConfigured,
  ]);

  // Truthful autosave to Supabase for metadata + script body
  useEffect(() => {
    if (!hydratedRef.current || !idea || !supabaseConfigured) return;
    const metaChanged = currentMetaSnapshot !== lastSavedMetaRef.current;
    const scriptChanged = scriptBody !== lastSavedScriptRef.current;
    if (!metaChanged && !scriptChanged) return;

    setSaveState('unsaved');
    const timer = window.setTimeout(() => {
      void performAutosave();
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [currentMetaSnapshot, scriptBody, idea, supabaseConfigured, performAutosave]);

  // Retry unsaved changes automatically when browser comes back online
  useEffect(() => {
    const onOnline = () => {
      if (saveState === 'error' || saveState === 'unsaved') {
        void performAutosave();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [saveState, performAutosave]);

  const handleSaveVersion = async () => {
    if (!idea || !supabaseConfigured) return;
    setSaveState('saving');
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      const saved = await repos.scriptVersions.save({
        videoId: idea.id,
        body: scriptBody,
        label: versionLabel || `Snapshot v${versions.length + 1}`,
        source: 'manual',
      });
      setVersions((prev) => [saved, ...prev]);
      setVersionLabel('');
      lastSavedScriptRef.current = scriptBody;
      setSaveState('saved');
    } catch {
      setSaveState('error');
    }
  };

  const handleRestoreVersion = (ver: DbScriptVersion) => {
    setScriptBody(ver.body);
    setHistoryOpen(false);
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptBody);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setAiNotice('Clipboard permission denied in this browser.');
    }
  };

  const handleDownloadMarkdown = () => {
    const slug = (title || workingTitle || 'script')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([scriptBody], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'script'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSyncToDrive = useCallback(async () => {
    if (!idea || driveSyncing) return;
    setDriveSyncing(true);
    setDriveError(null);
    try {
      const res = await fetch('/api/integrations/drive/sync-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: idea.id }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        driveIdeaFileUrl?: string;
        driveScriptFileUrl?: string | null;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setDriveStatus('error');
        setDriveError(data.message || 'Drive sync failed.');
        return;
      }
      setDriveStatus('synced');
      if (data.driveIdeaFileUrl) setDriveIdeaUrl(data.driveIdeaFileUrl);
      if (data.driveScriptFileUrl) setDriveScriptUrl(data.driveScriptFileUrl);
    } catch (err) {
      setDriveStatus('error');
      setDriveError(err instanceof Error ? err.message : 'Drive sync failed.');
    } finally {
      setDriveSyncing(false);
    }
  }, [idea, driveSyncing]);

  const handleToggleArchive = async () => {
    if (!idea || !supabaseConfigured) return;
    const supabase = createSupabaseBrowserClient();
    const repos = createSupabaseRepositories(supabase);
    const nextArchived = !idea.is_archived;
    const updated = await repos.videos.update(idea.id, {
      is_archived: nextArchived,
      archived_at: nextArchived ? new Date().toISOString() : null,
    });
    setIdea(updated);
    emitWorkspaceUpdated();
  };

  const handleDeleteIdea = async () => {
    if (!idea || !supabaseConfigured || deleting) return;
    setDeleting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const repos = createSupabaseRepositories(supabase);
      await repos.videos.delete(idea.id);
      emitWorkspaceUpdated();
      router.push(`/channel/${channelId}/ideas`);
    } catch (err: unknown) {
      setSaveState('error');
      setSaveError(err instanceof Error ? err.message : 'Unable to delete idea.');
      setDeleting(false);
      setDeleteConfirmOpen(false);
    }
  };

  const comparedVersion = useMemo(
    () => versions.find((v) => v.id === compareVersionId) ?? null,
    [versions, compareVersionId]
  );

  const scriptDiff = useMemo(() => {
    if (!comparedVersion) return null;
    return computeScriptLineDiff(comparedVersion.body, scriptBody);
  }, [comparedVersion, scriptBody]);

  const wordCount = useMemo(() => {
    const trimmed = scriptBody.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [scriptBody]);

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-14 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
        <div className="h-44 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
        <div className="h-80 animate-pulse rounded-2xl border border-line-subtle bg-surface" />
      </div>
    );
  }

  if (!idea) {
    return (
      <div className="space-y-4">
        <Link
          href={`/channel/${channelId}/ideas`}
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-fg-secondary hover:text-fg"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Ideas
        </Link>
        <div className="rounded-2xl border border-line bg-surface px-6 py-14 text-center">
          <h1 className="text-lg font-semibold text-fg">Idea not found</h1>
          <p className="mt-1 text-sm text-fg-secondary">
            This idea does not exist in Supabase or you do not have access to it.
          </p>
        </div>
      </div>
    );
  }

  const displayStatus = mapStageToDisplayStatus(stage);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/channel/${channelId}/ideas`}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg-secondary transition-colors hover:text-fg"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Ideas
          </Link>

          <span className="rounded-lg border border-accent/40 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
            {displayStatus}
          </span>

          <span className="font-mono text-xs text-fg-muted" aria-live="polite" title={saveError ?? undefined}>
            {saveState === 'saving'
              ? 'Saving…'
              : saveState === 'unsaved'
                ? 'Unsaved changes'
                : saveState === 'error'
                  ? 'Save failed'
                  : 'Saved to Supabase'}
          </span>

          {saveState === 'error' ? (
            <button
              type="button"
              onClick={() => void performAutosave()}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] px-2 text-xs font-medium text-[var(--cs-danger)] hover:opacity-90"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry Save
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-fg-secondary">
            <span className="font-mono text-[11px]">Stage</span>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as PipelineStage)}
              aria-label="Internal production stage"
              className="h-9 rounded-xl border border-line bg-canvas px-2.5 text-xs font-medium text-fg focus:border-accent focus:outline-none"
            >
              {ALL_INTERNAL_STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs text-fg-secondary">
            <span className="font-mono text-[11px]">Planned</span>
            <input
              type="date"
              value={publishAt}
              onChange={(e) => setPublishAt(e.target.value)}
              aria-label="Planned publish date"
              className="h-9 rounded-xl border border-line bg-canvas px-2.5 font-mono text-xs text-fg focus:border-accent focus:outline-none"
            />
          </label>

          <button
            type="button"
            disabled={driveSyncing}
            onClick={() => void handleSyncToDrive()}
            title={driveError || 'Sync Idea & Script Markdown to Google Drive'}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              driveStatus === 'error'
                ? 'border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] text-[var(--cs-danger)]'
                : driveStatus === 'synced'
                  ? 'border-accent/40 bg-accent-soft text-accent'
                  : 'border-line bg-canvas text-fg-secondary hover:border-accent/60 hover:text-fg'
            }`}
          >
            <FolderSync className={`h-3.5 w-3.5 ${driveSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {driveSyncing
              ? 'Syncing Drive…'
              : driveStatus === 'error'
                ? 'Drive Retry'
                : driveStatus === 'synced'
                  ? 'Drive Synced'
                  : 'Sync Drive'}
          </button>

          {driveIdeaUrl ? (
            <a
              href={driveIdeaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-line bg-canvas px-2.5 text-xs text-fg-secondary hover:text-accent"
            >
              Idea .md
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : null}

          {driveScriptUrl ? (
            <a
              href={driveScriptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-line bg-canvas px-2.5 text-xs text-fg-secondary hover:text-accent"
            >
              Script .md
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : null}

          <button
            type="button"
            onClick={() => void handleToggleArchive()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 text-xs font-medium text-fg-secondary transition-colors hover:border-accent/60 hover:text-fg"
          >
            {idea.is_archived ? (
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

          <button
            type="button"
            onClick={() => setDeleteConfirmOpen(true)}
            aria-label="Delete idea"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 text-xs font-medium text-fg-secondary transition-colors hover:border-[var(--cs-danger)]/60 hover:text-[var(--cs-danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </button>
        </div>
      </div>

      {deleteConfirmOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-idea-title"
          className="rounded-2xl border border-[var(--cs-danger)]/40 bg-surface p-4"
        >
          <p id="delete-idea-title" className="text-sm font-semibold text-fg">
            Permanently delete this idea?
          </p>
          <p className="mt-1 text-xs text-fg-secondary">
            This permanently deletes &ldquo;{workingTitle || title || 'this idea'}&rdquo; and its script
            version history from Supabase. If you only want to hide it, use Archive instead.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteIdea()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--cs-danger)] px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {deleting ? 'Deleting…' : 'Confirm Permanent Delete'}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteConfirmOpen(false)}
              className="inline-flex h-9 items-center rounded-xl border border-line bg-canvas px-3.5 text-xs font-medium text-fg hover:bg-surface-elevated"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div>
          <label
            htmlFor="working-title-input"
            className="flex items-center justify-between text-xs font-medium text-fg-secondary"
          >
            <span>Working Title (internal idea name)</span>
            <span className="font-mono text-[11px] text-fg-muted">working_title</span>
          </label>
          <input
            id="working-title-input"
            type="text"
            value={workingTitle}
            onChange={(e) => setWorkingTitle(e.target.value)}
            placeholder="Internal concept name..."
            className="mt-1.5 h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm font-medium text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="youtube-title-input"
            className="flex items-center justify-between text-xs font-medium text-fg-secondary"
          >
            <span>Main YouTube Title (public video title)</span>
            <span className="font-mono text-[11px] text-fg-muted">title</span>
          </label>
          <input
            id="youtube-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Public YouTube title..."
            className="mt-1.5 h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-base font-semibold text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="youtube-description-input"
            className="flex items-center justify-between text-xs font-medium text-fg-secondary"
          >
            <span>Description (public YouTube description)</span>
            <span className="font-mono text-[11px] text-fg-muted">description</span>
          </label>
          <textarea
            id="youtube-description-input"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Write the public YouTube video description..."
            className="mt-1.5 w-full rounded-xl border border-line bg-canvas p-3.5 text-sm leading-relaxed text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
          />
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-line-subtle pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-fg">Script Editor</h2>
            <p className="mt-0.5 font-mono text-xs text-fg-muted">
              {wordCount} words · {scriptBody.length} chars · {versions.length} saved version
              {versions.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-line bg-canvas p-1">
              <button
                type="button"
                onClick={() => setEditorMode('write')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  editorMode === 'write'
                    ? 'bg-accent text-accent-foreground'
                    : 'text-fg-secondary hover:text-fg'
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Write
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('preview')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  editorMode === 'preview'
                    ? 'bg-accent text-accent-foreground'
                    : 'text-fg-secondary hover:text-fg'
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Preview
              </button>
            </div>

            <button
              type="button"
              onClick={() => setHistoryOpen((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                historyOpen
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-canvas text-fg-secondary hover:text-fg'
              }`}
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Versions ({versions.length})
            </button>

            <button
              type="button"
              onClick={() => void handleCopyScript()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 text-xs font-medium text-fg-secondary transition-colors hover:text-fg"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 text-xs font-medium text-fg-secondary transition-colors hover:text-fg"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              .md
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-subtle bg-surface-elevated/50 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-secondary">
              <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Script AI
            </span>
            {(
              [
                { label: 'Generate Draft', task: 'scriptDraft' },
                { label: 'Improve', task: 'improveText' },
                { label: 'Analyze', task: 'scriptAnalyze' },
              ] as const
            ).map((action) => (
              <button
                key={action.task}
                type="button"
                disabled={aiLoading}
                onClick={async () => {
                  setAiLoading(true);
                  setAiNotice(null);
                  try {
                    const res = await runAiTask(action.task, {
                      workingTitle,
                      title,
                      description,
                      scriptBody,
                    });
                    if (action.task === 'scriptAnalyze') {
                      setAiNotice(res.text);
                    } else {
                      setScriptBody(res.text);
                      setAiNotice(`Updated script via ${res.provider} (${res.model}).`);
                    }
                  } catch (err) {
                    setAiNotice(
                      err instanceof Error ? err.message : 'AI request failed.'
                    );
                  } finally {
                    setAiLoading(false);
                  }
                }}
                className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:text-accent disabled:opacity-60"
              >
                {aiLoading ? 'Working…' : action.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={versionLabel}
              onChange={(e) => setVersionLabel(e.target.value)}
              placeholder="Version label (optional)"
              aria-label="Version snapshot label"
              className="h-8 w-44 rounded-lg border border-line bg-surface px-2.5 text-xs text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSaveVersion()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Save Version
            </button>
          </div>
        </div>

        {aiNotice && (
          <div
            role="status"
            className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent-soft px-3.5 py-2 text-xs text-fg"
          >
            <span>{aiNotice}</span>
            <button
              type="button"
              onClick={() => setAiNotice(null)}
              aria-label="Dismiss AI notice"
              className="rounded p-0.5 text-fg-secondary hover:text-fg"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {historyOpen && (
          <div className="mt-4 rounded-xl border border-line bg-canvas p-3.5">
            <div className="flex items-center justify-between pb-2.5">
              <p className="text-xs font-semibold text-fg">Version history</p>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="text-xs text-fg-muted hover:text-fg"
              >
                Close
              </button>
            </div>
            {versions.length === 0 ? (
              <p className="text-xs text-fg-secondary">
                No saved snapshots yet. Click Save Version to create v1.
              </p>
            ) : (
              <div className="space-y-2">
                {versions.map((ver) => {
                  const isComparing = compareVersionId === ver.id;
                  return (
                    <div
                      key={ver.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-subtle bg-surface px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-fg">
                          v{ver.version}
                          {ver.label ? ` — ${ver.label}` : ''}
                        </p>
                        <p className="font-mono text-[11px] text-fg-muted">
                          {ver.source} · {new Date(ver.created_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCompareVersionId((prev) => (prev === ver.id ? null : ver.id))
                          }
                          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                            isComparing
                              ? 'border-accent bg-accent-soft text-accent'
                              : 'border-line bg-canvas text-fg-secondary hover:border-accent/60 hover:text-fg'
                          }`}
                        >
                          <GitCompare className="h-3 w-3" aria-hidden="true" />
                          {isComparing ? 'Hide Diff' : 'Compare'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRestoreVersion(ver)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 text-xs font-medium text-fg hover:border-accent/60 hover:text-accent"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          Restore
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {comparedVersion && scriptDiff ? (
              <div className="mt-3 rounded-xl border border-line bg-surface p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                  <p className="text-xs font-semibold text-fg">
                    Diff: v{comparedVersion.version} → Current Editor
                  </p>
                  <p className="font-mono text-[11px] text-fg-secondary">
                    +{scriptDiff.added} added · -{scriptDiff.removed} removed ·{' '}
                    {scriptDiff.unchanged} unchanged
                  </p>
                </div>
                <div className="max-h-60 overflow-y-auto rounded-lg border border-line-subtle bg-canvas p-2 font-mono text-xs">
                  {scriptDiff.lines.map((line, idx) => (
                    <div
                      key={idx}
                      className={`whitespace-pre-wrap px-2 py-0.5 ${
                        line.kind === 'added'
                          ? 'bg-emerald-500/10 text-emerald-500'
                          : line.kind === 'removed'
                            ? 'bg-[var(--cs-danger-soft)] text-[var(--cs-danger)]'
                            : 'text-fg-secondary'
                      }`}
                    >
                      {line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '- ' : '  '}
                      {line.text || ' '}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}

        <div className="mt-4">
          {editorMode === 'write' ? (
            <textarea
              rows={18}
              value={scriptBody}
              onChange={(e) => setScriptBody(e.target.value)}
              placeholder="# Script Title&#10;&#10;Write your script in Markdown..."
              aria-label="Markdown script editor"
              className="w-full rounded-xl border border-line bg-canvas p-4 text-sm leading-relaxed text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none"
            />
          ) : (
            <div className="min-h-[360px] rounded-xl border border-line bg-canvas p-5">
              {scriptBody.trim() ? (
                <div className="space-y-3 text-sm leading-relaxed text-fg-secondary [&_a]:text-accent [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-accent/50 [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-surface [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:text-lg [&_h1]:font-semibold [&_h1]:text-fg [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-fg [&_h3]:mt-3 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-fg [&_li]:ml-5 [&_ol]:list-decimal [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-line [&_pre]:bg-surface [&_pre]:p-3 [&_strong]:font-semibold [&_strong]:text-fg [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-line [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-line [&_th]:bg-surface [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold [&_th]:text-fg [&_ul]:list-disc">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{scriptBody}</ReactMarkdown>
                </div>
              ) : (
                <p className="text-sm text-fg-muted">Nothing to preview yet.</p>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
