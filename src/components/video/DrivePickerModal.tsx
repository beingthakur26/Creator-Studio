import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  ExternalLink,
  Eye,
  File as FileIcon,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Loader2,
  Music,
  Search,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  ErrorBanner,
  IconButton,
  Input,
  Modal,
  Tabs,
} from '@/src/components/ui/Primitives';
import { useAuth } from '@/src/contexts/AuthContext';
import {
  formatDriveSize,
  getDriveCanonicalKey,
  getDriveMimeLabel,
  getDrivePreviewUrl,
  GoogleDriveAuthError,
  GoogleDrivePermissionError,
  listDriveFiles,
  type DriveFileItem,
  type DriveFilter,
} from '@/src/services/googleDriveService';
import { cn, formatDateShort } from '@/src/lib/utils';

interface BreadcrumbEntry {
  id: string | null;
  name: string;
}

function DriveItemIcon({ item }: { item: DriveFileItem }) {
  if (item.isFolder) return <Folder className="w-4 h-4 text-warning-text shrink-0" />;
  if (item.mimeType.startsWith('video/')) return <Film className="w-4 h-4 text-info-text shrink-0" />;
  if (item.mimeType.startsWith('image/')) return <ImageIcon className="w-4 h-4 text-success-text shrink-0" />;
  if (item.mimeType.startsWith('audio/')) return <Music className="w-4 h-4 text-fg-secondary shrink-0" />;
  if (
    item.mimeType === 'application/pdf' ||
    item.mimeType.includes('google-apps.document') ||
    item.mimeType.includes('google-apps.spreadsheet') ||
    item.mimeType.includes('google-apps.presentation')
  ) {
    return <FileText className="w-4 h-4 text-accent-text shrink-0" />;
  }
  return <FileIcon className="w-4 h-4 text-fg-muted shrink-0" />;
}

