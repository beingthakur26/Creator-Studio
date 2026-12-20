import { useEffect, useState, type FormEvent } from 'react';
import { CheckSquare, ClipboardList, Cloud, Plus, Trash2, X } from 'lucide-react';
import { Modal } from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import {
  deleteSyncedCustomTemplate,
  getAllProductionTemplatesLocal,
  loadSyncedProductionTemplates,
  loadSyncedVideoChecklist,
  saveSyncedCustomTemplate,
  saveSyncedVideoChecklist,
  type ProductionTemplate,
  type VideoTemplateChecklistState,
} from '@/src/lib/productionTemplates';
import { cn, generateId } from '@/src/lib/utils';
import type { Video, VideoEditSpecs, VideoFormat } from '@/src/types/models';

export interface TemplateBriefValues {
  format: '' | VideoFormat;
  targetLength: string;
  angle: string;
  cta: string;
  notes: string;
}

export function ProductionTemplatesPanel({
  video,
  draft,
  onApplyBrief,
  onApplyEditSpecs,
}: {
  video: Video;
  draft: TemplateBriefValues;
  onApplyBrief: (patch: Partial<TemplateBriefValues>) => void;
  onApplyEditSpecs: (patch: Partial<Video>) => Promise<void>;
}) {
  const { notify } = useStudio();
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<ProductionTemplate[]>(() =>
    getAllProductionTemplatesLocal()
  );
  const [isSynced, setIsSynced] = useState(false);
  const [mode, setMode] = useState<'fill' | 'overwrite'>('fill');
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [checklistState, setChecklistState] = useState<VideoTemplateChecklistState | null>(null);

  // Save-as-template form state
  const [newName, setNewName] = useState('');
  const [newItemsText, setNewItemsText] = useState('');
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);

  useEffect(() => {
    let active = true;
    loadSyncedVideoChecklist(video.id).then((state) => {
      if (active) setChecklistState(state);
    });
    return () => {
      active = false;
    };
  }, [video.id]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    loadSyncedProductionTemplates(video.channelId).then(({ templates: next, synced }) => {
      if (!active) return;
      setTemplates(next);
      setIsSynced(synced);
    });
    return () => {
      active = false;
    };
  }, [open, video.channelId]);

  const checklistDone = checklistState?.items.filter((i) => i.done).length ?? 0;
  const checklistTotal = checklistState?.items.length ?? 0;

  async function applyTemplate(tpl: ProductionTemplate) {
    setApplyingId(tpl.id);
    try {
      const briefPatch: Partial<TemplateBriefValues> = {};
      if (mode === 'overwrite' || !draft.format) briefPatch.format = tpl.format;
      if (mode === 'overwrite' || !draft.targetLength) {
        briefPatch.targetLength = String(tpl.targetLength);
      }
      if (mode === 'overwrite' || !draft.angle.trim()) briefPatch.angle = tpl.angle;
      if (mode === 'overwrite' || !draft.cta.trim()) briefPatch.cta = tpl.cta;
      if (mode === 'overwrite' || !draft.notes.trim()) {
        briefPatch.notes = tpl.notesOutline;
      }

      if (Object.keys(briefPatch).length > 0) {
        onApplyBrief(briefPatch);
      }

      const existingSpecs: VideoEditSpecs = video.editSpecs || {
        style: '',
        music: '',
        bRoll: '',
        sfx: '',
        pacing: '',
      };

      const nextSpecs: VideoEditSpecs = {
        style: mode === 'overwrite' || !existingSpecs.style.trim() ? tpl.editSpecs.style : existingSpecs.style,
        music: mode === 'overwrite' || !existingSpecs.music.trim() ? tpl.editSpecs.music : existingSpecs.music,
        bRoll: mode === 'overwrite' || !existingSpecs.bRoll.trim() ? tpl.editSpecs.bRoll : existingSpecs.bRoll,
        sfx: mode === 'overwrite' || !existingSpecs.sfx.trim() ? tpl.editSpecs.sfx : existingSpecs.sfx,
        pacing: mode === 'overwrite' || !existingSpecs.pacing.trim() ? tpl.editSpecs.pacing : existingSpecs.pacing,
      };

      await onApplyEditSpecs({ editSpecs: nextSpecs });

      if (tpl.customChecklist.length > 0) {
        const nextChecklist: VideoTemplateChecklistState = {
          templateId: tpl.id,
          templateName: tpl.name,
          items: tpl.customChecklist.map((label) => ({
            id: generateId('chk'),
            label,
            done: false,
          })),
        };
        const saved = await saveSyncedVideoChecklist(
          video.channelId,
          video.id,
          nextChecklist,
          checklistState?.noteId
        );
        setChecklistState(saved);
      }

      notify(`Applied "${tpl.name}" template.`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to apply template.', 'error');
    } finally {
      setApplyingId(null);
    }
  }

  async function handleSaveCurrent(e: FormEvent) {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName || savingTpl) return;

    const customChecklist = newItemsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 20);

    setSavingTpl(true);
    try {
      const saved = await saveSyncedCustomTemplate(video.channelId, {
        name: cleanName,
        format: draft.format === 'short' ? 'short' : 'long',
        targetLength: Number(draft.targetLength) > 0 ? Number(draft.targetLength) : 10,
        angle: draft.angle.trim(),
        cta: draft.cta.trim(),
        notesOutline: draft.notes.trim(),
        editSpecs: video.editSpecs || {
          style: '',
          music: '',
          bRoll: '',
          sfx: '',
          pacing: '',
        },
        customChecklist,
      });

      setTemplates((prev) => [
        ...prev.filter((t) => t.builtIn),
        saved,
        ...prev.filter((t) => !t.builtIn && t.id !== saved.id),
      ]);
      setNewName('');
      setNewItemsText('');
      setShowSaveForm(false);
      notify(`Saved template "${saved.name}" to your account.`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to save template.', 'error');
    } finally {
      setSavingTpl(false);
    }
  }

  async function handleDeleteTemplate(tpl: ProductionTemplate) {
    try {
      await deleteSyncedCustomTemplate(tpl);
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
      notify('Custom template removed.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to delete template.', 'error');
    }
  }

  async function toggleChecklistItem(itemId: string) {
    if (!checklistState) return;
    const next: VideoTemplateChecklistState = {
      ...checklistState,
      items: checklistState.items.map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item
      ),
    };
    setChecklistState(next);
    const saved = await saveSyncedVideoChecklist(
      video.channelId,
      video.id,
      next,
      checklistState.noteId
    );
    if (saved) setChecklistState(saved);
  }

  async function clearChecklist() {
    const prevNoteId = checklistState?.noteId;
    setChecklistState(null);
    await saveSyncedVideoChecklist(video.channelId, video.id, null, prevNoteId);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        title="Apply a production template or track its checklist"
      >
        <ClipboardList className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        <span>Templates</span>
        {checklistTotal > 0 && (
          <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
            {checklistDone}/{checklistTotal}
          </span>
        )}
      </button>

      <Modal
        open={open}
        title="Production templates & checklist"
        onClose={() => setOpen(false)}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          {/* Active video checklist */}
          {checklistState && checklistState.items.length > 0 && (
            <section className="rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{checklistState.templateName} checklist</span>
                  <span className="font-mono tabular-nums text-[11px] font-normal text-slate-500">
                    {checklistDone}/{checklistTotal}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void clearChecklist()}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-red-600"
                >
                  <X className="w-3 h-3" /> Clear
                </button>
              </div>
              <div className="space-y-1.5">
                {checklistState.items.map((item) => (
                  <label key={item.id} className="flex items-start gap-2.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() => void toggleChecklistItem(item.id)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span
                      className={
                        item.done
                          ? 'line-through text-slate-400'
                          : 'text-slate-700 dark:text-slate-200'
                      }
                    >
                      {item.label}
                    </span>
                  </label>
                ))}
              </div>
            </section>
          )}

          {/* Mode bar & save-as-template toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-[#0B0D11]">
              <button
                type="button"
                onClick={() => setMode('fill')}
                className={cn(
                  'px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors',
                  mode === 'fill'
                    ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                Fill empty fields
              </button>
              <button
                type="button"
                onClick={() => setMode('overwrite')}
                className={cn(
                  'px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors',
                  mode === 'overwrite'
                    ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                Overwrite fields
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowSaveForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              Save current video as template
            </button>
          </div>

          {showSaveForm && (
            <form
              onSubmit={(e) => void handleSaveCurrent(e)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D11] p-4 space-y-3"
            >
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Template name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Monthly Tech Roundup"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-3 py-1.5 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Custom checklist items <span className="font-normal text-slate-400">(one per line)</span>
                </label>
                <textarea
                  rows={3}
                  value={newItemsText}
                  onChange={(e) => setNewItemsText(e.target.value)}
                  placeholder={'Confirm sponsor read\nVerify benchmark charts\nPin comparison link'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] px-3 py-1.5 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSaveForm(false)}
                  className="px-3 py-1.5 text-xs rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTpl}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 disabled:opacity-50"
                >
                  {savingTpl ? 'Saving…' : 'Save template'}
                </button>
              </div>
            </form>
          )}

          {/* Template cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0D11] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {tpl.name}
                    </h4>
                    <span className="font-mono text-[10px] uppercase tracking-wide text-slate-500 whitespace-nowrap shrink-0">
                      {tpl.format} · {tpl.targetLength}m
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {tpl.angle || 'Custom saved format, edit specs, and checklist.'}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400">
                    {tpl.customChecklist.length} checklist items
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={applyingId === tpl.id}
                    onClick={() => void applyTemplate(tpl)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {applyingId === tpl.id ? 'Applying…' : 'Apply template'}
                  </button>
                  {!tpl.builtIn && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteTemplate(tpl)}
                      aria-label={`Delete ${tpl.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Cloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            {isSynced
              ? 'Custom templates and per-video checklists sync across devices with your account.'
              : 'Synced with your account when online.'}
          </p>
        </div>
      </Modal>
    </>
  );
}
