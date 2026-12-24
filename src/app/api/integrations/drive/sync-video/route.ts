import { NextResponse, type NextRequest } from 'next/server';
import { syncIdeaAndScriptToDrive } from '@/lib/drive/driveService';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const { videoId } = (await req.json().catch(() => ({}))) as {
    videoId?: string;
  };
  if (!videoId) {
    return NextResponse.json(
      { error: 'invalid_request', message: 'videoId is required.' },
      { status: 400 }
    );
  }

  try {
    const result = await syncIdeaAndScriptToDrive(supabase, user.id, videoId);
    return NextResponse.json({ ok: true, status: 'synced', ...result });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Google Drive sync failed.';
    await supabase
      .from('videos')
      .update({
        drive_sync_status: 'error',
        drive_sync_error: message.slice(0, 500),
      })
      .eq('id', videoId)
      .eq('user_id', user.id);

    return NextResponse.json(
      { ok: false, status: 'error', message },
      { status: 400 }
    );
  }
}
