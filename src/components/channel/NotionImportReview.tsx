import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileWarning,
  Loader2,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import { ErrorBanner } from '@/src/components/ui/Primitives';
import {
  BATCH_TAG_OPTIONS,
  PLANNED_DATE_MODE_LABELS,
  TEMPLATE_DATABASES,
  buildPlanSummaryJson,
  type ApplyImportResult,
  type ApplyProgress,
  type DatabaseMatchMethod,
  type ImportAction,
  type ImportDestination,
  type ImportPlan,
  type ImportPlanItem,
  type ImportWarningKind,
  type PlannedDateMode,
  type StageMappingConfig,
  type TemplateDatabaseKey,
} from '@/src/import';
import { PIPELINE_STAGES } from '@/src/lib/constants';
import { cn } from '@/src/lib/utils';
import type { PipelineStage } from '@/src/types/models';

const DESTINATION_LABELS: Record<ImportDestination, string> = {
  channel_settings: 'Channel settings',
  videos: 'Ideas / Videos',
  scripts: 'Scripts',
  research_links: 'Research links',
  competitors: 'Competitors',
  channel_notes: 'Notes',
};

const DESTINATION_BADGE_CLASSES: Record<ImportDestination, string> = {
  channel_settings: 'bg-cyan-500/12 text-cyan-800 dark:text-cyan-300',
  videos: 'bg-blue-500/12 text-blue-800 dark:text-blue-300',
  scripts: 'bg-violet-500/12 text-violet-800 dark:text-violet-300',
  research_links: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
  competitors: 'bg-amber-500/12 text-amber-800 dark:text-amber-300',
  channel_notes: 'bg-slate-500/12 text-slate-700 dark:text-slate-300',
};

const WARNING_KIND_LABELS: Record<ImportWarningKind, string> = {
  truncated: 'Truncated',
  invalid_url: 'Invalid URL',
  unresolved_relation: 'Unresolved relation',
  unknown_status: 'Unknown status',
  date_conflict: 'Date conflict',
  duplicate_date: 'Same planned date',
  duplicate_script: 'Duplicate script',
  prefix_mismatch: 'VIDEO prefix mismatch',
  language_mismatch: 'Language mismatch',
  missing_database: 'Missing database',
  over_length: 'Over length',
  duplicate_video: 'Duplicate video',
  missing_field: 'Missing / bad field',
};

const MATCH_METHOD_LABELS: Record<DatabaseMatchMethod, string> = {
  manual: 'Manual',
  columns: 'By columns',
  name: 'By name',
};

function formatFieldValue(val: string | number | boolean | null): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  return String(val);
}

