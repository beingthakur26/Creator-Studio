'use client';

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileArchive,
  FolderSync,
  History,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { createSupabaseRepositories } from '@/data/supabase/repositories';
import {
  parseNotionExportFiles,
  type NotionImportResult,
  type NotionParseProgress,
} from '@/lib/notion/notionImportParser';
import {
  DEFAULT_PLANNED_DATE_MODE,
  analyzeNotionExport,
  getDefaultPlanWindow,
  type ImportPlan,
} from '@/lib/notion/notionTemplateV1';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { emitWorkspaceUpdated } from '@/lib/workspaceEvents';
import {
  applyNotionImportToSupabase,
  dbVideosToAnalyzerVideos,
  listImportBatches,
  undoNotionImportBatch,
  type ApplyNotionImportResult,
  type ImportBatchRecord,
} from '@/services/notion/supabaseImport';

interface ChannelImportClientProps {
  channelId: string;
}

export function ChannelImportClient({ channelId }: ChannelImportClientProps) {
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState<NotionParseProgress | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [parsed, setParsed] = useState<NotionImportResult | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [applying, setApplying] = useState(false);
  const [applyResult, setApplyResult] = useState<ApplyNotionImportResult | null>(null);
  const [driveSyncMsg, setDriveSyncMsg] = useState<string | null>(null);
  const [syncingDrive, setSyncingDrive] = useState(false);

  const [batches, setBatches] = useState<ImportBatchRecord[]>([]);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBatches = useCallback(async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      const rows = await listImportBatches(supabase, channelId);
      setBatches(rows);
    } catch {
      // Non-fatal on initial load
    }
  }, [channelId]);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const processFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      setParsing(true);
      setError(null);
      setApplyResult(null);
      setDriveSyncMsg(null);
      setFileName(list.map((f) => f.name).join(', ').slice(0, 180));

      try {
        const parsedResult = await parseNotionExportFiles(list, setProgress);
        const supabase = createSupabaseBrowserClient();
        const repos = createSupabaseRepositories(supabase);
        const [channel, existingVideos] = await Promise.all([
          repos.channels.get(channelId),
          repos.videos.listByChannel(channelId),
        ]);

        if (!channel) {
          throw new Error('Channel not found.');
        }

        const win = getDefaultPlanWindow();
        const analyzerVideos = dbVideosToAnalyzerVideos(existingVideos);

        const nextPlan = analyzeNotionExport(parsedResult, {
          channel: {
            name: channel.name,
            pillars: channel.pillars ?? [],
            language: channel.language,
          },
          existingVideos: analyzerVideos,
          plannedDateMode: DEFAULT_PLANNED_DATE_MODE,
          planWindowStart: win.start,
          planWindowEnd: win.end,
        });

        setParsed(parsedResult);
        setPlan(nextPlan);
        setSelectedIds(
          new Set(
            nextPlan.items
              .filter((item) => item.action !== 'skip')
              .map((item) => item.id)
          )
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to parse Notion export.');
      } finally {
        setParsing(false);
        setProgress(null);
      }
    },
    [channelId]
  );

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void processFiles(e.target.files);
    }
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files) {
      void processFiles(e.dataTransfer.files);
    }
  };

  const reviewItems = useMemo(() => {
    if (!plan) return [];
    return plan.items.filter(
      (i) =>
        i.destination === 'videos' ||
        i.destination === 'scripts' ||
        i.destination === 'channel_notes'
    );
  }, [plan]);

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApplyImport = async () => {
    if (!plan || applying) return;
    setApplying(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const result = await applyNotionImportToSupabase(supabase, {
        channelId,
        fileName: fileName || 'notion-export',
        plan,
        selectedIds,
      });
      setApplyResult(result);
      emitWorkspaceUpdated();
      await loadBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply Notion import.');
    } finally {
      setApplying(false);
    }
  };

  const handleSyncImportedToDrive = async () => {
    if (!applyResult || applyResult.createdVideoIds.length === 0 || syncingDrive) return;
    setSyncingDrive(true);
    setDriveSyncMsg(null);
    let okCount = 0;
    let failCount = 0;
    for (const vid of applyResult.createdVideoIds) {
      const res = await fetch('/api/integrations/drive/sync-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: vid }),
      });
      if (res.ok) okCount += 1;
      else failCount += 1;
    }
    setSyncingDrive(false);
    setDriveSyncMsg(
      `Drive sync complete: ${okCount} synced${failCount > 0 ? `, ${failCount} failed` : ''}.`
    );
  };

  const handleUndoBatch = async (batchId: string) => {
    setUndoingId(batchId);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      await undoNotionImportBatch(supabase, channelId, batchId);
      emitWorkspaceUpdated();
      await loadBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Undo failed.');
    } finally {
      setUndoingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={`/channel/${channelId}/ideas`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-secondary hover:text-fg"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Ideas
          </Link>
          <h2 className="mt-1 text-lg font-semibold text-fg">Import from Notion</h2>
          <p className="text-xs text-fg-secondary">
            Upload a Notion ZIP, CSV, or Markdown export. Review duplicates and unmapped fields before applying.
          </p>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] p-4 text-xs text-fg"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cs-danger)]" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Upload Dropzone */}
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface px-6 py-10 text-center transition-colors hover:border-accent/60 hover:bg-surface-elevated/40"
      >
        <input
          type="file"
          multiple
          accept=".zip,.csv,.md,.markdown"
          onChange={handleFileInput}
          className="sr-only"
        />
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <Upload className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="mt-3 text-sm font-semibold text-fg">
          {parsing
            ? `Parsing ${progress?.currentFile ?? 'export'}…`
            : 'Drop Notion .zip, .csv, or .md export here'}
        </p>
        <p className="mt-1 text-xs text-fg-secondary">
          Or click to browse files from your computer
        </p>
      </label>

      {/* Apply Success Banner */}
      {applyResult ? (
        <section className="rounded-2xl border border-accent/40 bg-accent-soft p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
              <div>
                <p className="text-sm font-semibold text-fg">Notion import applied</p>
                <p className="mt-0.5 font-mono text-xs text-fg-secondary">
                  {applyResult.createdVideoIds.length} created ·{' '}
                  {applyResult.mergedVideoIds.length} merged ·{' '}
                  {applyResult.createdScriptCount} scripts ·{' '}
                  {applyResult.createdNoteCount} notes
                </p>
              </div>
            </div>

            {applyResult.createdVideoIds.length > 0 ? (
              <button
                type="button"
                disabled={syncingDrive}
                onClick={() => void handleSyncImportedToDrive()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
              >
                <FolderSync className={`h-3.5 w-3.5 ${syncingDrive ? 'animate-spin' : ''}`} />
                {syncingDrive ? 'Syncing to Drive…' : 'Sync Imported Ideas to Drive'}
              </button>
            ) : null}
          </div>

          {driveSyncMsg ? (
            <p className="mt-3 font-mono text-xs text-fg">{driveSyncMsg}</p>
          ) : null}
          {applyResult.errors.length > 0 ? (
            <ul className="mt-3 list-disc pl-5 text-xs text-[var(--cs-danger)]">
              {applyResult.errors.slice(0, 5).map((e, idx) => (
                <li key={idx}>{e}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {/* Review Preview */}
      {plan && parsed ? (
        <section className="space-y-4 rounded-2xl border border-line bg-surface p-5">
          <div className="flex flex-col gap-3 border-b border-line-subtle pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-fg">Import Preview</h3>
              <p className="mt-0.5 font-mono text-xs text-fg-secondary">
                {parsed.counts.databases} database(s) · {parsed.counts.rows} row(s) ·{' '}
                {parsed.counts.pages} page(s) · {selectedIds.size} selected
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    new Set(
                      reviewItems
                        .filter((i) => i.action !== 'skip')
                        .map((i) => i.id)
                    )
                  )
                }
                className="rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated"
              >
                Select Valid
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-elevated"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={applying || selectedIds.size === 0}
                onClick={() => void handleApplyImport()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"
              >
                <FileArchive className="h-3.5 w-3.5" />
                {applying ? 'Applying…' : `Apply Import (${selectedIds.size})`}
              </button>
            </div>
          </div>

          {/* Unmapped Columns & Warnings */}
          {(plan.columnsNotMapped.length > 0 || plan.warnings.length > 0) && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-fg">
              <p className="font-semibold">Warnings &amp; Unmapped Fields</p>
              {plan.columnsNotMapped.map((u, idx) => (
                <p key={idx} className="mt-1 text-fg-secondary">
                  <span className="font-mono text-fg">{u.databaseName}</span> unmapped columns:{' '}
                  {u.columns.join(', ')}
                </p>
              ))}
              {plan.warnings.slice(0, 5).map((w) => (
                <p key={w.id} className="mt-1 text-fg-secondary">
                  • {w.message}
                </p>
              ))}
            </div>
          )}

          {/* Items Table */}
          <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
            {reviewItems.length === 0 ? (
              <p className="py-6 text-center text-xs text-fg-secondary">
                No importable ideas, scripts, or notes were detected in this export.
              </p>
            ) : (
              reviewItems.map((item) => {
                const checked = selectedIds.has(item.id);
                return (
                  <label
                    key={item.id}
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-line-subtle bg-canvas p-3 transition-colors hover:border-accent/50"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem(item.id)}
                      className="mt-1 h-4 w-4 accent-[#0D9DA4]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-[10px] uppercase text-fg-secondary">
                          {item.destination}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono text-[10px] uppercase ${
                            item.action === 'create'
                              ? 'bg-accent-soft text-accent'
                              : item.action === 'merge'
                                ? 'bg-amber-500/15 text-amber-500'
                                : 'bg-surface text-fg-muted'
                          }`}
                        >
                          {item.action}
                        </span>
                        <span className="truncate text-sm font-medium text-fg">
                          {item.title}
                        </span>
                      </div>
                      {item.duplicateMatch ? (
                        <p className="mt-1 text-xs text-fg-secondary">
                          Matches existing video &ldquo;{item.duplicateMatch.videoTitle}&rdquo; ({item.duplicateMatch.reason})
                        </p>
                      ) : item.warnings.length > 0 ? (
                        <p className="mt-1 text-xs text-fg-secondary">{item.warnings.join(' · ')}</p>
                      ) : null}
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </section>
      ) : null}

      {/* Import History & Undo */}
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-center gap-2 border-b border-line-subtle pb-3">
          <History className="h-4 w-4 text-accent" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-fg">Import Batch History</h3>
        </div>

        {batches.length === 0 ? (
          <p className="mt-3 text-xs text-fg-secondary">No Notion imports applied to this channel yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {batches.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-subtle bg-canvas px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-fg">{b.file_name}</p>
                  <p className="font-mono text-[11px] text-fg-muted">
                    {b.status.toUpperCase()} ·{' '}
                    {b.applied_at ? b.applied_at.slice(0, 16).replace('T', ' ') : ''} ·{' '}
                    {b.counts?.createdVideos ?? 0} videos, {b.counts?.createdScripts ?? 0} scripts,{' '}
                    {b.counts?.createdNotes ?? 0} notes
                  </p>
                </div>

                {b.status === 'applied' ? (
                  <button
                    type="button"
                    disabled={undoingId === b.id}
                    onClick={() => void handleUndoBatch(b.id)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--cs-danger)]/40 bg-[var(--cs-danger-soft)] px-3 py-1 text-xs font-medium text-[var(--cs-danger)] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {undoingId === b.id ? 'Undoing…' : 'Undo Batch'}
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-fg-muted">Undone</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

