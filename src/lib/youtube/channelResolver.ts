import type { SupabaseClient } from '@supabase/supabase-js';
import { parseDescriptionLinks, type AutoChannelLink } from './channelLinks';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const CHANNEL_ID_PATTERN = /^UC[\w-]{22}$/;

export interface ParsedChannelInput {
  type: 'id' | 'handle' | 'username';
  value: string;
  allowUsernameFallback?: boolean;
}

export interface ResolvedYouTubeChannel {
  youtubeChannelId: string;
  title: string;
  handle: string;
  url: string;
  avatarUrl: string;
  bannerUrl: string;
  description: string;
  country: string;
  channelPublishedAt: string;
  uploadsPlaylistId: string;
  subscriberCount: number;
  hiddenSubscriberCount: boolean;
  viewCount: number;
  videoCount: number;
  keywords: string;
  autoLinks: AutoChannelLink[];
}

export class YouTubeResolverError extends Error {
  status: number;
  code: 'invalid_input' | 'not_found' | 'not_configured' | 'quota' | 'upstream';

  constructor(
    code: YouTubeResolverError['code'],
    message: string,
    status = 400
  ) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseYouTubeChannelInput(rawInput: string): ParsedChannelInput {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new YouTubeResolverError(
      'invalid_input',
      'Enter a YouTube @handle, channel URL, or UC... channel ID.',
      400
    );
  }

  if (CHANNEL_ID_PATTERN.test(trimmed)) {
    return { type: 'id', value: trimmed };
  }

  if (trimmed.startsWith('@')) {
    const clean = trimmed.replace(/^@+/, '').split(/[/?#\s]/)[0];
    if (!clean) {
      throw new YouTubeResolverError('invalid_input', 'Enter a valid YouTube @handle.', 400);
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
      // fall through
    }
    throw new YouTubeResolverError(
      'invalid_input',
      'Could not parse that YouTube URL. Use a /@handle, /channel/UC..., or /user/... URL.',
      400
    );
  }

  const clean = trimmed.replace(/^@+/, '');
  return { type: 'handle', value: `@${clean}`, allowUsernameFallback: true };
}

function toSafeCount(val?: string): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

interface YouTubeApiChannelItem {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    customUrl?: string;
    publishedAt?: string;
    country?: string;
    thumbnails?: Record<string, { url?: string } | undefined>;
  };
  contentDetails?: {
    relatedPlaylists?: { uploads?: string };
  };
  statistics?: {
    subscriberCount?: string;
    hiddenSubscriberCount?: boolean;
    viewCount?: string;
    videoCount?: string;
  };
  brandingSettings?: {
    channel?: { keywords?: string };
    image?: { bannerExternalUrl?: string };
  };
}

function pickThumbnail(thumbs?: Record<string, { url?: string } | undefined>): string {
  return (
    thumbs?.maxres?.url ||
    thumbs?.standard?.url ||
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    thumbs?.default?.url ||
    ''
  );
}

function mapChannelItem(
  item: YouTubeApiChannelItem,
  fallbackHandle: string
): ResolvedYouTubeChannel {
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
    videoCount: toSafeCount(item.statistics?.videoCount),
    keywords: (item.brandingSettings?.channel?.keywords || '').trim().slice(0, 1000),
    autoLinks: parseDescriptionLinks(rawDescription),
  };
}

async function fetchYouTubeChannelsEndpoint(
  apiKey: string,
  params: Record<string, string>
): Promise<{ items?: YouTubeApiChannelItem[] }> {
  const url = new URL(`${YOUTUBE_API_BASE}/channels`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  url.searchParams.set('key', apiKey);

  const res = await fetch(url.toString(), { cache: 'no-store' });
  const data = (await res.json().catch(() => ({}))) as {
    items?: YouTubeApiChannelItem[];
    error?: { message?: string; errors?: Array<{ reason?: string }> };
  };

  if (!res.ok) {
    const reason = data.error?.errors?.[0]?.reason ?? '';
    if (res.status === 403 && reason.toLowerCase().includes('quota')) {
      throw new YouTubeResolverError(
        'quota',
        'YouTube Data API daily quota exceeded. Try again later.',
        429
      );
    }
    throw new YouTubeResolverError(
      'upstream',
      data.error?.message || `YouTube Data API failed (${res.status}).`,
      res.status >= 400 && res.status < 600 ? res.status : 502
    );
  }

  return data;
}

/**
 * Shared server-side YouTube channel resolver (1-2 quota units, never fetches video catalogues).
 */
export async function resolveYouTubeChannelServer(
  input: string
): Promise<ResolvedYouTubeChannel> {
  const apiKey = (process.env.YOUTUBE_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new YouTubeResolverError(
      'not_configured',
      'YOUTUBE_API_KEY is not configured on the server.',
      503
    );
  }

  const parsed = parseYouTubeChannelInput(input);
  const part = 'snippet,contentDetails,statistics,brandingSettings';

  const params: Record<string, string> = { part };
  if (parsed.type === 'id') params.id = parsed.value;
  else if (parsed.type === 'handle') params.forHandle = parsed.value;
  else params.forUsername = parsed.value;

  const data = await fetchYouTubeChannelsEndpoint(apiKey, params);
  let item = data.items?.[0];

  if (!item && parsed.type === 'handle' && parsed.allowUsernameFallback) {
    const bareName = parsed.value.replace(/^@/, '');
    const fallback = await fetchYouTubeChannelsEndpoint(apiKey, {
      part,
      forUsername: bareName,
    });
    item = fallback.items?.[0];
  }

  if (!item || !item.id) {
    throw new YouTubeResolverError(
      'not_found',
      `No YouTube channel found for "${input.trim()}". Check the @handle, URL, or UC... ID.`,
      404
    );
  }

  return mapChannelItem(item, parsed.type === 'handle' ? parsed.value : '');
}

/**
 * Upserts a canonical YouTube channel profile for the user so multiple owned channels
 * tracking the same competitor share one canonical profile row.
 */
export async function upsertCanonicalYouTubeChannel(
  supabase: SupabaseClient,
  userId: string,
  resolved: ResolvedYouTubeChannel
): Promise<string> {
  const nowIso = new Date().toISOString();
  const canonicalId = `yt_${userId.slice(0, 8)}_${resolved.youtubeChannelId}`;

  const { data, error } = await supabase
    .from('youtube_channels')
    .upsert(
      {
        id: canonicalId,
        user_id: userId,
        youtube_channel_id: resolved.youtubeChannelId,
        name: resolved.title,
        handle: resolved.handle,
        url: resolved.url,
        avatar_url: resolved.avatarUrl || null,
        banner_url: resolved.bannerUrl || null,
        description: resolved.description || null,
        country: resolved.country || null,
        channel_published_at: resolved.channelPublishedAt || null,
        subscriber_count: resolved.subscriberCount,
        hidden_subscriber_count: resolved.hiddenSubscriberCount,
        view_count: resolved.viewCount,
        video_count: resolved.videoCount,
        keywords: resolved.keywords || null,
        uploads_playlist_id: resolved.uploadsPlaylistId || null,
        auto_links: resolved.autoLinks,
        last_synced_at: nowIso,
      },
      { onConflict: 'user_id,youtube_channel_id' }
    )
    .select('id')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to save canonical YouTube profile.');
  }

  return String(data.id);
}
