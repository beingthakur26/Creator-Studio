import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  resolveYouTubeChannelServer,
  upsertCanonicalYouTubeChannel,
  YouTubeResolverError,
} from '@/lib/youtube/channelResolver';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    const { channelId } = (await req.json().catch(() => ({}))) as { channelId?: string };
    if (!channelId) {
      return NextResponse.json(
        { error: 'invalid_request', message: 'channelId is required.' },
        { status: 400 }
      );
    }

    const { data: channel } = await supabase
      .from('channels')
      .select('id, handle, youtube_channel_id, url')
      .eq('id', channelId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!channel) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }

    const lookupTarget =
      (channel.youtube_channel_id as string | null) ||
      (channel.handle as string | null) ||
      (channel.url as string | null) ||
      '';

    const resolved = await resolveYouTubeChannelServer(lookupTarget);
    const canonicalId = await upsertCanonicalYouTubeChannel(supabase, user.id, resolved);
    const nowIso = new Date().toISOString();

    await supabase
      .from('channels')
      .update({
        canonical_youtube_id: canonicalId,
        youtube_channel_id: resolved.youtubeChannelId,
        uploads_playlist_id: resolved.uploadsPlaylistId || null,
        avatar_url: resolved.avatarUrl || null,
        banner_url: resolved.bannerUrl || null,
        description: resolved.description || null,
        country: resolved.country || null,
        channel_published_at: resolved.channelPublishedAt || null,
        keywords: resolved.keywords || null,
        auto_links: resolved.autoLinks,
        subscriber_count: resolved.subscriberCount,
        hidden_subscriber_count: resolved.hiddenSubscriberCount,
        view_count: resolved.viewCount,
        video_count: resolved.videoCount,
        last_synced_at: nowIso,
        stats: {
          subscribers: resolved.subscriberCount,
          totalViews: resolved.viewCount,
          videoCount: resolved.videoCount,
        },
      })
      .eq('id', channel.id)
      .eq('user_id', user.id);

    const today = nowIso.slice(0, 10);
    await supabase.from('channel_snapshots').upsert({
      id: `snap_${channel.id}_${today}`,
      user_id: user.id,
      channel_id: channel.id,
      snapshot_date: today,
      subscribers: resolved.subscriberCount,
      total_views: resolved.viewCount,
      video_count: resolved.videoCount,
    });

    return NextResponse.json({
      ok: true,
      youtubeChannelId: resolved.youtubeChannelId,
      subscribers: resolved.subscriberCount,
      totalViews: resolved.viewCount,
      videoCount: resolved.videoCount,
      syncedAt: nowIso,
    });
  } catch (err) {
    if (err instanceof YouTubeResolverError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: 'youtube_error', message: err instanceof Error ? err.message : 'Sync failed.' },
      { status: 500 }
    );
  }
}
