import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ASSET_RIGHTS_OPTIONS,
  AssetModal,
  AssetRightsBadge,
  getAssetTypeLabel,
  normalizeAssetRightsStatus,
  type AssetFormPayload,
} from '@/src/components/assets/AssetModal';
import { EmptyState, ErrorBanner, Modal } from '@/src/components/ui/Primitives';
import { assetRepo } from '@/src/data/repositories';
import { useStudio } from '@/src/contexts/StudioContext';
import { ASSET_TYPES } from '@/src/lib/constants';
import { cn, isValidSafeUrl } from '@/src/lib/utils';
import type { AssetItem, AssetRightsStatus } from '@/src/types/models';

type AssetsViewMode = 'reusable' | 'by_video';

function ChannelAssetsSkeleton() {
  return (
    <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading assets">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="h-16 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C]"
        />
      ))}
    </div>
  );
}

export function ChannelAssetsTab({ channelId }: { channelId: string }) {
  const { videos, notify } = useStudio();
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<AssetsViewMode>('reusable');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [rightsFilter, setRightsFilter] = useState<'all' | AssetRightsStatus>('all');
  const [search, setSearch] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssetItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const channelVideos = useMemo(
    () => videos.filter((v) => v.channelId === channelId),
    [videos, channelId]
  );

  const videoTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of channelVideos) map.set(v.id, v.title);
    return map;
  }, [channelVideos]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    assetRepo
      .listByChannel(channelId)
      .then((rows) => {
        if (!active) return;
        setAssets(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load assets.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [channelId]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (typeFilter !== 'all' && a.type !== typeFilter) return false;
      if (rightsFilter !== 'all' && normalizeAssetRightsStatus(a.rightsStatus) !== rightsFilter) {
        return false;
      }
      if (!q) return true;
      const inName = a.name.toLowerCase().includes(q);
      const inTags = (a.tags || []).some((t) => t.toLowerCase().includes(q));
      return inName || inTags;
    });
  }, [assets, typeFilter, rightsFilter, search]);

  const reusableAssets = useMemo(
    () => filteredAssets.filter((a) => !a.videoId),
    [filteredAssets]
  );

  const groupedByVideo = useMemo(() => {
    const groups = new Map<string, { key: string; videoId: string | null; title: string; items: AssetItem[] }>();
    for (const a of filteredAssets) {
      const vidId = a.videoId || null;
      const key = vidId || '__reusable__';
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(a);
      } else {
        groups.set(key, {
          key,
          videoId: vidId,
          title: vidId ? videoTitleMap.get(vidId) || 'Unlinked video' : 'Reusable (no video)',
          items: [a],
        });
      }
    }
    return Array.from(groups.values()).sort((a, b) => {
      if (a.videoId === null && b.videoId !== null) return 1;
      if (a.videoId !== null && b.videoId === null) return -1;
      return a.title.localeCompare(b.title);
    });
  }, [filteredAssets, videoTitleMap]);

  const reusableCount = useMemo(
    () => assets.filter((a) => !a.videoId).length,
    [assets]
  );

  function openAdd() {
    setEditingAsset(null);
    setModalOpen(true);
  }

  function openEdit(asset: AssetItem) {
    setEditingAsset(asset);
    setModalOpen(true);
  }

  function toggleGroup(key: string) {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleSave(payload: AssetFormPayload) {
    if (editingAsset) {
      await assetRepo.update(editingAsset.id, {
        name: payload.name,
        type: payload.type,
        link: payload.link,
        notes: payload.notes,
        tags: payload.tags,
        videoId: payload.videoId,
        rightsStatus: payload.rightsStatus,
        sourceUrl: payload.sourceUrl,
        license: payload.license,
      });
      setAssets((prev) =>
        prev.map((a) =>
          a.id === editingAsset.id
            ? {
                ...a,
                name: payload.name,
                type: payload.type,
                link: payload.link,
                notes: payload.notes,
                tags: payload.tags,
                videoId: payload.videoId,
                rightsStatus: payload.rightsStatus,
                sourceUrl: payload.sourceUrl,
                license: payload.license,
                updatedAt: new Date().toISOString(),
              }
            : a
        )
      );
      notify('Asset updated.', 'success');
    } else {
      const created = await assetRepo.create({
        channelId,
        videoId: payload.videoId,
        name: payload.name,
        type: payload.type,
        link: payload.link,
        notes: payload.notes,
        tags: payload.tags,
        rightsStatus: payload.rightsStatus,
        sourceUrl: payload.sourceUrl,
        license: payload.license,
      });
      setAssets((prev) => [created, ...prev]);
      notify('Asset added.', 'success');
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
      setAssets((prev) => prev.filter((a) => a.id !== deleteTarget.id));
      notify(`Deleted "${deleteTarget.name}".`, 'info');
      setDeleteTarget(null);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not delete asset.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  function renderAssetRow(asset: AssetItem) {
    const safeUrl = isValidSafeUrl(asset.link);
    return (
      <div
        key={asset.id}
        className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
              {asset.name}
            </p>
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
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {copiedId === asset.id ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copy link
                  </>
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => openEdit(asset)}
            aria-label={`Edit ${asset.name}`}
            title="Edit asset"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(asset)}
            aria-label={`Delete ${asset.name}`}
            title="Delete asset"
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-950/30"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => setViewMode('reusable')}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap',
                viewMode === 'reusable'
                  ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              )}
            >
              Reusable ({reusableCount})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by_video')}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap',
                viewMode === 'by_video'
                  ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              )}
            >
              By video ({assets.length})
            </button>
          </div>

          {/* Search by name and tags */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search assets by name or tags"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or tags…"
              className="w-full sm:w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#13161C] pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear asset search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add asset
        </button>
      </div>

      {/* Type and Rights status filter bars */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 w-fit max-w-full">
          <button
            type="button"
            onClick={() => setTypeFilter('all')}
            className={cn(
              'px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap',
              typeFilter === 'all'
                ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            )}
          >
            All
          </button>
          {ASSET_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setTypeFilter(t.value)}
              className={cn(
                'px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap',
                typeFilter === t.value
                  ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div
          className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 w-fit max-w-full"
          role="group"
          aria-label="Filter by rights status"
        >
          <button
            type="button"
            onClick={() => setRightsFilter('all')}
            className={cn(
              'px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap',
              rightsFilter === 'all'
                ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            )}
          >
            All rights
          </button>
          {ASSET_RIGHTS_OPTIONS.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setRightsFilter(r.value)}
              className={cn(
                'px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap',
                rightsFilter === r.value
                  ? 'bg-white dark:bg-[#13161C] shadow-sm text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} />}

      {/* Content */}
      {loading ? (
        <ChannelAssetsSkeleton />
      ) : viewMode === 'reusable' ? (
        reusableAssets.length === 0 ? (
          <EmptyState
            title={
              search || typeFilter !== 'all' || rightsFilter !== 'all'
                ? 'No matching reusable assets'
                : 'No reusable assets yet'
            }
            description={
              search || typeFilter !== 'all' || rightsFilter !== 'all'
                ? 'Try clearing your search or switching the type or rights status filter.'
                : 'Save links to shared music stems, fonts, logos, intro/outro packs, and editing templates for this channel.'
            }
            actionLabel={search || typeFilter !== 'all' || rightsFilter !== 'all' ? undefined : 'Add asset'}
            onAction={search || typeFilter !== 'all' || rightsFilter !== 'all' ? undefined : openAdd}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-slate-800/80">
            {reusableAssets.map(renderAssetRow)}
          </div>
        )
      ) : groupedByVideo.length === 0 ? (
        <EmptyState
          title={
            search || typeFilter !== 'all' || rightsFilter !== 'all'
              ? 'No matching assets'
              : 'No assets yet'
          }
          description={
            search || typeFilter !== 'all' || rightsFilter !== 'all'
              ? 'Try clearing your search or switching the type or rights status filter.'
              : 'Add reusable channel assets or attach links directly to specific videos.'
          }
          actionLabel={search || typeFilter !== 'all' || rightsFilter !== 'all' ? undefined : 'Add asset'}
          onAction={search || typeFilter !== 'all' || rightsFilter !== 'all' ? undefined : openAdd}
        />
      ) : (
        <div className="space-y-3">
          {groupedByVideo.map((group) => {
            const collapsed = Boolean(collapsedGroups[group.key]);
            return (
              <section
                key={group.key}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#13161C] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3 bg-slate-50/70 dark:bg-[#0B0D11]/50 border-b border-slate-100 dark:border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    aria-expanded={!collapsed}
                    className="flex items-center gap-2 min-w-0 text-left flex-1"
                  >
                    {collapsed ? (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {group.title}
                    </span>
                    <span className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                      {group.items.length}
                    </span>
                  </button>
                  {group.videoId && videoTitleMap.has(group.videoId) && (
                    <Link
                      to={`/channel/${channelId}/ideas/${group.videoId}?section=assets`}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Open idea
                    </Link>
                  )}
                </div>
                {!collapsed && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {group.items.map(renderAssetRow)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Add / Edit Asset Modal (with optional Attach to video dropdown) */}
      <AssetModal
        open={modalOpen}
        title={editingAsset ? 'Edit asset' : 'Add channel asset'}
        initialAsset={editingAsset}
        showVideoSelect
        channelVideos={channelVideos}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete asset"
        onClose={() => !deleting && setDeleteTarget(null)}
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Delete{' '}
            <strong className="font-semibold text-slate-900 dark:text-slate-100">
              {deleteTarget?.name}
            </strong>
            ? This only removes the link from this app.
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
    </div>
  );
}
