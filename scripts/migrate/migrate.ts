import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  COLLECTION_TO_TABLE,
  DEFAULT_FIREBASE_PROJECT_ID,
  DEFAULT_FIRESTORE_DATABASE_ID,
  FIRESTORE_COLLECTIONS_ORDERED,
  loadEnvLocal,
  loadUidMap,
  type FirestoreCollectionName,
} from './config';
import { sha256, transformFirestoreDoc, type TransformContext } from './transform';

type Mode = '--audit' | '--dry-run' | '--initial-import' | '--resume' | '--reconcile';

const MIGRATE_DIR = path.resolve(import.meta.dirname);
const NEXT_APP_DIR = path.resolve(MIGRATE_DIR, '..', '..');
const CHECKPOINT_PATH = path.join(MIGRATE_DIR, '.migrate-checkpoint.json');
const ERROR_LOG_PATH = path.join(MIGRATE_DIR, '.migrate-errors.jsonl');
const UID_MAP_PATH = path.join(MIGRATE_DIR, 'uid-map.local.json');

interface CheckpointState {
  startedAt: string;
  updatedAt: string;
  completedIds: Record<string, string[]>;
}

function parseMode(): Mode {
  const arg = process.argv.find((a) =>
    ['--audit', '--dry-run', '--initial-import', '--resume', '--reconcile'].includes(a)
  );
  if (!arg) {
    console.error(
      'Usage: tsx scripts/migrate/migrate.ts <--audit | --dry-run | --initial-import | --resume | --reconcile>'
    );
    process.exit(1);
  }
  return arg as Mode;
}

function initFirebaseAdmin(): { db: Firestore; authUsers: Map<string, { email: string; emailVerified: boolean }> } {
  const saPath = (
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(MIGRATE_DIR, 'firebase-sa.local.json')
  ).trim();

  if (!fs.existsSync(saPath)) {
    throw new Error(
      `Firebase Service Account JSON not found at "${saPath}". Set FIREBASE_SERVICE_ACCOUNT_PATH or GOOGLE_APPLICATION_CREDENTIALS.`
    );
  }

  const serviceAccount = JSON.parse(fs.readFileSync(saPath, 'utf8')) as {
    project_id?: string;
  };
  const projectId = serviceAccount.project_id || DEFAULT_FIREBASE_PROJECT_ID;
  const databaseId = (process.env.FIREBASE_DATABASE_ID || DEFAULT_FIRESTORE_DATABASE_ID).trim();

  if (getApps().length === 0) {
    initializeApp({
      credential: cert(serviceAccount as never),
      projectId,
    });
  }

  const db = getFirestore(databaseId);
  return { db, authUsers: new Map() };
}

async function listFirebaseUsers(): Promise<
  Map<string, { email: string; emailVerified: boolean }>
> {
  const map = new Map<string, { email: string; emailVerified: boolean }>();
  const auth = getAuth();
  let pageToken: string | undefined;
  do {
    const res = await auth.listUsers(1000, pageToken);
    for (const u of res.users) {
      map.set(u.uid, {
        email: (u.email || '').toLowerCase(),
        emailVerified: u.emailVerified,
      });
    }
    pageToken = res.pageToken;
  } while (pageToken);
  return map;
}

function initSupabaseAdmin(): SupabaseClient {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url || !serviceKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in next-app/.env.local.'
    );
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function appendErrorLog(entry: Record<string, unknown>): void {
  fs.appendFileSync(
    ERROR_LOG_PATH,
    `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`,
    'utf8'
  );
}

function loadCheckpoint(): CheckpointState {
  if (fs.existsSync(CHECKPOINT_PATH)) {
    return JSON.parse(fs.readFileSync(CHECKPOINT_PATH, 'utf8')) as CheckpointState;
  }
  return {
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedIds: {},
  };
}

function saveCheckpoint(state: CheckpointState): void {
  state.updatedAt = new Date().toISOString();
  fs.writeFileSync(CHECKPOINT_PATH, JSON.stringify(state, null, 2), 'utf8');
}

