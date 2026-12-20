import {
  Timestamp,
  writeBatch,
  type DocumentReference,
  type Firestore,
  type WriteBatch,
} from 'firebase/firestore';

export type DebugWriteOperation = 'create' | 'update' | 'delete' | 'batch_commit';

export interface FieldDebugMeta {
  type: string;
  length?: number;
  value?: number | boolean | null;
}

export interface PermissionDebugPayload {
  collection: string;
  documentId: string | string[] | null;
  operation: DebugWriteOperation;
  fields: string[];
  fieldDetails: Record<string, FieldDebugMeta>;
}

export interface TrackedBatchEntry {
  collection: string;
  id: string;
  operation: 'create' | 'update' | 'delete';
  data?: Record<string, unknown> | null;
}

export const PERMISSION_SUMMARY_MARKER = '[permission-debug] ';

function isFirestoreFieldValue(val: object): boolean {
  if ('_methodName' in val && typeof (val as { _methodName?: unknown })._methodName === 'string') {
    return true;
  }
  const ctorName = val.constructor?.name || '';
  return ctorName.endsWith('FieldValueImpl') || ctorName === 'FieldValue';
}

/**
 * Returns non-sensitive type metadata for a field value.
 * Never returns string contents, secrets, or nested text bodies.
 */
export function describeFieldValue(val: unknown): FieldDebugMeta {
  if (val === null) return { type: 'null', value: null };
  if (val === undefined) return { type: 'undefined' };

  const kind = typeof val;
  if (kind === 'string') {
    return { type: 'string', length: (val as string).length };
  }
  if (kind === 'number') {
    return { type: 'number', value: val as number };
  }
  if (kind === 'boolean') {
    return { type: 'boolean', value: val as boolean };
  }
  if (Array.isArray(val)) {
    return { type: 'array', length: val.length };
  }
  if (kind === 'object') {
    const obj = val as object;
    if (obj instanceof Timestamp) return { type: 'timestamp' };
    if (obj instanceof Date) return { type: 'date' };
    if (isFirestoreFieldValue(obj)) return { type: 'FieldValue' };
    return { type: 'object', length: Object.keys(obj).length };
  }
  return { type: kind };
}

export function describeFields(
  data?: Record<string, unknown> | null
): Record<string, FieldDebugMeta> {
  const details: Record<string, FieldDebugMeta> = {};
  if (!data || typeof data !== 'object') return details;
  for (const key of Object.keys(data)) {
    details[key] = describeFieldValue(data[key]);
  }
  return details;
}

export function isPermissionDeniedError(error: unknown): boolean {
  if (!error) return false;
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'permission-denied') return true;
  const msg = error instanceof Error ? error.message : String(error);
  const lower = msg.toLowerCase();
  return lower.includes('permission-denied') || lower.includes('missing or insufficient permissions');
}

export function buildPermissionSummary(
  collection: string,
  operation: string,
  fields: string[]
): string {
  const fieldText = fields.length > 0 ? fields.join(', ') : '(none)';
  return `Collection: ${collection} · Operation: ${operation} · Fields: ${fieldText}`;
}

