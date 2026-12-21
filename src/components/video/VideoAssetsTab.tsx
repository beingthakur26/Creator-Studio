import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  HardDrive,
  LayoutGrid,
  Library,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  AssetModal,
  AssetRightsBadge,
  getAssetTypeLabel,
  type AssetFormPayload,
} from '@/src/components/assets/AssetModal';
import {
  Badge,
  Button,
  Card,
  ConfirmationDialog,
  EmptyState,
  ErrorBanner,
  IconButton,
  Input,
  Modal,
  Select,
  Skeleton,
} from '@/src/components/ui/Primitives';
import { DrivePickerModal } from '@/src/components/video/DrivePickerModal';
import { assetRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import {
  extractDriveFileId,
  getDriveCanonicalKey,
  getDrivePreviewUrl,
  isGoogleDriveUrl,
  type DriveFileItem,
} from '@/src/services/googleDriveService';
import { ASSET_TYPES } from '@/src/lib/constants';
import { cn, isValidSafeUrl } from '@/src/lib/utils';
import type { AssetItem, AssetType } from '@/src/types/models';

function inferAssetTypeFromMime(mimeType: string): AssetType {
  if (mimeType.startsWith('audio/')) return 'music';
  if (mimeType.startsWith('image/')) return 'thumbnail_source';
  if (mimeType.startsWith('video/')) return 'b_roll';
  return 'other';
}

export function VideoAssetsTab({
  channelId,
  videoId,
  onAssetsChange,
}: {
  channelId: string;
  videoId: string;
  onAssetsChange?: (assets: AssetItem[]) => void;
}) {
  const { notify, channels } = useStudio();
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [typeFilter, setTypeFilter] = useState<'all' | AssetType>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssetItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [driveOpen, setDriveOpen] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<AssetItem | null>(null);
  const [previewTarget, setPreviewTarget] = useState<AssetItem | null>(null);

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryAssets, setLibraryAssets] = useState<AssetItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [librarySearch, setLibrarySearch] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    assetRepo
      .listByVideo(videoId)
      .then((rows) => {
        if (!active) return;
        const sorted = rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setAssets(sorted);
        onAssetsChange?.(sorted);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load video assets.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [videoId]);

  const channelNameMap = useMemo(() => {
    const map = new Map<string, string>();
    channels.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [channels]);

  const existingLinks = useMemo(() => {
    return new Set(assets.map((a) => a.link).filter(Boolean));
  }, [assets]);

  const existingCanonicalKeys = useMemo(() => {
    const keys = new Set<string>();
    assets.forEach((a) => {
      const k = getDriveCanonicalKey(a.link);
      if (k) keys.add(k);
    });
    return keys;
  }, [assets]);

  const filteredAssets = useMemo(() => {
    if (typeFilter === 'all') return assets;
    return assets.filter((a) => a.type === typeFilter);
  }, [assets, typeFilter]);

  const filteredLibraryAssets = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return libraryAssets.filter((item) => {
      if (item.videoId === videoId) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q) ||
        (item.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        getAssetTypeLabel(item.type).toLowerCase().includes(q)
      );
    });
  }, [libraryAssets, librarySearch, videoId]);

  function openAdd() {
    setEditingAsset(null);
    setModalOpen(true);
  }

  function openEdit(asset: AssetItem) {
    setEditingAsset(asset);
    setModalOpen(true);
  }

  function openLibraryPicker() {
    setLibraryOpen(true);
    setLibrarySearch('');
    setLibraryLoading(true);
    setLibraryError(null);
    assetRepo
      .listAll()
      .then((rows) => {
        setLibraryAssets(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      })
      .catch((err: unknown) => {
        setLibraryError(err instanceof Error ? err.message : 'Failed to load Resource Library.');
      })
      .finally(() => setLibraryLoading(false));
  }

  async function handleSave(payload: AssetFormPayload) {
    if (editingAsset) {
      await assetRepo.update(editingAsset.id, {
        name: payload.name,
        type: payload.type,
        link: payload.link,
        notes: payload.notes,
        tags: payload.tags,
        videoId,
        rightsStatus: payload.rightsStatus,
        sourceUrl: payload.sourceUrl,
        license: payload.license,
      });
      setAssets((prev) => {
        const next = prev.map((a) =>
          a.id === editingAsset.id
            ? {
                ...a,
                name: payload.name,
                type: payload.type,
                link: payload.link,
                notes: payload.notes,
                tags: payload.tags,
                videoId,
                rightsStatus: payload.rightsStatus,
                sourceUrl: payload.sourceUrl,
                license: payload.license,
                updatedAt: new Date().toISOString(),
              }
            : a
        );
        onAssetsChange?.(next);
        return next;
      });
      notify('Asset updated.', 'success');
    } else {
      const created = await assetRepo.create({
        channelId,
        videoId,
        name: payload.name,
        type: payload.type,
        link: payload.link,
        notes: payload.notes,
        tags: payload.tags,
        rightsStatus: payload.rightsStatus,
        sourceUrl: payload.sourceUrl,
        license: payload.license,
      });
      setAssets((prev) => {
        const next = [created, ...prev];
        onAssetsChange?.(next);
        return next;
      });
      notify('Asset added to this video.', 'success');
    }
  }

  async function handleAttachMultipleFromDrive(files: DriveFileItem[]) {
    let added = 0;
    let skipped = 0;
    let failed = 0;
    const newlyCreated: AssetItem[] = [];
    const seenKeys = new Set(existingCanonicalKeys);

    for (const file of files) {
      const key = getDriveCanonicalKey(file.webViewLink);
      if (seenKeys.has(`drive:${file.id}`) || (key && seenKeys.has(key))) {
        skipped += 1;
        continue;
      }
      try {
        const created = await assetRepo.create({
          channelId,
          videoId,
          name: file.name.slice(0, 120),
          type: inferAssetTypeFromMime(file.mimeType),
          link: file.webViewLink,
          notes: 'Attached from Google Drive.',
          rightsStatus: 'needs_review',
          source: 'drive',
        });
        newlyCreated.push(created);
        seenKeys.add(`drive:${file.id}`);
        if (key) seenKeys.add(key);
        added += 1;
      } catch {
        failed += 1;
      }
    }

    if (newlyCreated.length > 0) {
      setAssets((prev) => {
        const next = [...newlyCreated.reverse(), ...prev];
        onAssetsChange?.(next);
        return next;
      });
    }

    const parts: string[] = [];
    if (added > 0) parts.push(`Attached ${added} from Drive`);
    if (skipped > 0) parts.push(`${skipped} duplicate${skipped === 1 ? '' : 's'} skipped`);
    if (failed > 0) parts.push(`${failed} failed`);
    notify(parts.join(' · ') || 'No new files attached.', failed > 0 ? 'error' : added > 0 ? 'success' : 'info');
  }

  async function handleReplaceWithDriveFile(target: AssetItem, file: DriveFileItem) {
    try {
      await assetRepo.update(target.id, {
        name: file.name.slice(0, 120),
        link: file.webViewLink,
        type: target.type,
        source: 'drive',
      });
      setAssets((prev) => {
        const next = prev.map((a) =>
          a.id === target.id
            ? {
                ...a,
                name: file.name.slice(0, 120),
                link: file.webViewLink,
                source: 'drive' as const,
                updatedAt: new Date().toISOString(),
              }
            : a
        );
        onAssetsChange?.(next);
        return next;
      });
      notify(`Replaced link with "${file.name}". Previous Drive file was kept intact.`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to replace asset link.', 'error');
    } finally {
      setReplaceTarget(null);
    }
  }

  async function handleLinkFromLibrary(sourceAsset: AssetItem) {
    const key = getDriveCanonicalKey(sourceAsset.link);
    if (key && existingCanonicalKeys.has(key)) {
      notify(`"${sourceAsset.name}" is already linked to this video.`, 'info');
      return;
    }
    try {
      const created = await assetRepo.create({
        channelId,
        videoId,
        name: sourceAsset.name,
        type: sourceAsset.type,
        link: sourceAsset.link,
        notes: sourceAsset.notes || 'Linked from Resource Library.',
        tags: sourceAsset.tags,
        rightsStatus: sourceAsset.rightsStatus || 'needs_review',
        sourceUrl: sourceAsset.sourceUrl,
        license: sourceAsset.license,
        source: isGoogleDriveUrl(sourceAsset.link) ? 'drive' : sourceAsset.source,
      });
      setAssets((prev) => {
        const next = [created, ...prev];
        onAssetsChange?.(next);
        return next;
      });
      notify(`Linked "${sourceAsset.name}" from Resource Library.`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to link library asset.', 'error');
    }
  }

  async function handleCopyLink(asset: AssetItem) {
    if (!isValidSafeUrl(asset.link)) return;
    try {
      await navigator.clipboard.writeText(asset.link);
      setCopiedId(asset.id);
      notify('Link copied to clipboard.', 'success');
      setTimeout(() => {
        setCopiedId((prev) => (prev === asset.id ? null : prev));
      }, 1800);
    } catch {
      notify('Could not copy link.', 'error');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await assetRepo.remove(deleteTarget.id);
      setAssets((prev) => {
        const next = prev.filter((a) => a.id !== deleteTarget.id);
        onAssetsChange?.(next);
        return next;
      });
      notify(`Removed link "${deleteTarget.name}" from this video.`, 'info');
      setDeleteTarget(null);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not remove asset link.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  function renderSourceMeta(asset: AssetItem) {
    const isDrive = asset.source === 'drive' || isGoogleDriveUrl(asset.link);
    const driveId = isDrive ? extractDriveFileId(asset.link) : null;
    if (!isDrive) return null;
    return (
      <Badge variant="info" size="sm">
        <HardDrive className="w-2.5 h-2.5 mr-1 inline" />
        Drive{driveId ? ` · ${driveId.slice(0, 6)}` : ''}
      </Badge>
    );
  }

  const previewUrl = previewTarget ? getDrivePreviewUrl(previewTarget.link) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="cs-card-title">Files &amp; Google Drive links</h3>
          <p className="text-xs text-fg-secondary mt-0.5">
            Attach music, fonts, B-roll, templates, and Drive references. Removing or replacing an entry only updates this video — original Drive files are never deleted.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={openLibraryPicker}
            leftIcon={<Library className="w-3.5 h-3.5 text-fg-secondary" />}
          >
            From Library
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDriveOpen(true)}
            leftIcon={<HardDrive className="w-3.5 h-3.5 text-fg-secondary" />}
          >
            Attach from Drive
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={openAdd}
            leftIcon={<Plus className="w-3.5 h-3.5" />}
          >
            Add asset
          </Button>
        </div>
      </div>

      {assets.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="w-48">
            <Select
              size="sm"
              aria-label="Filter assets by type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | AssetType)}
              options={[
                { value: 'all', label: `All types (${assets.length})` },
                ...ASSET_TYPES.map((t) => ({
                  value: t.value,
                  label: t.label,
                })),
              ]}
            />
          </div>

          <div className="inline-flex rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/50 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              className={cn(
                'inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-[var(--cs-radius-sm)] transition-colors',
                viewMode === 'list'
                  ? 'bg-surface text-fg shadow-[var(--cs-shadow-xs)]'
                  : 'text-fg-secondary hover:text-fg'
              )}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              className={cn(
                'inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-[var(--cs-radius-sm)] transition-colors',
                viewMode === 'grid'
                  ? 'bg-surface text-fg shadow-[var(--cs-shadow-xs)]'
                  : 'text-fg-secondary hover:text-fg'
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Grid
            </button>
          </div>
        </div>
      )}

      {loadError && <ErrorBanner message={loadError} />}

      {loading ? (
        <div className="space-y-2.5" aria-busy="true" aria-label="Loading video assets">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : assets.length === 0 ? (
        <EmptyState
          title="No assets attached yet"
          description="Attach links to music tracks, B-roll folders, thumbnail PSDs, Resource Library items, or Google Drive files for this video."
          actionLabel="Add asset"
          onAction={openAdd}
        />
      ) : filteredAssets.length === 0 ? (
        <Card padding="md" className="text-center text-sm text-fg-secondary">
          No assets match this type filter.
        </Card>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredAssets.map((asset) => {
            const safeUrl = isValidSafeUrl(asset.link);
            const canPreview = safeUrl && Boolean(getDrivePreviewUrl(asset.link));
            return (
              <Card key={asset.id} padding="md" className="flex flex-col justify-between gap-3">
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="default" size="sm">
                      {getAssetTypeLabel(asset.type)}
                    </Badge>
                    {renderSourceMeta(asset)}
                    <AssetRightsBadge status={asset.rightsStatus} />
                  </div>
                  <p className="text-sm font-medium text-fg break-words">{asset.name}</p>
                  {asset.license && (
                    <p className="text-xs text-fg-secondary break-words">
                      License: {asset.license}
                    </p>
                  )}
                  {asset.notes && (
                    <p className="text-xs text-fg-secondary line-clamp-2 break-words">
                      {asset.notes}
                    </p>
                  )}
                  {asset.tags && asset.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {asset.tags.map((tag) => (
                        <span
                          key={tag}
                          className="font-mono text-[10px] px-1.5 py-0.5 rounded-[var(--cs-radius-sm)] bg-surface-secondary text-fg-secondary"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-line-subtle">
                  <div className="flex items-center gap-1">
                    {safeUrl && (
                      <>
                        <a
                          href={asset.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-fg hover:text-accent transition-colors mr-1"
                        >
                          Open <ExternalLink className="w-3 h-3" />
                        </a>
                        {canPreview && (
                          <IconButton
                            label={`Preview ${asset.name}`}
                            size="sm"
                            variant="ghost"
                            icon={<Eye className="w-3.5 h-3.5" />}
                            onClick={() => setPreviewTarget(asset)}
                          />
                        )}
                        <IconButton
                          label={`Copy link for ${asset.name}`}
                          size="sm"
                          variant="ghost"
                          icon={
                            copiedId === asset.id ? (
                              <Check className="w-3.5 h-3.5 text-success" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )
                          }
                          onClick={() => void handleCopyLink(asset)}
                        />
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5">
                    <IconButton
                      label={`Replace Drive link for ${asset.name}`}
                      size="sm"
                      variant="ghost"
                      icon={<RefreshCw className="w-3.5 h-3.5" />}
                      onClick={() => setReplaceTarget(asset)}
                    />
                    <IconButton
                      label={`Edit ${asset.name}`}
                      size="sm"
                      variant="ghost"
                      icon={<Pencil className="w-3.5 h-3.5" />}
                      onClick={() => openEdit(asset)}
                    />
                    <IconButton
                      label={`Remove ${asset.name}`}
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 className="w-3.5 h-3.5" />}
                      onClick={() => setDeleteTarget(asset)}
                      className="text-fg-muted hover:text-danger-text hover:bg-danger-soft"
                    />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card padding="none" className="divide-y divide-line-subtle">
          {filteredAssets.map((asset) => {
            const safeUrl = isValidSafeUrl(asset.link);
            const canPreview = safeUrl && Boolean(getDrivePreviewUrl(asset.link));
            return (
              <div
                key={asset.id}
                className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-fg break-words">
                      {asset.name}
                    </span>
                    <Badge variant="default" size="sm">
                      {getAssetTypeLabel(asset.type)}
                    </Badge>
                    {renderSourceMeta(asset)}
                    <AssetRightsBadge status={asset.rightsStatus} />
                  </div>
                  {asset.license && (
                    <p className="text-xs text-fg-secondary break-words">
                      License: {asset.license}
                    </p>
                  )}
                  {asset.sourceUrl && isValidSafeUrl(asset.sourceUrl) && (
                    <p className="text-[11px] text-fg-secondary">
                      Source:{' '}
                      <a
                        href={asset.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-info-text hover:underline break-all"
                      >
                        {asset.sourceUrl}
                      </a>
                    </p>
                  )}
                  {asset.notes && (
                    <p className="text-xs text-fg-secondary break-words">
                      {asset.notes}
                    </p>
                  )}
                  {asset.tags && asset.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {asset.tags.map((tag) => (
                        <span
                          key={tag}
                          className="font-mono text-[10px] px-1.5 py-0.5 rounded-[var(--cs-radius-sm)] bg-surface-secondary text-fg-secondary"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {safeUrl && (
                    <>
                      {canPreview && (
                        <IconButton
                          label={`Preview ${asset.name}`}
                          size="sm"
                          variant="outline"
                          icon={<Eye className="w-3.5 h-3.5" />}
                          onClick={() => setPreviewTarget(asset)}
                        />
                      )}
                      <a
                        href={asset.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 h-[var(--cs-control-sm)] px-2.5 text-xs font-medium rounded-[var(--cs-radius-button)] border border-line bg-surface text-fg hover:bg-surface-hover transition-colors whitespace-nowrap"
                      >
                        Open
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <IconButton
                        label={`Copy link for ${asset.name}`}
                        size="sm"
                        variant="outline"
                        icon={
                          copiedId === asset.id ? (
                            <Check className="w-3.5 h-3.5 text-success" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )
                        }
                        onClick={() => void handleCopyLink(asset)}
                      />
                    </>
                  )}
                  <IconButton
                    label={`Replace Drive link for ${asset.name}`}
                    size="sm"
                    variant="ghost"
                    icon={<RefreshCw className="w-3.5 h-3.5" />}
                    onClick={() => setReplaceTarget(asset)}
                  />
                  <IconButton
                    label={`Edit ${asset.name}`}
                    size="sm"
                    variant="ghost"
                    icon={<Pencil className="w-3.5 h-3.5" />}
                    onClick={() => openEdit(asset)}
                  />
                  <IconButton
                    label={`Remove ${asset.name}`}
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={() => setDeleteTarget(asset)}
                    className="text-fg-muted hover:text-danger-text hover:bg-danger-soft"
                  />
                </div>
              </div>
            );
          })}
        </Card>
      )}

      <AssetModal
        open={modalOpen}
        title={editingAsset ? 'Edit asset' : 'Add video asset'}
        initialAsset={editingAsset}
        defaultVideoId={videoId}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Remove asset link?"
        description={`Remove "${deleteTarget?.name || ''}" from this video? This only removes the association inside Channel Studio and will NOT delete the original file from Google Drive.`}
        confirmLabel="Remove link"
        variant="destructive"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => !deleting && setDeleteTarget(null)}
      />

      <DrivePickerModal
        open={driveOpen}
        title="Attach assets from Google Drive"
        multiSelect
        existingLinks={existingLinks}
        onClose={() => setDriveOpen(false)}
        onSelectMultiple={(files) => void handleAttachMultipleFromDrive(files)}
      />

      <DrivePickerModal
        open={Boolean(replaceTarget)}
        title={replaceTarget ? `Replace "${replaceTarget.name}" from Drive` : 'Replace from Drive'}
        existingLinks={existingLinks}
        onClose={() => setReplaceTarget(null)}
        onSelect={(file) => {
          if (replaceTarget) void handleReplaceWithDriveFile(replaceTarget, file);
        }}
      />

      <Modal
        open={Boolean(previewTarget)}
        title={previewTarget?.name || 'Asset preview'}
        onClose={() => setPreviewTarget(null)}
        maxWidth="max-w-3xl"
      >
        {previewTarget && (
          <div className="space-y-3">
            {previewUrl ? (
              <iframe
                title={`Preview of ${previewTarget.name}`}
                src={previewUrl}
                sandbox="allow-scripts allow-same-origin allow-popups"
                className="w-full h-[420px] rounded-[var(--cs-radius-card)] border border-line bg-surface"
              />
            ) : (
              <p className="text-sm text-fg-secondary py-6 text-center">
                Inline preview is unavailable for this link type. Open it in a new tab instead.
              </p>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-xs text-fg-secondary truncate">
                {getAssetTypeLabel(previewTarget.type)}
                {previewTarget.license ? ` · ${previewTarget.license}` : ''}
              </p>
              {isValidSafeUrl(previewTarget.link) && (
                <a
                  href={previewTarget.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-[var(--cs-control-sm)] px-3 text-xs font-medium rounded-[var(--cs-radius-button)] bg-accent text-accent-fg hover:bg-accent-hover transition-colors"
                >
                  Open original <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={libraryOpen}
        title="Link asset from Resource Library"
        onClose={() => setLibraryOpen(false)}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-3">
          <Input
            type="search"
            size="sm"
            value={librarySearch}
            onChange={(e) => setLibrarySearch(e.target.value)}
            placeholder="Search workspace assets by name, type, or tag…"
            leftAddon={<Search className="w-3.5 h-3.5" />}
          />

          {libraryError && <ErrorBanner message={libraryError} />}

          <div className="border border-line rounded-[var(--cs-radius-card)] divide-y divide-line-subtle max-h-80 overflow-y-auto bg-surface">
            {libraryLoading ? (
              <div className="p-6 space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : filteredLibraryAssets.length === 0 ? (
              <p className="p-6 text-center text-xs text-fg-secondary">
                No other library assets match your search.
              </p>
            ) : (
              filteredLibraryAssets.map((item) => {
                const key = getDriveCanonicalKey(item.link);
                const alreadyLinked = Boolean(key && existingCanonicalKeys.has(key));
                const chName = item.channelId ? channelNameMap.get(item.channelId) : undefined;
                return (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-xs font-medium text-fg truncate">{item.name}</p>
                        <Badge variant="default" size="sm">
                          {getAssetTypeLabel(item.type)}
                        </Badge>
                        {chName && (
                          <span className="text-[11px] text-fg-muted truncate">{chName}</span>
                        )}
                      </div>
                      {item.notes && (
                        <p className="text-[11px] text-fg-secondary truncate mt-0.5">
                          {item.notes}
                        </p>
                      )}
                    </div>
                    <Button
                      variant={alreadyLinked ? 'ghost' : 'outline'}
                      size="sm"
                      disabled={alreadyLinked}
                      onClick={() => void handleLinkFromLibrary(item)}
                    >
                      {alreadyLinked ? 'Linked' : 'Link'}
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
