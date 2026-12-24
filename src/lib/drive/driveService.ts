import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getValidGoogleAccessToken } from '@/lib/integrations/googleOAuth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface ChannelDriveSubfolders {
  ideas?: string;
  scripts?: string;
  assets?: string;
  exports?: string;
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function slugifyDriveFileName(title: string, fallback = 'untitled'): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  return cleaned || fallback;
}

async function verifyFolderExists(
  accessToken: string,
  folderId: string
): Promise<{ id: string; webViewLink: string } | null> {
  const url = `${DRIVE_FILES_API}/${encodeURIComponent(folderId)}?fields=id,trashed,webViewLink`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as {
    id?: string;
    trashed?: boolean;
    webViewLink?: string;
  } | null;
  if (!data?.id || data.trashed) return null;
  return {
    id: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/drive/folders/${data.id}`,
  };
}

/**
 * Idempotently finds or creates a folder in Google Drive under an optional parentId.
 */
export async function findOrCreateDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<{ id: string; webViewLink: string }> {
  const qParts = [
    'trashed = false',
    `mimeType = '${FOLDER_MIME}'`,
    `name = '${escapeDriveQuery(name)}'`,
  ];
  if (parentId) {
    qParts.push(`'${escapeDriveQuery(parentId)}' in parents`);
  } else {
    qParts.push(`'root' in parents`);
  }

  const searchUrl = new URL(DRIVE_FILES_API);
  searchUrl.searchParams.set('q', qParts.join(' and '));
  searchUrl.searchParams.set('pageSize', '1');
  searchUrl.searchParams.set('fields', 'files(id,name,webViewLink)');

  const searchRes = await fetch(searchUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (searchRes.ok) {
    const searchData = (await searchRes.json().catch(() => ({}))) as {
      files?: Array<{ id?: string; webViewLink?: string }>;
    };
    const existing = searchData.files?.[0];
    if (existing?.id) {
      return {
        id: existing.id,
        webViewLink:
          existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
      };
    }
  }

  const createRes = await fetch(`${DRIVE_FILES_API}?fields=id,name,webViewLink`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: name.slice(0, 120),
      mimeType: FOLDER_MIME,
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });

  const created = (await createRes.json().catch(() => ({}))) as {
    id?: string;
    webViewLink?: string;
    error?: { message?: string };
  };

  if (!createRes.ok || !created.id) {
    throw new Error(created.error?.message || `Failed to create Drive folder "${name}".`);
  }

  return {
    id: created.id,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

/**
 * Ensures Google Drive/Creator Studio/Channels exists once per user account.
 */
export async function ensureRootDriveFolders(userId: string): Promise<{
  accessToken: string;
  rootFolderId: string;
  rootFolderUrl: string;
  channelsFolderId: string;
}> {
  const { accessToken } = await getValidGoogleAccessToken(userId);
  const admin = createSupabaseAdminClient();

  const { data: integration } = await admin
    .from('google_integrations')
    .select('root_folder_id, root_folder_url, channels_folder_id')
    .eq('user_id', userId)
    .maybeSingle();

  let rootId = (integration?.root_folder_id as string | null) ?? null;
  let rootUrl = (integration?.root_folder_url as string | null) ?? null;
  let channelsId = (integration?.channels_folder_id as string | null) ?? null;

  if (rootId) {
    const verified = await verifyFolderExists(accessToken, rootId);
    if (!verified) rootId = null;
    else rootUrl = verified.webViewLink;
  }

  if (!rootId) {
    const rootFolder = await findOrCreateDriveFolder(accessToken, 'Creator Studio');
    rootId = rootFolder.id;
    rootUrl = rootFolder.webViewLink;
  }

  if (channelsId) {
    const verified = await verifyFolderExists(accessToken, channelsId);
    if (!verified) channelsId = null;
  }

  if (!channelsId) {
    const channelsFolder = await findOrCreateDriveFolder(accessToken, 'Channels', rootId);
    channelsId = channelsFolder.id;
  }

  await admin
    .from('google_integrations')
    .update({
      root_folder_id: rootId,
      root_folder_url: rootUrl,
      channels_folder_id: channelsId,
    })
    .eq('user_id', userId);

  return {
    accessToken,
    rootFolderId: rootId,
    rootFolderUrl: rootUrl || `https://drive.google.com/drive/folders/${rootId}`,
    channelsFolderId: channelsId,
  };
}

