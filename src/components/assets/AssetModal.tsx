import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ErrorBanner, Modal } from '@/src/components/ui/Primitives';
import { ASSET_TYPES } from '@/src/lib/constants';
import { isValidSafeUrl } from '@/src/lib/utils';
import type { AssetItem, AssetType, Video } from '@/src/types/models';

export interface AssetFormPayload {
  name: string;
  type: AssetType;
  link: string;
  notes: string;
  tags: string[];
  videoId: string | null;
}

function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim().slice(0, 64);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 50) break;
  }
  return out;
}

export function getAssetTypeLabel(type: AssetType): string {
  return ASSET_TYPES.find((t) => t.value === type)?.label || type;
}

export function AssetModal({
  open,
  title,
  initialAsset,
  defaultVideoId = null,
  showVideoSelect = false,
  channelVideos = [],
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  initialAsset?: AssetItem | null;
  defaultVideoId?: string | null;
  showVideoSelect?: boolean;
  channelVideos?: Video[];
  onClose: () => void;
  onSave: (payload: AssetFormPayload) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<AssetType>('music');
  const [link, setLink] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    if (initialAsset) {
      setName(initialAsset.name || '');
      setType(initialAsset.type || 'other');
      setLink(initialAsset.link || '');
      setTagsRaw((initialAsset.tags || []).join(', '));
      setNotes(initialAsset.notes || '');
      setSelectedVideoId(initialAsset.videoId || '');
    } else {
      setName('');
      setType('music');
      setLink('');
      setTagsRaw('');
      setNotes('');
      setSelectedVideoId(defaultVideoId || '');
    }
  }, [open, initialAsset, defaultVideoId]);

  const parsedTags = useMemo(() => parseTagsInput(tagsRaw), [tagsRaw]);

  const sortedVideos = useMemo(
    () => [...channelVideos].sort((a, b) => a.title.localeCompare(b.title)),
    [channelVideos]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanName = name.trim().slice(0, 140);
    const cleanLink = link.trim().slice(0, 1000);
    const cleanNotes = notes.trim().slice(0, 2000);

    if (!cleanName) {
      setError('Enter an asset name.');
      return;
    }
    if (!cleanLink || !isValidSafeUrl(cleanLink)) {
      setError('Enter a valid https:// or http:// link. Links only — no file uploads.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const videoId = showVideoSelect
        ? selectedVideoId.trim() || null
        : defaultVideoId || null;
      await onSave({
        name: cleanName,
        type,
        link: cleanLink,
        notes: cleanNotes,
        tags: parsedTags,
        videoId,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save asset.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title={title} onClose={() => !saving && onClose()} maxWidth="max-w-md">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="space-y-1">
          <label htmlFor="asset-name-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Name
          </label>
          <input
            id="asset-name-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Lo-fi Tension Bed, Channel Intro Template"
            maxLength={140}
            required
            autoFocus
            disabled={saving}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="asset-type-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Type
            </label>
            <select
              id="asset-type-select"
              value={type}
              onChange={(e) => setType(e.target.value as AssetType)}
              disabled={saving}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {ASSET_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {showVideoSelect && (
            <div className="space-y-1">
              <label htmlFor="asset-video-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Attach to video
              </label>
              <select
                id="asset-video-select"
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                disabled={saving}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Reusable (no video)</option>
                {sortedVideos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <label htmlFor="asset-url-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            URL (links only)
          </label>
          <input
            id="asset-url-input"
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://drive.google.com/... or https://..."
            maxLength={1000}
            required
            disabled={saving}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            External links only — files are not uploaded to the app.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="asset-tags-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Tags (comma-separated, optional)
          </label>
          <input
            id="asset-tags-input"
            type="text"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="upbeat, intro, licensed, 4k"
            disabled={saving}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {parsedTags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {parsedTags.map((tag) => (
                <span
                  key={tag}
                  className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-1">
          <label htmlFor="asset-notes-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Notes (optional)
          </label>
          <textarea
            id="asset-notes-input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={2000}
            placeholder="License details, timestamps, or usage instructions"
            disabled={saving}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {error && <ErrorBanner message={error} />}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Saving…' : initialAsset ? 'Save changes' : 'Add asset'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
