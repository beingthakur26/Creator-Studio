/**
 * YouTube Data API v3 service boundary.
 *
 * Uses only low-quota endpoints:
 * - channels.list (1 unit) to resolve channels and get uploads playlist ID
 * - playlistItems.list (1 unit per 50 items) to list recent uploads
 * - videos.list (1 unit per 50 IDs) for snippet & statistics
 * NEVER uses search.list (100 quota units per call).
 */

import { parseDescriptionLinks } from '@/src/lib/channelLinks';
import type { AutoChannelLink } from '@/src/types/models';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const CHANNEL_ID_PATTERN = /^UC[\w-]{22}$/;
const QUOTA_STORAGE_PREFIX = 'cs_yt_quota_';
export const YOUTUBE_DAILY_QUOTA_LIMIT = 10000;
export const YOUTUBE_QUOTA_EVENT = 'cs-yt-quota-updated';

export interface YouTubeDailyQuotaUsage {
  date: string;
  used: number;
  limit: number;
}

const ENDPOINT_QUOTA_COST: Record<'channels' | 'playlistItems' | 'videos', number> = {
  channels: 1,
  playlistItems: 1,
  videos: 1,
};

function getQuotaDateKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function getDailyQuotaUsage(): YouTubeDailyQuotaUsage {
  const date = getQuotaDateKey();
  let used = 0;
  try {
    const raw = window.localStorage.getItem(`${QUOTA_STORAGE_PREFIX}${date}`);
    const parsed = raw ? Number(raw) : 0;
    if (Number.isFinite(parsed) && parsed > 0) {
      used = Math.floor(parsed);
    }
  } catch {
    used = 0;
  }
  return { date, used, limit: YOUTUBE_DAILY_QUOTA_LIMIT };
}

function recordQuotaUsage(endpoint: 'channels' | 'playlistItems' | 'videos'): void {
  const cost = ENDPOINT_QUOTA_COST[endpoint] ?? 1;
  const date = getQuotaDateKey();
  const key = `${QUOTA_STORAGE_PREFIX}${date}`;
  try {
    const raw = window.localStorage.getItem(key);
    const current = raw ? Number(raw) : 0;
    const safeCurrent = Number.isFinite(current) && current > 0 ? Math.floor(current) : 0;
    window.localStorage.setItem(key, String(safeCurrent + cost));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
  try {
    window.dispatchEvent(new Event(YOUTUBE_QUOTA_EVENT));
  } catch {
    // Ignore event dispatch errors
  }
}

export function resetDailyQuotaEstimate(): void {
  const date = getQuotaDateKey();
  try {
    window.localStorage.removeItem(`${QUOTA_STORAGE_PREFIX}${date}`);
  } catch {
    // Ignore storage errors
  }
  try {
    window.dispatchEvent(new Event(YOUTUBE_QUOTA_EVENT));
  } catch {
    // Ignore event dispatch errors
  }
}

export type YouTubeErrorCode =
  | 'keyMissing'
  | 'keyInvalid'
  | 'quotaExceeded'
  | 'referrerBlocked'
  | 'accessNotConfigured'
  | 'notFound'
  | 'requestFailed';

export class YouTubeApiError extends Error {
  readonly code: YouTubeErrorCode;
  readonly status?: number;

  constructor(code: YouTubeErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'YouTubeApiError';
    this.code = code;
    this.status = status;
  }
}

export interface ResolvedYouTubeChannel {
  youtubeChannelId: string;
  title: string;
  handle: string;
  url: string;
  avatarUrl: string;
  bannerUrl?: string;
  description: string;
  country?: string;
  channelPublishedAt?: string;
  uploadsPlaylistId: string;
  subscriberCount: number;
  hiddenSubscriberCount: boolean;
  viewCount: number;
  totalViews: number;
  videoCount: number;
  keywords?: string;
  autoLinks: AutoChannelLink[];
}

export interface YouTubeVideoStat {
  youtubeVideoId: string;
  title: string;
  description: string;
  tags: string[];
  thumbnailUrl: string;
  publishedAt: string;
  youtubeUrl: string;
  duration?: string;
  views: number;
  likes: number;
  comments: number;
}

export interface YouTubeQuotaStatus {
  apiKeyConfigured: boolean;
  message: string;
}

interface YouTubeErrorDetail {
  reason?: string;
  message?: string;
}

interface YouTubeErrorPayload {
  error?: {
    code?: number;
    message?: string;
    errors?: YouTubeErrorDetail[];
    details?: { reason?: string }[];
  };
}

interface YouTubeThumbnailSet {
  default?: { url?: string };
  medium?: { url?: string };
  high?: { url?: string };
  standard?: { url?: string };
  maxres?: { url?: string };
}

interface YouTubeChannelItem {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    customUrl?: string;
    country?: string;
    publishedAt?: string;
    thumbnails?: YouTubeThumbnailSet;
  };
  contentDetails?: {
    relatedPlaylists?: {
      uploads?: string;
    };
  };
  statistics?: {
    subscriberCount?: string;
    hiddenSubscriberCount?: boolean;
    viewCount?: string;
    videoCount?: string;
  };
  brandingSettings?: {
    channel?: {
      keywords?: string;
    };
    image?: {
      bannerExternalUrl?: string;
    };
  };
}

