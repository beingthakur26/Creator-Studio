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
import { ErrorBanner, Modal } from '@/src/components/ui/Primitives';
import { useAuth } from '@/src/contexts/AuthContext';
import {
  formatDriveSize,
  getDriveMimeLabel,
  GoogleDriveAuthError,
  listDriveFiles,
  type DriveFileItem,
} from '@/src/services/googleDriveService';
import { cn, formatDateShort } from '@/src/lib/utils';

type DriveFilter = 'all' | 'folders' | 'videos' | 'images' | 'audio';

function DriveItemIcon({ item }: { item: DriveFileItem }) {
  if (item.isFolder) return <Folder className="w-4 h-4 text-amber-500 shrink-0" />;
  if (item.mimeType.startsWith('video/')) return <Film className="w-4 h-4 text-blue-500 shrink-0" />;
  if (item.mimeType.startsWith('image/')) return <ImageIcon className="w-4 h-4 text-emerald-500 shrink-0" />;
  if (item.mimeType.startsWith('audio/')) return <Music className="w-4 h-4 text-violet-500 shrink-0" />;
  return <FileIcon className="w-4 h-4 text-slate-400 shrink-0" />;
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
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Connect Google Drive to browse raw footage, exports, audio, and thumbnails.
            </p>
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleConnect()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {connecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
              Connect Google Drive
            </button>
            {error && <ErrorBanner message={error} />}
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Drive files & folders…"
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0D11] text-sm"
                />
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-[#0B0D11] overflow-x-auto">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'folders', label: 'Folders' },
                    { key: 'videos', label: 'Videos' },
                    { key: 'images', label: 'Images' },
                    { key: 'audio', label: 'Audio' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors',
                      filter === tab.key
                        ? 'bg-white dark:bg-[#13161C] text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {error && <ErrorBanner message={error} onRetry={() => void load(youtubeAccessToken, search, filter)} />}

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800/80 max-h-80 overflow-y-auto">
              {loading ? (
                <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading Google Drive files…
                </div>
              ) : files.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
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
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <DriveItemIcon item={item} />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {getDriveMimeLabel(item.mimeType)}
                          {item.size ? ` · ${formatDriveSize(item.size)}` : ''}
                          {item.modifiedTime ? ` · ${formatDateShort(item.modifiedTime)}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 shrink-0">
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
