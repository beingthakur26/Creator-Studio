export class GoogleDriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please reconnect.') {
    super(message);
    this.name = 'GoogleDriveAuthError';
  }
}

export class GoogleDrivePermissionError extends Error {
  constructor(
    message = 'Google Drive denied access to this file or folder. Check sharing permissions or reconnect with Drive access.'
  ) {
    super(message);
    this.name = 'GoogleDrivePermissionError';
  }
}

export type DriveFilter = 'all' | 'folders' | 'videos' | 'images' | 'audio' | 'docs';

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
const DOC_MIMES = [
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.spreadsheet',
  'application/vnd.google-apps.presentation',
  'application/pdf',
];

export const PRODUCTION_SUBFOLDERS = [
  'Research',
  'Scripts',
  'Voiceover',
  'Thumbnails',
  'Visual Assets',
  'Final Video',
] as const;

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

export function isGoogleDriveUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase();
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      (host === 'drive.google.com' ||
        host === 'docs.google.com' ||
        host.endsWith('.drive.google.com'))
    );
  } catch {
    return false;
  }
}

export function extractDriveFileId(url?: string | null): string | null {
  if (!url || !isGoogleDriveUrl(url)) return null;
  const trimmed = url.trim();
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/document\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/presentation\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/folders\/([a-zA-Z0-9_-]{10,})/,
  ];
  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match?.[1]) return match[1];
  }
  try {
    const parsed = new URL(trimmed);
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) return idParam;
  } catch {
    return null;
  }
  return null;
}

export function getDrivePreviewUrl(url?: string | null): string | null {
  if (!url || !isGoogleDriveUrl(url)) return null;
  const id = extractDriveFileId(url);
  if (!id) return null;
  if (url.includes('/folders/')) {
    return `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(id)}#list`;
  }
  if (url.includes('docs.google.com/document/')) {
    return `https://docs.google.com/document/d/${encodeURIComponent(id)}/preview`;
  }
  if (url.includes('docs.google.com/spreadsheets/')) {
    return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/preview`;
  }
  if (url.includes('docs.google.com/presentation/')) {
    return `https://docs.google.com/presentation/d/${encodeURIComponent(id)}/preview`;
  }
  return `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`;
}

export function getDriveCanonicalKey(url?: string | null): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  const driveId = extractDriveFileId(trimmed);
  if (driveId) return `drive:${driveId}`;
  return trimmed.replace(/\/+$/, '').toLowerCase();
}

function escapeDriveQuery(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch<T>(
  accessToken: string,
  url: string,
  init: RequestInit = {}
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new Error('Network error while contacting Google Drive. Check your connection and retry.');
  }

  if (res.status === 401) {
    throw new GoogleDriveAuthError();
  }

  if (res.status === 403) {
    const errPayload = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    const msg = errPayload?.error?.message
      ? `Permission denied by Google Drive: ${errPayload.error.message}`
      : undefined;
    throw new GoogleDrivePermissionError(msg);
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
  parentId = null,
  pageSize = 40,
}: {
  accessToken: string;
  search?: string;
  filter?: DriveFilter;
  parentId?: string | null;
  pageSize?: number;
}): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];

  const trimmed = search.trim();
  if (trimmed) {
    clauses.push(`name contains '${escapeDriveQuery(trimmed)}'`);
  }

  if (parentId) {
    clauses.push(`'${escapeDriveQuery(parentId)}' in parents`);
  } else if (!trimmed && filter === 'all') {
    clauses.push(`'root' in parents`);
  }

  if (filter === 'folders') {
    clauses.push(`mimeType = '${FOLDER_MIME}'`);
  } else if (filter === 'videos') {
    clauses.push(`mimeType contains 'video/'`);
  } else if (filter === 'images') {
    clauses.push(`mimeType contains 'image/'`);
  } else if (filter === 'audio') {
    clauses.push(`mimeType contains 'audio/'`);
  } else if (filter === 'docs') {
    clauses.push(`(${DOC_MIMES.map((m) => `mimeType = '${m}'`).join(' or ')})`);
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
  } else {
    clauses.push(`'root' in parents`);
  }

  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', clauses.join(' and '));
  url.searchParams.set('orderBy', 'createdTime asc');
  url.searchParams.set('pageSize', '5');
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
): Promise<{ id: string; webViewLink: string; reused: boolean }> {
  const existing = await findFolderByName(accessToken, name, parentId).catch((err: unknown) => {
    if (err instanceof GoogleDriveAuthError || err instanceof GoogleDrivePermissionError) {
      throw err;
    }
    return null;
  });
  if (existing) return { ...existing, reused: true };
  const created = await createFolder(accessToken, name, parentId);
  return { ...created, reused: false };
}

export async function createVideoProductionFolders({
  accessToken,
  channelName,
  videoTitle,
  rootParentId,
}: {
  accessToken: string;
  channelName: string;
  videoTitle: string;
  rootParentId?: string;
}): Promise<{
  videoFolderId: string;
  videoFolderUrl: string;
  subfolders: { name: string; id: string; url: string; reused: boolean }[];
  createdCount: number;
  reusedCount: number;
}> {
  const cleanChannel = channelName.replace(/[\\/]+/g, '-').trim() || 'Channel';
  const cleanVideo = videoTitle.replace(/[\\/]+/g, '-').trim().slice(0, 90) || 'Untitled Video';

  const root = rootParentId
    ? { id: rootParentId, webViewLink: `https://drive.google.com/drive/folders/${rootParentId}`, reused: true }
    : await ensureFolder(accessToken, 'Channel Studio');
  const chFolder = await ensureFolder(accessToken, cleanChannel, root.id);
  const vidFolder = await ensureFolder(accessToken, cleanVideo, chFolder.id);

  const subfolders = await Promise.all(
    PRODUCTION_SUBFOLDERS.map(async (name) => {
      const f = await ensureFolder(accessToken, name, vidFolder.id);
      return { name, id: f.id, url: f.webViewLink, reused: f.reused };
    })
  );

  const allNodes = [chFolder, vidFolder, ...subfolders];
  const createdCount = allNodes.filter((n) => !n.reused).length;
  const reusedCount = allNodes.filter((n) => n.reused).length;

  return {
    videoFolderId: vidFolder.id,
    videoFolderUrl: vidFolder.webViewLink,
    subfolders,
    createdCount,
    reusedCount,
  };
}
