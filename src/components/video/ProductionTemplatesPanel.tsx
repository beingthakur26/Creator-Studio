import { useEffect, useState, type FormEvent } from 'react';
import { CheckSquare, ClipboardList, Cloud, Plus, Trash2, X } from 'lucide-react';
import {
  Button,
  IconButton,
  Input,
  Modal,
  Tabs,
  Textarea,
} from '@/src/components/ui/Primitives';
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
import { generateId } from '@/src/lib/utils';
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
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        leftIcon={<ClipboardList className="w-3.5 h-3.5 text-fg-secondary" />}
        title="Apply a production template or track its checklist"
      >
        <span>Templates</span>
        {checklistTotal > 0 && (
          <span className="font-mono tabular-nums text-[11px] text-fg-muted">
            {checklistDone}/{checklistTotal}
          </span>
        )}
      </Button>

      <Modal
        open={open}
        title="Production templates & checklist"
        onClose={() => setOpen(false)}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          {checklistState && checklistState.items.length > 0 && (
            <section className="rounded-[var(--cs-radius-card)] border border-[var(--cs-info-border)] bg-info-soft p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-fg">
                  <CheckSquare className="w-4 h-4 text-info-text" />
                  <span>{checklistState.templateName} checklist</span>
                  <span className="font-mono tabular-nums text-[11px] font-normal text-fg-secondary">
                    {checklistDone}/{checklistTotal}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void clearChecklist()}
                  className="inline-flex items-center gap-1 text-[11px] text-fg-secondary hover:text-danger-text transition-colors"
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
                      className="mt-0.5 rounded border-line accent-[var(--cs-accent)]"
                    />
                    <span className={item.done ? 'line-through text-fg-muted' : 'text-fg'}>
                      {item.label}
                    </span>
                  </label>
                ))}
              </div>
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs<'fill' | 'overwrite'>
              variant="segmented"
              ariaLabel="Template apply mode"
              value={mode}
              onChange={setMode}
              items={[
                { value: 'fill', label: 'Fill empty fields' },
                { value: 'overwrite', label: 'Overwrite fields' },
              ]}
            />

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowSaveForm((prev) => !prev)}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
            >
              Save current video as template
            </Button>
          </div>

          {showSaveForm && (
            <form
              onSubmit={(e) => void handleSaveCurrent(e)}
              className="rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/60 p-4 space-y-3"
            >
              <Input
                label="Template name"
                size="sm"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Monthly Tech Roundup"
              />
              <Textarea
                label="Custom checklist items"
                hint="One item per line (max 20)."
                rows={3}
                value={newItemsText}
                onChange={(e) => setNewItemsText(e.target.value)}
                placeholder={'Confirm sponsor read\nVerify benchmark charts\nPin comparison link'}
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setShowSaveForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" loading={savingTpl}>
                  {savingTpl ? 'Saving…' : 'Save template'}
                </Button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-[var(--cs-radius-card)] border border-line bg-surface p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-display text-sm font-semibold text-fg">
                      {tpl.name}
                    </h4>
                    <span className="font-mono text-[10px] uppercase tracking-wide text-fg-muted whitespace-nowrap shrink-0">
                      {tpl.format} · {tpl.targetLength}m
                    </span>
                  </div>
                  <p className="text-xs text-fg-secondary line-clamp-2">
                    {tpl.angle || 'Custom saved format, edit specs, and checklist.'}
                  </p>
                  <p className="text-[11px] font-mono text-fg-muted">
                    {tpl.customChecklist.length} checklist items
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-line-subtle">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={applyingId === tpl.id}
                    onClick={() => void applyTemplate(tpl)}
                  >
                    {applyingId === tpl.id ? 'Applying…' : 'Apply template'}
                  </Button>
                  {!tpl.builtIn && (
                    <IconButton
                      label={`Delete ${tpl.name}`}
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 className="w-3.5 h-3.5" />}
                      onClick={() => void handleDeleteTemplate(tpl)}
                      className="text-fg-muted hover:text-danger-text hover:bg-danger-soft"
                    />
                  )}
                </div>
              </div>
            ))}
          </div>

          <p className="inline-flex items-center gap-1.5 text-[11px] text-fg-secondary">
            <Cloud className="w-3.5 h-3.5 text-success shrink-0" />
            {isSynced
              ? 'Custom templates and per-video checklists sync across devices with your account.'
              : 'Synced with your account when online.'}
          </p>
        </div>
      </Modal>
    </>
  );
}
