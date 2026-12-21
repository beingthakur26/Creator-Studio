import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  HardDrive,
  LayoutGrid,
  List,
  Pencil,
  Plus,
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
  Select,
  Skeleton,
} from '@/src/components/ui/Primitives';
import { DrivePickerModal } from '@/src/components/video/DrivePickerModal';
import { assetRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { ASSET_TYPES } from '@/src/lib/constants';
import { cn, isValidSafeUrl } from '@/src/lib/utils';
import type { AssetItem, AssetType } from '@/src/types/models';

export function VideoAssetsTab({
  channelId,
  videoId,
  onAssetsChange,
}: {
  channelId: string;
  videoId: string;
  onAssetsChange?: (assets: AssetItem[]) => void;
}) {
  const { notify } = useStudio();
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

  const filteredAssets = useMemo(() => {
    if (typeFilter === 'all') return assets;
    return assets.filter((a) => a.type === typeFilter);
  }, [assets, typeFilter]);

  function openAdd() {
    setEditingAsset(null);
    setModalOpen(true);
  }

  function openEdit(asset: AssetItem) {
    setEditingAsset(asset);
    setModalOpen(true);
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="cs-card-title">Files &amp; Google Drive links</h3>
          <p className="text-xs text-fg-secondary mt-0.5">
            Attach music, fonts, B-roll, templates, and Drive references. Removing an entry only unlinks it here — original Drive files are never deleted.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
          description="Attach links to music tracks, B-roll folders, thumbnail PSDs, or Google Drive files specifically for this video."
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
            return (
              <Card key={asset.id} padding="md" className="flex flex-col justify-between gap-3">
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="default" size="sm">
                      {getAssetTypeLabel(asset.type)}
                    </Badge>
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
                  <div className="flex items-center gap-1.5">
                    {safeUrl && (
                      <>
                        <a
                          href={asset.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-fg hover:text-accent transition-colors"
                        >
                          Open <ExternalLink className="w-3 h-3" />
                        </a>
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

                <div className="flex items-center gap-1.5 shrink-0">
                  {safeUrl && (
                    <>
                      <a
                        href={asset.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 h-[var(--cs-control-sm)] px-2.5 text-xs font-medium rounded-[var(--cs-radius-button)] border border-line bg-surface text-fg hover:bg-surface-hover transition-colors whitespace-nowrap"
                      >
                        Open link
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
        title="Attach asset from Google Drive"
        onClose={() => setDriveOpen(false)}
        onSelect={(file) => {
          const inferredType: AssetType = file.mimeType.startsWith('audio/')
            ? 'music'
            : file.mimeType.startsWith('image/')
            ? 'thumbnail_source'
            : file.mimeType.startsWith('video/')
            ? 'b_roll'
            : 'other';

          void assetRepo
            .create({
              channelId,
              videoId,
              name: file.name.slice(0, 120),
              type: inferredType,
              link: file.webViewLink,
              notes: 'Attached from Google Drive.',
              rightsStatus: 'needs_review',
              source: 'drive',
            })
            .then((created) => {
              setAssets((prev) => {
                const next = [created, ...prev];
                onAssetsChange?.(next);
                return next;
              });
              notify(`Attached "${file.name}" from Drive.`, 'success');
            })
            .catch((err: unknown) => {
              notify(err instanceof Error ? err.message : 'Failed to attach Drive asset.', 'error');
            });
        }}
      />
    </div>
  );
}
