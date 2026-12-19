import { competitorRepo, competitorVideoRepo } from '@/src/data/repositories';
import { youtubeService, type YouTubeVideoStat } from '@/src/services/youtubeService';
import type { Competitor } from '@/src/types/models';

export const COMPETITOR_REFRESH_QUOTA_UNITS = 3;
export const COMPETITOR_REFRESH_MAX_ESTIMATED_UNITS = 500;
export const COMPETITOR_TOP_VIDEO_COUNT = 8;

const THIRTY_DAYS_MS = 30 * 86_400_000;
const DAY_MS = 86_400_000;

export interface ScoredCompetitorVideo extends YouTubeVideoStat {
  medianViews: number;
  outlierScore: number;
  engagementRate: number;
  viewsPerDay: number;
  isOutlier: boolean;
  isTrending: boolean;
}

export interface CompetitorRefreshSummary {
  competitorId: string;
  medianViews: number;
  topCount: number;
  totalFetched: number;
  quotaUnitsEstimate: number;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return Math.round(sorted[mid]);
  }
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function makeCompetitorVideoDocId(competitorId: string, youtubeVideoId: string): string {
  return `cv_${competitorId}_${youtubeVideoId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function computeCompetitorVideoMetrics(
  uploads: YouTubeVideoStat[],
  nowMs = Date.now()
): { medianViews: number; topVideos: ScoredCompetitorVideo[]; totalFetched: number } {
  const sortedByDate = [...uploads].sort((a, b) => {
    const tA = Date.parse(a.publishedAt) || 0;
    const tB = Date.parse(b.publishedAt) || 0;
    return tB - tA;
  });

  // Median views of the last 20 videos excluding the newest 3
  const medianSample = sortedByDate.slice(3, 23);
  const baselineSample = medianSample.length > 0 ? medianSample : sortedByDate;
  const medianViews = computeMedian(
    baselineSample.map((v) => Math.max(0, Number.isFinite(v.views) ? v.views : 0))
  );

  const scored: ScoredCompetitorVideo[] = sortedByDate.map((v) => {
    const views = Math.max(0, Number.isFinite(v.views) ? v.views : 0);
    const likes = Math.max(0, Number.isFinite(v.likes) ? v.likes : 0);
    const comments = Math.max(0, Number.isFinite(v.comments) ? v.comments : 0);
    const parsedTime = Date.parse(v.publishedAt);
    const ageDays = Number.isFinite(parsedTime) ? Math.max((nowMs - parsedTime) / DAY_MS, 1) : 1;
    const viewsPerDay = Number((views / ageDays).toFixed(2));
    const engagementRate = views > 0 ? Number(((likes + comments) / views).toFixed(6)) : 0;
    const outlierScore = medianViews > 0 ? Number((views / medianViews).toFixed(2)) : 0;

    return {
      ...v,
      views,
      likes,
      comments,
      medianViews,
      outlierScore,
      engagementRate,
      viewsPerDay,
      isOutlier: outlierScore >= 3,
      isTrending: false,
    };
  });

  // Trending = published in last 30 days AND viewsPerDay in top 20% of that channel's recent videos
  if (scored.length > 0) {
    const velocitiesDesc = scored.map((v) => v.viewsPerDay).sort((a, b) => b - a);
    const cutoffIdx = Math.max(0, Math.ceil(velocitiesDesc.length * 0.2) - 1);
    const top20Threshold = velocitiesDesc[cutoffIdx];

    for (const v of scored) {
      const parsedTime = Date.parse(v.publishedAt);
      const isRecent30d =
        Number.isFinite(parsedTime) &&
        nowMs - parsedTime <= THIRTY_DAYS_MS &&
        parsedTime <= nowMs + DAY_MS;
      v.isTrending = isRecent30d && v.viewsPerDay > 0 && v.viewsPerDay >= top20Threshold;
    }
  }

  const ranked = [...scored].sort((a, b) => {
    if (b.outlierScore !== a.outlierScore) return b.outlierScore - a.outlierScore;
    if (b.viewsPerDay !== a.viewsPerDay) return b.viewsPerDay - a.viewsPerDay;
    return (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0);
  });

  return {
    medianViews,
    topVideos: ranked.slice(0, COMPETITOR_TOP_VIDEO_COUNT),
    totalFetched: sortedByDate.length,
  };
}

export async function addCompetitorFromYouTube(
  channelId: string,
  rawInput: string,
  existingCompetitors: Competitor[]
): Promise<Competitor> {
  const resolved = await youtubeService.resolveChannelByHandleOrUrl(rawInput);

  const duplicate = existingCompetitors.find(
    (c) =>
      c.channelId === channelId &&
      ((c.youtubeChannelId && c.youtubeChannelId === resolved.youtubeChannelId) ||
        c.url.toLowerCase() === resolved.url.toLowerCase())
  );
  if (duplicate) {
    throw new Error(`"${duplicate.name}" is already tracked as a competitor for this channel.`);
  }

  return competitorRepo.create({
    channelId,
    youtubeChannelId: resolved.youtubeChannelId.slice(0, 80),
    handle: resolved.handle.slice(0, 80),
    name: resolved.title.slice(0, 140),
    url: resolved.url.slice(0, 500),
    avatarUrl: resolved.avatarUrl.slice(0, 500),
    uploadsPlaylistId: resolved.uploadsPlaylistId.slice(0, 128),
    subscriberCount: Math.max(0, resolved.subscriberCount),
    hiddenSubscriberCount: resolved.hiddenSubscriberCount,
    totalViews: Math.max(0, resolved.totalViews),
    medianViews: 0,
  });
}

export async function refreshCompetitorFromYouTube(
  competitor: Competitor
): Promise<CompetitorRefreshSummary> {
  const lookup = competitor.youtubeChannelId || competitor.handle || competitor.url;
  const resolved = await youtubeService.resolveChannelByHandleOrUrl(lookup);
  const uploadsPlaylistId = resolved.uploadsPlaylistId || competitor.uploadsPlaylistId || '';

  const page = uploadsPlaylistId
    ? await youtubeService.fetchUploadsPage(uploadsPlaylistId, { maxResults: 50 })
    : { videos: [] };

  const nowIso = new Date().toISOString();
  const { medianViews, topVideos, totalFetched } = computeCompetitorVideoMetrics(page.videos);

  const existingDocs = await competitorVideoRepo.listByCompetitor(competitor.id);
  const existingByYtId = new Map<string, (typeof existingDocs)[number]>();
  for (const doc of existingDocs) {
    if (doc.youtubeVideoId) {
      existingByYtId.set(doc.youtubeVideoId, doc);
    }
  }

  const keptIds = new Set<string>();

  for (const v of topVideos) {
    const existing = existingByYtId.get(v.youtubeVideoId);
    const payload = {
      title: v.title.slice(0, 240),
      thumbnailUrl: v.thumbnailUrl.slice(0, 1000),
      views: Math.max(0, v.views),
      likes: Math.max(0, v.likes),
      comments: Math.max(0, v.comments),
      engagementRate: Math.max(0, v.engagementRate),
      viewsPerDay: Math.max(0, v.viewsPerDay),
      medianViews: Math.max(0, v.medianViews),
      publishedAt: (v.publishedAt || nowIso).slice(0, 64),
      outlierScore: Math.max(0, v.outlierScore),
      isOutlier: v.isOutlier,
      isTrending: v.isTrending,
    };

    if (existing) {
      keptIds.add(existing.id);
      await competitorVideoRepo.update(existing.id, payload);
    } else {
      const docId = makeCompetitorVideoDocId(competitor.id, v.youtubeVideoId);
      keptIds.add(docId);
      await competitorVideoRepo.create(
        {
          competitorId: competitor.id,
          youtubeVideoId: v.youtubeVideoId.slice(0, 64),
          ...payload,
          saved: false,
        },
        docId
      );
    }
  }

  // Prune stale videos that are no longer in the top 8 unless saved or AI-explained
  for (const doc of existingDocs) {
    if (!keptIds.has(doc.id) && !doc.saved && !doc.aiExplanation?.trim()) {
      await competitorVideoRepo.remove(doc.id);
    }
  }

  await competitorRepo.update(competitor.id, {
    youtubeChannelId: resolved.youtubeChannelId.slice(0, 80),
    handle: resolved.handle.slice(0, 80),
    name: resolved.title.slice(0, 140),
    url: resolved.url.slice(0, 500),
    avatarUrl: resolved.avatarUrl.slice(0, 500),
    uploadsPlaylistId: uploadsPlaylistId.slice(0, 128),
    subscriberCount: Math.max(0, resolved.subscriberCount),
    hiddenSubscriberCount: resolved.hiddenSubscriberCount,
    totalViews: Math.max(0, resolved.totalViews),
    medianViews: Math.max(0, medianViews),
    lastCheckedAt: nowIso,
  });

  return {
    competitorId: competitor.id,
    medianViews,
    topCount: topVideos.length,
    totalFetched,
    quotaUnitsEstimate: COMPETITOR_REFRESH_QUOTA_UNITS,
  };
}

export async function removeCompetitorWithVideos(competitorId: string): Promise<void> {
  const existingDocs = await competitorVideoRepo.listByCompetitor(competitorId);
  await Promise.allSettled(existingDocs.map((doc) => competitorVideoRepo.remove(doc.id)));
  await competitorRepo.remove(competitorId);
}
