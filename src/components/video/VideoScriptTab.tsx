import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Columns2, Eye, History, Pencil, Save, Sparkles, Square } from 'lucide-react';
import { AiBadge, ErrorBanner, LoadingRows } from '@/src/components/ui/Primitives';
import { ScriptAiToolsPanel } from '@/src/components/video/ScriptAiToolsPanel';
import { activityRepo, scriptRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { aiService } from '@/src/services/aiService';
import { countWords, estimateReadTimeMinutes, formatDateTime } from '@/src/lib/utils';
import type { Channel, ScriptVersion, Video } from '@/src/types/models';

export function VideoScriptTab({ video, channel }: { video: Video; channel: Channel }) {
  const { notify } = useStudio();
  const [versions, setVersions] = useState<ScriptVersion[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview' | 'compare'>('edit');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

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
      })
      .catch(() => notify('Failed to load script versions.', 'error'))
      .finally(() => setLoading(false));
  }, [video.id, notify]);

  const activeVersion = versions.find((v) => v.id === activeId);
  const compareVersion = versions.find((v) => v.id === compareId);
  const words = countWords(body);
  const readTime = estimateReadTimeMinutes(words, 150);

  async function saveNewManualVersion(label?: string) {
    setSaving(true);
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
      await activityRepo.log(video.id, 'edit', `Saved script v${nextNum}`);
      notify(`Saved script v${nextNum}.`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to save script.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function updateCurrentManual() {
    if (!activeVersion || activeVersion.source === 'ai') {
      await saveNewManualVersion();
      return;
    }
    setSaving(true);
    try {
      await scriptRepo.update(activeVersion.id, { body });
      setVersions((prev) =>
        prev.map((v) => (v.id === activeVersion.id ? { ...v, body } : v))
      );
      notify('Script updated.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to update script.', 'error');
    } finally {
      setSaving(false);
    }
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
        channel,
        title: video.title,
        hook: video.hook,
        notes: video.notes,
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

  if (loading) return <LoadingRows count={4} />;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-9 space-y-3">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md ${mode === 'edit' ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              <Pencil className="w-3 h-3" /> Edit
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md ${mode === 'preview' ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              <Eye className="w-3 h-3" /> Preview
            </button>
            <button
              type="button"
              onClick={() => setMode('compare')}
              disabled={versions.length < 2}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md disabled:opacity-40 ${mode === 'compare' ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              <Columns2 className="w-3 h-3" /> Compare
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums text-xs text-slate-500">
              {words.toLocaleString()} words · ~{readTime}
            </span>
            {aiLoading ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400"
              >
                <Square className="w-3 h-3" /> Cancel AI
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void runAiDraft('improveText')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#13161C] hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  Improve selection
                </button>
                <button
                  type="button"
                  onClick={() => void runAiDraft('scriptDraft')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Generate script
                </button>
              </>
            )}
          </div>
        </div>

        {aiError && <ErrorBanner message={aiError} />}

        {mode === 'edit' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden">
            {activeVersion?.source === 'ai' && (
              <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                <div className="flex items-center gap-2">
                  <AiBadge />
                  <span>AI draft v{activeVersion.version} — saving edits creates a new manual version.</span>
                </div>
              </div>
            )}
            <textarea
              ref={textareaRef}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={20}
              placeholder="Write your script in Markdown, or generate a first draft with AI…"
              className="w-full p-4 bg-transparent text-sm leading-relaxed font-sans text-slate-900 dark:text-slate-100 focus:outline-none resize-y"
            />
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveNewManualVersion()}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Save as new version
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void updateCurrentManual()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        )}

        {mode === 'preview' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-6 min-h-[360px] script-prose text-sm text-slate-800 dark:text-slate-200">
            {body.trim() ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
            ) : (
              <p className="text-slate-400">Nothing to preview yet.</p>
            )}
          </div>
        )}

        {mode === 'compare' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-2">
              <p className="text-xs font-semibold text-slate-500 flex items-center gap-2">
                Active: v{activeVersion?.version} {activeVersion?.source === 'ai' && <AiBadge />}
              </p>
              <pre className="text-xs whitespace-pre-wrap font-mono text-slate-700 dark:text-slate-300 max-h-[420px] overflow-y-auto">
                {body}
              </pre>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-4 space-y-2">
              <select
                value={compareId || ''}
                onChange={(e) => setCompareId(e.target.value)}
                className="text-xs rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.version} ({v.source}) — {v.label || 'Draft'}
                  </option>
                ))}
              </select>
              <pre className="text-xs whitespace-pre-wrap font-mono text-slate-700 dark:text-slate-300 max-h-[420px] overflow-y-auto">
                {compareVersion?.body || ''}
              </pre>
            </div>
          </div>
        )}

        <ScriptAiToolsPanel
          video={video}
          channel={channel}
          scriptBody={body}
          onInsertHook={(hookText) => {
            setMode('edit');
            setBody((prev) => `## Rewritten Hook\n${hookText}\n\n${prev}`);
            notify('Prepended rewritten hook to the editor. Click Save to keep it.', 'info');
          }}
        />
      </div>

      {/* Version history */}
      <aside className="lg:col-span-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <History className="w-3.5 h-3.5" />
          Version history ({versions.length})
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[520px] overflow-y-auto">
          {versions.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">No saved versions yet.</p>
          ) : (
            versions.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  setActiveId(v.id);
                  setBody(v.body);
                }}
                className={`w-full text-left px-3 py-2.5 transition-colors ${
                  v.id === activeId
                    ? 'bg-blue-50/70 dark:bg-blue-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    v{v.version} · {v.label || 'Draft'}
                  </span>
                  {v.source === 'ai' && <AiBadge />}
                </div>
                <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                  {formatDateTime(v.createdAt)} · {countWords(v.body)}w
                </p>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
