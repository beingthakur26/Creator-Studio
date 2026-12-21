import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Database,
  FileText,
  Folder,
  FolderOpen,
  History,
  Loader2,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { EmptyState, ErrorBanner } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { videoRepo } from '@/src/data/repositories';
import {
  DEFAULT_PLANNED_DATE_MODE,
  DEFAULT_PLAN_WINDOW_END,
  DEFAULT_PLAN_WINDOW_START,
  DEFAULT_STAGE_MAPPING,
  analyzeNotionExport,
  applyImportPlan,
  listImportBatchesForChannel,
  undoImportBatch,
  type ApplyImportResult,
  type ApplyProgress,
  type ImportAction,
  type PlannedDateMode,
  type StageMappingConfig,
  type TemplateDatabaseKey,
  type UndoProgress,
} from '@/src/import';
import {
  DATABASE_PREVIEW_ROWS,
  PAGE_PREVIEW_CHARS,
  parseNotionExportFiles,
  type NotionDatabase,
  type NotionImportResult,
  type NotionPage,
  type NotionParseProgress,
  type NotionTreeNode,
  type NotionWarning,
  type NotionWarningKind,
} from '@/src/lib/notionImportParser';
import { cn } from '@/src/lib/utils';
import type { Channel, ImportBatch, Video } from '@/src/types/models';
import { NotionImportReview } from './NotionImportReview';

const WARNING_LABELS: Record<NotionWarningKind, string> = {
  large_file: 'Over 20 MB',
  empty_csv: 'Empty CSV',
  non_utf8: 'Non-UTF-8',
  duplicate_title: 'Duplicate title',
};

const WARNING_BADGE_CLASSES: Record<NotionWarningKind, string> = {
  large_file: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
  empty_csv: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
  non_utf8: 'bg-red-500/12 text-red-800 dark:text-red-300 border-red-500/30',
  duplicate_title: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30',
};

const INITIAL_LIST_LIMIT = 25;

function collectAllFolderIds(nodes: NotionTreeNode[], out = new Set<string>()): Set<string> {
  for (const node of nodes) {
    if (node.kind === 'folder') {
      out.add(node.id);
      collectAllFolderIds(node.children, out);
    }
  }
  return out;
}

function filterTree(nodes: NotionTreeNode[], query: string): NotionTreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;

  const result: NotionTreeNode[] = [];
  for (const node of nodes) {
    if (node.kind === 'folder') {
      const folderMatches = node.name.toLowerCase().includes(q);
      const filteredChildren = folderMatches ? node.children : filterTree(node.children, q);
      if (folderMatches || filteredChildren.length > 0) {
        result.push({
          ...node,
          children: filteredChildren,
        });
      }
    } else if (node.name.toLowerCase().includes(q)) {
      result.push(node);
    }
  }
  return result;
}

