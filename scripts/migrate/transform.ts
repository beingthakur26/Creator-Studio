import crypto from 'node:crypto';
import type { FirestoreCollectionName } from './config';

export function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export function toIsoTimestamp(value: unknown, fallback?: string): string | null {
  if (!value) return fallback ?? null;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : fallback ?? null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object' && value !== null) {
    const maybeTs = value as {
      toDate?: () => Date;
      _seconds?: number;
      seconds?: number;
    };
    if (typeof maybeTs.toDate === 'function') {
      return maybeTs.toDate().toISOString();
    }
    const secs = maybeTs._seconds ?? maybeTs.seconds;
    if (typeof secs === 'number' && Number.isFinite(secs)) {
      return new Date(secs * 1000).toISOString();
    }
  }
  return fallback ?? null;
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asNullableString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null;
}

function asNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((item): item is string => typeof item === 'string');
}

export interface TransformContext {
  uidMap: Record<string, string>;
  validChannelIds: Set<string>;
  videoChannelMap: Map<string, string>;
  validCompetitorIds: Set<string>;
}

export interface TransformOutcome {
  ok: boolean;
  row?: Record<string, unknown>;
  reason?: string;
}

export function transformFirestoreDoc(
  collection: FirestoreCollectionName,
  id: string,
  raw: Record<string, unknown>,
  ctx: TransformContext
): TransformOutcome {
  const fbUid = asString(raw.userId).trim();
  const mappedUid = ctx.uidMap[fbUid];
  if (!fbUid) {
    return { ok: false, reason: 'Missing userId on source document.' };
  }
  if (!mappedUid) {
    return { ok: false, reason: `Unmapped Firebase UID "${fbUid}".` };
  }

  const nowIso = new Date().toISOString();
  const createdAt = toIsoTimestamp(raw.createdAt, nowIso) ?? nowIso;
  const updatedAt = toIsoTimestamp(raw.updatedAt, createdAt) ?? createdAt;
  const isDemo = raw.isDemo === true;

  switch (collection) {
    case 'channels': {
      const name = asString(raw.name).trim() || 'Untitled Channel';
      const handle = asString(raw.handle).trim() || '@channel';
      const color = /^#[0-9a-fA-F]{3,8}$/.test(asString(raw.color))
        ? asString(raw.color)
        : '#0D9DA4';
      const statusRaw = asString(raw.status, 'active');
      const status =
        statusRaw === 'active' || statusRaw === 'planned' || statusRaw === 'paused'
          ? statusRaw
          : 'active';

      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          name: name.slice(0, 100),
          title: asNullableString(raw.title),
          handle: handle.slice(0, 80),
          youtube_channel_id: asNullableString(raw.youtubeChannelId),
          url: asNullableString(raw.url),
          niche: asString(raw.niche),
          language: asString(raw.language, 'English'),
          avatar_url: asNullableString(raw.avatarUrl),
          banner_url: asNullableString(raw.bannerUrl),
          description: asNullableString(raw.description),
          business_email: null,
          country: asNullableString(raw.country),
          channel_published_at: asNullableString(raw.channelPublishedAt),
          subscriber_count: Math.max(0, Math.trunc(asNumber(raw.subscriberCount, 0))),
          hidden_subscriber_count: raw.hiddenSubscriberCount === true,
          view_count: Math.max(0, Math.trunc(asNumber(raw.viewCount, 0))),
          video_count: Math.max(0, Math.trunc(asNumber(raw.videoCount, 0))),
          keywords: asNullableString(raw.keywords),
          uploads_playlist_id: asNullableString(raw.uploadsPlaylistId),
          auto_links: Array.isArray(raw.autoLinks) ? raw.autoLinks : [],
          manual_links: Array.isArray(raw.manualLinks) ? raw.manualLinks : [],
          bible: asNullableString(raw.bible),
          bible_details:
            typeof raw.bibleDetails === 'object' && raw.bibleDetails !== null
              ? raw.bibleDetails
              : {},
          pillars: asStringArray(raw.pillars),
          // Explicitly do NOT infer target_regions from country
          target_regions: [],
          uploads_per_week: Math.min(28, Math.max(0, Math.trunc(asNumber(raw.uploadsPerWeek, 1)))),
          upload_days: asStringArray(raw.uploadDays),
          preferred_upload_time: asNullableString(raw.preferredUploadTime),
          subscriber_goal:
            typeof raw.subscriberGoal === 'number' ? Math.trunc(raw.subscriberGoal) : null,
          monthly_uploads_goal:
            typeof raw.monthlyUploadsGoal === 'number'
              ? Math.trunc(raw.monthlyUploadsGoal)
              : null,
          color,
          status,
          last_synced_at: toIsoTimestamp(raw.lastSyncedAt),
          weekly_ai_review: asNullableString(raw.weeklyAiReview),
          weekly_ai_review_at: toIsoTimestamp(raw.weeklyAiReviewAt),
          stats:
            typeof raw.stats === 'object' && raw.stats !== null
              ? raw.stats
              : { subscribers: 0, totalViews: 0, videoCount: 0 },
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'videos': {
      const channelId = asString(raw.channelId).trim();
      if (!channelId || !ctx.validChannelIds.has(channelId)) {
        return { ok: false, reason: `Missing or orphaned channelId "${channelId}".` };
      }
      const rawTitle = asString(raw.title).trim();
      const workingTitle = (rawTitle || 'Untitled Video').slice(0, 200);
      const title = rawTitle.slice(0, 200);

      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          channel_id: channelId,
          working_title: workingTitle,
          title,
          title_options: asStringArray(raw.titleOptions),
          hook: asNullableString(raw.hook),
          summary: asNullableString(raw.summary),
          cta: asNullableString(raw.cta),
          angle: asNullableString(raw.angle),
          target_length:
            typeof raw.targetLength === 'number' ? Math.trunc(raw.targetLength) : null,
          format: raw.format === 'long' || raw.format === 'short' ? raw.format : null,
          keywords: asStringArray(raw.keywords),
          reference_url: asNullableString(raw.referenceUrl),
          score: typeof raw.score === 'number' ? Math.trunc(raw.score) : null,
          research_links: Array.isArray(raw.researchLinks) ? raw.researchLinks : [],
          stage: asString(raw.stage, 'Idea'),
          stage_changed_at: toIsoTimestamp(raw.stageChangedAt),
          stage_history: Array.isArray(raw.stageHistory) ? raw.stageHistory : [],
          priority:
            raw.priority === 'low' || raw.priority === 'med' || raw.priority === 'high'
              ? raw.priority
              : 'med',
          is_archived: false,
          archived_at: null,
          publish_at: asNullableString(raw.publishAt),
          published_at: toIsoTimestamp(raw.publishedAt),
          youtube_video_id: asNullableString(raw.youtubeVideoId),
          youtube_url: asNullableString(raw.youtubeUrl),
          thumbnail_url: asNullableString(raw.thumbnailUrl),
          duration: asNullableString(raw.duration),
          tags: asStringArray(raw.tags),
          description: asString(raw.description),
          edit_notes: asString(raw.editNotes),
          edit_specs:
            typeof raw.editSpecs === 'object' && raw.editSpecs !== null
              ? raw.editSpecs
              : null,
          checklist:
            typeof raw.checklist === 'object' && raw.checklist !== null
              ? raw.checklist
              : {
                  scriptDone: false,
                  thumbnailDone: false,
                  videoFileLinked: false,
                  titleFinal: false,
                  descriptionDone: false,
                  tagsDone: false,
                  uploadScheduled: false,
                },
          drive_link: asNullableString(raw.driveLink),
          batch_tag: asNullableString(raw.batchTag),
          notes: asString(raw.notes),
          performance:
            typeof raw.performance === 'object' && raw.performance !== null
              ? raw.performance
              : null,
          performance_history: Array.isArray(raw.performanceHistory)
            ? raw.performanceHistory
            : [],
          pillar: asNullableString(raw.pillar),
          source: asNullableString(raw.source),
          import_batch_id: asNullableString(raw.importBatchId),
          notion_hash: asNullableString(raw.notionHash),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'scriptVersions': {
      const videoId = asString(raw.videoId).trim();
      if (!videoId || !ctx.videoChannelMap.has(videoId)) {
        return { ok: false, reason: `Orphaned scriptVersion videoId "${videoId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          video_id: videoId,
          body: asString(raw.body),
          version: Math.max(1, Math.trunc(asNumber(raw.version, 1))),
          source: asString(raw.source, 'manual'),
          ai_prompt: asNullableString(raw.aiPrompt),
          label: asNullableString(raw.label),
          import_batch_id: asNullableString(raw.importBatchId),
          notion_hash: asNullableString(raw.notionHash),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'thumbnails': {
      const videoId = asString(raw.videoId).trim();
      if (!videoId || !ctx.videoChannelMap.has(videoId)) {
        return { ok: false, reason: `Orphaned thumbnail videoId "${videoId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          video_id: videoId,
          concept: asString(raw.concept),
          text_overlay: asString(raw.textOverlay),
          image_url: asNullableString(raw.imageUrl),
          external_link: asNullableString(raw.externalLink),
          chosen: raw.chosen === true,
          source: asNullableString(raw.source),
          import_batch_id: asNullableString(raw.importBatchId),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'assets': {
      const channelId = asNullableString(raw.channelId);
      const videoId = asNullableString(raw.videoId);
      if (channelId && !ctx.validChannelIds.has(channelId)) {
        return { ok: false, reason: `Orphaned asset channelId "${channelId}".` };
      }
      if (videoId && !ctx.videoChannelMap.has(videoId)) {
        return { ok: false, reason: `Orphaned asset videoId "${videoId}".` };
      }
      if (videoId && channelId && ctx.videoChannelMap.get(videoId) !== channelId) {
        return { ok: false, reason: `Asset videoId "${videoId}" does not belong to channelId "${channelId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          channel_id: channelId,
          video_id: videoId,
          name: asString(raw.name, 'Untitled Asset').slice(0, 140),
          type: asString(raw.type, 'other'),
          link: asString(raw.link),
          notes: asNullableString(raw.notes),
          tags: asStringArray(raw.tags),
          rights_status: asNullableString(raw.rightsStatus),
          source_url: asNullableString(raw.sourceUrl),
          license: asNullableString(raw.license),
          source: asNullableString(raw.source),
          import_batch_id: asNullableString(raw.importBatchId),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'competitors': {
      const channelId = asString(raw.channelId).trim();
      if (!channelId || !ctx.validChannelIds.has(channelId)) {
        return { ok: false, reason: `Orphaned competitor channelId "${channelId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          channel_id: channelId,
          youtube_channel_id: asNullableString(raw.youtubeChannelId),
          handle: asNullableString(raw.handle),
          name: asString(raw.name, 'Competitor').slice(0, 140),
          url: asString(raw.url),
          avatar_url: asNullableString(raw.avatarUrl),
          uploads_playlist_id: asNullableString(raw.uploadsPlaylistId),
          subscriber_count: Math.max(0, Math.trunc(asNumber(raw.subscriberCount, 0))),
          hidden_subscriber_count: raw.hiddenSubscriberCount === true,
          total_views: Math.max(0, Math.trunc(asNumber(raw.totalViews, 0))),
          median_views: Math.max(0, Math.trunc(asNumber(raw.medianViews, 0))),
          last_checked_at: toIsoTimestamp(raw.lastCheckedAt),
          notes: asNullableString(raw.notes),
          watchlist: raw.watchlist === true,
          source: asNullableString(raw.source),
          import_batch_id: asNullableString(raw.importBatchId),
          notion_hash: asNullableString(raw.notionHash),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'competitorVideos': {
      const competitorId = asString(raw.competitorId).trim();
      if (!competitorId || !ctx.validCompetitorIds.has(competitorId)) {
        return { ok: false, reason: `Orphaned competitorVideo competitorId "${competitorId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          competitor_id: competitorId,
          youtube_video_id: asNullableString(raw.youtubeVideoId),
          title: asString(raw.title, 'Untitled Video').slice(0, 240),
          thumbnail_url: asNullableString(raw.thumbnailUrl),
          views: Math.max(0, Math.trunc(asNumber(raw.views, 0))),
          likes: Math.max(0, Math.trunc(asNumber(raw.likes, 0))),
          comments: Math.max(0, Math.trunc(asNumber(raw.comments, 0))),
          engagement_rate: Math.max(0, asNumber(raw.engagementRate, 0)),
          views_per_day: Math.max(0, asNumber(raw.viewsPerDay, 0)),
          median_views: Math.max(0, Math.trunc(asNumber(raw.medianViews, 0))),
          published_at: toIsoTimestamp(raw.publishedAt, createdAt) ?? createdAt,
          outlier_score: Math.max(0, asNumber(raw.outlierScore, 0)),
          is_outlier: raw.isOutlier === true,
          is_trending: raw.isTrending === true,
          ai_explanation: asNullableString(raw.aiExplanation),
          saved: raw.saved === true,
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'channelSnapshots': {
      const channelId = asString(raw.channelId).trim();
      if (!channelId || !ctx.validChannelIds.has(channelId)) {
        return { ok: false, reason: `Orphaned channelSnapshot channelId "${channelId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          channel_id: channelId,
          snapshot_date: asString(raw.date).slice(0, 10) || createdAt.slice(0, 10),
          subscribers: Math.max(0, Math.trunc(asNumber(raw.subscribers, 0))),
          total_views: Math.max(0, Math.trunc(asNumber(raw.totalViews, 0))),
          video_count: Math.max(0, Math.trunc(asNumber(raw.videoCount, 0))),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'tasks': {
      const channelId = asNullableString(raw.channelId);
      const videoId = asNullableString(raw.videoId);
      if (channelId && !ctx.validChannelIds.has(channelId)) {
        return { ok: false, reason: `Orphaned task channelId "${channelId}".` };
      }
      if (videoId && !ctx.videoChannelMap.has(videoId)) {
        return { ok: false, reason: `Orphaned task videoId "${videoId}".` };
      }
      if (videoId && channelId && ctx.videoChannelMap.get(videoId) !== channelId) {
        return { ok: false, reason: `Task videoId "${videoId}" does not belong to channelId "${channelId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          title: asString(raw.title, 'Untitled Task').slice(0, 200),
          channel_id: channelId,
          video_id: videoId,
          due_date: asNullableString(raw.dueDate),
          done: raw.done === true,
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'activityLogs': {
      const videoId = asString(raw.videoId).trim();
      if (!videoId || !ctx.videoChannelMap.has(videoId)) {
        return { ok: false, reason: `Orphaned activityLog videoId "${videoId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          video_id: videoId,
          type: asString(raw.type, 'edit'),
          message: asString(raw.message, 'Activity').slice(0, 500),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'importBatches': {
      const channelId = asString(raw.channelId).trim();
      if (!channelId || !ctx.validChannelIds.has(channelId)) {
        return { ok: false, reason: `Orphaned importBatch channelId "${channelId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          channel_id: channelId,
          file_name: asString(raw.fileName, 'import.zip'),
          template_version: asString(raw.templateVersion, 'v1'),
          status: raw.status === 'undone' ? 'undone' : 'applied',
          counts: typeof raw.counts === 'object' && raw.counts !== null ? raw.counts : {},
          merged_before: Array.isArray(raw.mergedBefore) ? raw.mergedBefore : [],
          applied_at: toIsoTimestamp(raw.appliedAt),
          undone_at: toIsoTimestamp(raw.undoneAt),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'channelNotes': {
      const channelId = asString(raw.channelId).trim();
      const videoId = asNullableString(raw.videoId);
      if (!channelId || !ctx.validChannelIds.has(channelId)) {
        return { ok: false, reason: `Orphaned channelNote channelId "${channelId}".` };
      }
      if (videoId && ctx.videoChannelMap.get(videoId) !== channelId) {
        return { ok: false, reason: `channelNote videoId "${videoId}" does not match channelId "${channelId}".` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          channel_id: channelId,
          video_id: videoId,
          title: asString(raw.title, 'Untitled Note').slice(0, 200),
          body: asString(raw.body),
          tags: asStringArray(raw.tags),
          source: asNullableString(raw.source),
          import_batch_id: asNullableString(raw.importBatchId),
          notion_hash: asNullableString(raw.notionHash),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'videoReviews': {
      const channelId = asString(raw.channelId).trim();
      const videoId = asString(raw.videoId).trim();
      if (!channelId || !videoId || ctx.videoChannelMap.get(videoId) !== channelId) {
        return { ok: false, reason: `Orphaned or mismatched videoReview (${channelId}, ${videoId}).` };
      }
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          channel_id: channelId,
          video_id: videoId,
          review_window: asString(raw.window, '48h'),
          review_date: asString(raw.reviewDate, createdAt.slice(0, 10)),
          views: typeof raw.views === 'number' ? Math.trunc(raw.views) : null,
          impressions:
            typeof raw.impressions === 'number' ? Math.trunc(raw.impressions) : null,
          ctr: typeof raw.ctr === 'number' ? raw.ctr : null,
          avg_view_duration_sec:
            typeof raw.avgViewDurationSec === 'number' ? raw.avgViewDurationSec : null,
          avg_percentage_viewed:
            typeof raw.avgPercentageViewed === 'number' ? raw.avgPercentageViewed : null,
          watch_time_hours:
            typeof raw.watchTimeHours === 'number' ? raw.watchTimeHours : null,
          subscribers_gained:
            typeof raw.subscribersGained === 'number'
              ? Math.trunc(raw.subscribersGained)
              : null,
          likes: typeof raw.likes === 'number' ? Math.trunc(raw.likes) : null,
          comments: typeof raw.comments === 'number' ? Math.trunc(raw.comments) : null,
          shares: typeof raw.shares === 'number' ? Math.trunc(raw.shares) : null,
          traffic_source_mix: asNullableString(raw.trafficSourceMix),
          retention_observations: asNullableString(raw.retentionObservations),
          hypothesis: asNullableString(raw.hypothesis),
          improvement_action: asNullableString(raw.improvementAction),
          is_demo: isDemo,
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }

    case 'sharedLinks': {
      const channelId = asNullableString(raw.channelId);
      const videoId = asNullableString(raw.videoId);
      const matchedVideoId =
        videoId && channelId && ctx.videoChannelMap.get(videoId) === channelId
          ? videoId
          : null;
      return {
        ok: true,
        row: {
          id,
          user_id: mappedUid,
          channel_id: channelId,
          video_id: matchedVideoId,
          channel_name: asNullableString(raw.channelName),
          title: asString(raw.title, 'Shared Video').slice(0, 200),
          stage: asNullableString(raw.stage),
          hook: asNullableString(raw.hook),
          summary: asNullableString(raw.summary),
          script_body: asNullableString(raw.scriptBody),
          edit_notes: asNullableString(raw.editNotes),
          edit_specs:
            typeof raw.editSpecs === 'object' && raw.editSpecs !== null
              ? raw.editSpecs
              : null,
          thumbnail_url: asNullableString(raw.thumbnailUrl),
          drive_link: asNullableString(raw.driveLink),
          publish_at: asNullableString(raw.publishAt),
          include_script: raw.includeScript !== false,
          include_edit_notes: raw.includeEditNotes !== false,
          revoked: raw.revoked === true,
          expires_at_ms: Math.max(0, Math.trunc(asNumber(raw.expiresAtMs, 0))),
          created_at: createdAt,
          updated_at: updatedAt,
        },
      };
    }
  }
}
