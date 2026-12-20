import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileWarning,
  Search,
  XCircle,
} from 'lucide-react';
import {
  buildPlanSummaryJson,
  type ImportAction,
  type ImportDestination,
  type ImportPlan,
  type ImportPlanItem,
  type ImportWarningKind,
  type StageMappingConfig,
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
  duplicate_script: 'Duplicate script',
  over_length: 'Over length',
  duplicate_video: 'Duplicate video',
  missing_field: 'Missing / bad field',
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

export function NotionImportReview({
  plan,
  planWindowStart,
  planWindowEnd,
  onPlanWindowChange,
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
}: {
  plan: ImportPlan;
  planWindowStart: string;
  planWindowEnd: string;
  onPlanWindowChange: (start: string, end: string) => void;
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
                  {db.found ? `${db.rowCount} rows` : 'Missing'}
                </span>
              </li>
            ))}
          </ul>
        </section>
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
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to raw preview
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadSummary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download plan summary (JSON)
          </button>
          <button
            type="button"
            disabled
            title="Apply will be enabled in the next step. No data has been written to Firestore."
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white opacity-50 cursor-not-allowed whitespace-nowrap"
          >
            Apply import ({selectedCount})
          </button>
        </div>
      </div>

      {/* Plain rule-based summary */}
      <section className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/20 p-4 space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
          KuroFrame Notion Template v1 detected ({plan.foundDatabaseCount}/{plan.detectedDatabases.length} databases)
        </p>
        <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">{plan.summaryText}</p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Read-only analysis complete — no AI was used and nothing has been written to Firestore.
        </p>
      </section>

      {/* Destination count cards */}
      <section aria-label="Import counts by destination" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Ideas / Videos', value: plan.counts.ideas + plan.counts.derivativeShorts, sub: plan.counts.derivativeShorts > 0 ? `${plan.counts.derivativeShorts} Shorts` : undefined },
          { label: 'Scripts', value: plan.counts.scripts },
          { label: 'Research links', value: plan.counts.researchLinks },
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
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Template databases checklist
        </h2>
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
                    ? 'Empty (0 rows)'
                    : `${db.rowCount} rows${db.usedAllCsv ? ' · _all.csv' : ''}${
                        db.duplicateLinkedViewsIgnored > 0
                          ? ` · ${db.duplicateLinkedViewsIgnored} dup view${db.duplicateLinkedViewsIgnored === 1 ? '' : 's'} skipped`
                          : ''
                      }`}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Plan window + Editable stage mapping */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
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
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs pb-1">
              Dates outside this window stay empty unless status is Scheduled or Published (written to notes instead).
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
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    No items match the current filters.
                  </td>
                </tr>
              ) : (
                visibleItems.map((item) => {
                  const isExpanded = expandedRows.has(item.id);
                  const act = effectiveAction(item);
                  const fieldEntries = Object.entries(item.mappedShortFields);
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
                      <td className="px-3 py-2.5 max-w-[240px]">
                        <p className="font-medium text-slate-900 dark:text-slate-100 break-words">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                          {item.sourceDatabase}
                        </p>
                        {item.duplicateMatch && (
                          <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                            Matches &ldquo;{item.duplicateMatch.videoTitle}&rdquo; ({item.duplicateMatch.reason === 'youtube_url' ? 'URL' : 'title'})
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
                      <td className="px-3 py-2.5 min-w-[220px]">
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
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[280px]">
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
                                      {cf.label} ({cf.mode === 'fill' ? 'Fill empty field' : 'Append to extraNotes'}):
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
