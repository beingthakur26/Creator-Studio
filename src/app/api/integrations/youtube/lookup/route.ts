import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  resolveYouTubeChannelServer,
  YouTubeResolverError,
} from '@/lib/youtube/channelResolver';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: 'unauthorized', message: 'Sign in required.' },
        { status: 401 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      input?: string;
      ownedChannelId?: string;
    };
    const rawInput = (body.input ?? '').trim();

    const resolved = await resolveYouTubeChannelServer(rawInput);

    // Check duplicate owned channel
    const { data: existingOwned } = await supabase
      .from('channels')
      .select('id, name')
      .eq('user_id', user.id)
      .eq('youtube_channel_id', resolved.youtubeChannelId)
      .maybeSingle();

    // Check duplicate competitor on specific owned channel if requested
    let alreadyCompetitor = false;
    if (body.ownedChannelId) {
      const { data: existingComp } = await supabase
        .from('competitors')
        .select('id')
        .eq('user_id', user.id)
        .eq('channel_id', body.ownedChannelId)
        .eq('youtube_channel_id', resolved.youtubeChannelId)
        .maybeSingle();
      alreadyCompetitor = Boolean(existingComp);
    }

    return NextResponse.json({
      channel: resolved,
      alreadyOwned: existingOwned
        ? { id: existingOwned.id as string, name: existingOwned.name as string }
        : null,
      alreadyCompetitor,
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
        error: 'lookup_failed',
        message: err instanceof Error ? err.message : 'YouTube lookup failed.',
      },
      { status: 500 }
    );
  }
}
