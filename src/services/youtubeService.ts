/**
 * YouTube Data API v3 service boundary.
 *
 * Phase 1 ships typed interfaces and clear TODO markers without hitting
 * YouTube quotas. Phase 2 should implement these using:
 * - channels.list (forHandle / id) to resolve channels and get uploads playlist ID
 * - playlistItems.list (uploads playlist) to list recent videos
 * - videos.list (batch up to 50 IDs per call) for statistics
 * NEVER use search.list (100 quota units per call).
 */

export interface ResolvedYouTubeChannel {
  youtubeChannelId: string;
  title: string;
  handle: string;
  url: string;
  avatarUrl: string;
  bannerUrl?: string;
  description: string;
  uploadsPlaylistId: string;
  subscriberCount: number;
  totalViews: number;
  videoCount: number;
}

export interface YouTubeVideoStat {
  youtubeVideoId: string;
  title: string;
  thumbnailUrl: string;
  publishedAt: string;
  views: number;
  likes: number;
  comments: number;
}

export interface YouTubeQuotaStatus {
  apiKeyConfigured: boolean;
  message: string;
}

export function getYouTubeKeyStatus(): YouTubeQuotaStatus {
  const key = import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined;
  if (key && key.trim().length > 0) {
    return {
      apiKeyConfigured: true,
      message: 'API key detected (Phase 2 live sync endpoints ready to wire).',
    };
  }
  return {
    apiKeyConfigured: false,
    message: 'Not configured — add VITE_YOUTUBE_API_KEY to enable live channel & competitor sync in Phase 2.',
  };
}

export async function resolveChannelByHandleOrUrl(_input: string): Promise<ResolvedYouTubeChannel> {
  // TODO(Phase 2): Call YouTube Data API v3 channels.list?part=snippet,contentDetails,statistics&forHandle=...
  // Cache result in Firestore and never call search.list.
  throw new Error('Live YouTube channel lookup is stubbed for Phase 2. Add competitor/channel details manually for now.');
}

export async function fetchRecentUploads(_uploadsPlaylistId: string, _maxResults = 20): Promise<YouTubeVideoStat[]> {
  // TODO(Phase 2): Call playlistItems.list on uploadsPlaylistId, then batch videos.list (max 50 IDs).
  // Compute median views of the last 20 videos and outlierScore = views / medianViews.
  throw new Error('Live YouTube upload fetching is stubbed for Phase 2.');
}

export async function fetchVideoStatsBatch(_videoIds: string[]): Promise<YouTubeVideoStat[]> {
  // TODO(Phase 2): Call videos.list?part=snippet,statistics&id=... in batches of 50.
  throw new Error('Batch video statistics sync is stubbed for Phase 2.');
}

export async function connectPrivateAnalytics(_channelId: string): Promise<{ accessToken: string; expiresAt: number }> {
  // TODO(Phase 3): Use Google Identity Services token flow with scopes:
  // youtube.readonly and yt-analytics.readonly. Never persist refresh tokens in the browser.
  throw new Error('Private YouTube Analytics OAuth is planned for Phase 3.');
}

export const youtubeService = {
  getYouTubeKeyStatus,
  resolveChannelByHandleOrUrl,
  fetchRecentUploads,
  fetchVideoStatsBatch,
  connectPrivateAnalytics,
};