function DatabasePreviewCard({ database }: { database: NotionDatabase }) {
  const previewRows = database.rows.slice(0, DATABASE_PREVIEW_ROWS);
  const remaining = Math.max(0, database.rows.length - previewRows.length);

  return (
    <article
      id={`preview-${database.id}`}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {database.name}
            </h4>
            {database.nonUtf8 && (
              <span className="inline-flex items-center rounded border border-red-500/30 bg-red-500/12 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-300 shrink-0">
                Non-UTF-8
              </span>
            )}
          </div>
          {database.folderPath.length > 0 && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {database.folderPath.join(' / ')}
            </p>
          )}
        </div>
        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
          {database.headers.length} col{database.headers.length === 1 ? '' : 's'} ·{' '}
          {database.rows.length.toLocaleString()} row{database.rows.length === 1 ? '' : 's'}
        </p>
      </div>

      {database.headers.length === 0 ? (
        <p className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
          Empty CSV — no header columns found.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/20">
                {database.headers.map((header) => (
                  <th
                    key={header}
                    scope="col"
                    className="px-3 py-2 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {previewRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={database.headers.length}
                    className="px-3 py-3 text-slate-500 dark:text-slate-400"
                  >
                    No data rows in this CSV.
                  </td>
                </tr>
              ) : (
                previewRows.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    {database.headers.map((header) => (
                      <td
                        key={header}
                        className="px-3 py-2 text-slate-600 dark:text-slate-300 max-w-[240px] truncate"
                        title={row[header] || ''}
                      >
                        {row[header] || <span className="text-slate-300 dark:text-slate-600">—</span>}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {remaining > 0 && (
            <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800/70 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Showing first {DATABASE_PREVIEW_ROWS} of {database.rows.length.toLocaleString()} rows ({remaining.toLocaleString()} more hidden in preview)
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function PagePreviewCard({ page }: { page: NotionPage }) {
  const isTruncated = page.bodyText.length > PAGE_PREVIEW_CHARS;

  return (
    <article
      id={`preview-${page.id}`}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-2.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {page.title}
            </h4>
            {page.nonUtf8 && (
              <span className="inline-flex items-center rounded border border-red-500/30 bg-red-500/12 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-300 shrink-0">
                Non-UTF-8
              </span>
            )}
          </div>
          {page.folderPath.length > 0 && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {page.folderPath.join(' / ')}
            </p>
          )}
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
          {page.bodyText.length.toLocaleString()} chars
        </span>
      </div>

      {page.properties.length > 0 && (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 px-3 py-2 text-xs">
          {page.properties.map((prop, idx) => (
            <div key={`${prop.key}-${idx}`} className="flex items-baseline gap-1.5 min-w-0">
              <dt className="font-medium text-slate-500 dark:text-slate-400 shrink-0">
                {prop.key}:
              </dt>
              <dd className="text-slate-800 dark:text-slate-200 truncate" title={prop.value}>
                {prop.value || '—'}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {page.previewText ? (
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">
          {page.previewText}
          {isTruncated && <span className="text-slate-400 dark:text-slate-500">…</span>}
        </p>
      ) : (
        <p className="text-xs text-slate-400 dark:text-slate-500 italic">No body text.</p>
      )}
    </article>
  );
}

function WarningsPanel({ warnings }: { warnings: NotionWarning[] }) {
  const [showAll, setShowAll] = useState(false);
  if (warnings.length === 0) return null;

  const visible = showAll ? warnings : warnings.slice(0, 10);
  const remaining = warnings.length - visible.length;

  return (
    <section
      aria-label="Import warnings"
      className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {warnings.length} warning{warnings.length === 1 ? '' : 's'} detected
          </span>
        </div>
        {warnings.length > 10 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="text-xs font-medium text-amber-800 dark:text-amber-300 underline underline-offset-2 hover:opacity-80"
          >
            {showAll ? 'Show fewer' : `Show all ${warnings.length}`}
          </button>
        )}
      </div>

      <ul className="space-y-1.5 text-xs">
        {visible.map((warn) => (
          <li
            key={warn.id}
            className="flex flex-wrap items-baseline gap-2 text-amber-950 dark:text-amber-100"
          >
            <span
              className={cn(
                'inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap shrink-0',
                WARNING_BADGE_CLASSES[warn.kind]
              )}
            >
              {WARNING_LABELS[warn.kind]}
            </span>
            <span className="font-mono text-[11px] text-amber-800 dark:text-amber-300 break-all">
              {warn.path}
            </span>
            <span className="text-amber-900/90 dark:text-amber-200/90">{warn.message}</span>
          </li>
        ))}
      </ul>

      {remaining > 0 && (
        <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
          {remaining} more warning{remaining === 1 ? '' : 's'} hidden.
        </p>
      )}
    </section>
  );
}

function TreeNodeRow({
  node,
  depth,
  expandedFolders,
  selectedId,
  onToggleFolder,
  onSelectItem,
}: {
  node: NotionTreeNode;
  depth: number;
  expandedFolders: Set<string>;
  selectedId: string | null;
  onToggleFolder: (id: string) => void;
  onSelectItem: (node: Extract<NotionTreeNode, { kind: 'database' | 'page' }>) => void;
}) {
  if (node.kind === 'folder') {
    const isExpanded = expandedFolders.has(node.id);
    return (
      <li>
        <button
          type="button"
          onClick={() => onToggleFolder(node.id)}
          aria-expanded={isExpanded}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          className="w-full flex items-center gap-1.5 py-1.5 pr-2 rounded-md text-left text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
        >
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          )}
          {isExpanded ? (
            <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate flex-1">{node.name}</span>
          <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
            {node.databaseCount + node.pageCount}
          </span>
        </button>
        {isExpanded && node.children.length > 0 && (
          <ul>
            {node.children.map((child) => (
              <TreeNodeRow
                key={child.id}
                node={child}
                depth={depth + 1}
                expandedFolders={expandedFolders}
                selectedId={selectedId}
                onToggleFolder={onToggleFolder}
                onSelectItem={onSelectItem}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  const itemId = node.kind === 'database' ? node.database.id : node.page.id;
  const isSelected = selectedId === itemId;

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelectItem(node)}
        style={{ paddingLeft: `${depth * 14 + 26}px` }}
        className={cn(
          'w-full flex items-center gap-1.5 py-1.5 pr-2 rounded-md text-left text-xs transition-colors',
          isSelected
            ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300 font-medium'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
        )}
      >
        {node.kind === 'database' ? (
          <Database className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
        ) : (
          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        )}
        <span className="truncate flex-1">{node.name}</span>
        {node.kind === 'database' && (
          <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
            {node.database.rows.length}
          </span>
        )}
      </button>
    </li>
  );
}

function formatBatchDate(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ImportHistoryPanel({
  batches,
  loading,
  error,
  undoingBatchId,
  undoProgress,
  onConfirmUndo,
}: {
  batches: ImportBatch[];
  loading: boolean;
  error: string | null;
  undoingBatchId: string | null;
  undoProgress: UndoProgress | null;
  onConfirmUndo: (batch: ImportBatch) => Promise<void>;
}) {
  const [confirmingBatch, setConfirmingBatch] = useState<ImportBatch | null>(null);
  const [confirmText, setConfirmText] = useState('');

  const canConfirm = confirmText.trim().toUpperCase() === 'UNDO';

  async function handleSubmitUndo() {
    if (!confirmingBatch || !canConfirm) return;
    const target = confirmingBatch;
    setConfirmingBatch(null);
    setConfirmText('');
    await onConfirmUndo(target);
  }

  return (
    <section
      aria-label="Import history"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Import history
          </h2>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {batches.length} batch{batches.length === 1 ? '' : 'es'}
        </span>
      </div>

      {error && (
        <div className="p-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {undoingBatchId && undoProgress && (
        <div
          aria-live="polite"
          className="px-4 py-3 border-b border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-amber-900 dark:text-amber-200">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              {undoProgress.label}
            </span>
            <span className="font-mono tabular-nums text-amber-800 dark:text-amber-300">
              {undoProgress.done} / {Math.max(1, undoProgress.total)}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-amber-200/70 dark:bg-amber-900/40 overflow-hidden">
            <div
              className="h-full bg-amber-600 dark:bg-amber-500 transition-all duration-150"
              style={{
                width: `${
                  undoProgress.total > 0
                    ? Math.max(5, Math.min(100, Math.round((undoProgress.done / undoProgress.total) * 100)))
                    : 15
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {loading ? (
        <div className="px-4 py-6 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          Loading import history…
        </div>
      ) : batches.length === 0 ? (
        <p className="px-4 py-6 text-xs text-slate-500 dark:text-slate-400">
          No Notion imports have been applied to this channel yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
                <th scope="col" className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  Date
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-300">
                  File name
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  Counts
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  Status
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-300 text-right whitespace-nowrap">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {batches.map((b) => {
                const counts = b.counts || {};
                const created = counts.created ?? 0;
                const merged = counts.merged ?? 0;
                const skipped = counts.skipped ?? 0;
                const failed = counts.failed ?? 0;
                const isUndoing = undoingBatchId === b.id;

                return (
                  <tr key={b.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatBatchDate(b.appliedAt || b.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-900 dark:text-slate-100 max-w-[260px] truncate" title={b.fileName}>
                      {b.fileName}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {created} created · {merged} merged · {skipped} skipped
                      {failed > 0 && (
                        <span className="text-red-600 dark:text-red-400"> · {failed} failed</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={cn(
                          'inline-flex rounded px-2 py-0.5 text-[11px] font-medium',
                          b.status === 'applied'
                            ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300'
                            : 'bg-slate-500/12 text-slate-600 dark:text-slate-400'
                        )}
                      >
                        {b.status === 'applied' ? 'Applied' : 'Undone'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {b.status === 'applied' ? (
                        <button
                          type="button"
                          disabled={Boolean(undoingBatchId)}
                          onClick={() => {
                            setConfirmingBatch(b);
                            setConfirmText('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                        >
                          {isUndoing ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          )}
                          Undo
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                          {b.undoneAt ? formatBatchDate(b.undoneAt) : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Typed confirmation modal for Undo */}
      {confirmingBatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="undo-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 shadow-xl space-y-4">
            <div className="space-y-1">
              <h3 id="undo-dialog-title" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Undo Notion import?
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                This will permanently delete every document created by{' '}
                <strong className="font-medium text-slate-900 dark:text-slate-100">
                  {confirmingBatch.fileName}
                </strong>{' '}
                ({formatBatchDate(confirmingBatch.appliedAt || confirmingBatch.createdAt)}) across videos, scripts, competitors, notes, thumbnails, and assets, and restore fields saved from before any merges.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="undo-confirm-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Type <code className="font-mono font-semibold">UNDO</code> to confirm
              </label>
              <input
                id="undo-confirm-input"
                type="text"
                autoFocus
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="UNDO"
                className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmingBatch(null);
                  setConfirmText('');
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canConfirm}
                onClick={() => void handleSubmitUndo()}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Confirm undo
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function ChannelImportPage({ channel }: { channel: Channel }) {
  const { refreshAll, notify } = useStudio();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState<NotionParseProgress | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<NotionImportResult | null>(null);

  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [treeSearch, setTreeSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<{ kind: 'database' | 'page'; id: string } | null>(null);
  const [showAllDbs, setShowAllDbs] = useState(false);
  const [showAllPages, setShowAllPages] = useState(false);

  // Analysis / review state (read-only: existing videos read from Firestore, zero writes)
  const [step, setStep] = useState<'preview' | 'review'>('preview');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [existingVideos, setExistingVideos] = useState<Video[] | null>(null);
  const [manualDbAssignments, setManualDbAssignments] = useState<
    Record<string, TemplateDatabaseKey | ''>
  >({});
  const [plannedDateMode, setPlannedDateMode] = useState<PlannedDateMode>(DEFAULT_PLANNED_DATE_MODE);
  const [planWindowStart, setPlanWindowStart] = useState(() => DEFAULT_PLAN_WINDOW_START);
  const [planWindowEnd, setPlanWindowEnd] = useState(() => DEFAULT_PLAN_WINDOW_END);
  const [dateOverrides, setDateOverrides] = useState<Record<string, string | null>>({});
  const [scriptVideoOverrides, setScriptVideoOverrides] = useState<Record<string, string>>({});
  const [batchTagOverrides, setBatchTagOverrides] = useState<Record<string, string>>({});
  const [applyNotionLanguage, setApplyNotionLanguage] = useState(false);
  const [stageMapping, setStageMapping] = useState<StageMappingConfig>(DEFAULT_STAGE_MAPPING);
  const [extraNotePageIds, setExtraNotePageIds] = useState<Set<string>>(new Set());
  const [chosenScriptByGroup, setChosenScriptByGroup] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionInitialized, setSelectionInitialized] = useState(false);
  const [actionOverrides, setActionOverrides] = useState<Record<string, ImportAction>>({});

  // Apply & Undo state
  const [applying, setApplying] = useState(false);
  const [applyProgress, setApplyProgress] = useState<ApplyProgress | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyImportResult | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);

  const [importBatches, setImportBatches] = useState<ImportBatch[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [batchesError, setBatchesError] = useState<string | null>(null);
  const [undoingBatchId, setUndoingBatchId] = useState<string | null>(null);
  const [undoProgress, setUndoProgress] = useState<UndoProgress | null>(null);

  const loadImportBatches = useCallback(async () => {
    setLoadingBatches(true);
    setBatchesError(null);
    try {
      const rows = await listImportBatchesForChannel(channel.id);
      setImportBatches(rows);
    } catch (err: unknown) {
      setBatchesError(
        err instanceof Error ? err.message : 'Failed to load import history.'
      );
    } finally {
      setLoadingBatches(false);
    }
  }, [channel.id]);

  useEffect(() => {
    void loadImportBatches();
  }, [loadImportBatches]);

  const importPlan = useMemo(() => {
    if (step !== 'review' || !result || !existingVideos) return null;
    return analyzeNotionExport(result, {
      channel,
      existingVideos,
      manualDbAssignments,
      plannedDateMode,
      planWindowStart,
      planWindowEnd,
      dateOverrides,
      scriptVideoOverrides,
      batchTagOverrides,
      applyNotionLanguage,
      stageMapping,
      extraNotePageIds: Array.from(extraNotePageIds),
      chosenScriptByGroup,
    });
  }, [
    step,
    result,
    existingVideos,
    channel,
    manualDbAssignments,
    plannedDateMode,
    planWindowStart,
    planWindowEnd,
    dateOverrides,
    scriptVideoOverrides,
    batchTagOverrides,
    applyNotionLanguage,
    stageMapping,
    extraNotePageIds,
    chosenScriptByGroup,
  ]);

  const filteredTree = useMemo(
    () => (result ? filterTree(result.tree, treeSearch) : []),
    [result, treeSearch]
  );

  const selectedDatabase = useMemo(() => {
    if (!result || selectedItem?.kind !== 'database') return null;
    return result.databases.find((db) => db.id === selectedItem.id) || null;
  }, [result, selectedItem]);

  const selectedPage = useMemo(() => {
    if (!result || selectedItem?.kind !== 'page') return null;
    return result.pages.find((pg) => pg.id === selectedItem.id) || null;
  }, [result, selectedItem]);

  const ignoredSummary = useMemo(() => {
    if (!result) return '';
    return Object.entries(result.ignoredByExtension)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([ext, count]) => `${count} ${ext}`)
      .join(', ');
  }, [result]);

  async function processFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setParsing(true);
    setParseError(null);
    setProgress({ phase: 'reading_zip', processed: 0, total: files.length, currentFile: files[0].name });

    try {
      const parsed = await parseNotionExportFiles(files, setProgress, controller.signal);
      setResult(parsed);
      setExpandedFolders(collectAllFolderIds(parsed.tree));
      setTreeSearch('');
      setSelectedItem(null);
      setShowAllDbs(false);
      setShowAllPages(false);
      setStep('preview');
      setAnalyzeError(null);
      setManualDbAssignments({});
      setPlannedDateMode(DEFAULT_PLANNED_DATE_MODE);
      setDateOverrides({});
      setScriptVideoOverrides({});
      setBatchTagOverrides({});
      setApplyNotionLanguage(false);
      setSelectionInitialized(false);
      setActionOverrides({});
      setExtraNotePageIds(new Set());
      setChosenScriptByGroup({});
      setApplyResult(null);
      setApplyError(null);
      setApplyProgress(null);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setParseError(null);
      } else {
        setParseError(err instanceof Error ? err.message : 'Failed to parse Notion export.');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setParsing(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files.length > 0) {
      void processFiles(e.target.files);
    }
    e.target.value = '';
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (e.currentTarget === e.target) setIsDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processFiles(e.dataTransfer.files);
    }
  }

  function handleCancel() {
    abortRef.current?.abort();
  }

  function handleClear() {
    abortRef.current?.abort();
    setResult(null);
    setProgress(null);
    setParseError(null);
    setExpandedFolders(new Set());
    setTreeSearch('');
    setSelectedItem(null);
    setStep('preview');
    setAnalyzeError(null);
    setManualDbAssignments({});
    setPlannedDateMode(DEFAULT_PLANNED_DATE_MODE);
    setDateOverrides({});
    setScriptVideoOverrides({});
    setBatchTagOverrides({});
    setApplyNotionLanguage(false);
    setSelectionInitialized(false);
    setActionOverrides({});
    setExtraNotePageIds(new Set());
    setChosenScriptByGroup({});
    setApplyResult(null);
    setApplyError(null);
    setApplyProgress(null);
  }

  async function runApply(onlyItemIds?: Set<string>, existingBatchId?: string) {
    if (!importPlan || !result || applying) return;
    setApplying(true);
    setApplyError(null);
    setApplyProgress({
      phase: 'preparing',
      label: 'Preparing Notion import…',
      completedItems: 0,
      totalItems: onlyItemIds ? onlyItemIds.size : selectedIds.size,
      batchSize: 8,
    });
    try {
      const fileName = result.sourceFiles.join(', ') || 'Notion export';
      const res = await applyImportPlan({
        channel,
        plan: importPlan,
        selectedIds,
        actionOverrides,
        applyNotionLanguage,
        fileName,
        onlyItemIds,
        existingBatchId,
        onProgress: setApplyProgress,
      });
      setApplyResult(res);
      const [freshVideos] = await Promise.all([
        videoRepo.listByChannel(channel.id),
        loadImportBatches(),
        refreshAll(),
      ]);
      setExistingVideos(freshVideos);
      if (res.failed.length > 0) {
        notify(`Import finished: ${res.created} created, ${res.merged} merged, ${res.failed.length} failed.`, 'error');
      } else {
        notify(`Import applied: ${res.created} created, ${res.merged} merged, ${res.skipped} skipped.`, 'success');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to apply Notion import.';
      setApplyError(msg);
      notify(msg, 'error');
      await loadImportBatches();
    } finally {
      setApplying(false);
      setApplyProgress(null);
    }
  }

  async function handleConfirmUndo(batch: ImportBatch) {
    if (undoingBatchId) return;
    setUndoingBatchId(batch.id);
    setUndoProgress({
      phase: 'scanning',
      label: 'Starting undo…',
      done: 0,
      total: 6,
    });
    try {
      const res = await undoImportBatch(batch, setUndoProgress);
      const [freshVideos] = await Promise.all([
        videoRepo.listByChannel(channel.id),
        loadImportBatches(),
        refreshAll(),
      ]);
      setExistingVideos(freshVideos);
      notify(
        `Undo complete: ${res.deletedCount} deleted, ${res.restoredCount} restored.`,
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to undo import batch.';
      setBatchesError(msg);
      notify(msg, 'error');
    } finally {
      setUndoingBatchId(null);
      setUndoProgress(null);
    }
  }

  async function handleContinueToAnalysis() {
    if (!result || analyzing) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      // Read-only fetch of existing channel videos for duplicate detection
      const videos = existingVideos ?? (await videoRepo.listByChannel(channel.id));
      setExistingVideos(videos);
      // Compute initial selection defaults once
      const initialPlan = analyzeNotionExport(result, {
        channel,
        existingVideos: videos,
        manualDbAssignments,
        plannedDateMode,
        planWindowStart,
        planWindowEnd,
        dateOverrides,
        scriptVideoOverrides,
        batchTagOverrides,
        applyNotionLanguage,
        stageMapping,
        extraNotePageIds: Array.from(extraNotePageIds),
        chosenScriptByGroup,
      });
      if (!selectionInitialized) {
        const defaults = new Set<string>();
        for (const item of initialPlan.items) {
          if (item.selectedByDefault && !item.blockingError) defaults.add(item.id);
        }
        setSelectedIds(defaults);
        setSelectionInitialized(true);
      }
      setStep('review');
    } catch (err: unknown) {
      setAnalyzeError(
        err instanceof Error ? err.message : 'Failed to analyze export against existing videos.'
      );
    } finally {
      setAnalyzing(false);
    }
  }

  function handleAssignCsv(databaseId: string, key: TemplateDatabaseKey | '') {
    const nextAssignments: Record<string, TemplateDatabaseKey | ''> = {
      ...manualDbAssignments,
      [databaseId]: key,
    };
    if (!key) delete nextAssignments[databaseId];
    setManualDbAssignments(nextAssignments);

    // Ensure newly introduced items from a manually assigned CSV are checked by default
    if (result && existingVideos) {
      const prevIds = new Set(importPlan?.items.map((i) => i.id) || []);
      const nextPlan = analyzeNotionExport(result, {
        channel,
        existingVideos,
        manualDbAssignments: nextAssignments,
        plannedDateMode,
        planWindowStart,
        planWindowEnd,
        dateOverrides,
        scriptVideoOverrides,
        batchTagOverrides,
        applyNotionLanguage,
        stageMapping,
        extraNotePageIds: Array.from(extraNotePageIds),
        chosenScriptByGroup,
      });
      setSelectedIds((prev) => {
        const ns = new Set(prev);
        for (const item of nextPlan.items) {
          if (!prevIds.has(item.id) && item.selectedByDefault && !item.blockingError) {
            ns.add(item.id);
          }
        }
        return ns;
      });
    }
  }

  function handleToggleExtraNotePage(pageId: string) {
    setExtraNotePageIds((prev) => {
      const next = new Set(prev);
      const noteItemId = `note_other_${pageId}`;
      if (next.has(pageId)) {
        next.delete(pageId);
        setSelectedIds((s) => {
          const ns = new Set(s);
          ns.delete(noteItemId);
          return ns;
        });
      } else {
        next.add(pageId);
        setSelectedIds((s) => {
          const ns = new Set(s);
          ns.add(noteItemId);
          return ns;
        });
      }
      return next;
    });
  }

  function handleToggleFolder(folderId: string) {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  }

  function handleSelectTreeItem(node: Extract<NotionTreeNode, { kind: 'database' | 'page' }>) {
    const id = node.kind === 'database' ? node.database.id : node.page.id;
    setSelectedItem({ kind: node.kind, id });
  }

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
      : 0;

  const progressPhaseLabel =
    progress?.phase === 'reading_zip'
      ? 'Reading zip archive…'
      : progress?.phase === 'parsing_files'
      ? 'Parsing Markdown & CSV files…'
      : progress?.phase === 'building_tree'
      ? 'Building folder tree…'
      : 'Processing…';

  const visibleDatabases = result
    ? showAllDbs
      ? result.databases
      : result.databases.slice(0, INITIAL_LIST_LIMIT)
    : [];

  const visiblePages = result
    ? showAllPages
      ? result.pages
      : result.pages.slice(0, INITIAL_LIST_LIMIT)
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1 min-w-0">
          <Link
            to={`/channel/${channel.id}/overview`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Overview
          </Link>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Import from Notion
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-2xl">
            Upload a Notion &ldquo;Markdown &amp; CSV&rdquo; export (.zip) or loose .md and .csv files to review and import them into{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">{channel.name}</span>. All mapping and writing use plain code (no AI).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {result && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Clear
            </button>
          )}
          {step === 'preview' && (
            <button
              type="button"
              disabled={!result || parsing || analyzing}
              onClick={() => void handleContinueToAnalysis()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition-colors"
            >
              {analyzing && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              {analyzing ? 'Analyzing…' : 'Continue to analysis'}
            </button>
          )}
        </div>
      </div>

      {analyzeError && <ErrorBanner message={analyzeError} />}

      {analyzing && (
        <section
          aria-live="polite"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300"
        >
          <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
          <span>Reading existing channel videos and analyzing KuroFrame Notion Template v1…</span>
        </section>
      )}

      {step === 'review' && importPlan && (
        <NotionImportReview
          channelId={channel.id}
          plan={importPlan}
          plannedDateMode={plannedDateMode}
          onPlannedDateModeChange={setPlannedDateMode}
          planWindowStart={planWindowStart}
          planWindowEnd={planWindowEnd}
          onPlanWindowChange={(start, end) => {
            setPlanWindowStart(start);
            setPlanWindowEnd(end);
          }}
          onAssignCsv={handleAssignCsv}
          dateOverrides={dateOverrides}
          onChangeDateOverride={(videoKey, date) =>
            setDateOverrides((prev) => ({ ...prev, [videoKey]: date }))
          }
          onResetDateOverride={(videoKey) =>
            setDateOverrides((prev) => {
              const next = { ...prev };
              delete next[videoKey];
              return next;
            })
          }
          scriptVideoOverrides={scriptVideoOverrides}
          onChangeScriptVideoOverride={(scriptItemId, value) =>
            setScriptVideoOverrides((prev) => ({ ...prev, [scriptItemId]: value }))
          }
          batchTagOverrides={batchTagOverrides}
          onChangeBatchTagOverride={(videoKey, value) =>
            setBatchTagOverrides((prev) => ({ ...prev, [videoKey]: value }))
          }
          applyNotionLanguage={applyNotionLanguage}
          onToggleApplyNotionLanguage={setApplyNotionLanguage}
          stageMapping={stageMapping}
          onStageMappingChange={setStageMapping}
          extraNotePageIds={extraNotePageIds}
          onToggleExtraNotePage={handleToggleExtraNotePage}
          chosenScriptByGroup={chosenScriptByGroup}
          onChooseScriptVersion={(groupKey, itemId) =>
            setChosenScriptByGroup((prev) => ({ ...prev, [groupKey]: itemId }))
          }
          selectedIds={selectedIds}
          onToggleItemSelected={(itemId) =>
            setSelectedIds((prev) => {
              const next = new Set(prev);
              if (next.has(itemId)) next.delete(itemId);
              else next.add(itemId);
              return next;
            })
          }
          onSelectAll={() => {
            const next = new Set<string>();
            for (const item of importPlan.items) {
              if (!item.blockingError) next.add(item.id);
            }
            setSelectedIds(next);
          }}
          onSelectNone={() => setSelectedIds(new Set())}
          actionOverrides={actionOverrides}
          onChangeItemAction={(itemId, action) =>
            setActionOverrides((prev) => ({ ...prev, [itemId]: action }))
          }
          onBackToPreview={() => setStep('preview')}
          applying={applying}
          applyProgress={applyProgress}
          applyResult={applyResult}
          applyError={applyError}
          onApplyImport={() => void runApply()}
          onRetryFailed={() => {
            if (!applyResult || applyResult.failed.length === 0) return;
            void runApply(
              new Set(applyResult.failed.map((f) => f.itemId)),
              applyResult.batchId
            );
          }}
        />
      )}

      {step === 'preview' && (
        <>

      {/* Upload drop zone */}
      <section aria-label="Upload Notion export">
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload a Notion Markdown & CSV zip export or loose .md and .csv files"
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            'rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
            isDragging
              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/20'
              : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-[#13161C]/70 hover:border-slate-400 dark:hover:border-slate-600'
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.md,.csv,application/zip,text/markdown,text/csv"
            multiple
            aria-label="Select Notion export files"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="mx-auto w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            {result ? 'Drop another export to replace this preview' : 'Drop your Notion export here, or click to browse'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Accepts Notion &ldquo;Markdown &amp; CSV&rdquo; archives (<code className="font-mono">.zip</code>) or loose{' '}
            <code className="font-mono">.md</code> and <code className="font-mono">.csv</code> files. Parsed entirely in your browser.
          </p>
        </div>
      </section>

      {/* Progress */}
      {parsing && progress && (
        <section
          aria-live="polite"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {progressPhaseLabel}
            </span>
            <div className="flex items-center gap-3">
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {progress.processed.toLocaleString()} / {progress.total.toLocaleString()} ({progressPct}%)
              </span>
              <button
                type="button"
                onClick={handleCancel}
                className="text-red-600 dark:text-red-400 font-medium hover:underline"
              >
                Cancel
              </button>
            </div>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-150"
              style={{ width: `${Math.max(4, progressPct)}%` }}
            />
          </div>
          {progress.currentFile && (
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
              {progress.currentFile}
            </p>
          )}
        </section>
      )}

      {parseError && <ErrorBanner message={parseError} />}

      {/* Raw Preview */}
      {result && !parsing && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Raw preview
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Loaded from {result.sourceFiles.join(', ')} (Notion 32-character IDs stripped from folder and file names).
              </p>
            </div>
          </div>

          {/* Summary KPI cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Databases</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {result.counts.databases.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Rows</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {result.counts.rows.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Pages</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {result.counts.pages.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Ignored files</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {result.counts.ignoredFiles.toLocaleString()}
              </p>
              {ignoredSummary && (
                <p className="mt-0.5 text-[11px] font-mono text-slate-400 dark:text-slate-500 truncate" title={ignoredSummary}>
                  {ignoredSummary}
                </p>
              )}
            </div>
          </div>

          <WarningsPanel warnings={result.warnings} />

          {result.counts.databases === 0 && result.counts.pages === 0 ? (
            <EmptyState
              title="No Markdown or CSV files found"
              description="Export from Notion using the Markdown & CSV format, or select loose .md and .csv files. If your archive contains a nested .zip file, unzip it first and upload the inner files."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-5 items-start">
              {/* Collapsible Tree */}
              <aside
                aria-label="Export file tree"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden lg:sticky lg:top-20"
              >
                <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Structure
                    </h3>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setExpandedFolders(collectAllFolderIds(result.tree))}
                        className="text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Expand all
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedFolders(new Set())}
                        className="text-slate-500 dark:text-slate-400 hover:underline"
                      >
                        Collapse
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={treeSearch}
                      onChange={(e) => setTreeSearch(e.target.value)}
                      placeholder="Filter tree…"
                      aria-label="Filter export tree"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D11] pl-8 pr-7 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {treeSearch && (
                      <button
                        type="button"
                        onClick={() => setTreeSearch('')}
                        aria-label="Clear tree filter"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-2 max-h-[60vh] overflow-y-auto">
                  {filteredTree.length === 0 ? (
                    <p className="px-2 py-4 text-center text-xs text-slate-400">
                      No matching items.
                    </p>
                  ) : (
                    <ul className="space-y-0.5">
                      {filteredTree.map((node) => (
                        <TreeNodeRow
                          key={node.id}
                          node={node}
                          depth={0}
                          expandedFolders={expandedFolders}
                          selectedId={selectedItem?.id || null}
                          onToggleFolder={handleToggleFolder}
                          onSelectItem={handleSelectTreeItem}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              </aside>

              {/* Previews */}
              <div className="space-y-6 min-w-0">
                {(selectedDatabase || selectedPage) && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Selected item
                      </h3>
                      <button
                        type="button"
                        onClick={() => setSelectedItem(null)}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Show all items
                      </button>
                    </div>
                    {selectedDatabase && <DatabasePreviewCard database={selectedDatabase} />}
                    {selectedPage && <PagePreviewCard page={selectedPage} />}
                  </section>
                )}

                {!selectedDatabase && !selectedPage && (
                  <>
                    {result.databases.length > 0 && (
                      <section className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                            Databases ({result.databases.length.toLocaleString()})
                          </h3>
                          {result.databases.length > INITIAL_LIST_LIMIT && (
                            <button
                              type="button"
                              onClick={() => setShowAllDbs((prev) => !prev)}
                              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {showAllDbs ? `Show first ${INITIAL_LIST_LIMIT}` : `Show all ${result.databases.length}`}
                            </button>
                          )}
                        </div>
                        <div className="space-y-3">
                          {visibleDatabases.map((db) => (
                            <DatabasePreviewCard key={db.id} database={db} />
                          ))}
                        </div>
                      </section>
                    )}

                    {result.pages.length > 0 && (
                      <section className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                            Pages ({result.pages.length.toLocaleString()})
                          </h3>
                          {result.pages.length > INITIAL_LIST_LIMIT && (
                            <button
                              type="button"
                              onClick={() => setShowAllPages((prev) => !prev)}
                              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {showAllPages ? `Show first ${INITIAL_LIST_LIMIT}` : `Show all ${result.pages.length}`}
                            </button>
                          )}
                        </div>
                        <div className="space-y-3">
                          {visiblePages.map((pg) => (
                            <PagePreviewCard key={pg.id} page={pg} />
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Footer action */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Parsed data is held in memory only. Leaving this page clears the preview.
            </p>
            <button
              type="button"
              disabled={parsing || analyzing}
              onClick={() => void handleContinueToAnalysis()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition-colors"
            >
              {analyzing && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              {analyzing ? 'Analyzing…' : 'Continue to analysis'}
            </button>
          </div>
        </div>
      )}
        </>
      )}

      {/* Import History (always visible on preview and review) */}
      <ImportHistoryPanel
        batches={importBatches}
        loading={loadingBatches}
        error={batchesError}
        undoingBatchId={undoingBatchId}
        undoProgress={undoProgress}
        onConfirmUndo={handleConfirmUndo}
      />
    </div>
  );
}
