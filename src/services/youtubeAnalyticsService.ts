import type { Video, VideoReviewWindow } from '@/src/types/models';

export const YOUTUBE_ANALYTICS_SCOPES = [
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/youtube.readonly',
] as const;

export class YouTubeAnalyticsAuthError extends Error {
  constructor(message = 'Your YouTube Analytics session expired. Please reconnect.') {
    super(message);
    this.name = 'YouTubeAnalyticsAuthError';
  }
}

export interface VideoWindowAnalyticsResult {
  youtubeVideoId: string;
  window: VideoReviewWindow;
  startDate: string;
  endDate: string;
  hasData: boolean;
  views?: number;
  watchTimeHours?: number;
  avgViewDurationSec?: number;
  avgPercentageViewed?: number;
  subscribersGained?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  trafficSourceMix?: string;
  retentionObservations?: string;
}

const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

export function extractYouTubeVideoId(
  video?: Pick<Video, 'youtubeVideoId' | 'youtubeUrl'> | null
): string | null {
  if (!video) return null;
  const direct = (video.youtubeVideoId || '').trim();
  if (YT_ID_REGEX.test(direct)) return direct;

  const rawUrl = (video.youtubeUrl || '').trim();
  if (!rawUrl) return null;

  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return YT_ID_REGEX.test(seg) ? seg : null;
    }

    if (host.endsWith('youtube.com')) {
      const v = parsed.searchParams.get('v') || '';
      if (YT_ID_REGEX.test(v)) return v;

      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) =>
        ['shorts', 'embed', 'live', 'v'].includes(p.toLowerCase())
      );
      if (markerIdx !== -1 && parts[markerIdx + 1] && YT_ID_REGEX.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function toYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computeWindowDates(
  windowKey: VideoReviewWindow,
  publishedIso?: string
): { startDate: string; endDate: string } {
  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const days = windowKey === '48h' ? 2 : windowKey === '7d' ? 7 : 28;

  if (publishedIso) {
    const pub = new Date(publishedIso);
    if (!Number.isNaN(pub.getTime())) {
      const startUtc = new Date(Date.UTC(pub.getUTCFullYear(), pub.getUTCMonth(), pub.getUTCDate()));
      if (startUtc <= todayUtc) {
        const endUtc = new Date(startUtc.getTime() + days * 86_400_000);
        const clampedEnd = endUtc > todayUtc ? todayUtc : endUtc;
        return { startDate: toYmd(startUtc), endDate: toYmd(clampedEnd) };
      }
    }
  }

  const fallbackStart = new Date(todayUtc.getTime() - days * 86_400_000);
  return { startDate: toYmd(fallbackStart), endDate: toYmd(todayUtc) };
}

interface AnalyticsReportResponse {
  columnHeaders?: { name?: string; dataType?: string }[];
  rows?: (string | number)[][];
  error?: { code?: number; message?: string };
}

async function queryAnalyticsReport(
  accessToken: string,
  params: Record<string, string>
): Promise<AnalyticsReportResponse> {
  const url = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 401) {
    throw new YouTubeAnalyticsAuthError();
  }

  const payload = (await res.json().catch(() => ({}))) as AnalyticsReportResponse;

  if (!res.ok) {
    const msg = payload?.error?.message || `YouTube Analytics request failed (HTTP ${res.status}).`;
    throw new Error(msg);
  }

  return payload;
}

const TRAFFIC_SOURCE_LABELS: Record<string, string> = {
  ADVERTISING: 'Ads',
  ANNOTATION: 'Annotations',
  CAMPAIGN_CARD: 'Campaign cards',
  END_SCREEN: 'End screens',
  EXT_URL: 'External',
  HASHTAGS: 'Hashtags',
  LIVE_REDIRECT: 'Live redirect',
  NOTIFICATION: 'Notifications',
  NO_LINK_EMBEDDED: 'Embedded',
  NO_LINK_OTHER: 'Direct / other',
  PLAYLIST: 'Playlists',
  PROMOTED: 'Promoted',
  RELATED_VIDEO: 'Suggested',
  SHORTS: 'Shorts feed',
  SHORTS_CONTENT_LINKS: 'Shorts links',
  SOUND_PAGE: 'Sound page',
  SUBSCRIBER: 'Browse / Home',
  YT_CHANNEL: 'Channel page',
  YT_OTHER_PAGE: 'YouTube other',
  YT_PLAYLIST_PAGE: 'Playlist page',
  YT_SEARCH: 'YouTube Search',
};

function formatTrafficSourceSummary(report: AnalyticsReportResponse): string | undefined {
  const rows = report.rows;
  if (!rows || rows.length === 0) return undefined;

  const entries = rows
    .map((row) => ({
      source: String(row[0] || ''),
      views: Number(row[1] || 0),
    }))
    .filter((e) => e.source && Number.isFinite(e.views) && e.views > 0);

  if (entries.length === 0) return undefined;
  const totalViews = entries.reduce((sum, e) => sum + e.views, 0);
  if (totalViews <= 0) return undefined;

  return entries
    .slice(0, 5)
    .map((e) => {
      const label = TRAFFIC_SOURCE_LABELS[e.source] || e.source.replace(/_/g, ' ').toLowerCase();
      const pct = Math.round((e.views / totalViews) * 100);
      return `${label} ${pct}%`;
    })
    .join(', ');
}

