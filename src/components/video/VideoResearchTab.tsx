import { useState, type FormEvent } from 'react';
import { Check, ExternalLink, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useStudio } from '@/src/contexts/StudioContext';
import { cn, generateId, isValidSafeUrl } from '@/src/lib/utils';
import type { VideoResearchLink } from '@/src/types/models';

export function VideoResearchTab({
  links,
  notes,
  onLinksChange,
  onNotesChange,
}: {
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

  const inputClass =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500';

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
      l.id === id
        ? { id: l.id, label, url, ...(note ? { note } : {}) }
        : l
    );
    onLinksChange(next);
    setEditingId(null);
  }

  function deleteLink(id: string) {
    if (editingId === id) setEditingId(null);
    onLinksChange(links.filter((l) => l.id !== id));
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Research links */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Research links
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sources, articles, papers, or reference videos for this idea.
            </p>
          </div>
          <span className="font-mono tabular-nums text-xs text-slate-500">
            {links.length}/100
          </span>
        </div>

        {/* Add form */}
        <form onSubmit={handleAdd} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D11]/60 p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={newLabel}
              maxLength={160}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Label (e.g., Benchmark report)"
              aria-label="Research link label"
              className={inputClass}
            />
            <input
              type="url"
              required
              value={newUrl}
              maxLength={1000}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://..."
              aria-label="Research link URL"
              className={inputClass}
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={newNote}
              maxLength={1000}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Short note (optional)"
              aria-label="Research link note"
              className={cn(inputClass, 'flex-1')}
            />
            <button
              type="submit"
              disabled={!newUrl.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add link
            </button>
          </div>
        </form>

        {/* Link list */}
        {links.length === 0 ? (
          <p className="py-4 text-sm text-slate-500 dark:text-slate-400 text-center">
            No research links yet. Add sources above to keep everything in one place.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800/80">
            {links.map((item) => {
              const isEditing = editingId === item.id;
              if (isEditing) {
                return (
                  <div key={item.id} className="py-3 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={editLabel}
                        maxLength={160}
                        onChange={(e) => setEditLabel(e.target.value)}
                        placeholder="Label"
                        aria-label="Edit link label"
                        className={inputClass}
                      />
                      <input
                        type="url"
                        value={editUrl}
                        maxLength={1000}
                        onChange={(e) => setEditUrl(e.target.value)}
                        placeholder="https://..."
                        aria-label="Edit link URL"
                        className={inputClass}
                      />
                    </div>
                    <input
                      type="text"
                      value={editNote}
                      maxLength={1000}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="Note (optional)"
                      aria-label="Edit link note"
                      className={inputClass}
                    />
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(item.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                      >
                        <Check className="w-3.5 h-3.5" /> Save
                      </button>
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
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline break-all"
                      >
                        <span>{item.label}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.label}
                      </span>
                    )}
                    <p className="text-xs text-slate-400 truncate">{item.url}</p>
                    {item.note && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 pt-0.5 leading-relaxed">
                        {item.note}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      aria-label={`Edit ${item.label}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteLink(item.id)}
                      aria-label={`Delete ${item.label}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Free-text notes */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] p-5 space-y-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Research notes
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Scratchpad for quotes, timestamps, facts, and outline thoughts. Autosaves automatically.
          </p>
        </div>
        <textarea
          value={notes}
          maxLength={10000}
          onChange={(e) => onNotesChange(e.target.value)}
          rows={10}
          placeholder="Paste key stats, quotes, timestamps, or interview questions…"
          className={cn(inputClass, 'leading-relaxed resize-y')}
        />
      </section>
    </div>
  );
}
