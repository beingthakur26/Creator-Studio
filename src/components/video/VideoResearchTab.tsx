import { useRef, useState, type FormEvent } from 'react';
import {
  Check,
  ClipboardCopy,
  ExternalLink,
  Pencil,
  Plus,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  AiBadge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorBanner,
  IconButton,
  Input,
  Textarea,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { activityRepo } from '@/src/data/repositories';
import { aiService } from '@/src/services/aiService';
import { generateId, isValidSafeUrl } from '@/src/lib/utils';
import type { Channel, Video, VideoResearchLink } from '@/src/types/models';

export function VideoResearchTab({
  video,
  channel,
  links,
  notes,
  onLinksChange,
  onNotesChange,
}: {
  video?: Video;
  channel?: Channel;
  links: VideoResearchLink[];
  notes: string;
  onLinksChange: (next: VideoResearchLink[]) => void;
  onNotesChange: (next: string) => void;
}) {
  const { notify } = useStudio();

  const [newLabel, setNewLabel] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newNote, setNewNote] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editNote, setEditNote] = useState('');

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const url = newUrl.trim().slice(0, 1000);
    if (!url || !isValidSafeUrl(url)) {
      notify('Research link URL must start with https:// or http://.', 'error');
      return;
    }
    if (links.length >= 100) {
      notify('Maximum of 100 research links per video.', 'error');
      return;
    }
    const label = (newLabel.trim() || url).slice(0, 160);
    const note = newNote.trim().slice(0, 1000);
    const entry: VideoResearchLink = {
      id: generateId('rl'),
      label,
      url,
      ...(note ? { note } : {}),
    };
    onLinksChange([...links, entry]);
    setNewLabel('');
    setNewUrl('');
    setNewNote('');
  }

  function startEdit(item: VideoResearchLink) {
    setEditingId(item.id);
    setEditLabel(item.label);
    setEditUrl(item.url);
    setEditNote(item.note || '');
  }

  function saveEdit(id: string) {
    const url = editUrl.trim().slice(0, 1000);
    if (!url || !isValidSafeUrl(url)) {
      notify('Research link URL must start with https:// or http://.', 'error');
      return;
    }
    const label = (editLabel.trim() || url).slice(0, 160);
    const note = editNote.trim().slice(0, 1000);
    const next = links.map((l) =>
      l.id === id ? { id: l.id, label, url, ...(note ? { note } : {}) } : l
    );
    onLinksChange(next);
    setEditingId(null);
  }

  function deleteLink(id: string) {
    if (editingId === id) setEditingId(null);
    onLinksChange(links.filter((l) => l.id !== id));
  }

  async function handleSynthesizeResearch() {
    if (!channel || !video) return;
    setAiError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setAiLoading(true);
    try {
      const linkSummary = links
        .map((l, i) => `${i + 1}. ${l.label} (${l.url})${l.note ? ` — ${l.note}` : ''}`)
        .join('\n');
      const sourceMaterial = [
        `Video title: ${video.title}`,
        video.hook ? `Hook: ${video.hook}` : '',
        video.angle ? `Angle: ${video.angle}` : '',
        linkSummary ? `Research links:\n${linkSummary}` : '',
        notes.trim() ? `Existing notes:\n${notes.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const result = await aiService.generate('improveText', {
        channel,
        title: video.title,
        hook: video.hook,
        notes: sourceMaterial,
        selection:
          notes.trim() ||
          `Organize key research angles, verifiable claims to check, and an outline structure for "${video.title}".`,
        signal: controller.signal,
      });

      const text = result.trim();
      if (!text) {
        setAiError('AI returned an empty suggestion.');
        return;
      }
      setAiSuggestion(text);
      await activityRepo.log(video.id, 'ai', 'Generated research synthesis suggestion');
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        notify('AI synthesis canceled.', 'info');
      } else {
        setAiError(err instanceof Error ? err.message : 'AI synthesis failed.');
      }
    } finally {
      setAiLoading(false);
      abortRef.current = null;
    }
  }

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Research links */}
      <Card padding="md">
        <CardHeader className="flex-row items-start justify-between gap-2">
          <div>
            <CardTitle>Research links</CardTitle>
            <CardDescription>
              Sources, articles, papers, or reference videos for this idea.
            </CardDescription>
          </div>
          <span className="font-mono tabular-nums text-xs text-fg-muted shrink-0">
            {links.length}/100
          </span>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          <form
            onSubmit={handleAdd}
            className="rounded-[var(--cs-radius-card)] border border-line bg-surface-secondary/50 p-3.5 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                size="md"
                value={newLabel}
                maxLength={160}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Label (e.g., Benchmark report)"
                aria-label="Research link label"
              />
              <Input
                size="md"
                type="url"
                required
                value={newUrl}
                maxLength={1000}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://..."
                aria-label="Research link URL"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Input
                size="md"
                value={newNote}
                maxLength={1000}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Short note (optional)"
                aria-label="Research link note"
                wrapperClassName="flex-1"
              />
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={!newUrl.trim()}
                leftIcon={<Plus className="w-3.5 h-3.5" />}
              >
                Add link
              </Button>
            </div>
          </form>

          {links.length === 0 ? (
            <p className="py-4 text-sm text-fg-secondary text-center">
              No research links yet. Add sources above to keep everything in one place.
            </p>
          ) : (
            <div className="divide-y divide-line-subtle border-t border-line-subtle">
              {links.map((item) => {
                const isEditing = editingId === item.id;
                if (isEditing) {
                  return (
                    <div key={item.id} className="py-3 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <Input
                          size="sm"
                          value={editLabel}
                          maxLength={160}
                          onChange={(e) => setEditLabel(e.target.value)}
                          placeholder="Label"
                          aria-label="Edit link label"
                        />
                        <Input
                          size="sm"
                          type="url"
                          value={editUrl}
                          maxLength={1000}
                          onChange={(e) => setEditUrl(e.target.value)}
                          placeholder="https://..."
                          aria-label="Edit link URL"
                        />
                      </div>
                      <Input
                        size="sm"
                        value={editNote}
                        maxLength={1000}
                        onChange={(e) => setEditNote(e.target.value)}
                        placeholder="Note (optional)"
                        aria-label="Edit link note"
                      />
                      <div className="flex items-center gap-2 justify-end">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingId(null)}
                          leftIcon={<X className="w-3.5 h-3.5" />}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => saveEdit(item.id)}
                          leftIcon={<Check className="w-3.5 h-3.5" />}
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  );
                }

                const safeUrl = isValidSafeUrl(item.url);
                return (
                  <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      {safeUrl ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-fg hover:text-accent hover:underline break-all transition-colors"
                        >
                          <span>{item.label}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 text-fg-muted" />
                        </a>
                      ) : (
                        <span className="text-sm font-medium text-fg">{item.label}</span>
                      )}
                      <p className="text-xs font-mono text-fg-muted truncate">{item.url}</p>
                      {item.note && (
                        <p className="text-xs text-fg-secondary pt-0.5 leading-relaxed">
                          {item.note}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        label={`Edit ${item.label}`}
                        size="sm"
                        variant="ghost"
                        icon={<Pencil className="w-3.5 h-3.5" />}
                        onClick={() => startEdit(item)}
                      />
                      <IconButton
                        label={`Delete ${item.label}`}
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => deleteLink(item.id)}
                        className="text-fg-muted hover:text-danger-text hover:bg-danger-soft"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Free-text research notes + safe AI synthesis */}
      <Card padding="md">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Research notes</CardTitle>
            <CardDescription>
              Scratchpad for quotes, timestamps, facts, and outline thoughts. Autosaves automatically.
            </CardDescription>
          </div>
          {channel && video && (
            aiLoading ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => abortRef.current?.abort()}
                leftIcon={<Square className="w-3 h-3" />}
                className="border-[var(--cs-error-border)] text-danger-text hover:bg-danger-soft"
              >
                Cancel
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleSynthesizeResearch()}
                leftIcon={<Sparkles className="w-3.5 h-3.5" />}
              >
                Organize with AI
              </Button>
            )
          )}
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          {aiError && <ErrorBanner message={aiError} />}

          {aiSuggestion && (
            <div className="rounded-[var(--cs-radius-card)] border border-[var(--cs-info-border)] bg-info-soft p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-fg inline-flex items-center gap-2">
                  <AiBadge /> Review AI suggestion (your notes were not modified)
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const next = notes.trim()
                        ? `${notes.trimEnd()}\n\n${aiSuggestion}`
                        : aiSuggestion;
                      onNotesChange(next.slice(0, 10000));
                      setAiSuggestion(null);
                      notify('Appended AI suggestion to research notes.', 'success');
                    }}
                  >
                    Append
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onNotesChange(aiSuggestion.slice(0, 10000));
                      setAiSuggestion(null);
                      notify('Replaced research notes with AI suggestion.', 'success');
                    }}
                  >
                    Replace notes
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<ClipboardCopy className="w-3 h-3" />}
                    onClick={() => {
                      void navigator.clipboard.writeText(aiSuggestion);
                      notify('Copied AI suggestion.', 'success');
                    }}
                  >
                    Copy
                  </Button>
                  <IconButton
                    label="Discard AI suggestion"
                    size="sm"
                    variant="ghost"
                    icon={<X className="w-3.5 h-3.5" />}
                    onClick={() => setAiSuggestion(null)}
                  />
                </div>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-fg leading-relaxed max-h-64 overflow-y-auto">
                {aiSuggestion}
              </pre>
            </div>
          )}

          <Textarea
            value={notes}
            maxLength={10000}
            onChange={(e) => onNotesChange(e.target.value)}
            rows={12}
            placeholder="Paste key stats, quotes, timestamps, or interview questions…"
          />
        </CardContent>
      </Card>
    </div>
  );
}
