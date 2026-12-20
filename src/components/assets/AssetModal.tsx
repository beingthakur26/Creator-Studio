import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ErrorBanner, Modal } from '@/src/components/ui/Primitives';
import { ASSET_TYPES } from '@/src/lib/constants';
import { cn, isValidSafeUrl } from '@/src/lib/utils';
import type { AssetItem, AssetRightsStatus, AssetType, Video } from '@/src/types/models';

export interface AssetFormPayload {
  name: string;
  type: AssetType;
  link: string;
  notes: string;
  tags: string[];
  videoId: string | null;
  rightsStatus: AssetRightsStatus;
  sourceUrl: string;
  license: string;
}

export const ASSET_RIGHTS_OPTIONS: {
  value: AssetRightsStatus;
  label: string;
  badgeClass: string;
}[] = [
  {
    value: 'needs_review',
    label: 'Needs review',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
  },
  {
    value: 'approved',
    label: 'Approved',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  {
    value: 'rejected',
    label: 'Rejected',
    badgeClass:
      'bg-red-100 text-red-800 border-red-200/80 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/60',
  },
];

export function normalizeAssetRightsStatus(status?: AssetRightsStatus): AssetRightsStatus {
  if (status === 'approved' || status === 'rejected' || status === 'needs_review') {
    return status;
  }
  return 'needs_review';
}

export function AssetRightsBadge({ status }: { status?: AssetRightsStatus }) {
  const normalized = normalizeAssetRightsStatus(status);
  const meta =
    ASSET_RIGHTS_OPTIONS.find((o) => o.value === normalized) || ASSET_RIGHTS_OPTIONS[0];
  return (
    <span
      className={cn(
        'px-1.5 py-0.5 text-[10px] font-medium rounded border whitespace-nowrap',
        meta.badgeClass
      )}
    >
      {meta.label}
    </span>
  );
}

export function AssetRightsWarningBanner({ count }: { count: number }) {
  if (count <= 0) return null;
  const label =
    count === 1
      ? '1 asset still needs rights review'
      : `${count} assets still need rights review`;
  return (
    <div
      role="alert"
      className="flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200"
    >
      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
      <span>{label}</span>
    </div>
  );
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
  const [rightsStatus, setRightsStatus] = useState<AssetRightsStatus>('needs_review');
  const [sourceUrl, setSourceUrl] = useState('');
  const [license, setLicense] = useState('');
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
      setRightsStatus(normalizeAssetRightsStatus(initialAsset.rightsStatus));
      setSourceUrl(initialAsset.sourceUrl || '');
      setLicense(initialAsset.license || '');
      setTagsRaw((initialAsset.tags || []).join(', '));
      setNotes(initialAsset.notes || '');
      setSelectedVideoId(initialAsset.videoId || '');
    } else {
      setName('');
      setType('music');
      setLink('');
      setRightsStatus('needs_review');
      setSourceUrl('');
      setLicense('');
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
    const cleanSourceUrl = sourceUrl.trim().slice(0, 1000);
    const cleanLicense = license.trim().slice(0, 500);
    const cleanNotes = notes.trim().slice(0, 2000);

    if (!cleanName) {
      setError('Enter an asset name.');
      return;
    }
    if (!cleanLink || !isValidSafeUrl(cleanLink)) {
      setError('Enter a valid https:// or http:// link. Links only — no file uploads.');
      return;
    }
    if (cleanSourceUrl && !isValidSafeUrl(cleanSourceUrl)) {
      setError('Source URL must start with https:// or http://.');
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
        rightsStatus,
        sourceUrl: cleanSourceUrl,
        license: cleanLicense,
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

          <div className="space-y-1">
            <label htmlFor="asset-rights-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Rights status
            </label>
            <select
              id="asset-rights-select"
              value={rightsStatus}
              onChange={(e) => setRightsStatus(e.target.value as AssetRightsStatus)}
              disabled={saving}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {ASSET_RIGHTS_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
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
          <label htmlFor="asset-source-url-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Source URL (optional)
          </label>
          <input
            id="asset-source-url-input"
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://... (original license or download page)"
            maxLength={1000}
            disabled={saving}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="asset-license-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            License or permission note (optional)
          </label>
          <textarea
            id="asset-license-input"
            value={license}
            onChange={(e) => setLicense(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="e.g. CC BY 4.0, Epidemic Sound active plan, written email permission"
            disabled={saving}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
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
            placeholder="Timestamps or usage instructions"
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
