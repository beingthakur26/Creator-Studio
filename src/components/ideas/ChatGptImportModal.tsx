import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  FileJson,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  IconButton,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { scriptRepo, videoRepo } from '@/src/data/repositories';
import {
  detectIdeaImportFormat,
  findDuplicateVideoTitles,
  parseIdeaImportLocally,
  type IdeaImportFormat,
  type ParsedImportedIdea,
} from '@/src/lib/ideaImportParser';
import { aiService } from '@/src/services/aiService';
import { cn, isValidSafeUrl } from '@/src/lib/utils';

type ImportStep = 'input' | 'preview' | 'done';

interface ImportOutcome {
  title: string;
  status: 'created' | 'script_added' | 'skipped' | 'failed';
  detail?: string;
  videoId?: string;
}

const FORMAT_LABELS: Record<Exclude<IdeaImportFormat, 'auto'>, string> = {
  json: 'Structured JSON',
  single: 'Single idea',
  multiple: 'Multiple ideas',
  script_draft: 'Script draft',
};

export function ChatGptImportModal({
  open,
  defaultChannelId,
  onClose,
  onImported,
}: {
  open: boolean;
  defaultChannelId?: string;
  onClose: () => void;
  onImported?: (channelId: string) => void;
}) {
  const { channels, videos, refreshAll, notify } = useStudio();

  const [step, setStep] = useState<ImportStep>('input');
  const [channelId, setChannelId] = useState(defaultChannelId || '');
  const [requestedFormat, setRequestedFormat] = useState<IdeaImportFormat>('auto');
  const [rawText, setRawText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ParsedImportedIdea[]>([]);
  const [detectedFormat, setDetectedFormat] = useState<Exclude<IdeaImportFormat, 'auto'>>('single');
  const [usedAi, setUsedAi] = useState(false);
  const [attachScriptTargetId, setAttachScriptTargetId] = useState<Record<string, string>>({});
  const [outcomes, setOutcomes] = useState<ImportOutcome[]>([]);

  useEffect(() => {
    if (!open) return;
    setStep('input');
    setChannelId(defaultChannelId || channels[0]?.id || '');
    setRequestedFormat('auto');
    setRawText('');
    setItems([]);
    setUsedAi(false);
    setError(null);
    setAttachScriptTargetId({});
    setOutcomes([]);
  }, [open, defaultChannelId, channels]);

  const liveDetectedFormat = useMemo(() => {
    if (requestedFormat !== 'auto') return requestedFormat;
    if (!rawText.trim()) return 'single';
    return detectIdeaImportFormat(rawText);
  }, [rawText, requestedFormat]);

  const channelVideos = useMemo(
    () => videos.filter((v) => v.channelId === channelId),
    [videos, channelId]
  );

  const selectedChannel = useMemo(
    () => channels.find((c) => c.id === channelId) || null,
    [channels, channelId]
  );

  function handleParseLocal() {
    setError(null);
    const result = parseIdeaImportLocally(rawText, requestedFormat);
    if (result.error || result.items.length === 0) {
      setError(result.error || 'Could not parse any ideas from this text.');
      return;
    }
    setDetectedFormat(result.detectedFormat);
    setItems(result.items);
    setUsedAi(false);
    setStep('preview');
  }

  async function handleExtractWithAi() {
    if (!rawText.trim()) {
      setError('Paste text from ChatGPT or another source first.');
      return;
    }
    if (!selectedChannel) {
      setError('Select a target channel first.');
      return;
    }
    setError(null);
    setExtracting(true);
    try {
      const hint =
        requestedFormat === 'auto'
          ? `Auto-detected hint: ${FORMAT_LABELS[liveDetectedFormat]}.`
          : `User specified: ${FORMAT_LABELS[requestedFormat]}.`;
      const extracted = await aiService.generate('ideaExtract', {
        channel: {
          name: selectedChannel.name,
          niche: selectedChannel.niche,
          language: selectedChannel.language,
          bible: selectedChannel.bible,
          bibleDetails: selectedChannel.bibleDetails,
          description: selectedChannel.description,
          pillars: selectedChannel.pillars,
        },
        notes: rawText,
        instruction: hint,
      });

      if (!extracted || extracted.length === 0) {
        setError('AI could not find any ideas to extract. Try "Parse locally" or reformat the input.');
        return;
      }

      const now = Date.now().toString(36);
      setItems(
        extracted.map((entry, idx) => ({
          tempId: `ai_${now}_${idx}`,
          selected: true,
          title: entry.title.slice(0, 200),
          hook: entry.hook?.trim() || undefined,
          summary: entry.summary?.trim() || undefined,
          angle: entry.angle?.trim() || undefined,
          cta: entry.cta?.trim() || undefined,
          pillar: entry.pillar?.trim() || undefined,
          format: entry.format,
          targetLength: entry.targetLength,
          keywords: entry.keywords?.filter(Boolean),
          notes: entry.notes?.trim() || undefined,
          scriptBody: entry.scriptBody?.trim() || undefined,
        }))
      );
      setDetectedFormat(liveDetectedFormat);
      setUsedAi(true);
      setStep('preview');
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? `${err.message} You can still use "Parse locally" without AI.`
          : 'AI extraction failed. Try "Parse locally" instead.'
      );
    } finally {
      setExtracting(false);
    }
  }

  function updateItem(tempId: string, patch: Partial<ParsedImportedIdea>) {
    setItems((prev) => prev.map((it) => (it.tempId === tempId ? { ...it, ...patch } : it)));
  }

  function removeItem(tempId: string) {
    setItems((prev) => prev.filter((it) => it.tempId !== tempId));
  }

  async function handleConfirmImport() {
    if (!channelId) {
      setError('Select a target channel before importing.');
      return;
    }
    const chosen = items.filter((it) => it.selected && it.title.trim());
    if (chosen.length === 0) {
      setError('Select at least one idea with a title to import.');
      return;
    }

    setImporting(true);
    setError(null);
    const results: ImportOutcome[] = [];

    for (const item of chosen) {
      const targetExistingId = attachScriptTargetId[item.tempId];
      try {
        if (targetExistingId && item.scriptBody?.trim()) {
          const versions = await scriptRepo.listByVideo(targetExistingId);
          const nextVer = versions.length > 0 ? Math.max(...versions.map((v) => v.version)) + 1 : 1;
          await scriptRepo.create({
            videoId: targetExistingId,
            version: nextVer,
            label: `Imported draft v${nextVer}`,
            body: item.scriptBody.trim().slice(0, 25000),
            source: 'import',
          });
          results.push({
            title: item.title,
            status: 'script_added',
            detail: `Saved as script v${nextVer} without overwriting prior versions.`,
            videoId: targetExistingId,
          });
          continue;
        }

        const safeRefUrl =
          item.referenceUrl && isValidSafeUrl(item.referenceUrl) ? item.referenceUrl : undefined;

        const created = await videoRepo.create({
          channelId,
          title: item.title.trim(),
          hook: item.hook,
          summary: item.summary,
          angle: item.angle,
          cta: item.cta,
          pillar: item.pillar,
          format: item.format,
          targetLength: item.targetLength,
          keywords: item.keywords,
          notes: item.notes,
          referenceUrl: safeRefUrl,
          stage: 'Idea',
          source: 'import',
        });

        if (item.scriptBody?.trim()) {
          await scriptRepo.create({
            videoId: created.id,
            version: 1,
            label: 'Imported draft v1',
            body: item.scriptBody.trim().slice(0, 25000),
            source: 'import',
          });
        }

        results.push({
          title: item.title,
          status: 'created',
          detail: item.scriptBody?.trim() ? 'Idea and script draft v1 created.' : 'Idea created.',
          videoId: created.id,
        });
      } catch (err: unknown) {
        results.push({
          title: item.title,
          status: 'failed',
          detail: err instanceof Error ? err.message : 'Failed to save record.',
        });
      }
    }

    await refreshAll();
    setOutcomes(results);
    setImporting(false);
    setStep('done');

    const createdCount = results.filter((r) => r.status === 'created' || r.status === 'script_added').length;
    const failedCount = results.filter((r) => r.status === 'failed').length;
    notify(
      failedCount > 0
        ? `Imported ${createdCount} item(s), ${failedCount} failed.`
        : `Imported ${createdCount} item(s) to ${selectedChannel?.name || 'channel'}.`,
      failedCount > 0 ? 'error' : 'success'
    );
    if (createdCount > 0) onImported?.(channelId);
  }

  const selectedCount = items.filter((it) => it.selected && it.title.trim()).length;

  return (
    <Modal
      open={open}
      title="Import ideas from ChatGPT or JSON"
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      {step === 'input' && (
        <div className="space-y-4">
          <div className="rounded-[var(--cs-radius-card)] border border-line-subtle bg-surface-secondary/40 px-3.5 py-2.5 flex items-start gap-2.5">
            <ClipboardPaste className="w-4 h-4 text-fg-secondary shrink-0 mt-0.5" />
            <p className="text-xs text-fg-secondary leading-relaxed">
              Copy and paste ideas, hooks, briefs, script drafts, or JSON directly from ChatGPT (no external ChatGPT account connection required). Review and edit every extracted field before saving.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Target channel"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              options={
                channels.length > 0
                  ? channels.map((c) => ({ value: c.id, label: c.name }))
                  : [{ value: '', label: 'Create a channel first' }]
              }
            />
            <Select
              label="Input format"
              value={requestedFormat}
              onChange={(e) => setRequestedFormat(e.target.value as IdeaImportFormat)}
              options={[
                {
                  value: 'auto',
                  label: rawText.trim()
                    ? `Auto-detect (${FORMAT_LABELS[liveDetectedFormat]})`
                    : 'Auto-detect',
                },
                { value: 'single', label: 'Single idea / brief' },
                { value: 'multiple', label: 'Multiple ideas (numbered / ---)' },
                { value: 'script_draft', label: 'Script draft' },
                { value: 'json', label: 'Structured JSON' },
              ]}
            />
          </div>

          <Textarea
            label="Paste ideas or JSON"
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={9}
            placeholder={`Example:\n1. Why Old Batteries Never Die\nHook: What if your dead laptop battery still held 40% charge?\nSummary: Explain cell balancing and safe recovery.\n\n---\n\nOr paste JSON: [{ "title": "...", "hook": "...", "pillar": "..." }]`}
          />

          {error && <ErrorBanner message={error} />}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5 text-[11px] text-fg-muted">
              <FileJson className="w-3.5 h-3.5" />
              <span>Detected: {FORMAT_LABELS[liveDetectedFormat]}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!rawText.trim() || extracting}
                onClick={handleParseLocal}
              >
                Parse locally
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={extracting}
                disabled={!rawText.trim() || !channelId}
                onClick={() => void handleExtractWithAi()}
                leftIcon={<Sparkles className="w-3.5 h-3.5" />}
              >
                {extracting ? 'Extracting…' : 'Extract with AI'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {step === 'preview' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" size="sm">
                {FORMAT_LABELS[detectedFormat]}
              </Badge>
              {usedAi && (
                <Badge variant="info" size="sm">
                  AI-assisted extraction
                </Badge>
              )}
              <span className="text-xs text-fg-secondary">
                Importing into <span className="font-medium text-fg">{selectedChannel?.name}</span>
              </span>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setStep('input')}>
              Back to input
            </Button>
          </div>

          <p className="text-[11px] text-fg-secondary">
            Only fields found in your input are populated — nothing is invented. Uncheck any duplicate or unwanted item before importing.
          </p>

          {error && <ErrorBanner message={error} />}

          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
            {items.map((item) => {
              const dup = findDuplicateVideoTitles(item.title, channelVideos);
              const existingTarget = attachScriptTargetId[item.tempId] || '';
              return (
                <Card
                  key={item.tempId}
                  padding="md"
                  className={cn(!item.selected && 'opacity-60')}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={item.selected}
                        aria-label={`Select ${item.title}`}
                        onClick={() => updateItem(item.tempId, { selected: !item.selected })}
                        className={cn(
                          'mt-1 w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors',
                          item.selected
                            ? 'border-accent bg-accent text-accent-fg'
                            : 'border-line bg-surface'
                        )}
                      >
                        {item.selected && <Check className="w-3 h-3" />}
                      </button>

                      <div className="flex-1 min-w-0 space-y-2.5">
                        {dup && (
                          <div className="flex items-center gap-1.5 text-[11px] text-warning-text">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Possible duplicate of existing item &ldquo;{dup.title}&rdquo; ({dup.stage}).
                            </span>
                          </div>
                        )}

                        <Input
                          label="Title"
                          size="sm"
                          value={item.title}
                          onChange={(e) => updateItem(item.tempId, { title: e.target.value })}
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <Input
                            label="Hook (optional)"
                            size="sm"
                            value={item.hook || ''}
                            onChange={(e) =>
                              updateItem(item.tempId, { hook: e.target.value || undefined })
                            }
                            placeholder="Not provided"
                          />
                          <Input
                            label="Pillar (optional)"
                            size="sm"
                            value={item.pillar || ''}
                            onChange={(e) =>
                              updateItem(item.tempId, { pillar: e.target.value || undefined })
                            }
                            placeholder="Not provided"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <Input
                            label="Angle (optional)"
                            size="sm"
                            value={item.angle || ''}
                            onChange={(e) =>
                              updateItem(item.tempId, { angle: e.target.value || undefined })
                            }
                            placeholder="Not provided"
                          />
                          <Select
                            label="Content type"
                            size="sm"
                            value={item.format || ''}
                            onChange={(e) =>
                              updateItem(item.tempId, {
                                format:
                                  e.target.value === 'long' || e.target.value === 'short'
                                    ? e.target.value
                                    : undefined,
                              })
                            }
                            options={[
                              { value: '', label: 'Unspecified' },
                              { value: 'long', label: 'Long-form' },
                              { value: 'short', label: 'Short' },
                            ]}
                          />
                        </div>

                        {(item.summary !== undefined || item.notes !== undefined) && (
                          <Textarea
                            label="Summary / brief"
                            value={item.summary || ''}
                            onChange={(e) =>
                              updateItem(item.tempId, { summary: e.target.value || undefined })
                            }
                            rows={2}
                            placeholder="Not provided"
                          />
                        )}

                        {item.notes && (
                          <Textarea
                            label="Research / notes"
                            value={item.notes}
                            onChange={(e) =>
                              updateItem(item.tempId, { notes: e.target.value || undefined })
                            }
                            rows={2}
                          />
                        )}

                        {item.scriptBody && (
                          <div className="space-y-2 pt-1 border-t border-line-subtle">
                            <Select
                              label="Script draft destination"
                              size="sm"
                              value={existingTarget}
                              onChange={(e) =>
                                setAttachScriptTargetId((prev) => ({
                                  ...prev,
                                  [item.tempId]: e.target.value,
                                }))
                              }
                              options={[
                                { value: '', label: 'Create as new idea + script v1' },
                                ...channelVideos.map((v) => ({
                                  value: v.id,
                                  label: `Attach as new version to: ${v.title}`,
                                })),
                              ]}
                            />
                            <p className="text-[11px] text-fg-secondary font-mono">
                              Script length: {item.scriptBody.trim().split(/\s+/).length} words (saved safely as a new version).
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    <IconButton
                      label={`Remove ${item.title}`}
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 className="w-3.5 h-3.5" />}
                      onClick={() => removeItem(item.tempId)}
                      className="text-fg-muted hover:text-danger-text hover:bg-danger-soft shrink-0"
                    />
                  </div>
                </Card>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-line-subtle">
            <span className="text-xs text-fg-secondary">
              {selectedCount} of {items.length} selected
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose} disabled={importing}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={importing}
                disabled={selectedCount === 0}
                onClick={() => void handleConfirmImport()}
              >
                {importing ? 'Importing…' : `Import ${selectedCount} item${selectedCount === 1 ? '' : 's'}`}
              </Button>
            </div>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-success-text">
            <CheckCircle2 className="w-5 h-5" />
            <p className="text-sm font-medium text-fg">Import complete</p>
          </div>
          <div className="border border-line rounded-[var(--cs-radius-card)] divide-y divide-line-subtle max-h-64 overflow-y-auto bg-surface">
            {outcomes.map((o, idx) => (
              <div key={`${o.title}-${idx}`} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-fg truncate">{o.title}</p>
                  {o.detail && <p className="text-[11px] text-fg-secondary mt-0.5">{o.detail}</p>}
                </div>
                <Badge
                  size="sm"
                  variant={
                    o.status === 'failed'
                      ? 'error'
                      : o.status === 'skipped'
                      ? 'warning'
                      : 'success'
                  }
                >
                  {o.status === 'script_added'
                    ? 'Script v+'
                    : o.status === 'created'
                    ? 'Created'
                    : o.status === 'failed'
                    ? 'Failed'
                    : 'Skipped'}
                </Badge>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setStep('input')}>
              Import more
            </Button>
            <Button variant="primary" size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