function downloadJsonFile(filename: string, data: Record<string, unknown>) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function UnrecognizedCsvPanel({
  unrecognizedCsvs,
  onAssignCsv,
}: {
  unrecognizedCsvs: ImportPlan['unrecognizedCsvs'];
  onAssignCsv: (databaseId: string, key: TemplateDatabaseKey | '') => void;
}) {
  if (unrecognizedCsvs.length === 0) return null;

  return (
    <section
      aria-label="Unrecognized CSV files"
      className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/15 p-4 space-y-3"
    >
      <div>
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Unrecognized CSV files ({unrecognizedCsvs.length})
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Assign any unmatched CSV with rows to a known template database type to recompute the import plan live.
        </p>
      </div>
      <div className="divide-y divide-amber-200/70 dark:divide-amber-900/40 rounded-lg border border-amber-200/80 dark:border-amber-900/50 bg-white dark:bg-[#13161C]">
        {unrecognizedCsvs.map((csv) => (
          <div key={csv.databaseId} className="p-3 flex flex-col lg:flex-row lg:items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 break-all">
                  {csv.fileName}
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {csv.rowCount.toLocaleString()} row{csv.rowCount === 1 ? '' : 's'}
                </span>
                {csv.assignedTo && (
                  <span className="inline-flex rounded px-1.5 py-0.5 text-[10px] font-medium bg-blue-500/12 text-blue-700 dark:text-blue-300">
                    Manually assigned
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {csv.headers.map((h) => (
                  <span
                    key={h}
                    className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D11] px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300"
                  >
                    {h}
                  </span>
                ))}
              </div>
            </div>
            <div className="shrink-0">
              <label htmlFor={`assign-csv-${csv.databaseId}`} className="sr-only">
                Assign {csv.fileName} to database type
              </label>
              <select
                id={`assign-csv-${csv.databaseId}`}
                value={csv.assignedTo}
                onChange={(e) => onAssignCsv(csv.databaseId, e.target.value as TemplateDatabaseKey | '')}
                className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 text-xs min-w-[210px]"
              >
                <option value="">Unassigned (ignore)</option>
                {TEMPLATE_DATABASES.map((spec) => (
                  <option key={spec.key} value={spec.key}>
                    {spec.expectedName}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function NotionImportReview({
  channelId,
  plan,
  plannedDateMode,
  onPlannedDateModeChange,
  planWindowStart,
  planWindowEnd,
  onPlanWindowChange,
  onAssignCsv,
  dateOverrides,
  onChangeDateOverride,
  onResetDateOverride,
  scriptVideoOverrides,
  onChangeScriptVideoOverride,
  batchTagOverrides,
  onChangeBatchTagOverride,
  applyNotionLanguage,
  onToggleApplyNotionLanguage,
  stageMapping,
  onStageMappingChange,
  extraNotePageIds,
  onToggleExtraNotePage,
  chosenScriptByGroup,
  onChooseScriptVersion,
  selectedIds,
  onToggleItemSelected,
  onSelectAll,
  onSelectNone,
  actionOverrides,
  onChangeItemAction,
  onBackToPreview,
  applying,
  applyProgress,
  applyResult,
  applyError,
  onApplyImport,
  onRetryFailed,
}: {
  channelId: string;
  plan: ImportPlan;
  plannedDateMode: PlannedDateMode;
  onPlannedDateModeChange: (mode: PlannedDateMode) => void;
  planWindowStart: string;
  planWindowEnd: string;
  onPlanWindowChange: (start: string, end: string) => void;
  onAssignCsv: (databaseId: string, key: TemplateDatabaseKey | '') => void;
  dateOverrides: Record<string, string | null>;
  onChangeDateOverride: (videoKey: string, date: string | null) => void;
  onResetDateOverride: (videoKey: string) => void;
  scriptVideoOverrides: Record<string, string>;
  onChangeScriptVideoOverride: (scriptItemId: string, value: string) => void;
  batchTagOverrides: Record<string, string>;
  onChangeBatchTagOverride: (videoKey: string, value: string) => void;
  applyNotionLanguage: boolean;
  onToggleApplyNotionLanguage: (checked: boolean) => void;
  stageMapping: StageMappingConfig;
  onStageMappingChange: (next: StageMappingConfig) => void;
  extraNotePageIds: Set<string>;
  onToggleExtraNotePage: (pageId: string) => void;
  chosenScriptByGroup: Record<string, string>;
  onChooseScriptVersion: (groupKey: string, itemId: string) => void;
  selectedIds: Set<string>;
  onToggleItemSelected: (itemId: string) => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
  actionOverrides: Record<string, ImportAction>;
  onChangeItemAction: (itemId: string, action: ImportAction) => void;
  onBackToPreview: () => void;
  applying: boolean;
  applyProgress: ApplyProgress | null;
  applyResult: ApplyImportResult | null;
  applyError: string | null;
  onApplyImport: () => void;
  onRetryFailed: () => void;
}) {
  const [destFilter, setDestFilter] = useState<'all' | ImportDestination>('all');
  const [warningsOnly, setWarningsOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [showStageConfig, setShowStageConfig] = useState(false);
  const [showAllWarnings, setShowAllWarnings] = useState(false);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plan.items.filter((item) => {
      if (destFilter !== 'all' && item.destination !== destFilter) return false;
      if (warningsOnly && item.warnings.length === 0 && !item.blockingError) return false;
      if (q) {
        const hitTitle = item.title.toLowerCase().includes(q);
        const hitSrc = item.sourceName.toLowerCase().includes(q);
        const hitDb = item.sourceDatabase.toLowerCase().includes(q);
        if (!hitTitle && !hitSrc && !hitDb) return false;
      }
      return true;
    });
  }, [plan.items, destFilter, warningsOnly, search]);

  const selectedCount = useMemo(
    () => plan.items.filter((i) => selectedIds.has(i.id)).length,
    [plan.items, selectedIds]
  );

  const applicableSelectedCount = useMemo(
    () =>
      plan.items.filter(
        (i) =>
          selectedIds.has(i.id) &&
          !i.blockingError &&
          (actionOverrides[i.id] ?? i.action) !== 'skip'
      ).length,
    [plan.items, selectedIds, actionOverrides]
  );

  function toggleRowExpanded(id: string) {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function updateStageEntry(
    group: keyof StageMappingConfig,
    rawKey: string,
    stage: PipelineStage
  ) {
    onStageMappingChange({
      ...stageMapping,
      [group]: {
        ...stageMapping[group],
        [rawKey]: stage,
      },
    });
  }

  function handleDownloadSummary() {
    const summary = buildPlanSummaryJson(plan, selectedIds, actionOverrides);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJsonFile(`notion-import-plan-summary-${stamp}.json`, summary);
  }

  const effectiveAction = (item: ImportPlanItem): ImportAction =>
    actionOverrides[item.id] ?? item.action;

  // Unknown template stop screen
  if (!plan.templateDetected) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/20 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-red-900 dark:text-red-200">
                Unknown template
              </h2>
              <p className="text-sm text-red-800 dark:text-red-300">{plan.summaryText}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToPreview}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-[#13161C] text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to raw preview
          </button>
        </div>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Template database checklist ({plan.foundDatabaseCount} / {plan.detectedDatabases.length} found)
          </h3>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {plan.detectedDatabases.map((db) => (
              <li key={db.key} className="flex items-center justify-between gap-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {db.found ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true" />
                  )}
                  <span className={cn('truncate', db.found ? 'font-medium text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500')}>
                    {db.expectedName}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                  {db.found
                    ? `${db.rowCount} rows${db.matchedBy ? ` · ${MATCH_METHOD_LABELS[db.matchedBy]}` : ''}`
                    : 'Missing'}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <UnrecognizedCsvPanel unrecognizedCsvs={plan.unrecognizedCsvs} onAssignCsv={onAssignCsv} />
      </div>
    );
  }

  const visibleWarnings = showAllWarnings ? plan.warnings : plan.warnings.slice(0, 12);

  return (
    <div className="space-y-6">
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToPreview}
          disabled={applying}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-50"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to raw preview
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadSummary}
            disabled={applying}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download plan summary (JSON)
          </button>
          <button
            type="button"
            disabled={applying || applicableSelectedCount === 0}
            onClick={onApplyImport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
          >
            {applying && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
            {applying ? 'Applying import…' : `Apply import (${applicableSelectedCount})`}
          </button>
        </div>
      </div>

      {applyError && <ErrorBanner message={applyError} />}

      {/* Live apply progress */}
      {applying && applyProgress && (
        <section
          aria-live="polite"
          className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-white dark:bg-[#13161C] p-4 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              {applyProgress.label}
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {applyProgress.completedItems} / {applyProgress.totalItems}
              {applyProgress.phase === 'applying' ? ` · batch ${applyProgress.batchSize}` : ''}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-150"
              style={{
                width: `${
                  applyProgress.totalItems > 0
                    ? Math.max(4, Math.min(100, Math.round((applyProgress.completedItems / applyProgress.totalItems) * 100)))
                    : 10
                }%`,
              }}
            />
          </div>
        </section>
      )}

      {/* Final apply report */}
      {applyResult && !applying && (
        <section
          aria-live="polite"
          className={cn(
            'rounded-xl border p-4 space-y-4',
            applyResult.failed.length > 0
              ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20'
              : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/20'
          )}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {applyResult.failed.length > 0 ? (
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {applyResult.failed.length > 0
                    ? 'Import completed with some failures'
                    : 'Import applied successfully'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Batch <code className="font-mono text-[11px]">{applyResult.batchId}</code> saved in Import History (you can undo it anytime).
                </p>
              </div>
            </div>

            {applyResult.failed.length > 0 && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-[#13161C] text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-950/40 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry failed ({applyResult.failed.length})
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { label: 'Created', value: applyResult.created, cls: 'text-emerald-700 dark:text-emerald-400' },
              { label: 'Merged', value: applyResult.merged, cls: 'text-blue-700 dark:text-blue-400' },
              { label: 'Skipped', value: applyResult.skipped, cls: 'text-slate-600 dark:text-slate-300' },
              { label: 'Failed', value: applyResult.failed.length, cls: applyResult.failed.length > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-500 dark:text-slate-400' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#13161C] px-3 py-2"
              >
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{stat.label}</p>
                <p className={cn('font-mono tabular-nums text-xl font-semibold', stat.cls)}>
                  {stat.value.toLocaleString()}
                </p>
              </div>
            ))}
          </div>

          {applyResult.failed.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-red-900 dark:text-red-300">
                Failed items
              </p>
              <ul className="divide-y divide-amber-200/70 dark:divide-amber-900/50 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-[#13161C] text-xs max-h-60 overflow-y-auto">
                {applyResult.failed.map((f) => (
                  <li key={f.itemId} className="px-3 py-2 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5">
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{f.title}</span>
                      <span className="ml-2 text-[10px] font-mono text-slate-400">
                        {DESTINATION_LABELS[f.destination]}
                      </span>
                    </div>
                    <span className="text-[11px] text-red-700 dark:text-red-400 sm:text-right break-words">
                      {f.reason}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-slate-600 dark:text-slate-400 mr-1">View imported data:</span>
            <Link
              to={`/channel/${channelId}/ideas`}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-[#13161C] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Ideas
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </Link>
            <Link
              to={`/channel/${channelId}/competitors`}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-[#13161C] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Competitors
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </Link>
            <Link
              to={`/channel/${channelId}/settings`}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-[#13161C] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Settings
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      {/* Plain rule-based summary */}
      <section className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/20 p-4 space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
          KuroFrame Notion Template v1 detected ({plan.foundDatabaseCount}/{plan.detectedDatabases.length} databases)
        </p>
        <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">{plan.summaryText}</p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Plain rule-based import — no AI is used. Only checked items not marked Skip will be written when you click Apply import.
        </p>
      </section>

      {/* Destination count cards */}
      <section aria-label="Import counts by destination" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          {
            label: 'Ideas / Videos',
            value: plan.counts.ideas + plan.counts.derivativeShorts,
            sub: plan.counts.derivativeShorts > 0 ? `${plan.counts.derivativeShorts} Shorts` : undefined,
          },
          { label: 'Scripts', value: plan.counts.scripts },
          {
            label: 'Research links',
            value: plan.counts.researchLinks,
            sub: `${plan.researchSummary.rowsLinked}/${plan.researchSummary.rowsFound} rows linked`,
          },
          { label: 'Competitors', value: plan.counts.competitors },
          { label: 'Notes', value: plan.counts.notes },
          { label: 'Channel settings', value: plan.counts.channelFields },
          { label: 'Not imported', value: plan.counts.notImported, muted: true },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-3.5"
          >
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{card.label}</p>
            <p
              className={cn(
                'mt-1 font-mono tabular-nums text-2xl font-semibold',
                card.muted ? 'text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-slate-100'
              )}
            >
              {card.value.toLocaleString()}
            </p>
            {card.sub && (
              <p className="mt-0.5 text-[10px] font-mono text-slate-400 dark:text-slate-500">{card.sub}</p>
            )}
          </div>
        ))}
      </section>

      {/* Template Checklist */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Template databases checklist
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Detected by column headers first, falling back to database name.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {plan.detectedDatabases.map((db) => (
            <div
              key={db.key}
              className="flex items-start gap-2 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D11] px-3 py-2 text-xs"
            >
              {db.found ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <XCircle className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className={cn('font-medium truncate', db.found ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400')}>
                  {db.expectedName}
                </p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {!db.found
                    ? 'Not found'
                    : db.isEmpty
                    ? `Empty (0 rows)${db.matchedBy ? ` · ${MATCH_METHOD_LABELS[db.matchedBy]}` : ''}`
                    : `${db.rowCount} rows${db.matchedBy ? ` · ${MATCH_METHOD_LABELS[db.matchedBy]}` : ''}${
                        db.usedAllCsv ? ' · _all.csv' : ''
                      }${
                        db.duplicateLinkedViewsIgnored > 0
                          ? ` · ${db.duplicateLinkedViewsIgnored} dup view${db.duplicateLinkedViewsIgnored === 1 ? '' : 's'} skipped`
                          : ''
                      }`}
                </p>
                {db.key === 'research' && db.found && !db.isEmpty && (
                  <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                    {plan.researchSummary.rowsFound} found · {plan.researchSummary.rowsLinked} linked to a video
                  </p>
                )}
                {db.preferredFileName && (
                  <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500 truncate" title={db.preferredFileName}>
                    {db.preferredFileName}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Unrecognized CSV files */}
      <UnrecognizedCsvPanel unrecognizedCsvs={plan.unrecognizedCsvs} onAssignCsv={onAssignCsv} />

      {/* Planned dates mode + plan window + Editable stage mapping */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="planned-date-mode" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Planned dates mode
              </label>
              <select
                id="planned-date-mode"
                value={plannedDateMode}
                onChange={(e) => onPlannedDateModeChange(e.target.value as PlannedDateMode)}
                className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 text-xs min-w-[240px]"
              >
                {(['none', 'scheduled_or_published', 'within_window'] as PlannedDateMode[]).map((mode) => (
                  <option key={mode} value={mode}>
                    {PLANNED_DATE_MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </div>

            {plannedDateMode === 'within_window' && (
              <>
                <div>
                  <label htmlFor="plan-window-start" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Plan window start
                  </label>
                  <input
                    id="plan-window-start"
                    type="date"
                    value={planWindowStart}
                    onChange={(e) => onPlanWindowChange(e.target.value, planWindowEnd)}
                    className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="plan-window-end" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Plan window end
                  </label>
                  <input
                    id="plan-window-end"
                    type="date"
                    value={planWindowEnd}
                    onChange={(e) => onPlanWindowChange(planWindowStart, e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2.5 text-xs font-mono"
                  />
                </div>
              </>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs pb-1">
              {plannedDateMode === 'none'
                ? 'All videos import unscheduled unless you set a manual date override below.'
                : plannedDateMode === 'scheduled_or_published'
                ? 'Only Scheduled or Published videos keep their Notion date.'
                : 'Dates outside the window stay empty unless status is Scheduled or Published.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowStageConfig((v) => !v)}
            aria-expanded={showStageConfig}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {showStageConfig ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            Stage mapping rules
          </button>
        </div>

        {showStageConfig && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            {(
              [
                { group: 'topicStatus' as const, title: 'Topic Status → Stage' },
                { group: 'productionStage' as const, title: 'Production Stage → Stage (overrides)' },
                { group: 'scriptStatus' as const, title: 'Script Status → Candidate Stage' },
              ]
            ).map(({ group, title }) => (
              <div key={group} className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">{title}</h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {Object.entries(stageMapping[group]).map(([rawVal, mappedStage]) => (
                    <div key={rawVal} className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50/50 dark:bg-[#0B0D11]">
                      <span className="text-xs text-slate-700 dark:text-slate-300 truncate">{rawVal}</span>
                      <select
                        aria-label={`${title}: ${rawVal}`}
                        value={mappedStage}
                        onChange={(e) => updateStageEntry(group, rawVal, e.target.value as PipelineStage)}
                        className="h-7 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-2 text-xs"
                      >
                        {PIPELINE_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Duplicate script "choose latest" groups */}
      {plan.duplicateScriptGroups.length > 0 && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-3">
          <h2 className="font-display text-sm font-semibold text-amber-900 dark:text-amber-200">
            Duplicate scripts — choose latest version
          </h2>
          <p className="text-xs text-amber-800 dark:text-amber-300">
            Both script pages will be imported as versions. Pick which one receives the highest version number.
          </p>
          <div className="space-y-3">
            {plan.duplicateScriptGroups.map((group) => {
              const selected = chosenScriptByGroup[group.groupKey] || group.defaultChosenItemId;
              return (
                <fieldset
                  key={group.groupKey}
                  className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-[#13161C] p-3 space-y-2"
                >
                  <legend className="text-xs font-semibold text-slate-900 dark:text-slate-100 px-1">
                    {group.displayTitle}
                  </legend>
                  {group.options.map((opt) => (
                    <label
                      key={opt.itemId}
                      className="flex items-start gap-2.5 text-xs cursor-pointer"
                    >
                      <input
                        type="radio"
                        name={group.groupKey}
                        checked={selected === opt.itemId}
                        onChange={() => onChooseScriptVersion(group.groupKey, opt.itemId)}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{opt.label}</span>
                        <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                          {opt.sourcePath} · {opt.bodyLength.toLocaleString()} chars · {opt.scriptStatus}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              );
            })}
          </div>
        </section>
      )}

      {/* Warnings panel */}
      {plan.warnings.length > 0 && (
        <section
          aria-label="Analysis warnings"
          className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {plan.warnings.length} warning{plan.warnings.length === 1 ? '' : 's'}
                {plan.counts.blockingErrors > 0 ? ` (${plan.counts.blockingErrors} blocking)` : ''}
              </span>
            </div>
            {plan.warnings.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllWarnings((v) => !v)}
                className="text-xs font-medium text-amber-800 dark:text-amber-300 underline underline-offset-2"
              >
                {showAllWarnings ? 'Show fewer' : `Show all ${plan.warnings.length}`}
              </button>
            )}
          </div>
          <ul className="space-y-1.5 text-xs">
            {visibleWarnings.map((w) => (
              <li key={w.id} className="flex flex-wrap items-baseline gap-2">
                <span
                  className={cn(
                    'inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap shrink-0',
                    w.blocking
                      ? 'bg-red-500/12 border-red-500/30 text-red-800 dark:text-red-300'
                      : 'bg-amber-500/12 border-amber-500/30 text-amber-800 dark:text-amber-300'
                  )}
                >
                  {WARNING_KIND_LABELS[w.kind]}
                </span>
                <span className="font-medium text-slate-900 dark:text-slate-100">{w.sourceItem}:</span>
                <span className="text-amber-950 dark:text-amber-100">{w.message}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Main review table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                aria-label="Filter planned items"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter items…"
                className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D11] text-xs w-44"
              />
            </div>
            <select
              aria-label="Filter by destination"
              value={destFilter}
              onChange={(e) => setDestFilter(e.target.value as 'all' | ImportDestination)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0D11] text-xs"
            >
              <option value="all">All destinations ({plan.items.length})</option>
              {(Object.keys(DESTINATION_LABELS) as ImportDestination[]).map((dest) => (
                <option key={dest} value={dest}>
                  {DESTINATION_LABELS[dest]}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pl-1">
              <input
                type="checkbox"
                checked={warningsOnly}
                onChange={(e) => setWarningsOnly(e.target.checked)}
              />
              Warnings only
            </label>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {selectedCount} / {plan.items.length} selected
            </span>
            <button type="button" onClick={onSelectAll} className="text-blue-600 dark:text-blue-400 hover:underline font-medium">
              Select all
            </button>
            <button type="button" onClick={onSelectNone} className="text-slate-500 dark:text-slate-400 hover:underline font-medium">
              Select none
            </button>
          </div>
        </div>

        <datalist id="notion-batch-tag-options">
          {BATCH_TAG_OPTIONS.map((tag) => (
            <option key={tag} value={tag} />
          ))}
        </datalist>

        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
                <th scope="col" className="px-3 py-2.5 w-10">
                  <span className="sr-only">Include</span>
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300">
                  Notion item
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  Destination
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  Batch tag
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  Planned date / Linked video
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  Date source
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300">
                  Mapped fields
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  Action
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-300">
                  Warnings
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    No items match the current filters.
                  </td>
                </tr>
              ) : (
                visibleItems.map((item) => {
                  const isExpanded = expandedRows.has(item.id);
                  const act = effectiveAction(item);
                  const fieldEntries = Object.entries(item.mappedShortFields);
                  const vd = item.videoData;
                  const sd = item.scriptData;
                  const hasDateOverride = vd
                    ? Object.prototype.hasOwnProperty.call(dateOverrides, vd.key)
                    : false;
                  const effectiveScriptLinkValue = sd
                    ? Object.prototype.hasOwnProperty.call(scriptVideoOverrides, sd.key)
                      ? scriptVideoOverrides[sd.key]
                      : sd.defaultLinkedVideoValue
                    : '';
                  const effectiveBatchTag = vd
                    ? Object.prototype.hasOwnProperty.call(batchTagOverrides, vd.key)
                      ? batchTagOverrides[vd.key]
                      : vd.batchTag || ''
                    : '';

                  return (
                    <tr
                      key={item.id}
                      className={cn(
                        'align-top hover:bg-slate-50/60 dark:hover:bg-slate-800/30',
                        item.blockingError && 'bg-red-50/40 dark:bg-red-950/10'
                      )}
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Include ${item.title}`}
                          checked={selectedIds.has(item.id)}
                          disabled={item.blockingError}
                          onChange={() => onToggleItemSelected(item.id)}
                        />
                      </td>
                      <td className="px-3 py-2.5 min-w-[210px] max-w-[280px]">
                        <p className="font-medium text-slate-900 dark:text-slate-100 break-words">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                          {item.sourceDatabase}
                        </p>

                        {/* Production merge summary directly visible on video rows */}
                        {vd && (
                          <div className="mt-1.5 text-[11px] rounded border px-2 py-1 space-y-0.5 border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-[#0B0D11]">
                            {vd.productionMerged ? (
                              <>
                                <p className="font-medium text-emerald-700 dark:text-emerald-400">
                                  Production merged ({vd.productionMerged.matchedCount} row
                                  {vd.productionMerged.matchedCount === 1 ? '' : 's'})
                                </p>
                                <p className="text-slate-600 dark:text-slate-300">
                                  Stage: {vd.productionMerged.stage || '—'}
                                  {vd.productionMerged.qaStatus
                                    ? ` · QA: ${vd.productionMerged.qaStatus}`
                                    : ''}
                                </p>
                                {vd.productionMerged.notes && (
                                  <p className="text-slate-500 dark:text-slate-400 line-clamp-2 break-words">
                                    Notes: {vd.productionMerged.notes}
                                  </p>
                                )}
                              </>
                            ) : (
                              <p className="text-slate-400 dark:text-slate-500">Production: not merged</p>
                            )}
                          </div>
                        )}

                        {/* Channel language decision checkbox inside channel settings item */}
                        {item.destination === 'channel_settings' && plan.channelLanguageDecision && (
                          <div className="mt-2 rounded-lg border border-cyan-200 dark:border-cyan-800/60 bg-cyan-50/70 dark:bg-cyan-950/20 p-2 space-y-1.5 text-[11px]">
                            <p className="font-medium text-cyan-900 dark:text-cyan-200">
                              Notion language: {plan.channelLanguageDecision.notionLanguage} / Channel language:{' '}
                              {plan.channelLanguageDecision.channelLanguage || '(not set)'}
                            </p>
                            <label className="inline-flex items-start gap-2 cursor-pointer text-cyan-950 dark:text-cyan-100">
                              <input
                                type="checkbox"
                                checked={applyNotionLanguage}
                                onChange={(e) => onToggleApplyNotionLanguage(e.target.checked)}
                                className="mt-0.5"
                              />
                              <span>
                                Set the channel language to {plan.channelLanguageDecision.notionLanguage}
                              </span>
                            </label>
                          </div>
                        )}

                        {item.duplicateMatch && (
                          <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                            Matches &ldquo;{item.duplicateMatch.videoTitle}&rdquo; (
                            {item.duplicateMatch.reason === 'youtube_url' ? 'URL' : 'title'})
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex rounded px-2 py-0.5 text-[11px] font-medium',
                            DESTINATION_BADGE_CLASSES[item.destination]
                          )}
                        >
                          {DESTINATION_LABELS[item.destination]}
                        </span>
                      </td>

                      {/* Editable Batch tag column */}
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {vd ? (
                          <input
                            type="text"
                            list="notion-batch-tag-options"
                            aria-label={`Batch tag for ${item.title}`}
                            value={effectiveBatchTag}
                            placeholder="None"
                            onChange={(e) => onChangeBatchTagOverride(vd.key, e.target.value)}
                            className="h-7 w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2 text-xs"
                          />
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </td>

                      {/* Planned date picker (videos) or Linked video dropdown (scripts) */}
                      <td className="px-3 py-2.5 min-w-[200px]">
                        {vd ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="date"
                              aria-label={`Planned date for ${item.title}`}
                              value={vd.publishAt ? vd.publishAt.slice(0, 10) : ''}
                              onChange={(e) =>
                                onChangeDateOverride(vd.key, e.target.value ? e.target.value : null)
                              }
                              className="h-7 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-1.5 text-[11px] font-mono"
                            />
                            {(vd.publishAt || hasDateOverride) && (
                              <button
                                type="button"
                                onClick={() => onChangeDateOverride(vd.key, null)}
                                className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                Clear
                              </button>
                            )}
                            {hasDateOverride && (
                              <button
                                type="button"
                                onClick={() => onResetDateOverride(vd.key)}
                                className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        ) : sd ? (
                          <div className="space-y-1">
                            <label htmlFor={`script-link-${sd.key}`} className="sr-only">
                              Linked video for {item.title}
                            </label>
                            <select
                              id={`script-link-${sd.key}`}
                              value={effectiveScriptLinkValue}
                              onChange={(e) => onChangeScriptVideoOverride(sd.key, e.target.value)}
                              className="h-7 w-full max-w-[240px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-1.5 text-[11px]"
                            >
                              <option value="">Unlinked</option>
                              {plan.videoLinkOptions.planned.length > 0 && (
                                <optgroup label="Videos in this plan">
                                  {plan.videoLinkOptions.planned.map((v) => (
                                    <option key={v.key} value={`plan:${v.key}`}>
                                      {v.title}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {plan.videoLinkOptions.existing.length > 0 && (
                                <optgroup label="Existing channel videos">
                                  {plan.videoLinkOptions.existing.map((v) => (
                                    <option key={v.id} value={`existing:${v.id}`}>
                                      {v.title}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                            {sd.linkedVideoOverridden && (
                              <p className="text-[10px] text-blue-600 dark:text-blue-400">
                                Manual selection
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </td>

                      {/* Explicit Date source column */}
                      <td className="px-3 py-2.5 max-w-[200px] text-[11px] text-slate-600 dark:text-slate-300 break-words">
                        {vd ? vd.dateSource || 'None' : <span className="text-slate-300 dark:text-slate-600">—</span>}
                      </td>

                      <td className="px-3 py-2.5 min-w-[180px]">
                        <button
                          type="button"
                          onClick={() => toggleRowExpanded(item.id)}
                          aria-expanded={isExpanded}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                          {isExpanded ? 'Hide fields' : `${fieldEntries.length} fields`}
                        </button>
                        {!isExpanded && fieldEntries.length > 0 && (
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                            {fieldEntries
                              .slice(0, 3)
                              .map(([k, v]) => `${k}: ${formatFieldValue(v)}`)
                              .join(' · ')}
                          </p>
                        )}
                        {isExpanded && (
                          <div className="mt-2 space-y-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B0D11] p-2.5">
                            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                              {fieldEntries.map(([k, v]) => (
                                <div key={k} className="min-w-0">
                                  <dt className="text-slate-400 dark:text-slate-500">{k}</dt>
                                  <dd className="text-slate-800 dark:text-slate-200 break-words">
                                    {formatFieldValue(v)}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                            {item.channelFields && (
                              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                                {item.channelFields.map((cf) => (
                                  <div key={cf.field} className="text-[11px]">
                                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                                      {cf.label} (
                                      {cf.mode === 'fill'
                                        ? 'Fill empty field'
                                        : cf.mode === 'overwrite'
                                        ? 'Overwrite (approved)'
                                        : cf.mode === 'skip_empty'
                                        ? 'Leave unchanged'
                                        : 'Append to extraNotes'}
                                      ):
                                    </span>
                                    <p className="text-slate-600 dark:text-slate-400 whitespace-pre-wrap break-words">
                                      {cf.proposedValue.slice(0, 300)}
                                      {cf.proposedValue.length > 300 ? '…' : ''}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                            {item.longBodyPreview && (
                              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                                  Body preview
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">
                                  {item.longBodyPreview}
                                  {item.longBodyPreview.length >= 300 ? '…' : ''}
                                </p>
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <select
                          aria-label={`Action for ${item.title}`}
                          value={act}
                          onChange={(e) => onChangeItemAction(item.id, e.target.value as ImportAction)}
                          className="h-7 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-2 text-xs"
                        >
                          <option value="create">Create new</option>
                          <option value="merge">Merge</option>
                          <option value="skip">Skip</option>
                        </select>
                      </td>
                      <td className="px-3 py-2.5 max-w-[240px]">
                        {item.warnings.length === 0 ? (
                          <span className="text-slate-300 dark:text-slate-600">—</span>
                        ) : (
                          <ul className="space-y-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                            {item.warnings.map((w, idx) => (
                              <li key={idx} className={cn(item.blockingError && 'text-red-600 dark:text-red-400 font-medium')}>
                                {w}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Columns not mapped */}
      {plan.columnsNotMapped.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <FileWarning className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Columns not mapped
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            These CSV columns were not matched by explicit template rules and are ignored (never guessed).
          </p>
          <div className="space-y-2">
            {plan.columnsNotMapped.map((entry) => (
              <div key={entry.databaseKey} className="text-xs">
                <p className="font-medium text-slate-800 dark:text-slate-200">{entry.databaseName}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {entry.columns.map((col) => (
                    <span
                      key={col}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D11] px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300"
                    >
                      {col}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Not imported */}
      {plan.notImported.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-3">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Not imported ({plan.counts.notImported})
          </h2>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {plan.notImported.map((entry) => (
              <li key={entry.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100">{entry.category}</p>
                  <p className="text-slate-500 dark:text-slate-400">{entry.reason}</p>
                  {entry.samples.length > 0 && (
                    <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 truncate">
                      e.g., {entry.samples.slice(0, 4).join(', ')}
                    </p>
                  )}
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                  {entry.count}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Other pages (not imported by default) */}
      {plan.otherPages.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Other pages (not imported by default)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tick any page to include it as a channel note in the import plan.
            </p>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {plan.otherPages.map((pg) => {
              const checked = extraNotePageIds.has(pg.pageId);
              return (
                <li key={pg.pageId} className="py-2">
                  <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleExtraNotePage(pg.pageId)}
                      className="mt-0.5"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{pg.title}</span>
                      <span className="ml-2 font-mono text-[11px] text-slate-400">
                        {pg.bodyLength.toLocaleString()} chars
                      </span>
                      {pg.previewText && (
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {pg.previewText}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
