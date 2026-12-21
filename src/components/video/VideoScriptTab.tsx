import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Check,
  Columns2,
  Eye,
  History,
  Loader2,
  Pencil,
  Save,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  AiBadge,
  Badge,
  Button,
  Card,
  ConfirmationDialog,
  ErrorBanner,
  LoadingRows,
  Select,
  Tabs,
} from '@/src/components/ui/Primitives';
import { ScriptAiToolsPanel } from '@/src/components/video/ScriptAiToolsPanel';
import { activityRepo, scriptRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService } from '@/src/services/aiService';
import { cn, countWords, estimateReadTimeMinutes, formatDateTime } from '@/src/lib/utils';
import type { Channel, ScriptVersion, Video } from '@/src/types/models';

const SCRIPT_AUTOSAVE_MS = 1500;

export function VideoScriptTab({
  video,
  channel,
  onDirtyChange,
  onStatsChange,
  flushRef,
}: {
  video: Video;
  channel: Channel;
  onDirtyChange?: (dirty: boolean) => void;
  onStatsChange?: (stats: { versionCount: number; latestWordCount: number }) => void;
  flushRef?: MutableRefObject<(() => Promise<void>) | null>;
}) {
  const { notify } = useStudio();
  const [versions, setVersions] = useState<ScriptVersion[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview' | 'compare'>('edit');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'unsaved' | 'saving' | 'error'>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingSwitchId, setPendingSwitchId] = useState<string | null>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLoading(true);
    scriptRepo
      .listByVideo(video.id)
      .then((list) => {
        setVersions(list);
        if (list[0]) {
          setActiveId(list[0].id);
          setBody(list[0].body);
          if (list[1]) setCompareId(list[1].id);
        } else {
          setActiveId(null);
          setBody('');
        }
        setSaveState('saved');
        setSaveError(null);
      })
      .catch(() => notify('Failed to load script versions.', 'error'))
      .finally(() => setLoading(false));
  }, [video.id, notify]);

  const activeVersion = versions.find((v) => v.id === activeId);
  const compareVersion = versions.find((v) => v.id === compareId);
  const words = countWords(body);
  const readTime = estimateReadTimeMinutes(words, 150);

  const isDirty = activeVersion ? body !== activeVersion.body : body.trim().length > 0;
  const canAutosave = Boolean(activeVersion && activeVersion.source !== 'ai');

  // Keep parent informed of dirty state and live summary counts
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    onStatsChange?.({
      versionCount: versions.length,
      latestWordCount: versions[0] ? countWords(versions[0].body) : countWords(body),
    });
  }, [versions, body, onStatsChange]);

  const updateCurrentManual = useCallback(
    async (silent = false) => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (!activeVersion || activeVersion.source === 'ai') {
        if (!silent) {
          setSaving(true);
          setSaveState('saving');
          setSaveError(null);
          try {
            const nextNum = versions.reduce((m, v) => Math.max(m, v.version), 0) + 1;
            const created = await scriptRepo.create({
              videoId: video.id,
              body,
              version: nextNum,
              source: 'manual',
              label: `Manual draft v${nextNum}`,
            });
            setVersions((prev) => [created, ...prev]);
            setActiveId(created.id);
            setSaveState('saved');
            await activityRepo.log(video.id, 'edit', `Saved script v${nextNum}`);
            notify(`Saved script v${nextNum}.`, 'success');
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Failed to save script.';
            setSaveState('error');
            setSaveError(msg);
            notify(msg, 'error');
          } finally {
            setSaving(false);
          }
        }
        return;
      }

      if (body === activeVersion.body) {
        setSaveState('saved');
        return;
      }

      setSaving(true);
      setSaveState('saving');
      setSaveError(null);
      try {
        await scriptRepo.update(activeVersion.id, { body });
        setVersions((prev) =>
          prev.map((v) => (v.id === activeVersion.id ? { ...v, body } : v))
        );
        setSaveState('saved');
        if (!silent) notify('Script saved.', 'success');
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to save script.';
        setSaveState('error');
        setSaveError(msg);
        if (!silent) notify(msg, 'error');
      } finally {
        setSaving(false);
      }
    },
    [activeVersion, body, versions, video.id, notify]
  );

  // Expose flush callback to VideoDetailPage
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = async () => {
      if (isDirty) {
        await updateCurrentManual(false);
      }
    };
    return () => {
      flushRef.current = null;
    };
  }, [flushRef, isDirty, updateCurrentManual]);

  // Real debounced autosave for manual versions only (never overwrites AI drafts)
  useEffect(() => {
    if (loading) return;
    if (!isDirty) {
      if (saveState !== 'saving' && saveState !== 'error') {
        setSaveState('saved');
      }
      return;
    }

    setSaveState('unsaved');
    if (!canAutosave) return;

    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      void updateCurrentManual(true);
    }, SCRIPT_AUTOSAVE_MS);

    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [body, isDirty, canAutosave, loading, updateCurrentManual]);

  async function saveNewManualVersion(label?: string) {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setSaving(true);
    setSaveState('saving');
    setSaveError(null);
    try {
      const nextNum = versions.reduce((m, v) => Math.max(m, v.version), 0) + 1;
      const created = await scriptRepo.create({
        videoId: video.id,
        body,
        version: nextNum,
        source: 'manual',
        label: label || `Manual draft v${nextNum}`,
      });
      setVersions((prev) => [created, ...prev]);
      setActiveId(created.id);
      setSaveState('saved');
      await activityRepo.log(video.id, 'edit', `Saved script v${nextNum}`);
      notify(`Saved script v${nextNum}.`, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save script.';
      setSaveState('error');
      setSaveError(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  function buildRichAiNotesContext() {
    const linksText = (video.researchLinks || [])
      .slice(0, 20)
      .map((l) => `- ${l.label}: ${l.url}${l.note ? ` (${l.note})` : ''}`)
      .join('\n');

    return [
      video.summary ? `Summary: ${video.summary}` : '',
      video.angle ? `Angle: ${video.angle}` : '',
      video.cta ? `CTA: ${video.cta}` : '',
      video.keywords?.length ? `Keywords: ${video.keywords.join(', ')}` : '',
      video.targetLength ? `Target length: ${video.targetLength} min` : '',
      video.notes ? `Research notes:\n${video.notes}` : '',
      linksText ? `Research sources:\n${linksText}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  async function runAiDraft(kind: 'scriptDraft' | 'improveText') {
    setAiError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setAiLoading(true);

    let selection = '';
    if (kind === 'improveText' && textareaRef.current) {
      const el = textareaRef.current;
      selection = el.value.slice(el.selectionStart, el.selectionEnd).trim();
      if (!selection) {
        selection = body.trim();
      }
      if (!selection) {
        setAiLoading(false);
        setAiError('Write or select some text before asking AI to improve it.');
        return;
      }
    }

    try {
      const generated = await aiService.generate(kind, {
        channel: {
          name: channel.name,
          niche: channel.niche,
          language: channel.language,
          bible: channel.bible,
          bibleDetails: channel.bibleDetails,
          description: channel.description,
          pillars: channel.pillars,
        },
        title: video.title,
        hook: video.hook,
        summary: video.summary,
        angle: video.angle,
        cta: video.cta,
        keywords: video.keywords,
        targetLength: video.targetLength,
        researchLinks: (video.researchLinks || []).map((l) => `${l.label}: ${l.url}`),
        notes: buildRichAiNotesContext(),
        currentScript: body,
        selection,
        signal: controller.signal,
      });

      const nextNum = versions.reduce((m, v) => Math.max(m, v.version), 0) + 1;
      const created = await scriptRepo.create({
        videoId: video.id,
        body: generated,
        version: nextNum,
        source: 'ai',
        label: kind === 'scriptDraft' ? `AI draft v${nextNum}` : `AI revision v${nextNum}`,
        aiPrompt: kind,
      });
      setVersions((prev) => [created, ...prev]);
      setActiveId(created.id);
      setBody(created.body);
      setCompareId(activeVersion?.id || null);
      setSaveState('saved');
      setSaveError(null);
      await activityRepo.log(
        video.id,
        'ai',
        kind === 'scriptDraft' ? `Generated AI script v${nextNum}` : `Generated AI revision v${nextNum}`
      );
      notify(`Created AI version v${nextNum}. Manual drafts were preserved.`, 'success');
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        notify('AI generation canceled.', 'info');
      } else {
        setAiError(err instanceof Error ? err.message : 'AI generation failed.');
      }
    } finally {
      setAiLoading(false);
      abortRef.current = null;
    }
  }

  function requestSwitchVersion(targetId: string) {
    if (targetId === activeId) return;
    if (isDirty) {
      setPendingSwitchId(targetId);
      return;
    }
    const target = versions.find((v) => v.id === targetId);
    if (!target) return;
    setActiveId(target.id);
    setBody(target.body);
    setSaveState('saved');
    setSaveError(null);
  }

  function confirmSwitchVersion() {
    if (!pendingSwitchId) return;
    const target = versions.find((v) => v.id === pendingSwitchId);
    setPendingSwitchId(null);
    if (!target) return;
    setActiveId(target.id);
    setBody(target.body);
    setSaveState('saved');
    setSaveError(null);
  }

  if (loading) return <LoadingRows count={4} />;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-9 space-y-4">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <Tabs<'edit' | 'preview' | 'compare'>
            variant="segmented"
            ariaLabel="Script editor mode"
            value={mode}
            onChange={(next) => setMode(next)}
            items={[
              { value: 'edit', label: 'Edit', icon: <Pencil className="w-3.5 h-3.5" /> },
              { value: 'preview', label: 'Preview', icon: <Eye className="w-3.5 h-3.5" /> },
              {
                value: 'compare',
                label: 'Compare',
                icon: <Columns2 className="w-3.5 h-3.5" />,
                disabled: versions.length < 2,
              },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums text-xs text-fg-secondary">
              {words.toLocaleString()} words · ~{readTime}
            </span>
            {aiLoading ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => abortRef.current?.abort()}
                leftIcon={<Square className="w-3 h-3" />}
                className="border-[var(--cs-error-border)] text-danger-text hover:bg-danger-soft"
              >
                Cancel AI
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void runAiDraft('improveText')}
                  leftIcon={<Sparkles className="w-3.5 h-3.5 text-info-text" />}
                >
                  Improve selection
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void runAiDraft('scriptDraft')}
                  leftIcon={<Sparkles className="w-3.5 h-3.5" />}
                >
                  Generate script
                </Button>
              </>
            )}
          </div>
        </div>

        {aiError && <ErrorBanner message={aiError} />}
        {saveError && (
          <ErrorBanner message={saveError} onRetry={() => void updateCurrentManual(false)} />
        )}

        {mode === 'edit' && (
          <Card padding="none" className="overflow-hidden">
            {activeVersion?.source === 'ai' ? (
              <div className="px-4 py-2.5 border-b border-line-subtle bg-info-soft flex flex-wrap items-center justify-between gap-2 text-xs text-fg-secondary">
                <div className="flex items-center gap-2">
                  <AiBadge />
                  <span>
                    AI draft v{activeVersion.version} — editing &amp; saving creates a new manual version so this AI draft stays preserved.
                  </span>
                </div>
              </div>
            ) : !activeVersion ? (
              <div className="px-4 py-2.5 border-b border-line-subtle bg-surface-secondary/50 text-xs text-fg-secondary">
                No saved version yet. Click <strong className="font-medium text-fg">Save</strong> to create v1 and enable autosave.
              </div>
            ) : null}

            <textarea
              ref={textareaRef}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={22}
              placeholder="Write your script in Markdown, or generate a first draft with AI…"
              className="w-full p-5 bg-transparent text-sm leading-relaxed font-sans text-fg placeholder:text-fg-muted focus:outline-none resize-y"
            />

            <div className="px-4 py-3 border-t border-line-subtle bg-surface-secondary/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-xs font-mono">
                {saveState === 'saving' && (
                  <span className="inline-flex items-center gap-1.5 text-fg-secondary">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving…
                  </span>
                )}
                {saveState === 'saved' && (
                  <span className="inline-flex items-center gap-1.5 text-success-text">
                    <Check className="w-3.5 h-3.5" /> Saved
                  </span>
                )}
                {saveState === 'unsaved' && (
                  <span className="inline-flex items-center gap-1.5 text-warning-text">
                    Unsaved changes{canAutosave ? ' · autosaving…' : ' · save to keep'}
                  </span>
                )}
                {saveState === 'error' && (
                  <span className="inline-flex items-center gap-1.5 text-danger-text">
                    <AlertCircle className="w-3.5 h-3.5" /> Save failed
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={saving}
                  onClick={() => void saveNewManualVersion()}
                >
                  Save as new version
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={saving}
                  onClick={() => void updateCurrentManual(false)}
                  leftIcon={<Save className="w-3.5 h-3.5" />}
                >
                  {saving ? 'Saving…' : activeVersion?.source === 'ai' || !activeVersion ? 'Save new v' : 'Save'}
                </Button>
              </div>
            </div>
          </Card>
        )}

        {mode === 'preview' && (
          <Card padding="lg" className="min-h-[380px] script-prose text-sm text-fg">
            {body.trim() ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
            ) : (
              <p className="text-fg-muted">Nothing to preview yet.</p>
            )}
          </Card>
        )}

        {mode === 'compare' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Card padding="md" className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-fg-secondary">
                <span>Active: v{activeVersion?.version}</span>
                {activeVersion?.source === 'ai' && <AiBadge />}
              </div>
              <pre className="text-xs whitespace-pre-wrap font-mono text-fg max-h-[460px] overflow-y-auto leading-relaxed">
                {body}
              </pre>
            </Card>
            <Card padding="md" className="space-y-2.5">
              <Select
                size="sm"
                value={compareId || ''}
                onChange={(e) => setCompareId(e.target.value)}
                options={versions.map((v) => ({
                  value: v.id,
                  label: `v${v.version} (${v.source}) — ${v.label || 'Draft'}`,
                }))}
              />
              <pre className="text-xs whitespace-pre-wrap font-mono text-fg max-h-[460px] overflow-y-auto leading-relaxed">
                {compareVersion?.body || ''}
              </pre>
            </Card>
          </div>
        )}

        <ScriptAiToolsPanel
          video={video}
          channel={channel}
          scriptBody={body}
          onInsertHook={(hookText) => {
            setMode('edit');
            setBody((prev) => `## Rewritten Hook\n${hookText}\n\n${prev}`);
            notify('Prepended rewritten hook to the editor. Review and save to keep it.', 'info');
          }}
        />
      </div>

      {/* Version history */}
      <aside className="lg:col-span-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
            <History className="w-3.5 h-3.5 text-fg-muted" />
            Version history
          </div>
          <Badge variant="default" size="sm" mono>
            {versions.length}
          </Badge>
        </div>
        <Card padding="none" className="divide-y divide-line-subtle max-h-[560px] overflow-y-auto">
          {versions.length === 0 ? (
            <p className="p-4 text-xs text-fg-secondary">No saved versions yet.</p>
          ) : (
            versions.map((v) => {
              const selected = v.id === activeId;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => requestSwitchVersion(v.id)}
                  className={cn(
                    'w-full text-left px-3.5 py-3 transition-colors border-l-2',
                    selected
                      ? 'bg-accent-soft border-accent'
                      : 'border-transparent hover:bg-surface-hover'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-fg truncate">
                      v{v.version} · {v.label || 'Draft'}
                    </span>
                    {v.source === 'ai' && <AiBadge />}
                  </div>
                  <p className="mt-1 text-[11px] font-mono tabular-nums text-fg-secondary">
                    {formatDateTime(v.createdAt)} · {countWords(v.body)}w
                  </p>
                </button>
              );
            })
          )}
        </Card>
      </aside>

      <ConfirmationDialog
        open={Boolean(pendingSwitchId)}
        title="Discard unsaved script changes?"
        description="You have unsaved edits in the current script draft. Switching versions without saving will discard those changes."
        confirmLabel="Discard & switch"
        cancelLabel="Keep editing"
        variant="destructive"
        onConfirm={confirmSwitchVersion}
        onClose={() => setPendingSwitchId(null)}
      />
    </div>
  );
}