/**
 * Ensures Creator Studio/Channels/<Channel Name>/{Ideas,Scripts,Assets,Exports}
 * exist idempotently and stores their IDs on public.channels.
 */
export async function ensureChannelDriveFolders(
  supabase: SupabaseClient,
  userId: string,
  channelId: string
): Promise<{
  accessToken: string;
  channelFolderId: string;
  channelFolderUrl: string;
  subfolders: Required<ChannelDriveSubfolders>;
}> {
  const { data: channel, error } = await supabase
    .from('channels')
    .select('id, name, drive_folder_id, drive_folder_url, drive_subfolders')
    .eq('id', channelId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !channel) {
    throw new Error('Channel not found.');
  }

  const { accessToken, channelsFolderId } = await ensureRootDriveFolders(userId);

  let channelFolderId = (channel.drive_folder_id as string | null) ?? null;
  let channelFolderUrl = (channel.drive_folder_url as string | null) ?? null;

  if (channelFolderId) {
    const verified = await verifyFolderExists(accessToken, channelFolderId);
    if (!verified) channelFolderId = null;
    else channelFolderUrl = verified.webViewLink;
  }

  if (!channelFolderId) {
    const folder = await findOrCreateDriveFolder(
      accessToken,
      String(channel.name || 'Channel'),
      channelsFolderId
    );
    channelFolderId = folder.id;
    channelFolderUrl = folder.webViewLink;
  }

  const existingSubs = (channel.drive_subfolders ?? {}) as ChannelDriveSubfolders;

  const ensureSub = async (
    currentId: string | undefined,
    folderName: string
  ): Promise<string> => {
    if (currentId) {
      const ok = await verifyFolderExists(accessToken, currentId);
      if (ok) return ok.id;
    }
    const created = await findOrCreateDriveFolder(accessToken, folderName, channelFolderId!);
    return created.id;
  };

  const [ideas, scripts, assets, exportsId] = await Promise.all([
    ensureSub(existingSubs.ideas, 'Ideas'),
    ensureSub(existingSubs.scripts, 'Scripts'),
    ensureSub(existingSubs.assets, 'Assets'),
    ensureSub(existingSubs.exports, 'Exports'),
  ]);

  const subfolders: Required<ChannelDriveSubfolders> = {
    ideas,
    scripts,
    assets,
    exports: exportsId,
  };

  await supabase
    .from('channels')
    .update({
      drive_folder_id: channelFolderId,
      drive_folder_url:
        channelFolderUrl || `https://drive.google.com/drive/folders/${channelFolderId}`,
      drive_subfolders: subfolders,
    })
    .eq('id', channelId)
    .eq('user_id', userId);

  return {
    accessToken,
    channelFolderId,
    channelFolderUrl:
      channelFolderUrl || `https://drive.google.com/drive/folders/${channelFolderId}`,
    subfolders,
  };
}

/**
 * Idempotently creates or updates a Markdown file in Google Drive.
 */
async function upsertDriveMarkdownFile(
  accessToken: string,
  params: {
    fileId?: string | null;
    fileName: string;
    parentFolderId: string;
    content: string;
  }
): Promise<{ id: string; webViewLink: string }> {
  if (params.fileId) {
    const patchRes = await fetch(
      `${DRIVE_UPLOAD_API}/${encodeURIComponent(params.fileId)}?uploadType=media&fields=id,webViewLink`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'text/markdown; charset=utf-8',
        },
        body: params.content,
      }
    );
    if (patchRes.ok) {
      const updated = (await patchRes.json()) as { id?: string; webViewLink?: string };
      if (updated.id) {
        return {
          id: updated.id,
          webViewLink:
            updated.webViewLink || `https://drive.google.com/file/d/${updated.id}/view`,
        };
      }
    }
  }

  const boundary = `cs_md_${Date.now()}`;
  const metadata = JSON.stringify({
    name: params.fileName,
    mimeType: 'text/markdown',
    parents: [params.parentFolderId],
  });
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: text/markdown; charset=UTF-8\r\n\r\n` +
    `${params.content}\r\n` +
    `--${boundary}--`;

  const createRes = await fetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,webViewLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  const created = (await createRes.json().catch(() => ({}))) as {
    id?: string;
    webViewLink?: string;
    error?: { message?: string };
  };

  if (!createRes.ok || !created.id) {
    throw new Error(created.error?.message || `Failed to upload "${params.fileName}" to Drive.`);
  }

  return {
    id: created.id,
    webViewLink: created.webViewLink || `https://drive.google.com/file/d/${created.id}/view`,
  };
}