function formatRetentionSummary(report: AnalyticsReportResponse): string | undefined {
  const rows = report.rows;
  if (!rows || rows.length === 0) return undefined;

  const points = rows
    .map((row) => ({
      ratio: Number(row[0]),
      watchRatio: Number(row[1]),
    }))
    .filter((p) => Number.isFinite(p.ratio) && Number.isFinite(p.watchRatio))
    .sort((a, b) => a.ratio - b.ratio);

  if (points.length === 0) return undefined;

  const findNearest = (target: number) => {
    let best = points[0];
    let bestDiff = Math.abs(points[0].ratio - target);
    for (const p of points) {
      const diff = Math.abs(p.ratio - target);
      if (diff < bestDiff) {
        best = p;
        bestDiff = diff;
      }
    }
    return best;
  };

  const p10 = findNearest(0.1);
  const p50 = findNearest(0.5);
  const p90 = findNearest(0.9);
  const pct = (val: number) => `${Math.round(val * 100)}%`;

  const parts = [
    `10% mark: ${pct(p10.watchRatio)}`,
    `50% mark: ${pct(p50.watchRatio)}`,
    `90% mark: ${pct(p90.watchRatio)}`,
  ];

  let biggestDrop = 0;
  let dropAtRatio = 0;
  for (let i = 1; i < points.length; i++) {
    const drop = points[i - 1].watchRatio - points[i].watchRatio;
    if (drop > biggestDrop) {
      biggestDrop = drop;
      dropAtRatio = points[i].ratio;
    }
  }
  if (biggestDrop >= 0.08) {
    parts.push(`sharpest drop around ${pct(dropAtRatio)} (-${pct(biggestDrop)})`);
  }

  return parts.join(' · ');
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export async function fetchVideoWindowAnalytics({
  accessToken,
  videoId,
  windowKey,
  publishedIso,
}: {
  accessToken: string;
  videoId: string;
  windowKey: VideoReviewWindow;
  publishedIso?: string;
}): Promise<VideoWindowAnalyticsResult> {
  const { startDate, endDate } = computeWindowDates(windowKey, publishedIso);

  const coreReport = await queryAnalyticsReport(accessToken, {
    ids: 'channel==MINE',
    startDate,
    endDate,
    filters: `video==${videoId}`,
    metrics:
      'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,likes,comments,shares',
  });

  const row = coreReport.rows?.[0];
  if (!row || !coreReport.columnHeaders) {
    return {
      youtubeVideoId: videoId,
      window: windowKey,
      startDate,
      endDate,
      hasData: false,
    };
  }

  const byMetric = new Map<string, number>();
  coreReport.columnHeaders.forEach((header, idx) => {
    const name = header.name || '';
    const num = Number(row[idx]);
    if (name && Number.isFinite(num)) {
      byMetric.set(name, num);
    }
  });

  const [trafficReport, retentionReport] = await Promise.all([
    queryAnalyticsReport(accessToken, {
      ids: 'channel==MINE',
      startDate,
      endDate,
      filters: `video==${videoId}`,
      dimensions: 'insightTrafficSourceType',
      metrics: 'views',
      sort: '-views',
      maxResults: '10',
    }).catch((err: unknown) => {
      if (err instanceof YouTubeAnalyticsAuthError) throw err;
      return null;
    }),
    queryAnalyticsReport(accessToken, {
      ids: 'channel==MINE',
      startDate,
      endDate,
      filters: `video==${videoId}`,
      dimensions: 'elapsedVideoTimeRatio',
      metrics: 'audienceWatchRatio',
    }).catch((err: unknown) => {
      if (err instanceof YouTubeAnalyticsAuthError) throw err;
      return null;
    }),
  ]);

  const estMinutes = byMetric.get('estimatedMinutesWatched');
  const avgDuration = byMetric.get('averageViewDuration');
  const avgPct = byMetric.get('averageViewPercentage');

  return {
    youtubeVideoId: videoId,
    window: windowKey,
    startDate,
    endDate,
    hasData: true,
    views: byMetric.has('views') ? Math.round(byMetric.get('views')!) : undefined,
    watchTimeHours: typeof estMinutes === 'number' ? round1(estMinutes / 60) : undefined,
    avgViewDurationSec: typeof avgDuration === 'number' ? Math.round(avgDuration) : undefined,
    avgPercentageViewed: typeof avgPct === 'number' ? round1(avgPct) : undefined,
    subscribersGained: byMetric.has('subscribersGained')
      ? Math.round(byMetric.get('subscribersGained')!)
      : undefined,
    likes: byMetric.has('likes') ? Math.round(byMetric.get('likes')!) : undefined,
    comments: byMetric.has('comments') ? Math.round(byMetric.get('comments')!) : undefined,
    shares: byMetric.has('shares') ? Math.round(byMetric.get('shares')!) : undefined,
    trafficSourceMix: trafficReport ? formatTrafficSourceSummary(trafficReport) : undefined,
    retentionObservations: retentionReport ? formatRetentionSummary(retentionReport) : undefined,
  };
}
