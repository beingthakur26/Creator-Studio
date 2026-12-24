import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_FIREBASE_PROJECT_ID = 'independent-archery-vmbw7';
export const DEFAULT_FIRESTORE_DATABASE_ID =
  'ai-studio-channelstudio-eb7b4eb8-ad11-4d03-b24c-1c823713d645';

export const FIRESTORE_COLLECTIONS_ORDERED = [
  'channels',
  'videos',
  'scriptVersions',
  'thumbnails',
  'assets',
  'competitors',
  'competitorVideos',
  'channelSnapshots',
  'tasks',
  'activityLogs',
  'importBatches',
  'channelNotes',
  'videoReviews',
  'sharedLinks',
] as const;

export type FirestoreCollectionName = (typeof FIRESTORE_COLLECTIONS_ORDERED)[number];

export const COLLECTION_TO_TABLE: Record<FirestoreCollectionName, string> = {
  channels: 'channels',
  videos: 'videos',
  scriptVersions: 'script_versions',
  thumbnails: 'thumbnails',
  assets: 'assets',
  competitors: 'competitors',
  competitorVideos: 'competitor_videos',
  channelSnapshots: 'channel_snapshots',
  tasks: 'tasks',
  activityLogs: 'activity_logs',
  importBatches: 'import_batches',
  channelNotes: 'channel_notes',
  videoReviews: 'video_reviews',
  sharedLinks: 'shared_links',
};

export function loadEnvLocal(nextAppDir: string): void {
  const envPath = path.join(nextAppDir, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

export function loadUidMap(uidMapPath: string): Record<string, string> {
  if (!fs.existsSync(uidMapPath)) {
    return {};
  }
  const raw = JSON.parse(fs.readFileSync(uidMapPath, 'utf8')) as unknown;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`Invalid UID map JSON at ${uidMapPath}`);
  }
  const result: Record<string, string> = {};
  for (const [fbUid, sbUuid] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof sbUuid === 'string' && sbUuid.trim()) {
      result[fbUid.trim()] = sbUuid.trim();
    }
  }
  return result;
}
