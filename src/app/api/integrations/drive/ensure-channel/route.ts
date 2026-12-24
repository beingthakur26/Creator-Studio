import { NextResponse, type NextRequest } from 'next/server';
import { ensureChannelDriveFolders } from '@/lib/drive/driveService';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    const { channelId } = (await req.json().catch(() => ({}))) as {
      channelId?: string;
    };
    if (!channelId) {
      return NextResponse.json(
        { error: 'invalid_request', message: 'channelId is required.' },
        { status: 400 }
      );
    }

    const result = await ensureChannelDriveFolders(supabase, user.id, channelId);
    return NextResponse.json({
      ok: true,
      channelFolderId: result.channelFolderId,
      channelFolderUrl: result.channelFolderUrl,
      subfolders: result.subfolders,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'drive_error',
        message: err instanceof Error ? err.message : 'Failed to organize channel Drive folders.',
      },
      { status: 400 }
    );
  }
}