interface YouTubePlaylistItem {
  contentDetails?: {
    videoId?: string;
  };
}

interface YouTubeVideoItem {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    tags?: string[];
    publishedAt?: string;
    thumbnails?: YouTubeThumbnailSet;
  };
  contentDetails?: {
    duration?: string;
  };
  statistics?: {
    viewCount?: string;
    likeCount?: string;
    commentCount?: string;
  };
}

export function getYouTubeKeyStatus(): YouTubeQuotaStatus {
  const key = import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined;
  if (key && key.trim().length > 0) {
    return {
      apiKeyConfigured: true,
      message: 'API key configured. Live channel lookup and sync use channels.list, playlistItems.list, and videos.list (never search.list).',
    };
  }
  return {
    apiKeyConfigured: false,
    message: 'Not configured — add VITE_YOUTUBE_API_KEY to your environment variables (and restrict it by HTTP referrer) to enable live YouTube lookup and sync.',
  };
}

function getApiKey(): string {
  const raw = import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined;
  const key = raw?.trim() || '';
  if (!key) {
    throw new YouTubeApiError(
      'keyMissing',
      'Missing VITE_YOUTUBE_API_KEY. Add your YouTube Data API v3 key in environment variables (.env or host settings), restrict it by HTTP referrer in Google Cloud Console, and rebuild/restart the app.'
    );
  }
  return key;
}

