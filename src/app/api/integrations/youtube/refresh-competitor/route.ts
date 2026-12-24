import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  resolveYouTubeChannelServer,
  upsertCanonicalYouTubeChannel,
  YouTubeResolverError,
} from '@/lib/youtube/channelResolver';

/**
 * Refreshes a competitor's public channel profile and statistics (1 quota unit).
 * Updates the shared canonical youtube_channels profile without fetching video catalogues.
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    const { competitorId } = (await req.json().catch(() => ({}))) as {
      competitorId?: string;
    };
    if (!competitorId) {
      return NextResponse.json(
        { error: 'invalid_request', message: 'competitorId is required.' },
        { status: 400 }
      );
    }

    const { data: comp } = await supabase
      .from('competitors')
      .select('id, youtube_channel_id, handle, url')
      .eq('id', competitorId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!comp) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }

    const lookupTarget =
      (comp.youtube_channel_id as string | null) ||
      (comp.handle as string | null) ||
      (comp.url as string | null) ||
      '';

    const resolved = await resolveYouTubeChannelServer(lookupTarget);
    const canonicalId = await upsertCanonicalYouTubeChannel(supabase, user.id, resolved);
    const nowIso = new Date().toISOString();

    await supabase
      .from('competitors')
      .update({
        canonical_youtube_id: canonicalId,
        youtube_channel_id: resolved.youtubeChannelId,
        name: resolved.title,
        handle: resolved.handle,
        url: resolved.url,
        avatar_url: resolved.avatarUrl || null,
        uploads_playlist_id: resolved.uploadsPlaylistId || null,
        subscriber_count: resolved.subscriberCount,
        hidden_subscriber_count: resolved.hiddenSubscriberCount,
        total_views: resolved.viewCount,
        last_checked_at: nowIso,
      })
      .eq('id', comp.id)
      .eq('user_id', user.id);

    return NextResponse.json({
      ok: true,
      canonicalId,
      subscriberCount: resolved.subscriberCount,
      viewCount: resolved.viewCount,
      videoCount: resolved.videoCount,
      refreshedAt: nowIso,
    });
  } catch (err) {
    if (err instanceof YouTubeResolverError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status }
      );
    }
    return NextResponse.json(
      {
        error: 'refresh_failed',
        message: err instanceof Error ? err.message : 'Competitor refresh failed.',
      },
      { status: 500 }
    );
  }
}