export function logPermissionDenied(input: {
  collection: string;
  documentId: string | string[] | null;
  operation: DebugWriteOperation;
  data?: Record<string, unknown> | null;
  entries?: TrackedBatchEntry[];
}): { payload: PermissionDebugPayload; summary: string } {
  let collection = input.collection;
  let documentId = input.documentId;
  let operation = input.operation;
  let fieldDetails: Record<string, FieldDebugMeta> = {};

  if (input.entries && input.entries.length > 0) {
    const uniqueCollections = Array.from(new Set(input.entries.map((e) => e.collection)));
    const uniqueOps = Array.from(new Set(input.entries.map((e) => e.operation)));
    collection = uniqueCollections.join(', ');
    documentId =
      input.entries.length === 1 ? input.entries[0].id : input.entries.map((e) => e.id);
    operation = uniqueOps.length === 1 ? uniqueOps[0] : 'batch_commit';

    for (const entry of input.entries) {
      if (!entry.data || typeof entry.data !== 'object') continue;
      for (const [key, val] of Object.entries(entry.data)) {
        const meta = describeFieldValue(val);
        const existing = fieldDetails[key];
        if (!existing) {
          fieldDetails[key] = meta;
        } else if (
          meta.length !== undefined &&
          (existing.length === undefined || meta.length > existing.length)
        ) {
          // Keep largest observed length across batch entries without storing values
          fieldDetails[key] = meta;
        }
      }
    }
  } else {
    fieldDetails = describeFields(input.data);
  }

  const fields = Object.keys(fieldDetails);
  const payload: PermissionDebugPayload = {
    collection,
    documentId,
    operation,
    fields,
    fieldDetails,
  };
  const summary = buildPermissionSummary(collection, operation, fields);

  console.error('Firestore permission-denied debug:', payload);
  return { payload, summary };
}

/**
 * Attaches the short summary onto a thrown error while preserving its Firestore error code.
 */
export function attachPermissionSummary(error: unknown, summary: string, fields?: string[]): unknown {
  if (error instanceof Error) {
    if (!error.message.includes(PERMISSION_SUMMARY_MARKER)) {
      error.message = `${error.message}\n${PERMISSION_SUMMARY_MARKER}${summary}`;
    }
    const annotated = error as Error & { permissionSummary?: string; permissionFields?: string[] };
    annotated.permissionSummary = summary;
    if (fields) annotated.permissionFields = fields;
    return annotated;
  }
  const wrapped = new Error(`${String(error)}\n${PERMISSION_SUMMARY_MARKER}${summary}`) as Error & {
    permissionSummary?: string;
    permissionFields?: string[];
  };
  wrapped.permissionSummary = summary;
  if (fields) wrapped.permissionFields = fields;
  return wrapped;
}

export function extractPermissionSummary(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const direct = (error as { permissionSummary?: unknown }).permissionSummary;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  if (error instanceof Error) {
    const idx = error.message.indexOf(PERMISSION_SUMMARY_MARKER);
    if (idx !== -1) {
      return error.message.slice(idx + PERMISSION_SUMMARY_MARKER.length).trim();
    }
  }
  return undefined;
}

export function extractPermissionFields(error: unknown): string[] | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const raw = (error as { permissionFields?: unknown }).permissionFields;
  if (Array.isArray(raw) && raw.every((x) => typeof x === 'string')) {
    return raw;
  }
  return undefined;
}

export class TrackedWriteBatch {
  private readonly batch: WriteBatch;
  private readonly entries: TrackedBatchEntry[] = [];

  constructor(firestore: Firestore) {
    this.batch = writeBatch(firestore);
  }

  set(ref: DocumentReference, data: Record<string, unknown>): this {
    this.entries.push({
      collection: ref.parent.id,
      id: ref.id,
      operation: 'create',
      data,
    });
    this.batch.set(ref, data);
    return this;
  }

  update(ref: DocumentReference, data: Record<string, unknown>): this {
    this.entries.push({
      collection: ref.parent.id,
      id: ref.id,
      operation: 'update',
      data,
    });
    this.batch.update(ref, data);
    return this;
  }

  delete(ref: DocumentReference): this {
    this.entries.push({
      collection: ref.parent.id,
      id: ref.id,
      operation: 'delete',
    });
    this.batch.delete(ref);
    return this;
  }

  async commit(): Promise<void> {
    try {
      await this.batch.commit();
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        const { payload, summary } = logPermissionDenied({
          collection: this.entries[0]?.collection || 'unknown',
          documentId: this.entries.length === 1 ? this.entries[0].id : null,
          operation: 'batch_commit',
          entries: this.entries,
        });
        throw attachPermissionSummary(error, summary, payload.fields);
      }
      throw error;
    }
  }
}

export function createTrackedWriteBatch(firestore: Firestore): TrackedWriteBatch {
  return new TrackedWriteBatch(firestore);
}
