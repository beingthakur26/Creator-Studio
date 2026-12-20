import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, HardDrive, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  AssetModal,
  AssetRightsBadge,
  getAssetTypeLabel,
  type AssetFormPayload,
} from '@/src/components/assets/AssetModal';
import { EmptyState, ErrorBanner, Modal } from '@/src/components/ui/Primitives';
import { DrivePickerModal } from '@/src/components/video/DrivePickerModal';
import { assetRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { isValidSafeUrl } from '@/src/lib/utils';
import type { AssetItem, AssetType } from '@/src/types/models';

function VideoAssetsSkeleton() {
  return (
    <div className="space-y-2.5 animate-pulse" aria-busy="true" aria-label="Loading video assets">
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="h-16 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]"
        />
      ))}
    </div>
  );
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
  const { notify } = useStudio();
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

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
      notify(`Deleted "${deleteTarget.name}".`, 'info');
      setDeleteTarget(null);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not delete asset.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Video assets
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Links to music, fonts, B-roll, templates, thumbnail sources, and references for this idea.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDriveOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <HardDrive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Attach from Drive
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add asset
          </button>
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} />}

      {loading ? (
        <VideoAssetsSkeleton />
      ) : assets.length === 0 ? (
        <EmptyState
          title="No assets attached yet"
          description="Attach links to music tracks, B-roll folders, thumbnail PSDs, or reference clips specifically for this video."
          actionLabel="Add asset"
          onAction={openAdd}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80">
          {assets.map((asset) => {
            const safeUrl = isValidSafeUrl(asset.link);
            return (
              <div
                key={asset.id}
                className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                      {asset.name}
                    </span>
                    <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {getAssetTypeLabel(asset.type)}
                    </span>
                    <AssetRightsBadge status={asset.rightsStatus} />
                  </div>
                  {asset.license && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                      License: {asset.license}
                    </p>
                  )}
                  {asset.sourceUrl && isValidSafeUrl(asset.sourceUrl) && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Source:{' '}
                      <a
                        href={asset.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 dark:text-blue-400 hover:underline break-all"
                      >
                        {asset.sourceUrl}
                      </a>
                    </p>
                  )}
                  {asset.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                      {asset.notes}
                    </p>
                  )}
                  {asset.tags && asset.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {asset.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-1.5 py-0.5 text-[10px] rounded bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300"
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 whitespace-nowrap"
                      >
                        Open link
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(asset)}
                        title="Copy link"
                        aria-label={`Copy link for ${asset.name}`}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        {copiedId === asset.id ? (
                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(asset)}
                    title="Edit asset"
                    aria-label={`Edit ${asset.name}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(asset)}
                    title="Delete asset"
                    aria-label={`Delete ${asset.name}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AssetModal
        open={modalOpen}
        title={editingAsset ? 'Edit asset' : 'Add video asset'}
        initialAsset={editingAsset}
        defaultVideoId={videoId}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
      />

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete asset"
        onClose={() => !deleting && setDeleteTarget(null)}
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Delete <strong className="font-semibold text-slate-900 dark:text-slate-100">{deleteTarget?.name}</strong>? This only removes the link from this app.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        </div>
      </Modal>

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