async function runAudit(db: Firestore) {
  const fbUsers = await listFirebaseUsers();
  console.log(`\n=== PRE-MIGRATION AUDIT ===`);
  console.log(`Firebase Auth users: ${fbUsers.size}`);
  for (const [uid, info] of fbUsers.entries()) {
    console.log(
      `  - uid=${uid} email=${info.email || '(none)'} verified=${info.emailVerified}`
    );
  }

  const distinctUserIds = new Set<string>();
  const channelIds = new Set<string>();
  const videoChannelMap = new Map<string, string>();
  const competitorIds = new Set<string>();
  const invalidRecords: Array<{ collection: string; id: string; reason: string }> = [];

  for (const col of FIRESTORE_COLLECTIONS_ORDERED) {
    const snap = await db.collection(col).get();
    let maxBytes = 0;
    let totalBytes = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data() as Record<string, unknown>;
      const bytes = Buffer.byteLength(JSON.stringify(data), 'utf8');
      totalBytes += bytes;
      if (bytes > maxBytes) maxBytes = bytes;

      const userId = typeof data.userId === 'string' ? data.userId.trim() : '';
      if (!userId) {
        invalidRecords.push({ collection: col, id: docSnap.id, reason: 'Missing userId' });
      } else {
        distinctUserIds.add(userId);
      }

      if (col === 'channels') channelIds.add(docSnap.id);
      if (col === 'videos') {
        const chId = typeof data.channelId === 'string' ? data.channelId.trim() : '';
        if (!channelIds.has(chId)) {
          invalidRecords.push({
            collection: col,
            id: docSnap.id,
            reason: `Orphaned channelId=${chId}`,
          });
        }
        videoChannelMap.set(docSnap.id, chId);
      }
      if (col === 'competitors') {
        const chId = typeof data.channelId === 'string' ? data.channelId.trim() : '';
        if (!channelIds.has(chId)) {
          invalidRecords.push({
            collection: col,
            id: docSnap.id,
            reason: `Orphaned channelId=${chId}`,
          });
        }
        competitorIds.add(docSnap.id);
      }
      if (col === 'competitorVideos') {
        const compId = typeof data.competitorId === 'string' ? data.competitorId.trim() : '';
        if (!competitorIds.has(compId)) {
          invalidRecords.push({
            collection: col,
            id: docSnap.id,
            reason: `Orphaned competitorId=${compId}`,
          });
        }
      }
    }

    const avgBytes = snap.size > 0 ? Math.round(totalBytes / snap.size) : 0;
    console.log(
      `Collection ${col.padEnd(18)} | count=${String(snap.size).padStart(4)} | avg=${avgBytes}B | max=${maxBytes}B`
    );
  }

  console.log(`\nDistinct userIds in Firestore docs: ${distinctUserIds.size}`);
  console.log(`Potential invalid/orphaned records: ${invalidRecords.length}`);
  for (const inv of invalidRecords.slice(0, 25)) {
    console.log(`  ! [${inv.collection}] ${inv.id}: ${inv.reason}`);
  }
}

async function runImportOrDryRun(db: Firestore, mode: '--dry-run' | '--initial-import' | '--resume') {
  const isDryRun = mode === '--dry-run';
  const uidMap = loadUidMap(UID_MAP_PATH);
  if (Object.keys(uidMap).length === 0) {
    console.warn(
      `Warning: ${UID_MAP_PATH} is empty or missing. All documents will report as unmapped UIDs.`
    );
  }

  const supabase = isDryRun ? null : initSupabaseAdmin();
  const checkpoint =
    mode === '--resume'
      ? loadCheckpoint()
      : {
          startedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          completedIds: {},
        };

  const ctx: TransformContext = {
    uidMap,
    validChannelIds: new Set<string>(),
    videoChannelMap: new Map<string, string>(),
    validCompetitorIds: new Set<string>(),
  };

  console.log(`\n=== ${mode.toUpperCase()} ===`);

  for (const col of FIRESTORE_COLLECTIONS_ORDERED) {
    const table = COLLECTION_TO_TABLE[col];
    const snap = await db.collection(col).get();
    const completedSet = new Set(checkpoint.completedIds[col] ?? []);
    const seenIds = new Set<string>();

    let transformedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    const batchRows: Record<string, unknown>[] = [];

    for (const docSnap of snap.docs) {
      if (seenIds.has(docSnap.id)) {
        skippedCount += 1;
        continue;
      }
      seenIds.add(docSnap.id);

      const raw = docSnap.data() as Record<string, unknown>;
      if (col === 'channels') ctx.validChannelIds.add(docSnap.id);
      if (col === 'videos') {
        ctx.videoChannelMap.set(
          docSnap.id,
          typeof raw.channelId === 'string' ? raw.channelId.trim() : ''
        );
      }
      if (col === 'competitors') ctx.validCompetitorIds.add(docSnap.id);

      if (mode === '--resume' && completedSet.has(docSnap.id)) {
        skippedCount += 1;
        continue;
      }

      const outcome = transformFirestoreDoc(col, docSnap.id, raw, ctx);
      if (!outcome.ok || !outcome.row) {
        errorCount += 1;
        appendErrorLog({
          mode,
          collection: col,
          id: docSnap.id,
          reason: outcome.reason ?? 'Transform failed',
        });
        continue;
      }

      transformedCount += 1;
      batchRows.push(outcome.row);
    }

    if (!isDryRun && supabase && batchRows.length > 0) {
      const CHUNK = 100;
      for (let i = 0; i < batchRows.length; i += CHUNK) {
        const chunk = batchRows.slice(i, i + CHUNK);
        const { error } = await supabase
          .from(table)
          .upsert(chunk, { onConflict: 'id' });
        if (error) {
          errorCount += chunk.length;
          appendErrorLog({
            mode,
            collection: col,
            table,
            reason: error.message,
          });
        } else {
          const list = checkpoint.completedIds[col] ?? [];
          for (const row of chunk) {
            list.push(String(row.id));
          }
          checkpoint.completedIds[col] = list;
          saveCheckpoint(checkpoint);
        }
      }
    }

    console.log(
      `${col.padEnd(18)} -> ${table.padEnd(18)} | source=${snap.size} ready=${transformedCount} skipped=${skippedCount} errors=${errorCount}`
    );
  }
}