/**
 * Synchronizes an idea and its latest script version to the channel's Drive folders.
 */
export async function syncIdeaAndScriptToDrive(
  supabase: SupabaseClient,
  userId: string,
  videoId: string
): Promise<{
  driveIdeaFileId: string;
  driveIdeaFileUrl: string;
  driveScriptFileId: string | null;
  driveScriptFileUrl: string | null;
  syncedAt: string;
}> {
  const { data: video, error: vidError } = await supabase
    .from('videos')
    .select(
      'id, channel_id, working_title, title, description, summary, stage, publish_at, drive_idea_file_id, drive_script_file_id'
    )
    .eq('id', videoId)
    .eq('user_id', userId)
    .maybeSingle();

  if (vidError || !video) {
    throw new Error('Idea not found.');
  }

  const { accessToken, subfolders } = await ensureChannelDriveFolders(
    supabase,
    userId,
    String(video.channel_id)
  );

  const { data: latestScripts } = await supabase
    .from('script_versions')
    .select('version, body, updated_at')
    .eq('video_id', video.id)
    .eq('user_id', userId)
    .order('version', { ascending: false })
    .limit(1);

  const latestScript = latestScripts?.[0] as
    | { version: number; body: string; updated_at: string }
    | undefined;

  const baseName = slugifyDriveFileName(
    String(video.working_title || video.title || video.id)
  );

  const ideaMarkdown = [
    `# ${video.working_title}`,
    '',
    video.title ? `**YouTube Title:** ${video.title}` : '',
    `**Stage:** ${video.stage}`,
    video.publish_at ? `**Planned Date:** ${video.publish_at}` : '',
    '',
    video.summary ? `## Summary\n${video.summary}\n` : '',
    video.description ? `## Description\n${video.description}\n` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const ideaFile = await upsertDriveMarkdownFile(accessToken, {
    fileId: (video.drive_idea_file_id as string | null) ?? null,
    fileName: `${baseName}.md`,
    parentFolderId: subfolders.ideas,
    content: ideaMarkdown,
  });

  let scriptFile: { id: string; webViewLink: string } | null = null;
  if (latestScript && latestScript.body.trim()) {
    scriptFile = await upsertDriveMarkdownFile(accessToken, {
      fileId: (video.drive_script_file_id as string | null) ?? null,
      fileName: `${baseName} - Script.md`,
      parentFolderId: subfolders.scripts,
      content: latestScript.body,
    });
  }

  const syncedAt = new Date().toISOString();
  await supabase
    .from('videos')
    .update({
      drive_idea_file_id: ideaFile.id,
      drive_idea_file_url: ideaFile.webViewLink,
      ...(scriptFile
        ? {
            drive_script_file_id: scriptFile.id,
            drive_script_file_url: scriptFile.webViewLink,
          }
        : {}),
      drive_sync_status: 'synced',
      drive_sync_error: null,
      drive_synced_at: syncedAt,
    })
    .eq('id', video.id)
    .eq('user_id', userId);

  return {
    driveIdeaFileId: ideaFile.id,
    driveIdeaFileUrl: ideaFile.webViewLink,
    driveScriptFileId: scriptFile?.id ?? null,
    driveScriptFileUrl: scriptFile?.webViewLink ?? null,
    syncedAt,
  };
}
