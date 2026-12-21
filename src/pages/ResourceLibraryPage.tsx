import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ExternalLink,
  FolderOpen,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  ASSET_RIGHTS_OPTIONS,
  AssetModal,
  AssetRightsBadge,
  AssetRightsWarningBanner,
  getAssetTypeLabel,
  normalizeAssetRightsStatus,
  type AssetFormPayload,
} from '@/src/components/assets/AssetModal';
import {
  Badge,
  Button,
  Card,
  ChannelAvatar,
  ConfirmationDialog,
  EmptyState,
  ErrorBanner,
  IconButton,
  Input,
  SectionHeader,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
} from '@/src/components/ui/Primitives';
import { useStudio } from '@/src/contexts/StudioContext';
import { assetRepo } from '@/src/data/repositories';
import { ASSET_TYPES } from '@/src/lib/constants';
import { formatDateShort, isValidSafeUrl } from '@/src/lib/utils';
import type { AssetItem, AssetRightsStatus, AssetType } from '@/src/types/models';

type ViewMode = 'grid' | 'list';
type SortMode = 'updated_desc' | 'name_asc';

export function ResourceLibraryPage() {
  const { channels, videos, notify } = useStudio();
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | AssetType>('all');
  const [rightsFilter, setRightsFilter] = useState<'all' | AssetRightsStatus>('all');
  const [sortBy, setSortBy] = useState<SortMode>('updated_desc');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetItem | null>(null);
  const [deletingAsset, setDeletingAsset] = useState<AssetItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const videoMap = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await assetRepo.listAll();
      setAssets(rows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load resource library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const needsReviewCount = useMemo(
    () => assets.filter((a) => normalizeAssetRightsStatus(a.rightsStatus) === 'needs_review').length,
    [assets]
  );

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets
      .filter((a) => {
        if (channelFilter !== 'all') {
          if (channelFilter === 'workspace') {
            if (a.channelId) return false;
          } else if (a.channelId !== channelFilter) {
            return false;
          }
        }
        if (typeFilter !== 'all' && a.type !== typeFilter) return false;
        if (rightsFilter !== 'all' && normalizeAssetRightsStatus(a.rightsStatus) !== rightsFilter) {
          return false;
        }
        if (q) {
          const chName = a.channelId ? channelMap.get(a.channelId)?.name.toLowerCase() || '' : '';
          const tags = (a.tags || []).join(' ').toLowerCase();
          const haystack = `${a.name} ${a.notes || ''} ${a.license || ''} ${tags} ${chName}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [assets, channelFilter, typeFilter, rightsFilter, search, sortBy, channelMap]);

  async function handleSave(payload: AssetFormPayload) {
    if (editingAsset) {
      const patch = {
        name: payload.name,
        type: payload.type,
        link: payload.link,
        notes: payload.notes,
        tags: payload.tags,
        videoId: payload.videoId || '',
        channelId: payload.channelId || '',
        rightsStatus: payload.rightsStatus,
        sourceUrl: payload.sourceUrl,
        license: payload.license,
      };
      await assetRepo.update(editingAsset.id, patch);
      setAssets((prev) =>
        prev.map((a) =>
          a.id === editingAsset.id ? { ...a, ...patch, updatedAt: new Date().toISOString() } : a
        )
      );
      notify('Resource updated.', 'success');
    } else {
      const created = await assetRepo.create({
        name: payload.name,
        type: payload.type,
        link: payload.link,
        notes: payload.notes,
        tags: payload.tags,
        videoId: payload.videoId || '',
        channelId: payload.channelId || '',
        rightsStatus: payload.rightsStatus,
        sourceUrl: payload.sourceUrl,
        license: payload.license,
      });
      setAssets((prev) => [created, ...prev]);
      notify('Resource added to library.', 'success');
    }
  }

  async function handleConfirmDelete() {
    if (!deletingAsset || deleting) return;
    setDeleting(true);
    try {
      await assetRepo.remove(deletingAsset.id);
      setAssets((prev) => prev.filter((a) => a.id !== deletingAsset.id));
      setDeletingAsset(null);
      notify('Resource reference removed.', 'info');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to remove resource.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        size="page"
        title="Resource Library"
        description="Organize reusable Google Drive links, music beds, fonts, templates, B-roll, and license notes across every channel."
        actions={
          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
            onClick={() => {
              setEditingAsset(null);
              setModalOpen(true);
            }}
          >
            Add Resource
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void loadAssets()} />}
      {!loading && <AssetRightsWarningBanner count={needsReviewCount} />}

      {/* Filter & view toolbar */}
      <Card padding="sm" className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <Input
            size="sm"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, tags, license…"
            aria-label="Search resources"
            leftAddon={<Search className="w-3.5 h-3.5" />}
            wrapperClassName="lg:col-span-2"
          />

          <Select
            size="sm"
            aria-label="Filter by channel"
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
          >
            <option value="all">All channels</option>
            <option value="workspace">Workspace-wide</option>
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
              </option>
            ))}
          </Select>

          <Select
            size="sm"
            aria-label="Filter by resource type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | AssetType)}
          >
            <option value="all">All types</option>
            {ASSET_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>

          <Select
            size="sm"
            aria-label="Filter by rights status"
            value={rightsFilter}
            onChange={(e) => setRightsFilter(e.target.value as 'all' | AssetRightsStatus)}
          >
            <option value="all">All rights statuses</option>
            {ASSET_RIGHTS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line-subtle">
          <span className="font-mono text-[11px] text-fg-secondary tabular-nums">
            {filteredAssets.length} {filteredAssets.length === 1 ? 'resource' : 'resources'}
            {assets.length !== filteredAssets.length ? ` of ${assets.length}` : ''}
          </span>

          <div className="flex items-center gap-2">
            <Select
              size="sm"
              aria-label="Sort resources"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              wrapperClassName="w-44"
              options={[
                { value: 'updated_desc', label: 'Recently updated' },
                { value: 'name_asc', label: 'Name A–Z' },
              ]}
            />
            <Tabs<ViewMode>
              variant="segmented"
              ariaLabel="Resource library view"
              value={viewMode}
              onChange={setViewMode}
              items={[
                { value: 'grid', label: 'Grid', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
                { value: 'list', label: 'List', icon: <List className="w-3.5 h-3.5" /> },
              ]}
            />
          </div>
        </div>
      </Card>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="Loading resources">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} padding="md" className="space-y-3">
              <Skeleton variant="text" className="w-2/3 h-4" />
              <Skeleton variant="text" className="w-1/2 h-3" />
              <Skeleton className="h-8 w-full" />
            </Card>
          ))}
        </div>
      ) : filteredAssets.length === 0 ? (
        <EmptyState
          title={assets.length === 0 ? 'No resources saved yet' : 'No matching resources'}
          description={
            assets.length === 0
              ? 'Save external links to Google Drive folders, music tracks, fonts, templates, and brand assets in one searchable library.'
              : 'Try adjusting your search query or filters.'
          }
          actionLabel={assets.length === 0 ? 'Add Resource' : undefined}
          onAction={
            assets.length === 0
              ? () => {
                  setEditingAsset(null);
                  setModalOpen(true);
                }
              : undefined
          }
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAssets.map((asset) => {
            const ch = asset.channelId ? channelMap.get(asset.channelId) : undefined;
            const vid = asset.videoId ? videoMap.get(asset.videoId) : undefined;
            const safeLink = isValidSafeUrl(asset.link);

            return (
              <Card key={asset.id} variant="interactive" padding="md" className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-fg-secondary">
                      <FolderOpen className="w-3.5 h-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
                      <span>{getAssetTypeLabel(asset.type)}</span>
                    </div>
                    <h3 className="cs-card-title truncate">{asset.name}</h3>
                  </div>
                  <AssetRightsBadge status={asset.rightsStatus} />
                </div>

                {(ch || vid) && (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-secondary">
                    {ch && (
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                        <span className="truncate">{ch.name}</span>
                      </span>
                    )}
                    {vid && (
                      <Link
                        to={`/channel/${vid.channelId}/ideas/${vid.id}`}
                        className="text-info-text hover:underline truncate max-w-[180px]"
                      >
                        {vid.title}
                      </Link>
                    )}
                  </div>
                )}

                {asset.notes && (
                  <p className="text-xs text-fg-secondary line-clamp-2 leading-relaxed">
                    {asset.notes}
                  </p>
                )}

                {asset.tags && asset.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {asset.tags.slice(0, 4).map((tag) => (
                      <Badge key={tag} variant="default" size="sm" mono>
                        #{tag}
                      </Badge>
                    ))}
                    {asset.tags.length > 4 && (
                      <span className="font-mono text-[10px] text-fg-muted self-center">
                        +{asset.tags.length - 4}
                      </span>
                    )}
                  </div>
                )}

                <div className="mt-auto pt-3 border-t border-line-subtle flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                    {formatDateShort(asset.updatedAt)}
                  </span>
                  <div className="flex items-center gap-1">
                    {safeLink && (
                      <a
                        href={asset.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[var(--cs-radius-button)] border border-line bg-surface-secondary/70 hover:bg-surface-hover text-xs font-medium text-fg transition-colors"
                      >
                        Open
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    <IconButton
                      label={`Edit ${asset.name}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingAsset(asset);
                        setModalOpen(true);
                      }}
                      icon={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                    <IconButton
                      label={`Remove ${asset.name}`}
                      variant="ghost"
                      size="sm"
                      className="hover:text-danger-text hover:bg-danger-soft"
                      onClick={() => setDeletingAsset(asset)}
                      icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Channel</TableHead>
              <TableHead>Rights</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredAssets.map((asset) => {
              const ch = asset.channelId ? channelMap.get(asset.channelId) : undefined;
              const vid = asset.videoId ? videoMap.get(asset.videoId) : undefined;
              const safeLink = isValidSafeUrl(asset.link);

              return (
                <TableRow key={asset.id}>
                  <TableCell>
                    <div className="min-w-0 max-w-xs">
                      <p className="font-medium text-fg truncate">{asset.name}</p>
                      {vid && (
                        <Link
                          to={`/channel/${vid.channelId}/ideas/${vid.id}`}
                          className="text-[11px] text-info-text hover:underline truncate block"
                        >
                          {vid.title}
                        </Link>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-fg-secondary whitespace-nowrap">
                    {getAssetTypeLabel(asset.type)}
                  </TableCell>
                  <TableCell>
                    {ch ? (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <ChannelAvatar src={ch.avatarUrl} name={ch.name} color={ch.color} size="xs" />
                        <span>{ch.name}</span>
                      </span>
                    ) : (
                      <span className="text-fg-muted">Workspace</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <AssetRightsBadge status={asset.rightsStatus} />
                  </TableCell>
                  <TableCell mono className="text-fg-secondary whitespace-nowrap">
                    {formatDateShort(asset.updatedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1 justify-end">
                      {safeLink && (
                        <a
                          href={asset.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${asset.name}`}
                          className="inline-flex items-center justify-center h-8 w-8 rounded-[var(--cs-radius-button)] text-fg-secondary hover:text-fg hover:bg-surface-hover transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}
                      <IconButton
                        label={`Edit ${asset.name}`}
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingAsset(asset);
                          setModalOpen(true);
                        }}
                        icon={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                      />
                      <IconButton
                        label={`Remove ${asset.name}`}
                        variant="ghost"
                        size="sm"
                        className="hover:text-danger-text hover:bg-danger-soft"
                        onClick={() => setDeletingAsset(asset)}
                        icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <AssetModal
        open={modalOpen}
        title={editingAsset ? 'Edit Resource' : 'Add Resource'}
        initialAsset={editingAsset}
        showChannelSelect
        showVideoSelect
        channels={channels}
        channelVideos={videos}
        onClose={() => {
          setModalOpen(false);
          setEditingAsset(null);
        }}
        onSave={handleSave}
      />

      <ConfirmationDialog
        open={Boolean(deletingAsset)}
        title="Remove resource reference?"
        description={
          deletingAsset
            ? `This removes "${deletingAsset.name}" from your Channel Studio library. It will NOT delete any underlying file from Google Drive or its external host.`
            : ''
        }
        confirmLabel="Remove reference"
        variant="destructive"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => !deleting && setDeletingAsset(null)}
      />
    </div>
  );
}