export function DrivePickerModal({
  open,
  title = 'Pick from Google Drive',
  defaultFilter = 'all',
  multiSelect = false,
  existingLinks,
  onClose,
  onSelect,
  onSelectMultiple,
}: {
  open: boolean;
  title?: string;
  defaultFilter?: DriveFilter;
  multiSelect?: boolean;
  existingLinks?: Set<string>;
  onClose: () => void;
  onSelect?: (file: DriveFileItem) => void;
  onSelectMultiple?: (files: DriveFileItem[]) => void;
}) {
  const { youtubeAccessToken, connectYouTubeAnalytics, clearYouTubeAccessToken } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<DriveFilter>(defaultFilter);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbEntry[]>([
    { id: null, name: 'My Drive' },
  ]);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewItem, setPreviewItem] = useState<DriveFileItem | null>(null);

  const currentFolderId = breadcrumbs[breadcrumbs.length - 1]?.id ?? null;

  const existingCanonicalKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!existingLinks) return keys;
    existingLinks.forEach((link) => {
      const key = getDriveCanonicalKey(link);
      if (key) keys.add(key);
    });
    return keys;
  }, [existingLinks]);

  function isAlreadyLinked(item: DriveFileItem): boolean {
    if (existingCanonicalKeys.size === 0) return false;
    return (
      existingCanonicalKeys.has(`drive:${item.id}`) ||
      existingCanonicalKeys.has(getDriveCanonicalKey(item.webViewLink))
    );
  }

  async function load(
    token: string,
    query: string,
    activeFilter: DriveFilter,
    parentId: string | null
  ) {
    setLoading(true);
    setError(null);
    try {
      const items = await listDriveFiles({
        accessToken: token,
        search: query,
        filter: activeFilter,
        parentId: query.trim() || activeFilter !== 'all' ? parentId : parentId,
        pageSize: 40,
      });
      setFiles(items);
    } catch (err: unknown) {
      if (err instanceof GoogleDriveAuthError) {
        clearYouTubeAccessToken();
        setError('Your Google Drive session expired. Click Connect Google Drive to reconnect.');
      } else if (err instanceof GoogleDrivePermissionError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to list Google Drive files.');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    setFilter(defaultFilter);
    setBreadcrumbs([{ id: null, name: 'My Drive' }]);
    setSearch('');
    setSelectedIds(new Set());
    setPreviewItem(null);
    setError(null);
  }, [open, defaultFilter]);

  useEffect(() => {
    if (!open || !youtubeAccessToken) return;
    const handle = window.setTimeout(() => {
      const activeParent =
        filter === 'all' || search.trim() === ''
          ? currentFolderId
          : currentFolderId;
      void load(youtubeAccessToken, search, filter, activeParent);
    }, 220);
    return () => window.clearTimeout(handle);
  }, [open, youtubeAccessToken, search, filter, currentFolderId]);

  async function handleConnect() {
    setConnecting(true);
    setError(null);
    try {
      const token = await connectYouTubeAnalytics();
      if (token) {
        await load(token, search, filter, currentFolderId);
      } else {
        setError('Google did not return an access token. Please try again.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to connect Google Drive.';
      if (!msg.includes('popup-closed-by-user')) setError(msg);
    } finally {
      setConnecting(false);
    }
  }

  function enterFolder(folder: DriveFileItem) {
    setSearch('');
    setPreviewItem(null);
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  }

  function jumpToBreadcrumb(index: number) {
    setPreviewItem(null);
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  }

  function toggleSelection(item: DriveFileItem) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  }

  function handleAttachSelected() {
    const chosen = files.filter((f) => selectedIds.has(f.id));
    if (chosen.length === 0) return;
    if (onSelectMultiple) {
      onSelectMultiple(chosen);
    } else if (onSelect) {
      chosen.forEach((f) => onSelect(f));
    }
    onClose();
  }

  const previewUrl = previewItem ? getDrivePreviewUrl(previewItem.webViewLink) : null;

  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-3xl">
      <div className="space-y-3.5">
        {!youtubeAccessToken ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-sm text-fg-secondary">
              Connect Google Drive to browse folders, footage, docs, audio, and thumbnails.
            </p>
            <Button
              variant="primary"
              loading={connecting}
              onClick={() => void handleConnect()}
              leftIcon={<Link2 className="w-4 h-4" />}
            >
              Connect Google Drive
            </Button>
            {error && <ErrorBanner message={error} />}
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1">
                <Input
                  type="search"
                  size="sm"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search current view or Drive files…"
                  leftAddon={<Search className="w-3.5 h-3.5" />}
                />
              </div>
              <Tabs<DriveFilter>
                variant="segmented"
                ariaLabel="Filter Drive items"
                value={filter}
                onChange={(next) => {
                  setFilter(next);
                  setPreviewItem(null);
                }}
                items={[
                  { value: 'all', label: 'All' },
                  { value: 'folders', label: 'Folders' },
                  { value: 'docs', label: 'Docs' },
                  { value: 'videos', label: 'Videos' },
                  { value: 'images', label: 'Images' },
                  { value: 'audio', label: 'Audio' },
                ]}
              />
            </div>

            <nav
              aria-label="Drive folder breadcrumbs"
              className="flex flex-wrap items-center gap-1 text-xs text-fg-secondary bg-surface-secondary/50 border border-line-subtle rounded-[var(--cs-radius-button)] px-2.5 py-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5 text-warning-text shrink-0 mr-0.5" />
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <span key={`${crumb.id ?? 'root'}-${idx}`} className="inline-flex items-center gap-1 min-w-0">
                    {idx > 0 && <ChevronRight className="w-3 h-3 text-fg-muted shrink-0" />}
                    <button
                      type="button"
                      onClick={() => jumpToBreadcrumb(idx)}
                      className={cn(
                        'truncate max-w-[160px] transition-colors',
                        isLast ? 'font-medium text-fg' : 'hover:text-fg'
                      )}
                    >
                      {crumb.name}
                    </button>
                  </span>
                );
              })}
            </nav>

            {error && (
              <ErrorBanner
                message={error}
                onRetry={() => void load(youtubeAccessToken, search, filter, currentFolderId)}
              />
            )}

            <div
              className={cn(
                'grid gap-3',
                previewItem ? 'grid-cols-1 md:grid-cols-[1fr_280px]' : 'grid-cols-1'
              )}
            >
              <div className="border border-line rounded-[var(--cs-radius-card)] divide-y divide-line-subtle max-h-80 overflow-y-auto bg-surface">
                {loading ? (
                  <div className="p-8 flex items-center justify-center gap-2 text-xs text-fg-secondary">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading Google Drive items…
                  </div>
                ) : files.length === 0 ? (
                  <p className="p-6 text-center text-xs text-fg-secondary">
                    No matching files or folders in this location.
                  </p>
                ) : (
                  files.map((item) => {
                    const linked = isAlreadyLinked(item);
                    const checked = selectedIds.has(item.id);
                    const canPick = multiSelect && (!item.isFolder || defaultFilter === 'folders');
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          'px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors',
                          checked ? 'bg-accent-soft/40' : 'hover:bg-surface-hover'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {canPick && (
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={checked}
                              aria-label={`Select ${item.name}`}
                              disabled={linked}
                              onClick={() => toggleSelection(item)}
                              className={cn(
                                'w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors',
                                linked
                                  ? 'border-line bg-surface-secondary opacity-50 cursor-not-allowed'
                                  : checked
                                  ? 'border-accent bg-accent text-accent-fg'
                                  : 'border-line bg-surface hover:border-fg-muted'
                              )}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              if (item.isFolder) {
                                enterFolder(item);
                              } else if (multiSelect && !linked) {
                                toggleSelection(item);
                              } else {
                                setPreviewItem(item);
                              }
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                          >
                            <DriveItemIcon item={item} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <p className="text-xs font-medium text-fg truncate">
                                  {item.name}
                                </p>
                                {linked && (
                                  <Badge variant="default" size="sm">
                                    Linked
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[11px] text-fg-secondary font-mono tabular-nums truncate">
                                {getDriveMimeLabel(item.mimeType)}
                                {item.size ? ` · ${formatDriveSize(item.size)}` : ''}
                                {item.modifiedTime ? ` · ${formatDateShort(item.modifiedTime)}` : ''}
                              </p>
                            </div>
                          </button>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {!item.isFolder && (
                            <IconButton
                              label={`Preview ${item.name}`}
                              size="sm"
                              variant="ghost"
                              icon={<Eye className="w-3.5 h-3.5" />}
                              onClick={() => setPreviewItem(item)}
                            />
                          )}
                          {item.isFolder && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => enterFolder(item)}
                            >
                              Open
                            </Button>
                          )}
                          {!multiSelect && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={linked}
                              onClick={() => {
                                onSelect?.(item);
                                onClose();
                              }}
                            >
                              {linked ? 'Linked' : item.isFolder ? 'Select' : 'Attach'}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {previewItem && (
                <div className="border border-line rounded-[var(--cs-radius-card)] bg-surface-secondary/30 p-3 flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-fg truncate">{previewItem.name}</p>
                      <p className="text-[11px] text-fg-secondary font-mono">
                        {getDriveMimeLabel(previewItem.mimeType)}
                        {previewItem.size ? ` · ${formatDriveSize(previewItem.size)}` : ''}
                      </p>
                    </div>
                    <IconButton
                      label="Close preview"
                      size="sm"
                      variant="ghost"
                      icon={<X className="w-3.5 h-3.5" />}
                      onClick={() => setPreviewItem(null)}
                    />
                  </div>

                  {previewUrl ? (
                    <iframe
                      title={`Preview of ${previewItem.name}`}
                      src={previewUrl}
                      sandbox="allow-scripts allow-same-origin allow-popups"
                      className="w-full h-44 rounded-[var(--cs-radius-button)] border border-line bg-surface"
                    />
                  ) : previewItem.thumbnailLink ? (
                    <img
                      src={previewItem.thumbnailLink}
                      alt={previewItem.name}
                      className="w-full h-44 object-contain rounded-[var(--cs-radius-button)] border border-line bg-surface"
                    />
                  ) : (
                    <div className="h-32 rounded-[var(--cs-radius-button)] border border-dashed border-line flex items-center justify-center text-xs text-fg-secondary">
                      Inline preview unavailable
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <a
                      href={previewItem.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-info-text hover:underline"
                    >
                      Open in Drive <ExternalLink className="w-3 h-3" />
                    </a>
                    {!multiSelect && !isAlreadyLinked(previewItem) && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          onSelect?.(previewItem);
                          onClose();
                        }}
                      >
                        Attach
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {multiSelect && (
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-line-subtle">
                <p className="text-xs text-fg-secondary">
                  {selectedIds.size === 0
                    ? 'Select one or more files to attach to this video.'
                    : `${selectedIds.size} item${selectedIds.size === 1 ? '' : 's'} selected`}
                </p>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={selectedIds.size === 0}
                    onClick={handleAttachSelected}
                  >
                    Attach selected ({selectedIds.size})
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