async function runReconcile(db: Firestore) {
  const supabase = initSupabaseAdmin();
  console.log(`\n=== RECONCILIATION REPORT ===`);

  for (const col of FIRESTORE_COLLECTIONS_ORDERED) {
    const table = COLLECTION_TO_TABLE[col];
    const snap = await db.collection(col).get();
    const { count, error } = await supabase
      .from(table)
      .select('id', { count: 'exact', head: true });

    if (error) {
      console.error(`ERROR querying ${table}: ${error.message}`);
      continue;
    }

    const match = snap.size === (count ?? 0) ? 'MATCH' : 'DIFF';
    console.log(
      `${table.padEnd(18)} | Firestore=${String(snap.size).padStart(4)} | Supabase=${String(count ?? 0).padStart(4)} | ${match}`
    );
  }

  // Verify Script Content SHA-256 Hashes
  const scriptSnap = await db.collection('scriptVersions').get();
  const { data: sbScripts } = await supabase
    .from('script_versions')
    .select('id, body');
  const sbScriptMap = new Map(
    (sbScripts ?? []).map((r: { id: string; body: string }) => [r.id, sha256(r.body ?? '')])
  );

  let scriptMismatches = 0;
  for (const docSnap of scriptSnap.docs) {
    const body = typeof docSnap.data().body === 'string' ? docSnap.data().body : '';
    const srcHash = sha256(body);
    if (sbScriptMap.get(docSnap.id) !== srcHash) {
      scriptMismatches += 1;
    }
  }
  console.log(
    `\nScript content SHA-256 verification: ${scriptSnap.size} checked, ${scriptMismatches} mismatches`
  );

  // Verify Shared Links Snapshot Integrity
  const shareSnap = await db.collection('sharedLinks').get();
  const { data: sbShares } = await supabase
    .from('shared_links')
    .select('id, title, revoked, expires_at_ms');
  const sbShareMap = new Map(
    (sbShares ?? []).map((r: { id: string; title: string; revoked: boolean; expires_at_ms: number }) => [r.id, r])
  );
  let shareMismatches = 0;
  for (const docSnap of shareSnap.docs) {
    const d = docSnap.data();
    const target = sbShareMap.get(docSnap.id);
    if (!target || target.title !== d.title || target.revoked !== (d.revoked === true)) {
      shareMismatches += 1;
    }
  }
  console.log(
    `Shared link snapshot verification: ${shareSnap.size} checked, ${shareMismatches} mismatches`
  );
}

async function main() {
  loadEnvLocal(NEXT_APP_DIR);
  const mode = parseMode();
  const { db } = initFirebaseAdmin();

  if (mode === '--audit') {
    await runAudit(db);
  } else if (mode === '--reconcile') {
    await runReconcile(db);
  } else {
    await runImportOrDryRun(db, mode);
  }
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
