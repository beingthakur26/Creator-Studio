import { NextResponse, type NextRequest } from 'next/server';
import { getValidGoogleAccessToken } from '@/lib/integrations/googleOAuth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const PRODUCTION_SUBFOLDERS = [
  'Research',
  'Scripts',
  'Voiceover',
  'Thumbnails',
  'Visual Assets',
  'Final Video',
] as const;

export async function GET(req: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    const { accessToken } = await getValidGoogleAccessToken(user.id);
    const parentId = req.nextUrl.searchParams.get('parentId')?.trim();
    const queryText = req.nextUrl.searchParams.get('q')?.trim();

    const parts = ['trashed = false'];
    if (parentId) {
      parts.push(`'${parentId.replace(/'/g, "\\'")}' in parents`);
    }
    if (queryText) {
      parts.push(`name contains '${queryText.replace(/'/g, "\\'")}'`);
    }

    const url = new URL(DRIVE_API);
    url.searchParams.set('q', parts.join(' and '));
    url.searchParams.set('pageSize', '25');
    url.searchParams.set('orderBy', 'folder,modifiedTime desc');
    url.searchParams.set(
      'fields',
      'files(id,name,mimeType,webViewLink,iconLink,thumbnailLink,modifiedTime)'
    );

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = (await res.json().catch(() => ({}))) as {
      files?: unknown[];
      error?: { message?: string };
    };

    if (!res.ok) {
      return NextResponse.json(
        { error: 'drive_error', message: data.error?.message || 'Google Drive request failed.' },
        { status: res.status }
      );
    }

    return NextResponse.json({ files: data.files ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: 'drive_error', message: err instanceof Error ? err.message : 'Drive error.' },
      { status: 400 }
    );
  }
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

    const { accessToken } = await getValidGoogleAccessToken(user.id);
    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      parentId?: string;
      scaffoldSubfolders?: boolean;
    };

    const folderName = (body.name ?? '').trim();
    if (!folderName) {
      return NextResponse.json(
        { error: 'invalid_request', message: 'Folder name is required.' },
        { status: 400 }
      );
    }

    const createRes = await fetch(`${DRIVE_API}?fields=id,name,webViewLink`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName.slice(0, 120),
        mimeType: FOLDER_MIME,
        ...(body.parentId ? { parents: [body.parentId] } : {}),
      }),
    });

    const folder = (await createRes.json().catch(() => ({}))) as {
      id?: string;
      name?: string;
      webViewLink?: string;
      error?: { message?: string };
    };

    if (!createRes.ok || !folder.id) {
      return NextResponse.json(
        { error: 'drive_error', message: folder.error?.message || 'Failed to create Drive folder.' },
        { status: createRes.status }
      );
    }

    if (body.scaffoldSubfolders) {
      await Promise.all(
        PRODUCTION_SUBFOLDERS.map((subName) =>
          fetch(DRIVE_API, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              name: subName,
              mimeType: FOLDER_MIME,
              parents: [folder.id],
            }),
          })
        )
      );
    }

    return NextResponse.json({ folder });
  } catch (err) {
    return NextResponse.json(
      { error: 'drive_error', message: err instanceof Error ? err.message : 'Drive error.' },
      { status: 400 }
    );
  }
}