function getCurrentOriginHint(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/*`;
  }
  return 'your app origin (e.g. https://your-domain.com/*)';
}

function classifyYouTubeError(status: number, payload: YouTubeErrorPayload | null): YouTubeApiError {
  const msg = payload?.error?.message || '';
  const lowerMsg = msg.toLowerCase();
  const reasons = [
    ...(payload?.error?.errors?.map((e) => (e.reason || '').toLowerCase()) || []),
    ...(payload?.error?.details?.map((d) => (d.reason || '').toLowerCase()) || []),
  ];

  const hasReason = (...targets: string[]) =>
    targets.some((t) => reasons.includes(t.toLowerCase()));

  if (
    hasReason('quotaexceeded', 'dailylimitexceeded', 'ratelimitexceeded') ||
    lowerMsg.includes('quota')
  ) {
    return new YouTubeApiError(
      'quotaExceeded',
      'YouTube API quota exceeded (403). Open Google Cloud Console → APIs & Services → YouTube Data API v3 → Quotas to check daily usage (quota resets at midnight Pacific time), then try again later.',
      status
    );
  }

  if (
    hasReason('keyinvalid', 'api_key_invalid') ||
    lowerMsg.includes('api key not valid') ||
    lowerMsg.includes('invalid api key')
  ) {
    return new YouTubeApiError(
      'keyInvalid',
      'YouTube API key is invalid. Check that VITE_YOUTUBE_API_KEY matches an active API key in Google Cloud Console → Credentials, with YouTube Data API v3 enabled, and rebuild/restart the app.',
      status
    );
  }

  if (
    status === 403 &&
    (hasReason('iprefererblocked', 'api_key_http_referrer_blocked', 'forbidden') ||
      lowerMsg.includes('referer') ||
      lowerMsg.includes('referrer') ||
      lowerMsg.includes('blocked'))
  ) {
    return new YouTubeApiError(
      'referrerBlocked',
      `YouTube API request blocked by referrer or key restriction (403). In Google Cloud Console → Credentials → your API key → Application restrictions, add "${getCurrentOriginHint()}" to Allowed HTTP referrers and confirm API restrictions allow YouTube Data API v3.`,
      status
    );
  }

  if (
    hasReason('accessnotconfigured', 'api_key_service_blocked') ||
    lowerMsg.includes('has not been used in project') ||
    lowerMsg.includes('disabled')
  ) {
    return new YouTubeApiError(
      'accessNotConfigured',
      'YouTube Data API v3 is not enabled for this API key. Enable "YouTube Data API v3" in Google Cloud Console → APIs & Services → Library, wait a minute, and retry.',
      status
    );
  }

  if (status === 403) {
    return new YouTubeApiError(
      'referrerBlocked',
      `YouTube API access denied (403)${msg ? `: ${msg}` : ''}. Check your API key's HTTP referrer restrictions (allow "${getCurrentOriginHint()}" ), API restrictions (YouTube Data API v3), and daily quota in Google Cloud Console.`,
      status
    );
  }

  return new YouTubeApiError(
    'requestFailed',
    msg || `YouTube API request failed with HTTP ${status}.`,
    status
  );
}

async function youtubeFetch<T>(
  endpoint: 'channels' | 'playlistItems' | 'videos',
  params: Record<string, string>,
  signal?: AbortSignal
): Promise<T> {
  const key = getApiKey();
  const url = new URL(`${YOUTUBE_API_BASE}/${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  url.searchParams.set('key', key);

  let res: Response;
  try {
    res = await fetch(url.toString(), { signal });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new YouTubeApiError(
      'requestFailed',
      'Could not reach the YouTube Data API. Check your network connection or browser extensions blocking googleapis.com.'
    );
  }

  recordQuotaUsage(endpoint);

  if (!res.ok) {
    let payload: YouTubeErrorPayload | null = null;
    try {
      payload = (await res.json()) as YouTubeErrorPayload;
    } catch {
      payload = null;
    }
    throw classifyYouTubeError(res.status, payload);
  }

  return (await res.json()) as T;
}

type ParsedChannelInput =
  | { type: 'id'; value: string }
  | { type: 'handle'; value: string; allowUsernameFallback?: boolean }
  | { type: 'username'; value: string };

function safeDecodeSegment(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

export function parseYouTubeChannelInput(rawInput: string): ParsedChannelInput {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new YouTubeApiError('notFound', 'Enter a YouTube @handle, channel URL, or UC... channel ID.');
  }

  if (CHANNEL_ID_PATTERN.test(trimmed)) {
    return { type: 'id', value: trimmed };
  }

  if (trimmed.startsWith('@')) {
    const clean = trimmed.replace(/^@+/, '').split(/[/?#\s]/)[0];
    if (!clean) {
      throw new YouTubeApiError('notFound', 'Enter a valid YouTube @handle.');
    }
    return { type: 'handle', value: `@${clean}` };
  }

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    /^(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(trimmed);

  if (looksLikeUrl) {
    const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(normalizedUrl);
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && parts[0] === 'channel' && CHANNEL_ID_PATTERN.test(parts[1])) {
        return { type: 'id', value: parts[1] };
      }
      if (parts.length >= 1 && parts[0].startsWith('@')) {
        return { type: 'handle', value: safeDecodeSegment(parts[0]) };
      }
      if (parts.length >= 2 && parts[0] === 'user') {
        return { type: 'username', value: safeDecodeSegment(parts[1]) };
      }
      if (parts.length >= 2 && parts[0] === 'c') {
        return {
          type: 'handle',
          value: `@${safeDecodeSegment(parts[1])}`,
          allowUsernameFallback: true,
        };
      }
      if (parts.length === 1 && CHANNEL_ID_PATTERN.test(parts[0])) {
        return { type: 'id', value: parts[0] };
      }
      if (parts.length === 1) {
        return {
          type: 'handle',
          value: `@${safeDecodeSegment(parts[0])}`,
          allowUsernameFallback: true,
        };
      }
    } catch {
      // fall through to invalid error
    }
    throw new YouTubeApiError(
      'notFound',
      'Could not parse that YouTube URL. Use a /@handle, /channel/UC..., or /user/... URL.'
    );
  }

  const clean = trimmed.replace(/^@+/, '');
  return { type: 'handle', value: `@${clean}`, allowUsernameFallback: true };
}

function toSafeCount(val?: string): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function pickThumbnail(thumbs?: YouTubeThumbnailSet): string {
  return (
    thumbs?.maxres?.url ||
    thumbs?.standard?.url ||
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    thumbs?.default?.url ||
    ''
  );
}

function mapChannelItem(item: YouTubeChannelItem, fallbackHandle: string): ResolvedYouTubeChannel {
  const id = item.id || '';
  const title = (item.snippet?.title || fallbackHandle || 'YouTube Channel').slice(0, 100);
  const rawCustomUrl = item.snippet?.customUrl?.trim() || '';
  const rawDescription = item.snippet?.description || '';
  const handle = (
    rawCustomUrl
      ? rawCustomUrl.startsWith('@')
        ? rawCustomUrl
        : `@${rawCustomUrl}`
      : fallbackHandle.startsWith('@')
      ? fallbackHandle
      : `@${title.toLowerCase().replace(/[^a-z0-9]/g, '') || id}`
  ).slice(0, 80);

  const hiddenSubscriberCount = item.statistics?.hiddenSubscriberCount === true;
  const viewCount = toSafeCount(item.statistics?.viewCount);

  return {
    youtubeChannelId: id,
    title,
    handle,
    url: rawCustomUrl
      ? `https://www.youtube.com/${handle}`
      : `https://www.youtube.com/channel/${id}`,
    avatarUrl: pickThumbnail(item.snippet?.thumbnails).slice(0, 500),
    bannerUrl: (item.brandingSettings?.image?.bannerExternalUrl || '').slice(0, 1000),
    description: rawDescription.slice(0, 5000),
    country: (item.snippet?.country || '').trim().slice(0, 16),
    channelPublishedAt: (item.snippet?.publishedAt || '').trim().slice(0, 64),
    uploadsPlaylistId: (item.contentDetails?.relatedPlaylists?.uploads || '').trim().slice(0, 128),
    subscriberCount: hiddenSubscriberCount ? 0 : toSafeCount(item.statistics?.subscriberCount),
    hiddenSubscriberCount,
    viewCount,
    totalViews: viewCount,
    videoCount: toSafeCount(item.statistics?.videoCount),
    keywords: (item.brandingSettings?.channel?.keywords || '').trim().slice(0, 1000),
    autoLinks: parseDescriptionLinks(rawDescription),
  };
}

export async function resolveChannelByHandleOrUrl(
  input: string,
  signal?: AbortSignal
): Promise<ResolvedYouTubeChannel> {
  const parsed = parseYouTubeChannelInput(input);
  const part = 'snippet,contentDetails,statistics,brandingSettings';

  const params: Record<string, string> = { part };
  if (parsed.type === 'id') params.id = parsed.value;
  else if (parsed.type === 'handle') params.forHandle = parsed.value;
  else params.forUsername = parsed.value;

  const data = await youtubeFetch<{ items?: YouTubeChannelItem[] }>('channels', params, signal);
  let item = data.items?.[0];

  if (!item && parsed.type === 'handle' && parsed.allowUsernameFallback) {
    const bareName = parsed.value.replace(/^@/, '');
    const fallback = await youtubeFetch<{ items?: YouTubeChannelItem[] }>(
      'channels',
      { part, forUsername: bareName },
      signal
    );
    item = fallback.items?.[0];
  }

  if (!item || !item.id) {
    throw new YouTubeApiError(
      'notFound',
      `No YouTube channel found for "${input.trim()}". Check the @handle, channel URL, or UC... channel ID.`
    );
  }

  return mapChannelItem(item, parsed.type === 'handle' ? parsed.value : '');
}

export async function fetchVideoStatsBatch(
  videoIds: string[],
  signal?: AbortSignal
): Promise<YouTubeVideoStat[]> {
  const uniqueIds = Array.from(new Set(videoIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const results: YouTubeVideoStat[] = [];

  for (let i = 0; i < uniqueIds.length; i += 50) {
    const chunk = uniqueIds.slice(i, i + 50);
    const data = await youtubeFetch<{ items?: YouTubeVideoItem[] }>(
      'videos',
      {
        part: 'snippet,statistics,contentDetails',
        id: chunk.join(','),
        maxResults: '50',
      },
      signal
    );

    for (const item of data.items || []) {
      const id = item.id?.trim();
      if (!id) continue;
      results.push({
        youtubeVideoId: id.slice(0, 64),
        title: (item.snippet?.title || 'Untitled Video').slice(0, 200),
        description: (item.snippet?.description || '').slice(0, 8000),
        tags: (item.snippet?.tags || [])
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 100))
          .slice(0, 50),
        thumbnailUrl: pickThumbnail(item.snippet?.thumbnails).slice(0, 1000),
        publishedAt: (item.snippet?.publishedAt || '').slice(0, 64),
        youtubeUrl: `https://www.youtube.com/watch?v=${id}`,
        duration: (item.contentDetails?.duration || '').trim().slice(0, 32),
        views: toSafeCount(item.statistics?.viewCount),
        likes: toSafeCount(item.statistics?.likeCount),
        comments: toSafeCount(item.statistics?.commentCount),
      });
    }
  }

  return results;
}

export interface UploadsPageResult {
  videos: YouTubeVideoStat[];
  nextPageToken?: string;
}

export async function fetchUploadsPage(
  uploadsPlaylistId: string,
  options?: {
    pageToken?: string;
    maxResults?: number;
    signal?: AbortSignal;
  }
): Promise<UploadsPageResult> {
  const playlistId = uploadsPlaylistId.trim();
  if (!playlistId) return { videos: [] };

  const pageLimit = Math.max(1, Math.min(50, Math.floor(options?.maxResults ?? 50)));
  const params: Record<string, string> = {
    part: 'contentDetails',
    playlistId,
    maxResults: String(pageLimit),
  };
  if (options?.pageToken?.trim()) {
    params.pageToken = options.pageToken.trim();
  }

  const data = await youtubeFetch<{
    items?: YouTubePlaylistItem[];
    nextPageToken?: string;
  }>('playlistItems', params, options?.signal);

  const videoIds: string[] = [];
  for (const item of data.items || []) {
    const vid = item.contentDetails?.videoId?.trim();
    if (vid && !videoIds.includes(vid)) {
      videoIds.push(vid);
    }
  }

  const videos = videoIds.length > 0 ? await fetchVideoStatsBatch(videoIds, options?.signal) : [];
  return {
    videos,
    nextPageToken: data.nextPageToken || undefined,
  };
}

export async function fetchRecentUploads(
  uploadsPlaylistId: string,
  maxResults = 50,
  signal?: AbortSignal
): Promise<YouTubeVideoStat[]> {
  const playlistId = uploadsPlaylistId.trim();
  if (!playlistId) return [];

  const targetCount = Math.max(1, Math.min(200, Math.floor(maxResults)));
  const videoIds: string[] = [];
  let pageToken = '';

  while (videoIds.length < targetCount) {
    const pageLimit = Math.min(50, targetCount - videoIds.length);
    const params: Record<string, string> = {
      part: 'contentDetails',
      playlistId,
      maxResults: String(pageLimit),
    };
    if (pageToken) params.pageToken = pageToken;

    const data = await youtubeFetch<{
      items?: YouTubePlaylistItem[];
      nextPageToken?: string;
    }>('playlistItems', params, signal);

    for (const item of data.items || []) {
      const vid = item.contentDetails?.videoId?.trim();
      if (vid && !videoIds.includes(vid)) {
        videoIds.push(vid);
        if (videoIds.length >= targetCount) break;
      }
    }

    if (!data.nextPageToken || !data.items?.length) break;
    pageToken = data.nextPageToken;
  }

  return fetchVideoStatsBatch(videoIds, signal);
}

export async function connectPrivateAnalytics(_channelId: string): Promise<{ accessToken: string; expiresAt: number }> {
  // TODO(Phase 3): Use Google Identity Services token flow with scopes:
  // youtube.readonly and yt-analytics.readonly. Never persist refresh tokens in the browser.
  throw new Error('Private YouTube Analytics OAuth is planned for Phase 3.');
}

export async function testYouTubeConnection(
  youtubeChannelId: string,
  signal?: AbortSignal
): Promise<{ channelId: string; title: string; handle: string }> {
  const id = youtubeChannelId.trim();
  if (!CHANNEL_ID_PATTERN.test(id)) {
    throw new YouTubeApiError(
      'notFound',
      'No valid YouTube channel ID (UC...) found in your channels to run the 1-unit test.'
    );
  }

  const data = await youtubeFetch<{ items?: YouTubeChannelItem[] }>(
    'channels',
    { part: 'snippet', id },
    signal
  );
  const item = data.items?.[0];
  if (!item || !item.id) {
    throw new YouTubeApiError(
      'notFound',
      `YouTube API responded, but channel ID "${id}" was not found.`
    );
  }

  const customUrl = item.snippet?.customUrl?.trim() || '';
  const handle = customUrl
    ? customUrl.startsWith('@')
      ? customUrl
      : `@${customUrl}`
    : '';

  return {
    channelId: item.id,
    title: item.snippet?.title || item.id,
    handle,
  };
}

export const youtubeService = {
  getYouTubeKeyStatus,
  getDailyQuotaUsage,
  resetDailyQuotaEstimate,
  testYouTubeConnection,
  parseYouTubeChannelInput,
  resolveChannelByHandleOrUrl,
  fetchUploadsPage,
  fetchRecentUploads,
  fetchVideoStatsBatch,
  connectPrivateAnalytics,
};
