# Phase 7 — Firebase to Supabase Data Migration Runbook

## 1. Prerequisites (Local & Never Committed)

1. Generate a read-only **Firebase Admin Service Account JSON** in Firebase Console (`independent-archery-vmbw7` → Project Settings → Service accounts → Generate new private key).
2. Save it outside Git (or as `scripts/migrate/firebase-sa.local.json`, which is gitignored) and set:
   ```powershell
   $env:FIREBASE_SERVICE_ACCOUNT_PATH="C:\path\to\firebase-sa.local.json"
   ```
3. Ensure `.env.local` at the repository root contains `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

## 2. Explicit Identity Mapping & Verified Legacy Account-Claim Procedure

- **Never** automatically claim Firestore records using an unverified email address.
- Create `scripts/migrate/uid-map.local.json` mapping verified Firebase UIDs to verified Supabase UUIDs:
  ```json
  {
    "<firebase_uid>": "<supabase_uuid>"
  }
  ```
- **Legacy Google Sign-In Users:**
  1. User signs up / verifies ownership in Supabase Auth (`email_verified = true`).
  2. Operator verifies the Firebase Auth `uid` and `email_verified: true` from Firebase Admin export during `--audit`.
  3. Only after both identities are verified is the `(firebase_uid -> supabase_uuid)` pair added to `uid-map.local.json`.

## 3. Execution Order

```powershell
cd C:\Users\singh\Desktop\Creator-Studio-Local

# 1. Read-only Pre-Migration Audit (no Supabase writes)
npm run migrate:audit

# 2. Dry-Run (transforms, checks UID map & FKs, no Supabase writes)
npm run migrate:dry-run

# 3. Initial Import (requires explicit user approval)
npm run migrate:import

# 4. Resume if interrupted (uses .migrate-checkpoint.json)
npm run migrate:resume

# 5. Reconcile counts, per-user totals, FKs, script SHA-256 hashes & shared links
npm run migrate:reconcile
```

## 4. Rollback Procedure

- **Firebase remains completely untouched** throughout Phase 7 (read-only Firestore reads only).
- If any imported batch in Supabase needs to be rolled back:
  1. Keep the legacy root Vite + Firebase app active.
  2. Truncate or delete migrated rows by `user_id` in the development Supabase database (`delete from public.channels where user_id = '<supabase_uuid>';` cascades to child tables).
  3. Remove `.migrate-checkpoint.json` before re-running `--initial-import`.
