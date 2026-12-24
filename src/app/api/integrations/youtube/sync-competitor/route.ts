import { NextResponse, type NextRequest } from 'next/server';
import { scoreCompetitorVideos } from '@/data/competitorProvider';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const YT_API = 'https://www.googleapis.com/youtube/v3';

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    const apiKey = (process.env.YOUTUBE_API_KEY ?? '').trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error: 'youtube_not_configured',
          message: 'YOUTUBE_API_KEY is not configured in next-app/.env.local.',
        },
        { status: 503 }
      );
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
      .select('id, handle, youtube_channel_id')
      .eq('id', competitorId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!comp) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }

    // 1. Resolve channel + uploads playlist (1 quota unit)
    const chUrl = new URL(`${YT_API}/channels`);
    chUrl.searchParams.set('part', 'snippet,statistics,contentDetails');
    if (comp.youtube_channel_id) {
      chUrl.searchParams.set('id', String(comp.youtube_channel_id));
    } else {
      chUrl.searchParams.set('forHandle', String(comp.handle || '').replace(/^@/, ''));
    }
    chUrl.searchParams.set('key', apiKey);

    const chRes = await fetch(chUrl.toString());
    const chData = (await chRes.json().catch(() => ({}))) as {
      items?: Array<{
        id: string;
        snippet?: { title?: string; thumbnails?: { high?: { url?: string } } };
        statistics?: { subscriberCount?: string; viewCount?: string };
        contentDetails?: { relatedPlaylists?: { uploads?: string } };
      }>;
    };

    const chItem = chData.items?.[0];
    const uploadsId = chItem?.contentDetails?.relatedPlaylists?.uploads;
    if (!chItem || !uploadsId) {
      return NextResponse.json(
        { error: 'not_found', message: 'Could not resolve YouTube competitor channel.' },
        { status: 404 }
      );
    }

    // 2. Fetch up to 25 recent uploads (1 quota unit)
    const plUrl = new URL(`${YT_API}/playlistItems`);
    plUrl.searchParams.set('part', 'contentDetails');
    plUrl.searchParams.set('playlistId', uploadsId);
    plUrl.searchParams.set('maxResults', '25');
    plUrl.searchParams.set('key', apiKey);

    const plRes = await fetch(plUrl.toString());
    const plData = (await plRes.json().catch(() => ({}))) as {
      items?: Array<{ contentDetails?: { videoId?: string } }>;
    };
    const videoIds = (plData.items ?? [])
      .map((i) => i.contentDetails?.videoId)
      .filter((id): id is string => Boolean(id));

    if (videoIds.length === 0) {
      return NextResponse.json({ ok: true, syncedVideos: 0 });
    }

    // 3. Fetch video statistics (1 quota unit)
    const vidsUrl = new URL(`${YT_API}/videos`);
    vidsUrl.searchParams.set('part', 'snippet,statistics');
    vidsUrl.searchParams.set('id', videoIds.join(','));
    vidsUrl.searchParams.set('key', apiKey);

    const vidsRes = await fetch(vidsUrl.toString());
    const vidsData = (await vidsRes.json().catch(() => ({}))) as {
      items?: Array<{
        id: string;
        snippet?: { title?: string; publishedAt?: string; thumbnails?: { medium?: { url?: string } } };
        statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
      }>;
    };

    const rawVideos = (vidsData.items ?? []).map((v) => ({
      id: `cv_${comp.id}_${v.id}`,
      youtubeVideoId: v.id,
      title: (v.snippet?.title ?? 'Untitled').slice(0, 240),
      views: Number(v.statistics?.viewCount ?? 0) || 0,
      publishedAt: v.snippet?.publishedAt ?? new Date().toISOString(),
    }));

    const sortedByDate = [...rawVideos].sort(
      (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
    );
    const baseline = sortedByDate.slice(3, 23);
    const medianViews = computeMedian(
      (baseline.length > 0 ? baseline : sortedByDate).map((v) => v.views)
    );

    const scored = scoreCompetitorVideos(comp.id, medianViews, rawVideos);
    const nowIso = new Date().toISOString();

    await supabase
      .from('competitors')
      .update({
        youtube_channel_id: chItem.id,
        uploads_playlist_id: uploadsId,
        subscriber_count: Number(chItem.statistics?.subscriberCount ?? 0) || 0,
        total_views: Number(chItem.statistics?.viewCount ?? 0) || 0,
        median_views: medianViews,
        last_checked_at: nowIso,
      })
      .eq('id', comp.id)
      .eq('user_id', user.id);

    const rows = scored.slice(0, 15).map((v) => ({
      id: v.id,
      user_id: user.id,
      competitor_id: comp.id,
      youtube_video_id: v.youtubeVideoId,
      title: v.title,
      views: v.views,
      views_per_day: v.viewsPerDay,
      median_views: v.medianViews,
      published_at: v.publishedAt,
      outlier_score: v.outlierScore,
      is_outlier: v.isOutlier,
      is_trending: v.isTrending,
    }));

    if (rows.length > 0) {
      await supabase.from('competitor_videos').upsert(rows, { onConflict: 'id' });
    }

    return NextResponse.json({
      ok: true,
      medianViews,
      syncedVideos: rows.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: 'youtube_error', message: err instanceof Error ? err.message : 'Competitor sync failed.' },
      { status: 500 }
    );
  }
}
