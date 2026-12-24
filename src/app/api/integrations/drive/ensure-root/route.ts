import { NextResponse } from 'next/server';
import { ensureRootDriveFolders } from '@/lib/drive/driveService';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    const result = await ensureRootDriveFolders(user.id);
    return NextResponse.json({
      ok: true,
      rootFolderId: result.rootFolderId,
      rootFolderUrl: result.rootFolderUrl,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'drive_error',
        message: err instanceof Error ? err.message : 'Failed to initialize Drive root folder.',
      },
      { status: 400 }
    );
  }
}
