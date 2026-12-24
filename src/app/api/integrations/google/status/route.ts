import { NextResponse } from 'next/server';
import { getGoogleOAuthConfig } from '@/lib/integrations/googleOAuth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from('google_integrations')
    .select('google_email, scopes, expires_at_ms, root_folder_id, root_folder_url')
    .eq('user_id', user.id)
    .maybeSingle();

  const scopes = Array.isArray(data?.scopes) ? (data.scopes as string[]) : [];

  return NextResponse.json({
    oauthConfigured: getGoogleOAuthConfig().configured,
    aiConfigured: Boolean((process.env.GEMINI_API_KEY ?? '').trim()),
    youtubeApiConfigured: Boolean((process.env.YOUTUBE_API_KEY ?? '').trim()),
    connected: Boolean(data),
    googleEmail: (data?.google_email as string | null) ?? null,
    scopes,
    driveConnected: scopes.some((s) => s.includes('drive')),
    youtubeConnected: scopes.some((s) => s.includes('youtube') || s.includes('yt-analytics')),
    rootFolderId: (data?.root_folder_id as string | null) ?? null,
    rootFolderUrl: (data?.root_folder_url as string | null) ?? null,
  });
}
