export interface CompetitorRecord {
  id: string;
  channelId: string;
  name: string;
  handle: string;
  url: string;
  color: string;
  avatarInitials: string;
  subscriberCount: number;
  medianViews: number;
  trackedVideoCount: number;
  lastCheckedAt: string;
}

export interface CompetitorVideoRecord {
  id: string;
  competitorId: string;
  youtubeVideoId: string;
  youtubeUrl: string;
  title: string;
  views: number;
  viewsPerDay: number;
  medianViews: number;
  outlierScore: number;
  isOutlier: boolean;
  isTrending: boolean;
  publishedAt: string;
}

export interface CompetitorDetailData {
  competitor: CompetitorRecord;
  videos: CompetitorVideoRecord[];
}

export interface CompetitorProvider {
  listByChannel(channelId: string): Promise<CompetitorRecord[]>;
  getCompetitorDetail(
    channelId: string,
    competitorId: string
  ): Promise<CompetitorDetailData | null>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Preserves the existing Creator Studio outlier & trending rules:
 * - outlierScore = views / medianViews
 * - isOutlier = outlierScore >= 3
 * - isTrending = published within 30 days AND viewsPerDay in top 20%
 */
export function scoreCompetitorVideos(
  competitorId: string,
  medianViews: number,
  rawVideos: Array<{
    id: string;
    youtubeVideoId: string;
    title: string;
    views: number;
    publishedAt: string;
  }>,
  nowMs = Date.now()
): CompetitorVideoRecord[] {
  const scored: CompetitorVideoRecord[] = rawVideos.map((v) => {
    const parsedTime = Date.parse(v.publishedAt);
    const ageDays = Number.isFinite(parsedTime)
      ? Math.max((nowMs - parsedTime) / DAY_MS, 1)
      : 1;
    const viewsPerDay = Number((v.views / ageDays).toFixed(2));
    const outlierScore =
      medianViews > 0 ? Number((v.views / medianViews).toFixed(2)) : 0;

    return {
      id: v.id,
      competitorId,
      youtubeVideoId: v.youtubeVideoId,
      youtubeUrl: `https://www.youtube.com/watch?v=${v.youtubeVideoId}`,
      title: v.title,
      views: v.views,
      viewsPerDay,
      medianViews,
      outlierScore,
      isOutlier: outlierScore >= 3,
      isTrending: false,
      publishedAt: v.publishedAt,
    };
  });

  if (scored.length > 0) {
    const velocitiesDesc = scored
      .map((v) => v.viewsPerDay)
      .sort((a, b) => b - a);
    const cutoffIdx = Math.max(0, Math.ceil(velocitiesDesc.length * 0.2) - 1);
    const top20Threshold = velocitiesDesc[cutoffIdx];

    for (const v of scored) {
      const parsedTime = Date.parse(v.publishedAt);
      const isRecent30d =
        Number.isFinite(parsedTime) &&
        nowMs - parsedTime <= 30 * DAY_MS &&
        parsedTime <= nowMs + DAY_MS;
      v.isTrending =
        isRecent30d && v.viewsPerDay > 0 && v.viewsPerDay >= top20Threshold;
    }
  }

  return scored.sort((a, b) => b.outlierScore - a.outlierScore);
}

export function formatCompactCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

const COMPETITOR_FIXTURES: CompetitorRecord[] = [
  {
    id: 'comp_cal_notes',
    channelId: 'ch_mindbuilt',
    name: 'Focus Architecture',
    handle: '@focusarchitecture',
    url: 'https://www.youtube.com/@focusarchitecture',
    color: '#0D9DA4',
    avatarInitials: 'FA',
    subscriberCount: 410_000,
    medianViews: 58_000,
    trackedVideoCount: 4,
    lastCheckedAt: '2026-12-21T16:30:00.000Z',
  },
  {
    id: 'comp_mental_models',
    channelId: 'ch_mindbuilt',
    name: 'Second Order',
    handle: '@secondordermedia',
    url: 'https://www.youtube.com/@secondordermedia',
    color: '#6E6AE8',
    avatarInitials: 'SO',
    subscriberCount: 275_000,
    medianViews: 42_000,
    trackedVideoCount: 3,
    lastCheckedAt: '2026-12-20T11:15:00.000Z',
  },
  {
    id: 'comp_frame_study',
    channelId: 'ch_kuroframe',
    name: 'Frame Study',
    handle: '@framestudy',
    url: 'https://www.youtube.com/@framestudy',
    color: '#D19052',
    avatarInitials: 'FS',
    subscriberCount: 320_000,
    medianViews: 64_000,
    trackedVideoCount: 3,
    lastCheckedAt: '2026-12-19T09:00:00.000Z',
  },
  {
    id: 'comp_margin_lab',
    channelId: 'ch_companyeq',
    name: 'Margin Lab',
    handle: '@marginlab',
    url: 'https://www.youtube.com/@marginlab',
    color: '#16A34A',
    avatarInitials: 'ML',
    subscriberCount: 190_000,
    medianViews: 39_000,
    trackedVideoCount: 2,
    lastCheckedAt: '2026-12-21T08:45:00.000Z',
  },
];

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

const RAW_COMPETITOR_VIDEOS: Record<
  string,
  Array<{
    id: string;
    youtubeVideoId: string;
    title: string;
    views: number;
    publishedAt: string;
  }>
> = {
  comp_cal_notes: [
    {
      id: 'cv_1',
      youtubeVideoId: 'dQw4w9WgXcQ',
      title: 'Why Your Brain Resists Unstructured Mornings (And How Friction Fixes It)',
      views: 248_000,
      publishedAt: daysAgoIso(12),
    },
    {
      id: 'cv_2',
      youtubeVideoId: 'ysz5S6PUM-U',
      title: 'The 2-Hour Focus Protocol Used by Solo Engineers',
      views: 184_000,
      publishedAt: daysAgoIso(22),
    },
    {
      id: 'cv_3',
      youtubeVideoId: 'jNQXAC9IVRw',
      title: 'Stop Optimizing Your Todo App',
      views: 61_500,
      publishedAt: daysAgoIso(40),
    },
    {
      id: 'cv_4',
      youtubeVideoId: 'M7lc1UVf-VE',
      title: 'How Attention Residue Destroys Afternoon Output',
      views: 52_000,
      publishedAt: daysAgoIso(55),
    },
  ],
  comp_mental_models: [
    {
      id: 'cv_5',
      youtubeVideoId: 'aqz-KE-bpKQ',
      title: 'First Principles vs Analogy Thinking in Creative Work',
      views: 156_000,
      publishedAt: daysAgoIso(9),
    },
    {
      id: 'cv_6',
      youtubeVideoId: 'ScMzIvxBSi4',
      title: 'Why Good Systems Feel Boring at First',
      views: 44_200,
      publishedAt: daysAgoIso(34),
    },
    {
      id: 'cv_7',
      youtubeVideoId: 'tgbNymZ7vqY',
      title: 'The Feedback Loop Trap',
      views: 38_900,
      publishedAt: daysAgoIso(48),
    },
  ],
  comp_frame_study: [
    {
      id: 'cv_8',
      youtubeVideoId: 'LXb3EKWsInQ',
      title: 'How Negative Space Creates Tension in Documentaries',
      views: 235_000,
      publishedAt: daysAgoIso(14),
    },
    {
      id: 'cv_9',
      youtubeVideoId: 'XIMLoLxmTDw',
      title: '3 Lighting Ratios for Small Desk Studios',
      views: 79_000,
      publishedAt: daysAgoIso(28),
    },
    {
      id: 'cv_10',
      youtubeVideoId: 'kXYiU_JCYtU',
      title: 'Pacing Without Sound Effects',
      views: 59_000,
      publishedAt: daysAgoIso(62),
    },
  ],
  comp_margin_lab: [
    {
      id: 'cv_11',
      youtubeVideoId: 'hTWKbfoikeg',
      title: 'Why Niche Media Beats Broad Channels in 2026',
      views: 142_000,
      publishedAt: daysAgoIso(11),
    },
    {
      id: 'cv_12',
      youtubeVideoId: 'fJ9rUzIMcZQ',
      title: 'Breaking Down Sponsor CPMs Across Tech Verticals',
      views: 41_500,
      publishedAt: daysAgoIso(38),
    },
  ],
};

export const devCompetitorProvider: CompetitorProvider = {
  async listByChannel(channelId: string): Promise<CompetitorRecord[]> {
    return COMPETITOR_FIXTURES.filter((c) => c.channelId === channelId);
  },

  async getCompetitorDetail(
    channelId: string,
    competitorId: string
  ): Promise<CompetitorDetailData | null> {
    const competitor = COMPETITOR_FIXTURES.find(
      (c) => c.channelId === channelId && c.id === competitorId
    );
    if (!competitor) return null;

    const raw = RAW_COMPETITOR_VIDEOS[competitor.id] ?? [];
    const videos = scoreCompetitorVideos(
      competitor.id,
      competitor.medianViews,
      raw
    );

    return { competitor, videos };
  },
};
