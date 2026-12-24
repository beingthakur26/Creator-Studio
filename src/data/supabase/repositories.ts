import type { SupabaseClient } from '@supabase/supabase-js';
import type { PipelineStage } from '@/data/ideasProvider';
import type { ResolvedYouTubeChannel } from '@/lib/youtube/channelResolver';

export interface DbProfile {
  id: string;
  email: string | null;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbChannel {
  id: string;
  user_id: string;
  name: string;
  handle: string;
  youtube_channel_id: string | null;
  url: string | null;
  niche: string;
  language: string;
  avatar_url: string | null;
  banner_url: string | null;
  description: string | null;
  business_email: string | null;
  pillars: string[];
  target_regions: string[];
  uploads_per_week: number;
  upload_days: string[];
  keywords: string | null;
  bible_details: Record<string, unknown>;
  color: string;
  status: 'active' | 'planned' | 'paused';
  subscriber_count: number;
  view_count: number;
  video_count: number;
  last_synced_at: string | null;
  drive_folder_id?: string | null;
  drive_folder_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbVideo {
  id: string;
  user_id: string;
  channel_id: string;
  working_title: string;
  title: string;
  summary: string | null;
  description: string;
  stage: PipelineStage;
  is_archived: boolean;
  archived_at: string | null;
  publish_at: string | null;
  published_at: string | null;
  drive_idea_file_url?: string | null;
  drive_script_file_url?: string | null;
  drive_sync_status?: 'idle' | 'synced' | 'error';
  drive_sync_error?: string | null;
  drive_synced_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbScriptVersion {
  id: string;
  user_id: string;
  video_id: string;
  version: number;
  body: string;
  source: 'manual' | 'ai' | 'import' | 'notion';
  label: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbCompetitor {
  id: string;
  user_id: string;
  channel_id: string;
  youtube_channel_id: string | null;
  handle: string | null;
  name: string;
  url: string;
  avatar_url: string | null;
  subscriber_count: number;
  median_views: number;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbCompetitorVideo {
  id: string;
  user_id: string;
  competitor_id: string;
  youtube_video_id: string | null;
  title: string;
  thumbnail_url: string | null;
  views: number;
  views_per_day: number;
  median_views: number;
  outlier_score: number;
  is_outlier: boolean;
  is_trending: boolean;
  ai_explanation: string | null;
  published_at: string;
  created_at: string;
  updated_at: string;
}

export interface DbPublicShare {
  id: string;
  channel_name: string | null;
  title: string;
  stage: string | null;
  hook: string | null;
  summary: string | null;
  script_body: string | null;
  edit_notes: string | null;
  edit_specs: Record<string, unknown> | null;
  thumbnail_url: string | null;
  drive_link: string | null;
  publish_at: string | null;
  include_script: boolean;
  include_edit_notes: boolean;
  expires_at_ms: number;
}

async function requireAuthUid(client: SupabaseClient): Promise<string> {
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user) {
    throw new Error('You must be signed in to perform this action.');
  }
  return user.id;
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export function createSupabaseRepositories(client: SupabaseClient) {
  return {
    profiles: {
      async getCurrent(): Promise<DbProfile | null> {
        const {
          data: { user },
        } = await client.auth.getUser();
        if (!user) return null;
        const { data, error } = await client
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
        if (error) throw error;
        return data as DbProfile | null;
      },
    },

    channels: {
      async list(): Promise<DbChannel[]> {
        const { data, error } = await client
          .from('channels')
          .select('*')
          .order('created_at', { ascending: true });
        if (error) throw error;
        return (data ?? []) as DbChannel[];
      },

      async get(id: string): Promise<DbChannel | null> {
        const { data, error } = await client
          .from('channels')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        if (error) throw error;
        return data as DbChannel | null;
      },

      async create(input: {
        name: string;
        handle: string;
        niche?: string;
        color?: string;
        description?: string;
        businessEmail?: string;
        youtubeUrl?: string;
        resolved?: ResolvedYouTubeChannel | null;
      }): Promise<DbChannel> {
        const userId = await requireAuthUid(client);
        const r = input.resolved ?? null;
        const rawHandle =
          input.handle.trim() ||
          r?.handle ||
          input.name.trim().toLowerCase().replace(/\s+/g, '');
        const handle = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;

        let canonicalId: string | null = null;
        if (r?.youtubeChannelId) {
          const { data: existingOwned } = await client
            .from('channels')
            .select('id, name')
            .eq('user_id', userId)
            .eq('youtube_channel_id', r.youtubeChannelId)
            .maybeSingle();

          if (existingOwned) {
            throw new Error(
              `This YouTube channel is already connected as "${existingOwned.name}".`
            );
          }

          canonicalId = `yt_${userId.slice(0, 8)}_${r.youtubeChannelId}`;
          await client.from('youtube_channels').upsert(
            {
              id: canonicalId,
              user_id: userId,
              youtube_channel_id: r.youtubeChannelId,
              name: r.title,
              handle: r.handle,
              url: r.url,
              avatar_url: r.avatarUrl || null,
              banner_url: r.bannerUrl || null,
              description: r.description || null,
              country: r.country || null,
              channel_published_at: r.channelPublishedAt || null,
              subscriber_count: r.subscriberCount,
              hidden_subscriber_count: r.hiddenSubscriberCount,
              view_count: r.viewCount,
              video_count: r.videoCount,
              keywords: r.keywords || null,
              uploads_playlist_id: r.uploadsPlaylistId || null,
              auto_links: r.autoLinks,
              last_synced_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,youtube_channel_id' }
          );
        }

        const nowIso = new Date().toISOString();
        const row = {
          id: makeId('ch'),
          user_id: userId,
          canonical_youtube_id: canonicalId,
          name: input.name.trim().slice(0, 100),
          handle: handle.slice(0, 80),
          youtube_channel_id: r?.youtubeChannelId || null,
          niche: (input.niche ?? '').trim(),
          color: input.color ?? '#0D9DA4',
          description: input.description?.trim() || r?.description || null,
          business_email: input.businessEmail?.trim() || null,
          url: input.youtubeUrl?.trim() || r?.url || null,
          avatar_url: r?.avatarUrl || null,
          banner_url: r?.bannerUrl || null,
          country: r?.country || null,
          channel_published_at: r?.channelPublishedAt || null,
          subscriber_count: r?.subscriberCount ?? 0,
          hidden_subscriber_count: r?.hiddenSubscriberCount ?? false,
          view_count: r?.viewCount ?? 0,
          video_count: r?.videoCount ?? 0,
          keywords: r?.keywords || null,
          uploads_playlist_id: r?.uploadsPlaylistId || null,
          auto_links: r?.autoLinks ?? [],
          last_synced_at: r ? nowIso : null,
          stats: r
            ? {
                subscribers: r.subscriberCount,
                totalViews: r.viewCount,
                videoCount: r.videoCount,
              }
            : { subscribers: 0, totalViews: 0, videoCount: 0 },
          language: 'English',
          status: 'active',
        };
        const { data, error } = await client
          .from('channels')
          .insert(row)
          .select()
          .single();
        if (error) throw error;
        return data as DbChannel;
      },

      async update(
        id: string,
        patch: Partial<
          Pick<
            DbChannel,
            | 'name'
            | 'handle'
            | 'niche'
            | 'description'
            | 'business_email'
            | 'url'
            | 'color'
            | 'language'
            | 'pillars'
            | 'target_regions'
            | 'uploads_per_week'
            | 'upload_days'
            | 'keywords'
            | 'bible_details'
          >
        >
      ): Promise<DbChannel> {
        const { data, error } = await client
          .from('channels')
          .update(patch)
          .eq('id', id)
          .select()
          .single();
        if (error) throw error;
        return data as DbChannel;
      },

      async remove(id: string): Promise<void> {
        const { error } = await client.from('channels').delete().eq('id', id);
        if (error) throw error;
      },
    },

    videos: {
      async listAllActive(): Promise<DbVideo[]> {
        const { data, error } = await client
          .from('videos')
          .select('*')
          .eq('is_archived', false)
          .order('updated_at', { ascending: false });
        if (error) throw error;
        return (data ?? []) as DbVideo[];
      },

      async listByChannel(channelId: string): Promise<DbVideo[]> {
        const { data, error } = await client
          .from('videos')
          .select('*')
          .eq('channel_id', channelId)
          .order('updated_at', { ascending: false });
        if (error) throw error;
        return (data ?? []) as DbVideo[];
      },

      async get(channelId: string, videoId: string): Promise<DbVideo | null> {
        const { data, error } = await client
          .from('videos')
          .select('*')
          .eq('channel_id', channelId)
          .eq('id', videoId)
          .maybeSingle();
        if (error) throw error;
        return data as DbVideo | null;
      },

      async create(input: {
        channelId: string;
        workingTitle: string;
        title?: string;
        stage?: PipelineStage;
        publishAt?: string;
      }): Promise<DbVideo> {
        const userId = await requireAuthUid(client);
        const row = {
          id: makeId('vid'),
          user_id: userId,
          channel_id: input.channelId,
          working_title: input.workingTitle.trim().slice(0, 200),
          title: (input.title ?? '').trim().slice(0, 200),
          stage: input.stage ?? 'Idea',
          publish_at: input.publishAt?.trim() || null,
          is_archived: false,
        };
        const { data, error } = await client
          .from('videos')
          .insert(row)
          .select()
          .single();
        if (error) throw error;
        return data as DbVideo;
      },

      async update(
        id: string,
        patch: Partial<
          Pick<
            DbVideo,
            | 'working_title'
            | 'title'
            | 'description'
            | 'summary'
            | 'stage'
            | 'is_archived'
            | 'archived_at'
            | 'publish_at'
          >
        >
      ): Promise<DbVideo> {
        const { data, error } = await client
          .from('videos')
          .update(patch)
          .eq('id', id)
          .select()
          .single();
        if (error) throw error;
        return data as DbVideo;
      },

      async delete(id: string): Promise<void> {
        const { error } = await client.from('videos').delete().eq('id', id);
        if (error) throw error;
      },
    },

    scriptVersions: {
      async listByVideo(videoId: string): Promise<DbScriptVersion[]> {
        const { data, error } = await client
          .from('script_versions')
          .select('*')
          .eq('video_id', videoId)
          .order('version', { ascending: false });
        if (error) throw error;
        return (data ?? []) as DbScriptVersion[];
      },

      async save(input: {
        videoId: string;
        body: string;
        label?: string;
        source?: DbScriptVersion['source'];
      }): Promise<DbScriptVersion> {
        const userId = await requireAuthUid(client);
        const existing = await this.listByVideo(input.videoId);
        const maxVersion = existing.reduce((max, item) => Math.max(max, item.version), 0);

        const row = {
          id: makeId('scr'),
          user_id: userId,
          video_id: input.videoId,
          version: maxVersion + 1,
          body: input.body,
          source: input.source ?? 'manual',
          label: input.label?.trim() || null,
        };
        const { data, error } = await client
          .from('script_versions')
          .insert(row)
          .select()
          .single();
        if (error) throw error;
        return data as DbScriptVersion;
      },
    },

    competitors: {
      async listByChannel(channelId: string): Promise<
        Array<DbCompetitor & { trackedVideoCount: number }>
      > {
        const { data, error } = await client
          .from('competitors')
          .select('*, competitor_videos(count)')
          .eq('channel_id', channelId)
          .order('median_views', { ascending: false });
        if (error) throw error;
        return ((data ?? []) as Array<
          DbCompetitor & { competitor_videos?: Array<{ count: number }> }
        >).map((row) => ({
          ...row,
          trackedVideoCount: row.competitor_videos?.[0]?.count ?? 0,
        }));
      },

      async create(input: {
        channelId: string;
        name: string;
        handle?: string;
        url?: string;
        resolved?: ResolvedYouTubeChannel | null;
      }): Promise<DbCompetitor> {
        const userId = await requireAuthUid(client);
        const r = input.resolved ?? null;
        const rawHandle = (input.handle ?? r?.handle ?? '').trim();
        const handle = rawHandle
          ? rawHandle.startsWith('@')
            ? rawHandle
            : `@${rawHandle}`
          : null;

        let canonicalId: string | null = null;
        if (r?.youtubeChannelId) {
          canonicalId = `yt_${userId.slice(0, 8)}_${r.youtubeChannelId}`;

          const { data: existingLink } = await client
            .from('competitors')
            .select('id')
            .eq('user_id', userId)
            .eq('channel_id', input.channelId)
            .eq('canonical_youtube_id', canonicalId)
            .maybeSingle();

          if (existingLink) {
            throw new Error(
              `${r.title} (${r.handle}) is already tracked on this channel.`
            );
          }

          await client.from('youtube_channels').upsert(
            {
              id: canonicalId,
              user_id: userId,
              youtube_channel_id: r.youtubeChannelId,
              name: r.title,
              handle: r.handle,
              url: r.url,
              avatar_url: r.avatarUrl || null,
              banner_url: r.bannerUrl || null,
              description: r.description || null,
              country: r.country || null,
              channel_published_at: r.channelPublishedAt || null,
              subscriber_count: r.subscriberCount,
              hidden_subscriber_count: r.hiddenSubscriberCount,
              view_count: r.viewCount,
              video_count: r.videoCount,
              keywords: r.keywords || null,
              uploads_playlist_id: r.uploadsPlaylistId || null,
              auto_links: r.autoLinks,
              last_synced_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,youtube_channel_id' }
          );
        }

        const row = {
          id: makeId('comp'),
          user_id: userId,
          channel_id: input.channelId,
          canonical_youtube_id: canonicalId,
          youtube_channel_id: r?.youtubeChannelId || null,
          name: (input.name.trim() || r?.title || 'Competitor').slice(0, 140),
          handle,
          url: (input.url ?? r?.url ?? '').trim(),
          avatar_url: r?.avatarUrl || null,
          uploads_playlist_id: r?.uploadsPlaylistId || null,
          subscriber_count: r?.subscriberCount ?? 0,
          hidden_subscriber_count: r?.hiddenSubscriberCount ?? false,
          total_views: r?.viewCount ?? 0,
          last_checked_at: r ? new Date().toISOString() : null,
        };
        const { data, error } = await client
          .from('competitors')
          .insert(row)
          .select()
          .single();
        if (error) throw error;
        return data as DbCompetitor;
      },

      async remove(id: string): Promise<void> {
        // Deletes only the competitor relationship row; canonical youtube_channels profile is preserved.
        const { error } = await client.from('competitors').delete().eq('id', id);
        if (error) throw error;
      },

      async getDetail(
        channelId: string,
        competitorId: string
      ): Promise<{ competitor: DbCompetitor; videos: DbCompetitorVideo[] } | null> {
        const { data: comp, error: compError } = await client
          .from('competitors')
          .select('*')
          .eq('channel_id', channelId)
          .eq('id', competitorId)
          .maybeSingle();
        if (compError) throw compError;
        if (!comp) return null;

        const { data: vids, error: vidError } = await client
          .from('competitor_videos')
          .select('*')
          .eq('competitor_id', competitorId)
          .order('outlier_score', { ascending: false });
        if (vidError) throw vidError;

        return {
          competitor: comp as DbCompetitor,
          videos: (vids ?? []) as DbCompetitorVideo[],
        };
      },
    },

    sharedLinks: {
      async getPublicShare(shareId: string): Promise<DbPublicShare | null> {
        const { data, error } = await client.rpc('get_public_share', {
          p_share_id: shareId,
        });
        if (error) throw error;
        const rows = (data ?? []) as DbPublicShare[];
        return rows[0] ?? null;
      },
    },
  };
}
