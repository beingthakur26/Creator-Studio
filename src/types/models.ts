export type PipelineStage =
  | 'Idea'
  | 'Approved'
  | 'Researching'
  | 'Scripting'
  | 'Script Done'
  | 'Production'
  | 'Editing'
  | 'Ready'
  | 'Scheduled'
  | 'Published'
  | 'Analyzed';

export type PriorityLevel = 'low' | 'med' | 'high';
export type ChannelStatus = 'active' | 'planned' | 'paused';
export type AssetType =
  | 'music'
  | 'font'
  | 'template'
  | 'logo'
  | 'intro_outro'
  | 'b_roll'
  | 'thumbnail_source'
  | 'reference'
  | 'other';
export type ScriptSource = 'manual' | 'ai' | 'import' | 'notion';
export type AssetRightsStatus = 'needs_review' | 'approved' | 'rejected';
export type ImportBatchStatus = 'applied' | 'undone';
export type ActivityType = 'stage' | 'ai' | 'edit' | 'publish' | 'metric';

export interface BaseEntity {
  id: string;
  userId: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ChannelLinkPlatform =
  | 'instagram'
  | 'discord'
  | 'x'
  | 'facebook'
  | 'tiktok'
  | 'website'
  | 'email';

export interface AutoChannelLink {
  type: ChannelLinkPlatform;
  url: string;
}

export interface ManualChannelLink {
  label: string;
  url: string;
}

export interface ChannelStats {
  subscribers: number;
  totalViews: number;
  videoCount: number;
}

export interface ChannelBibleDetails {
  tone?: string;
  scriptStructure?: string;
  bannedTopics?: string;
  titleStyle?: string;
  thumbnailStyle?: string;
  ctaTemplate?: string;
  language?: string;
  targetAudience?: string;
  extraNotes?: string;
}

export interface Channel extends BaseEntity {
  name: string;
  title?: string;
  handle: string;
  youtubeChannelId?: string;
  url?: string;
  niche: string;
  language: string;
  avatarUrl?: string;
  bannerUrl?: string;
  description?: string;
  country?: string;
  channelPublishedAt?: string;
  subscriberCount?: number;
  hiddenSubscriberCount?: boolean;
  viewCount?: number;
  videoCount?: number;
  keywords?: string;
  uploadsPlaylistId?: string;
  autoLinks?: AutoChannelLink[];
  manualLinks?: ManualChannelLink[];
  bible?: string;
  bibleDetails?: ChannelBibleDetails;
  pillars?: string[];
  uploadsPerWeek: number;
  uploadDays: string[];
  preferredUploadTime?: string;
  subscriberGoal?: number;
  monthlyUploadsGoal?: number;
  color: string;
  status: ChannelStatus;
  lastSyncedAt?: string;
  weeklyAiReview?: string;
  weeklyAiReviewAt?: string;
  stats: ChannelStats;
}

export interface VideoChecklist {
  scriptDone: boolean;
  thumbnailDone: boolean;
  videoFileLinked: boolean;
  titleFinal: boolean;
  descriptionDone: boolean;
  tagsDone: boolean;
  uploadScheduled: boolean;
}

export interface VideoPerformance {
  views: number;
  likes: number;
  comments: number;
  ctr: number;
  avgViewDuration: string;
  capturedAt: string;
}

export type VideoReviewWindow = '48h' | '7d' | '28d';

export interface VideoReview extends BaseEntity {
  channelId: string;
  videoId: string;
  window: VideoReviewWindow;
  reviewDate: string;
  views?: number;
  impressions?: number;
  ctr?: number;
  avgViewDurationSec?: number;
  avgPercentageViewed?: number;
  watchTimeHours?: number;
  subscribersGained?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  trafficSourceMix?: string;
  retentionObservations?: string;
  hypothesis?: string;
  improvementAction?: string;
}

export interface VideoEditSpecs {
  style: string;
  music: string;
  bRoll: string;
  sfx: string;
  pacing: string;
}

export type VideoFormat = 'long' | 'short';

export interface VideoResearchLink {
  id: string;
  label: string;
  url: string;
  note?: string;
}

export interface StageHistoryEntry {
  stage: PipelineStage;
  at: string;
}

export interface Video extends BaseEntity {
  channelId: string;
  title: string;
  titleOptions: string[];
  hook?: string;
  summary?: string;
  cta?: string;
  angle?: string;
  targetLength?: number;
  format?: VideoFormat;
  keywords?: string[];
  referenceUrl?: string;
  score?: number;
  researchLinks?: VideoResearchLink[];
  stage: PipelineStage;
  stageChangedAt?: string;
  stageHistory?: StageHistoryEntry[];
  priority: PriorityLevel;
  publishAt?: string;
  publishedAt?: string;
  youtubeVideoId?: string;
  youtubeUrl?: string;
  thumbnailUrl?: string;
  duration?: string;
  tags: string[];
  description?: string;
  editNotes?: string;
  editSpecs?: VideoEditSpecs;
  checklist: VideoChecklist;
  driveLink?: string;
  batchTag?: string;
  notes?: string;
  performance?: VideoPerformance;
  performanceHistory?: VideoPerformance[];
  pillar?: string;
  source?: string;
  importBatchId?: string;
  notionHash?: string;
}

export interface ScriptVersion extends BaseEntity {
  videoId: string;
  body: string;
  version: number;
  source: ScriptSource;
  aiPrompt?: string;
  label?: string;
  importBatchId?: string;
  notionHash?: string;
}

export interface ThumbnailOption extends BaseEntity {
  videoId: string;
  concept: string;
  textOverlay: string;
  imageUrl?: string;
  externalLink?: string;
  chosen: boolean;
  source?: ScriptSource;
  importBatchId?: string;
}

export interface AssetItem extends BaseEntity {
  channelId?: string;
  videoId?: string | null;
  name: string;
  type: AssetType;
  link: string;
  notes?: string;
  tags?: string[];
  rightsStatus?: AssetRightsStatus;
  sourceUrl?: string;
  license?: string;
  source?: string;
  importBatchId?: string;
}

export interface Competitor extends BaseEntity {
  channelId: string;
  youtubeChannelId?: string;
  handle?: string;
  name: string;
  url: string;
  avatarUrl?: string;
  uploadsPlaylistId?: string;
  subscriberCount: number;
  hiddenSubscriberCount?: boolean;
  totalViews?: number;
  medianViews: number;
  lastCheckedAt?: string;
  notes?: string;
  watchlist?: boolean;
  source?: string;
  importBatchId?: string;
  notionHash?: string;
}

export interface CompetitorVideo extends BaseEntity {
  competitorId: string;
  youtubeVideoId?: string;
  title: string;
  thumbnailUrl?: string;
  views: number;
  likes?: number;
  comments?: number;
  engagementRate?: number;
  viewsPerDay?: number;
  medianViews?: number;
  publishedAt: string;
  outlierScore: number;
  isOutlier?: boolean;
  isTrending?: boolean;
  aiExplanation?: string;
  saved: boolean;
}

export interface ChannelSnapshot extends BaseEntity {
  channelId: string;
  date: string;
  subscribers: number;
  totalViews: number;
  videoCount: number;
}

export interface StudioTask extends BaseEntity {
  title: string;
  channelId?: string;
  videoId?: string;
  dueDate?: string;
  done: boolean;
}

export interface ActivityLog extends BaseEntity {
  videoId: string;
  type: ActivityType;
  message: string;
}

export interface ImportBatchMergeRecord {
  collection: string;
  id: string;
  before: Record<string, unknown>;
}

export interface ImportBatch extends BaseEntity {
  channelId: string;
  fileName: string;
  templateVersion: string;
  status: ImportBatchStatus;
  counts: Record<string, number>;
  mergedBefore: ImportBatchMergeRecord[];
  appliedAt?: string;
  undoneAt?: string;
}

export interface ChannelNote extends BaseEntity {
  channelId: string;
  videoId?: string | null;
  title: string;
  body: string;
  tags: string[];
  source?: string;
  importBatchId?: string;
  notionHash?: string;
}

export interface QueuedIdea {
  localId: string;
  channelId: string;
  title: string;
  hook?: string;
  createdAt: string;
}

export interface SharedLink extends BaseEntity {
  channelId?: string;
  videoId?: string;
  channelName?: string;
  title: string;
  stage?: string;
  hook?: string;
  summary?: string;
  scriptBody?: string;
  editNotes?: string;
  editSpecs?: Partial<VideoEditSpecs>;
  thumbnailUrl?: string;
  driveLink?: string;
  publishAt?: string;
  includeScript: boolean;
  includeEditNotes: boolean;
  revoked: boolean;
  expiresAtMs: number;
}

