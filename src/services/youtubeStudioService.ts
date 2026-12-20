export class YouTubeStudioAuthError extends Error {
  constructor(message = 'Your YouTube connection expired. Please reconnect.') {
    super(message);
    this.name = 'YouTubeStudioAuthError';
  }
}

export type YouTubeDraftPrivacy = 'private' | 'unlisted';

export interface YouTubeCommentItem {
  id: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  likeCount: number;
  publishedAt: string;
  replyCount: number;
  isQuestion: boolean;
}

const QUESTION_RE = /\b(how|what|why|when|where|which|can you|could you|would you|please make|tutorial on|video on|do you)\b|\?/i;

async function ytJsonFetch<T>(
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
    throw new YouTubeStudioAuthError();
  }

  const payload = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string };
  };

  if (!res.ok) {
    const msg = payload?.error?.message || `YouTube API request failed (HTTP ${res.status}).`;
    throw new Error(msg);
  }
  return payload;
}

export async function pushMetadataToYouTubeVideo({
  accessToken,
  youtubeVideoId,
  title,
  description,
  tags,
  privacyStatus,
}: {
  accessToken: string;
  youtubeVideoId: string;
  title: string;
  description: string;
  tags: string[];
  privacyStatus: YouTubeDraftPrivacy;
}): Promise<{ youtubeVideoId: string; youtubeUrl: string; privacyStatus: string }> {
  // Fetch current snippet first so we preserve categoryId and avoid API validation errors
  const listUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
  listUrl.searchParams.set('part', 'snippet,status');
  listUrl.searchParams.set('id', youtubeVideoId);

  const existing = await ytJsonFetch<{
    items?: {
      snippet?: { categoryId?: string; defaultLanguage?: string };
      status?: { privacyStatus?: string };
    }[];
  }>(accessToken, listUrl.toString());

  const current = existing.items?.[0];
  if (!current) {
    throw new Error(
      'Video not found on the connected YouTube account. Make sure you connected the right channel.'
    );
  }

  const cleanTags = tags
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 40);

  const body = {
    id: youtubeVideoId,
    snippet: {
      title: title.trim().slice(0, 100),
      description: description.slice(0, 5000),
      tags: cleanTags,
      categoryId: current.snippet?.categoryId || '22',
      ...(current.snippet?.defaultLanguage
        ? { defaultLanguage: current.snippet.defaultLanguage }
        : {}),
    },
    status: {
      privacyStatus,
    },
  };

  const updated = await ytJsonFetch<{
    id?: string;
    status?: { privacyStatus?: string };
  }>(accessToken, 'https://www.googleapis.com/youtube/v3/videos?part=snippet,status', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const finalId = updated.id || youtubeVideoId;
  return {
    youtubeVideoId: finalId,
    youtubeUrl: `https://youtu.be/${finalId}`,
    privacyStatus: updated.status?.privacyStatus || privacyStatus,
  };
}

export async function uploadVideoDraftToYouTube({
  accessToken,
  file,
  title,
  description,
  tags,
  privacyStatus,
  onProgress,
}: {
  accessToken: string;
  file: File;
  title: string;
  description: string;
  tags: string[];
  privacyStatus: YouTubeDraftPrivacy;
  onProgress?: (pct: number) => void;
}): Promise<{ youtubeVideoId: string; youtubeUrl: string }> {
  const metadata = {
    snippet: {
      title: title.trim().slice(0, 100) || file.name.slice(0, 100),
      description: description.slice(0, 5000),
      tags: tags.map((t) => t.trim()).filter(Boolean).slice(0, 40),
      categoryId: '22',
    },
    status: {
      privacyStatus,
      selfDeclaredMadeForKids: false,
    },
  };

  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type || 'video/*',
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (initRes.status === 401) {
    throw new YouTubeStudioAuthError();
  }
  if (!initRes.ok) {
    const errPayload = (await initRes.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new Error(
      errPayload?.error?.message || `Failed to start YouTube upload (HTTP ${initRes.status}).`
    );
  }

  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube did not return a resumable upload URL.');
  }

  return new Promise<{ youtubeVideoId: string; youtubeUrl: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', file.type || 'video/*');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new YouTubeStudioAuthError());
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { id?: string };
          if (!parsed.id) {
            reject(new Error('Upload succeeded but no video ID was returned.'));
            return;
          }
          resolve({
            youtubeVideoId: parsed.id,
            youtubeUrl: `https://youtu.be/${parsed.id}`,
          });
        } catch {
          reject(new Error('Could not parse YouTube upload response.'));
        }
      } else {
        let msg = `YouTube upload failed (HTTP ${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: { message?: string } };
          if (parsed?.error?.message) msg = parsed.error.message;
        } catch {
          // ignore
        }
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during YouTube upload.'));
    xhr.send(file);
  });
}

export async function fetchVideoComments({
  accessToken,
  youtubeVideoId,
  maxResults = 50,
}: {
  accessToken: string;
  youtubeVideoId: string;
  maxResults?: number;
}): Promise<YouTubeCommentItem[]> {
  const url = new URL('https://www.googleapis.com/youtube/v3/commentThreads');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('videoId', youtubeVideoId);
  url.searchParams.set('order', 'relevance');
  url.searchParams.set('textFormat', 'plainText');
  url.searchParams.set('maxResults', String(Math.min(100, maxResults)));

  const res = await ytJsonFetch<{
    items?: {
      id?: string;
      snippet?: {
        totalReplyCount?: number;
        topLevelComment?: {
          snippet?: {
            authorDisplayName?: string;
            authorProfileImageUrl?: string;
            textDisplay?: string;
            likeCount?: number;
            publishedAt?: string;
          };
        };
      };
    }[];
  }>(accessToken, url.toString());

  return (res.items || [])
    .map((item): YouTubeCommentItem | null => {
      const sn = item.snippet?.topLevelComment?.snippet;
      const text = (sn?.textDisplay || '').trim();
      if (!item.id || !text) return null;
      return {
        id: item.id,
        authorName: sn?.authorDisplayName || 'Viewer',
        ...(sn?.authorProfileImageUrl ? { authorAvatar: sn.authorProfileImageUrl } : {}),
        text,
        likeCount: Number(sn?.likeCount || 0),
        publishedAt: sn?.publishedAt || '',
        replyCount: Number(item.snippet?.totalReplyCount || 0),
        isQuestion: QUESTION_RE.test(text),
      };
    })
    .filter((c): c is YouTubeCommentItem => c !== null);
}
