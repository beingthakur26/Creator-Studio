import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import { generateId } from '@/src/lib/utils';
import {
  diagnoseChannelUpdateFailure,
  isPermissionDeniedError,
  logPermissionDenied,
} from './firestoreDebug';

export function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Authentication required. Please sign in again.');
  }
  return uid;
}

export function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
    return new Date((val as { seconds: number }).seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function hydrateEntity<T>(id: string, data: DocumentData): T {
  return {
    ...data,
    id,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  } as T;
}

export async function listByUser<T>(collectionName: string, maxRows = 250): Promise<T[]> {
  const uid = requireUid();
  const q = query(
    collection(db, collectionName),
    where('userId', '==', uid),
    limit(maxRows)
  );
  try {
    const snap = await getDocsFromServer(q);
    return snap.docs.map((d) => hydrateEntity<T>(d.id, d.data()));
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (code === 'unavailable' || msg.includes('offline') || msg.includes('unavailable')) {
      try {
        const cached = await getDocs(q);
        return cached.docs.map((d) => hydrateEntity<T>(d.id, d.data()));
      } catch (fallbackError) {
        handleFirestoreError(fallbackError, OperationType.LIST, collectionName);
      }
    }
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function listByUserField<T>(
  collectionName: string,
  field: string,
  value: string,
  maxRows = 250
): Promise<T[]> {
  const uid = requireUid();
  try {
    const q = query(
      collection(db, collectionName),
      where('userId', '==', uid),
      where(field, '==', value),
      limit(maxRows)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => hydrateEntity<T>(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function getOwnedDoc<T>(collectionName: string, id: string): Promise<T | null> {
  requireUid();
  const path = `${collectionName}/${id}`;
  try {
    const snap = await getDoc(doc(db, collectionName, id));
    if (!snap.exists()) return null;
    return hydrateEntity<T>(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createOwnedDoc<T>(
  collectionName: string,
  prefix: string,
  data: Record<string, unknown>,
  explicitId?: string
): Promise<T> {
  const uid = requireUid();
  const id = explicitId || generateId(prefix);
  const path = `${collectionName}/${id}`;
  const clean = stripUndefined(data);
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = {
    ...clean,
    userId: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, collectionName, id), payload);
    return {
      ...clean,
      id,
      userId: uid,
      createdAt: nowIso,
      updatedAt: nowIso,
    } as T;
  } catch (error) {
    let summary: string | undefined;
    if (isPermissionDeniedError(error)) {
      summary = logPermissionDenied({
        collection: collectionName,
        documentId: id,
        operation: 'create',
        data: payload,
      }).summary;
    }
    handleFirestoreError(error, OperationType.CREATE, path, Object.keys(payload), summary);
  }
}

export async function updateOwnedDoc(
  collectionName: string,
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  const uid = requireUid();
  const path = `${collectionName}/${id}`;
  const clean = stripUndefined(patch);
  const payload: Record<string, unknown> = {
    ...clean,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, collectionName, id), payload);
  } catch (error) {
    let summary: string | undefined;
    if (isPermissionDeniedError(error)) {
      const diag =
        collectionName === 'channels'
          ? await diagnoseChannelUpdateFailure(db, id, payload, uid)
          : undefined;
      summary = logPermissionDenied({
        collection: collectionName,
        documentId: id,
        operation: 'update',
        data: payload,
        existingKeys: diag?.existingKeys,
        ruleChecksFailed: diag?.ruleChecksFailed,
      }).summary;
    }
    handleFirestoreError(error, OperationType.UPDATE, path, Object.keys(payload), summary);
  }
}

export async function deleteOwnedDoc(collectionName: string, id: string): Promise<void> {
  requireUid();
  const path = `${collectionName}/${id}`;
  try {
    await deleteDoc(doc(db, collectionName, id));
  } catch (error) {
    let summary: string | undefined;
    if (isPermissionDeniedError(error)) {
      summary = logPermissionDenied({
        collection: collectionName,
        documentId: id,
        operation: 'delete',
      }).summary;
    }
    handleFirestoreError(error, OperationType.DELETE, path, undefined, summary);
  }
}
