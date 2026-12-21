import { useEffect, useState } from 'react';
import {
  File as FileIcon,
  Film,
  Folder,
  Image as ImageIcon,
  Link2,
  Loader2,
  Music,
  Search,
} from 'lucide-react';
import {
  Button,
  ErrorBanner,
  Input,
  Modal,
  Tabs,
} from '@/src/components/ui/Primitives';
import { useAuth } from '@/src/contexts/AuthContext';
import {
  formatDriveSize,
  getDriveMimeLabel,
  GoogleDriveAuthError,
  listDriveFiles,
  type DriveFileItem,
} from '@/src/services/googleDriveService';
import { formatDateShort } from '@/src/lib/utils';

type DriveFilter = 'all' | 'folders' | 'videos' | 'images' | 'audio';

function DriveItemIcon({ item }: { item: DriveFileItem }) {
  if (item.isFolder) return <Folder className="w-4 h-4 text-warning-text shrink-0" />;
  if (item.mimeType.startsWith('video/')) return <Film className="w-4 h-4 text-info-text shrink-0" />;
  if (item.mimeType.startsWith('image/')) return <ImageIcon className="w-4 h-4 text-success-text shrink-0" />;
  if (item.mimeType.startsWith('audio/')) return <Music className="w-4 h-4 text-fg-secondary shrink-0" />;
  return <FileIcon className="w-4 h-4 text-fg-muted shrink-0" />;
}

export function DrivePickerModal({
  open,
  title = 'Pick from Google Drive',
  defaultFilter = 'all',
  onClose,
  onSelect,
}: {
  open: boolean;
  title?: string;
  defaultFilter?: DriveFilter;
  onClose: () => void;
  onSelect: (file: DriveFileItem) => void;
}) {
  const { youtubeAccessToken, connectYouTubeAnalytics, clearYouTubeAccessToken } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<DriveFilter>(defaultFilter);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  async function load(token: string, query: string, activeFilter: DriveFilter) {
    setLoading(true);
    setError(null);
    try {
      const items = await listDriveFiles({
        accessToken: token,
        search: query,
        filter: activeFilter,
        pageSize: 30,
      });
      setFiles(items);
    } catch (err: unknown) {
      if (err instanceof GoogleDriveAuthError) {
        clearYouTubeAccessToken();
        setError('Your Google Drive session expired. Click Connect Google Drive to reconnect.');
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
    setError(null);
  }, [open, defaultFilter]);

  useEffect(() => {
    if (!open || !youtubeAccessToken) return;
    const handle = window.setTimeout(() => {
      void load(youtubeAccessToken, search, filter);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [open, youtubeAccessToken, search, filter]);

  async function handleConnect() {
    setConnecting(true);
    setError(null);
    try {
      const token = await connectYouTubeAnalytics();
      if (token) {
        await load(token, search, filter);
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

  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-2xl">
      <div className="space-y-4">
        {!youtubeAccessToken ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-sm text-fg-secondary">
              Connect Google Drive to browse raw footage, exports, audio, and thumbnails.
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
                  placeholder="Search Drive files & folders…"
                  leftAddon={<Search className="w-3.5 h-3.5" />}
                />
              </div>
              <Tabs<DriveFilter>
                variant="segmented"
                ariaLabel="Filter Drive items"
                value={filter}
                onChange={setFilter}
                items={[
                  { value: 'all', label: 'All' },
                  { value: 'folders', label: 'Folders' },
                  { value: 'videos', label: 'Videos' },
                  { value: 'images', label: 'Images' },
                  { value: 'audio', label: 'Audio' },
                ]}
              />
            </div>

            {error && (
              <ErrorBanner
                message={error}
                onRetry={() => void load(youtubeAccessToken, search, filter)}
              />
            )}

            <div className="border border-line rounded-[var(--cs-radius-card)] divide-y divide-line-subtle max-h-80 overflow-y-auto bg-surface">
              {loading ? (
                <div className="p-8 flex items-center justify-center gap-2 text-xs text-fg-secondary">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading Google Drive files…
                </div>
              ) : files.length === 0 ? (
                <p className="p-6 text-center text-xs text-fg-secondary">
                  No matching files found in Google Drive.
                </p>
              ) : (
                files.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-surface-hover transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <DriveItemIcon item={item} />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-fg truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-fg-secondary font-mono tabular-nums">
                          {getDriveMimeLabel(item.mimeType)}
                          {item.size ? ` · ${formatDriveSize(item.size)}` : ''}
                          {item.modifiedTime ? ` · ${formatDateShort(item.modifiedTime)}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-fg-secondary hover:text-fg shrink-0">
                      Attach
                    </span>
                  </button>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
