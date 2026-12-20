export class GoogleDriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please reconnect.') {
    super(message);
    this.name = 'GoogleDriveAuthError';
  }
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  iconLink?: string;
  thumbnailLink?: string;
  size?: string;
  modifiedTime?: string;
  isFolder: boolean;
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';

export function getDriveMimeLabel(mimeType: string): string {
  if (mimeType === FOLDER_MIME) return 'Folder';
  if (mimeType.startsWith('video/')) return 'Video';
  if (mimeType.startsWith('image/')) return 'Image';
  if (mimeType.startsWith('audio/')) return 'Audio';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType === 'application/pdf') return 'PDF';
  return 'File';
}

export function formatDriveSize(size?: string): string {
  const bytes = Number(size);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(1)} GB`;
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function escapeDriveQuery(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch<T>(
  accessToken: string,
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new GoogleDriveAuthError();
  }

  const data = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string };
  };

  if (!res.ok) {
    const msg = data?.error?.message || `Google Drive request failed (HTTP ${res.status}).`;
    throw new Error(msg);
  }
  return data;
}

export async function listDriveFiles({
  accessToken,
  search = '',
  filter = 'all',
  pageSize = 30,
}: {
  accessToken: string;
  search?: string;
  filter?: 'all' | 'folders' | 'videos' | 'images' | 'audio';
  pageSize?: number;
}): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];

  const trimmed = search.trim();
  if (trimmed) {
    clauses.push(`name contains '${escapeDriveQuery(trimmed)}'`);
  }

  if (filter === 'folders') {
    clauses.push(`mimeType = '${FOLDER_MIME}'`);
  } else if (filter === 'videos') {
    clauses.push(`mimeType contains 'video/'`);
  } else if (filter === 'images') {
    clauses.push(`mimeType contains 'image/'`);
  } else if (filter === 'audio') {
    clauses.push(`mimeType contains 'audio/'`);
  }

  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', clauses.join(' and '));
  url.searchParams.set('pageSize', String(Math.min(50, Math.max(1, pageSize))));
  url.searchParams.set('orderBy', 'folder,modifiedTime desc');
  url.searchParams.set(
    'fields',
    'files(id,name,mimeType,webViewLink,iconLink,thumbnailLink,size,modifiedTime)'
  );

  const payload = await driveFetch<{ files?: Partial<DriveFileItem>[] }>(
    accessToken,
    url.toString()
  );

  return (payload.files || [])
    .filter((f): f is Partial<DriveFileItem> & { id: string; name: string } =>
      Boolean(f.id && f.name)
    )
    .map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType || 'application/octet-stream',
      webViewLink:
        f.webViewLink ||
        (f.mimeType === FOLDER_MIME
          ? `https://drive.google.com/drive/folders/${f.id}`
          : `https://drive.google.com/file/d/${f.id}/view`),
      iconLink: f.iconLink,
      thumbnailLink: f.thumbnailLink,
      size: f.size,
      modifiedTime: f.modifiedTime,
      isFolder: f.mimeType === FOLDER_MIME,
    }));
}

async function findFolderByName(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<{ id: string; webViewLink: string } | null> {
  const clauses = [
    'trashed = false',
    `mimeType = '${FOLDER_MIME}'`,
    `name = '${escapeDriveQuery(name)}'`,
  ];
  if (parentId) {
    clauses.push(`'${escapeDriveQuery(parentId)}' in parents`);
  }

  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', clauses.join(' and '));
  url.searchParams.set('pageSize', '1');
  url.searchParams.set('fields', 'files(id,webViewLink)');

  const res = await driveFetch<{ files?: { id: string; webViewLink?: string }[] }>(
    accessToken,
    url.toString()
  );
  const first = res.files?.[0];
  if (!first?.id) return null;
  return {
    id: first.id,
    webViewLink: first.webViewLink || `https://drive.google.com/drive/folders/${first.id}`,
  };
}

async function createFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<{ id: string; webViewLink: string }> {
  const res = await driveFetch<{ id: string; webViewLink?: string }>(
    accessToken,
    'https://www.googleapis.com/drive/v3/files?fields=id,webViewLink',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.slice(0, 120),
        mimeType: FOLDER_MIME,
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    }
  );
  return {
    id: res.id,
    webViewLink: res.webViewLink || `https://drive.google.com/drive/folders/${res.id}`,
  };
}

async function ensureFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<{ id: string; webViewLink: string }> {
  const existing = await findFolderByName(accessToken, name, parentId).catch((err: unknown) => {
    if (err instanceof GoogleDriveAuthError) throw err;
    return null;
  });
  if (existing) return existing;
  return createFolder(accessToken, name, parentId);
}

export async function createVideoProductionFolders({
  accessToken,
  channelName,
  videoTitle,
}: {
  accessToken: string;
  channelName: string;
  videoTitle: string;
}): Promise<{
  videoFolderId: string;
  videoFolderUrl: string;
  subfolders: { name: string; id: string; url: string }[];
}> {
  const cleanChannel = channelName.replace(/[\\/]+/g, '-').trim() || 'Channel';
  const cleanVideo = videoTitle.replace(/[\\/]+/g, '-').trim().slice(0, 90) || 'Untitled Video';

  const root = await ensureFolder(accessToken, 'Channel Studio');
  const chFolder = await ensureFolder(accessToken, cleanChannel, root.id);
  const vidFolder = await ensureFolder(accessToken, cleanVideo, chFolder.id);

  const subNames = ['Raw', 'Assets', 'Exports', 'Thumbnails'];
  const subfolders = await Promise.all(
    subNames.map(async (name) => {
      const f = await ensureFolder(accessToken, name, vidFolder.id);
      return { name, id: f.id, url: f.webViewLink };
    })
  );

  return {
    videoFolderId: vidFolder.id,
    videoFolderUrl: vidFolder.webViewLink,
    subfolders,
  };
}
