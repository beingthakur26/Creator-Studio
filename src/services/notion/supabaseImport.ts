import type { SupabaseClient } from '@supabase/supabase-js';
import type { DbVideo } from '@/data/supabase/repositories';
import {
  NOTION_TEMPLATE_VERSION,
  type ImportPlan,
  type PlannedChannelNoteData,
  type PlannedScriptData,
  type PlannedVideoData,
} from '@/lib/notion/notionTemplateV1';
import type { Video } from '@/lib/notion/notionTypes';

export interface ImportBatchRecord {
  id: string;
  channel_id: string;
  file_name: string;
  template_version: string;
  status: 'applied' | 'undone';
  counts: Record<string, number>;
  merged_before: Array<{
    collection: 'videos';
    id: string;
    before: Record<string, unknown>;
  }>;
  applied_at: string | null;
  undone_at: string | null;
  created_at: string;
}

export interface ApplyNotionImportResult {
  batchId: string;
  createdVideoIds: string[];
  mergedVideoIds: string[];
  createdScriptCount: number;
  createdNoteCount: number;
  errors: string[];
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export function dbVideosToAnalyzerVideos(rows: DbVideo[]): Video[] {
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    channelId: r.channel_id,
    title: r.title || r.working_title,
    titleOptions: [],
    summary: r.summary ?? undefined,
    description: r.description,
    stage: r.stage,
    priority: 'med',
    publishAt: r.publish_at ?? undefined,
    publishedAt: r.published_at ?? undefined,
    tags: [],
    checklist: {
      scriptDone: false,
      thumbnailDone: false,
      videoFileLinked: false,
      titleFinal: false,
      descriptionDone: false,
      tagsDone: false,
      uploadScheduled: false,
    },
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function applyNotionImportToSupabase(
  client: SupabaseClient,
  params: {
    channelId: string;
    fileName: string;
    plan: ImportPlan;
    selectedIds: Set<string>;
  }
): Promise<ApplyNotionImportResult> {
  const {
    data: { user },
    error: authErr,
  } = await client.auth.getUser();
  if (authErr || !user) {
    throw new Error('Sign in required to apply Notion import.');
  }

  const batchId = makeId('imp');
  const nowIso = new Date().toISOString();
  const createdVideoIds: string[] = [];
  const mergedVideoIds: string[] = [];
  const mergedBefore: ImportBatchRecord['merged_before'] = [];
  const errors: string[] = [];
  let createdScriptCount = 0;
  let createdNoteCount = 0;

  const selectedItems = params.plan.items.filter(
    (item) => params.selectedIds.has(item.id) && item.action !== 'skip'
  );

  // Map planned video key & title to real created video ID so scripts can attach
  const keyToVideoId = new Map<string, string>();
  const titleToVideoId = new Map<string, string>();

  // 1. Videos (create & merge)
  for (const item of selectedItems) {
    if (item.destination !== 'videos' || !item.videoData) continue;
    const data: PlannedVideoData = item.videoData;

    if (item.action === 'create') {
      const videoId = makeId('vid');
      const titleText = (data.title || 'Untitled Idea').slice(0, 200);
      const { error } = await client.from('videos').insert({
        id: videoId,
        user_id: user.id,
        channel_id: params.channelId,
        working_title: titleText,
        title: titleText,
        hook: data.hook ?? null,
        angle: data.angle ?? null,
        target_length: data.targetLength ?? null,
        format: data.format ?? null,
        reference_url: data.referenceUrl ?? null,
        research_links: data.researchLinks ?? [],
        stage: data.stage,
        priority: data.priority ?? 'med',
        publish_at: data.publishAt || null,
        published_at: data.publishedAt || null,
        youtube_url: data.youtubeUrl ?? null,
        tags: data.tags ?? [],
        description: '',
        edit_notes: data.editNotes ?? '',
        batch_tag: data.batchTag ?? null,
        notes: data.notes ?? '',
        pillar: data.pillar ?? null,
        source: 'notion',
        import_batch_id: batchId,
        notion_hash: data.notionHash,
        is_archived: false,
      });

      if (error) {
        errors.push(`Video "${titleText}": ${error.message}`);
      } else {
        createdVideoIds.push(videoId);
        keyToVideoId.set(data.key, videoId);
        titleToVideoId.set(titleText.toLowerCase(), videoId);
      }
    } else if (item.action === 'merge') {
      const existingId = data.matchedExistingVideoId || item.duplicateMatch?.videoId;
      if (!existingId) continue;

      const { data: existing } = await client
        .from('videos')
        .select('id, notes, publish_at, stage')
        .eq('id', existingId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (existing) {
        mergedBefore.push({
          collection: 'videos',
          id: existing.id as string,
          before: existing as Record<string, unknown>,
        });

        const patch: Record<string, unknown> = {};
        if (!existing.notes && data.notes) patch.notes = data.notes;
        if (!existing.publish_at && data.publishAt) patch.publish_at = data.publishAt;

        if (Object.keys(patch).length > 0) {
          const { error } = await client
            .from('videos')
            .update(patch)
            .eq('id', existing.id)
            .eq('user_id', user.id);
          if (error) {
            errors.push(`Merge "${data.title}": ${error.message}`);
          } else {
            mergedVideoIds.push(existing.id as string);
          }
        }
        keyToVideoId.set(data.key, existing.id as string);
        titleToVideoId.set(data.title.toLowerCase(), existing.id as string);
      }
    }
  }

  // 2. Scripts
  for (const item of selectedItems) {
    if (item.destination !== 'scripts' || !item.scriptData) continue;
    const data: PlannedScriptData = item.scriptData;
    const targetVideoId =
      data.existingVideoId ||
      (data.videoKey ? keyToVideoId.get(data.videoKey) : undefined) ||
      titleToVideoId.get((data.videoTitle || '').toLowerCase()) ||
      titleToVideoId.get((data.title || '').toLowerCase());

    if (!targetVideoId) {
      errors.push(`Script "${data.label || item.title}": no matched video in batch.`);
      continue;
    }

    const { data: existingVers } = await client
      .from('script_versions')
      .select('version')
      .eq('video_id', targetVideoId)
      .order('version', { ascending: false })
      .limit(1);

    const nextVer = ((existingVers?.[0]?.version as number | undefined) ?? 0) + 1;
    const { error } = await client.from('script_versions').insert({
      id: makeId('scr'),
      user_id: user.id,
      video_id: targetVideoId,
      version: nextVer,
      body: data.body,
      source: 'notion',
      label: (data.label || 'Notion import').slice(0, 120),
      import_batch_id: batchId,
      notion_hash: data.notionHash,
    });

    if (error) {
      errors.push(`Script "${item.title}": ${error.message}`);
    } else {
      createdScriptCount += 1;
    }
  }

  // 3. Channel Notes (unmapped pages / extra content preserved)
  for (const item of selectedItems) {
    if (item.destination !== 'channel_notes' || !item.noteData) continue;
    const data: PlannedChannelNoteData = item.noteData;
    const { error } = await client.from('channel_notes').insert({
      id: makeId('note'),
      user_id: user.id,
      channel_id: params.channelId,
      title: (data.title || 'Notion Note').slice(0, 200),
      body: data.body,
      tags: data.tags ?? [],
      source: 'notion',
      import_batch_id: batchId,
      notion_hash: null,
    });
    if (error) {
      errors.push(`Note "${data.title}": ${error.message}`);
    } else {
      createdNoteCount += 1;
    }
  }

  // 4. Persist import_batches record for safe undo
  const { error: batchErr } = await client.from('import_batches').insert({
    id: batchId,
    user_id: user.id,
    channel_id: params.channelId,
    file_name: params.fileName.slice(0, 200),
    template_version: NOTION_TEMPLATE_VERSION,
    status: 'applied',
    counts: {
      createdVideos: createdVideoIds.length,
      mergedVideos: mergedVideoIds.length,
      createdScripts: createdScriptCount,
      createdNotes: createdNoteCount,
      errors: errors.length,
    },
    merged_before: mergedBefore,
    applied_at: nowIso,
  });

  if (batchErr) {
    errors.push(`Batch log: ${batchErr.message}`);
  }

  return {
    batchId,
    createdVideoIds,
    mergedVideoIds,
    createdScriptCount,
    createdNoteCount,
    errors,
  };
}

export async function listImportBatches(
  client: SupabaseClient,
  channelId: string
): Promise<ImportBatchRecord[]> {
  const { data, error } = await client
    .from('import_batches')
    .select('*')
    .eq('channel_id', channelId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data ?? []) as ImportBatchRecord[];
}

export async function undoNotionImportBatch(
  client: SupabaseClient,
  channelId: string,
  batchId: string
): Promise<void> {
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) throw new Error('Sign in required.');

  const { data: batch, error: fetchErr } = await client
    .from('import_batches')
    .select('*')
    .eq('id', batchId)
    .eq('channel_id', channelId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (fetchErr || !batch) {
    throw new Error('Import batch not found.');
  }
  if (batch.status === 'undone') {
    throw new Error('This import batch has already been undone.');
  }

  // 1. Restore merged videos
  const merged = (batch.merged_before ?? []) as ImportBatchRecord['merged_before'];
  for (const entry of merged) {
    if (entry.collection === 'videos' && entry.id && entry.before) {
      const { summary, description, notes, publish_at } = entry.before;
      await client
        .from('videos')
        .update({ summary, description, notes, publish_at })
        .eq('id', entry.id)
        .eq('user_id', user.id);
    }
  }

  // 2. Delete created script_versions, channel_notes, and videos
  await client
    .from('script_versions')
    .delete()
    .eq('import_batch_id', batchId)
    .eq('user_id', user.id);

  await client
    .from('channel_notes')
    .delete()
    .eq('import_batch_id', batchId)
    .eq('user_id', user.id);

  await client
    .from('videos')
    .delete()
    .eq('import_batch_id', batchId)
    .eq('channel_id', channelId)
    .eq('user_id', user.id);

  // 3. Mark batch undone
  await client
    .from('import_batches')
    .update({
      status: 'undone',
      undone_at: new Date().toISOString(),
    })
    .eq('id', batchId)
    .eq('user_id', user.id);
}

