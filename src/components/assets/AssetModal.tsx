import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  Badge,
  Button,
  ErrorBanner,
  Input,
  Modal,
  Select,
  Textarea,
  type BadgeVariant,
} from '@/src/components/ui/Primitives';
import { ASSET_TYPES } from '@/src/lib/constants';
import { isValidSafeUrl } from '@/src/lib/utils';
import type { AssetItem, AssetRightsStatus, AssetType, Channel, Video } from '@/src/types/models';

export interface AssetFormPayload {
  name: string;
  type: AssetType;
  link: string;
  notes: string;
  tags: string[];
  videoId: string | null;
  channelId?: string | null;
  rightsStatus: AssetRightsStatus;
  sourceUrl: string;
  license: string;
}

export const ASSET_RIGHTS_OPTIONS: {
  value: AssetRightsStatus;
  label: string;
  variant: BadgeVariant;
}[] = [
  { value: 'needs_review', label: 'Needs review', variant: 'warning' },
  { value: 'approved', label: 'Approved', variant: 'success' },
  { value: 'rejected', label: 'Rejected', variant: 'error' },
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
    <Badge variant={meta.variant} size="sm">
      {meta.label}
    </Badge>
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
      className="flex items-center gap-2.5 rounded-[var(--cs-radius-button)] border border-[var(--cs-warning-border)] bg-warning-soft px-4 py-2.5 text-xs font-medium text-warning-text"
    >
      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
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
  defaultChannelId = null,
  showVideoSelect = false,
  showChannelSelect = false,
  channels = [],
  channelVideos = [],
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  initialAsset?: AssetItem | null;
  defaultVideoId?: string | null;
  defaultChannelId?: string | null;
  showVideoSelect?: boolean;
  showChannelSelect?: boolean;
  channels?: Channel[];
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
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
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
      setSelectedChannelId(initialAsset.channelId || '');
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
      setSelectedChannelId(defaultChannelId || '');
      setSelectedVideoId(defaultVideoId || '');
    }
  }, [open, initialAsset, defaultVideoId, defaultChannelId]);

  const parsedTags = useMemo(() => parseTagsInput(tagsRaw), [tagsRaw]);

  const sortedVideos = useMemo(() => {
    const filtered =
      showChannelSelect && selectedChannelId
        ? channelVideos.filter((v) => v.channelId === selectedChannelId)
        : channelVideos;
    return [...filtered].sort((a, b) => a.title.localeCompare(b.title));
  }, [channelVideos, showChannelSelect, selectedChannelId]);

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
      const videoId = showVideoSelect ? selectedVideoId.trim() || null : defaultVideoId || null;
      const channelId = showChannelSelect
        ? selectedChannelId.trim() || null
        : undefined;
      await onSave({
        name: cleanName,
        type,
        link: cleanLink,
        notes: cleanNotes,
        tags: parsedTags,
        videoId,
        ...(showChannelSelect ? { channelId } : {}),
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
        <Input
          id="asset-name-input"
          label="Name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Lo-fi Tension Bed, Channel Intro Template"
          maxLength={140}
          required
          autoFocus
          disabled={saving}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            id="asset-type-select"
            label="Type"
            value={type}
            onChange={(e) => setType(e.target.value as AssetType)}
            disabled={saving}
          >
            {ASSET_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>

          <Select
            id="asset-rights-select"
            label="Rights status"
            value={rightsStatus}
            onChange={(e) => setRightsStatus(e.target.value as AssetRightsStatus)}
            disabled={saving}
          >
            {ASSET_RIGHTS_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
        </div>

        {showChannelSelect && (
          <Select
            id="asset-channel-select"
            label="Channel"
            value={selectedChannelId}
            onChange={(e) => {
              setSelectedChannelId(e.target.value);
              setSelectedVideoId('');
            }}
            disabled={saving}
          >
            <option value="">Workspace-wide (no channel)</option>
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
              </option>
            ))}
          </Select>
        )}

        {showVideoSelect && (
          <Select
            id="asset-video-select"
            label="Attach to video"
            value={selectedVideoId}
            onChange={(e) => setSelectedVideoId(e.target.value)}
            disabled={saving}
          >
            <option value="">Reusable (no video)</option>
            {sortedVideos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.title}
              </option>
            ))}
          </Select>
        )}

        <Input
          id="asset-url-input"
          label="URL (links only)"
          hint="External links only — files are stored in Google Drive or external hosts, not uploaded here."
          type="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://drive.google.com/... or https://..."
          maxLength={1000}
          required
          disabled={saving}
        />

        <Input
          id="asset-source-url-input"
          label="Source URL (optional)"
          type="url"
          value={sourceUrl}
          onChange={(e) => setSourceUrl(e.target.value)}
          placeholder="https://... (original license or download page)"
          maxLength={1000}
          disabled={saving}
        />

        <Textarea
          id="asset-license-input"
          label="License or permission note (optional)"
          value={license}
          onChange={(e) => setLicense(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="e.g. CC BY 4.0, Epidemic Sound active plan, written email permission"
          disabled={saving}
        />

        <div className="space-y-1.5">
          <Input
            id="asset-tags-input"
            label="Tags (comma-separated, optional)"
            type="text"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="upbeat, intro, licensed, 4k"
            disabled={saving}
          />
          {parsedTags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {parsedTags.map((tag) => (
                <Badge key={tag} variant="default" size="sm" mono>
                  #{tag}
                </Badge>
              ))}
            </div>
          )}
        </div>

        <Textarea
          id="asset-notes-input"
          label="Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={2000}
          placeholder="Timestamps or usage instructions"
          disabled={saving}
        />

        {error && <ErrorBanner message={error} />}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {initialAsset ? 'Save changes' : 'Add asset'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
