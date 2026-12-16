import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  QueryConstraint,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  withCreateTimestamps,
  withUpdateTimestamp,
} from './firebase';
import { clampStr, makeDocId } from './validation';
import { PortalCredentialSummary, UserRole } from '../types/school';

// In-memory Bearer token for username/password server sessions (never persisted to localStorage)
let activePortalToken: string | null = null;
let activeActorMeta: { uid: string; name: string; role: 'ADMIN' | 'TEACHER' } | null = null;

export function setPortalSessionToken(
  token: string | null,
  actor?: { uid: string; name: string; role: UserRole } | null,
): void {
  activePortalToken = token;
  if (actor && (actor.role === 'ADMIN' || actor.role === 'TEACHER')) {
    activeActorMeta = { uid: actor.uid, name: actor.name, role: actor.role };
  } else {
    activeActorMeta = null;
  }
}

export function getPortalSessionToken(): string | null {
  return activePortalToken;
}

export async function portalApiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (activePortalToken) {
    headers.set('Authorization', `Bearer ${activePortalToken}`);
  }
  const res = await fetch(path, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchCollection<T>(
  collectionName: string,
  constraints: QueryConstraint[] = [],
  maxItems = 200,
): Promise<T[]> {
  if (activePortalToken) {
    const data = await portalApiFetch<{ items: T[] }>(
      `/api/portal/collections/${encodeURIComponent(collectionName)}`,
    );
    return (data.items || []).slice(0, maxItems);
  }

  try {
    const q = query(collection(db, collectionName), ...constraints, limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function createRecord(
  collectionName: string,
  docId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  if (activePortalToken) {
    await portalApiFetch(
      `/api/portal/collections/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
    return;
  }

  try {
    await setDoc(doc(db, collectionName, docId), withCreateTimestamps(payload));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${collectionName}/${docId}`);
  }
}

export async function updateRecord(
  collectionName: string,
  docId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  if (activePortalToken) {
    await portalApiFetch(
      `/api/portal/collections/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return;
  }

  try {
    await updateDoc(doc(db, collectionName, docId), withUpdateTimestamp(payload));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${collectionName}/${docId}`);
  }
}

export async function batchUpsertRecords(
  collectionName: string,
  entries: { docId: string; isUpdate: boolean; payload: Record<string, unknown> }[],
): Promise<void> {
  if (entries.length === 0) return;
  if (activePortalToken) {
    await Promise.all(
      entries.map((entry) =>
        entry.isUpdate
          ? updateRecord(collectionName, entry.docId, entry.payload)
          : createRecord(collectionName, entry.docId, entry.payload),
      ),
    );
    return;
  }

  try {
    const batch = writeBatch(db);
    const ts = serverTimestamp();
    for (const entry of entries) {
      const ref = doc(db, collectionName, entry.docId);
      if (entry.isUpdate) {
        batch.update(ref, { ...entry.payload, updatedAt: ts });
      } else {
        batch.set(ref, { ...entry.payload, createdAt: ts, updatedAt: ts });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionName);
  }
}

export async function deleteRecord(collectionName: string, docId: string): Promise<void> {
  if (activePortalToken) {
    await portalApiFetch(
      `/api/portal/collections/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`,
      {
        method: 'DELETE',
      },
    );
    return;
  }

  try {
    await deleteDoc(doc(db, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${docId}`);
  }
}

export async function logActivity(params: {
  actorName: string;
  actorRole: 'ADMIN' | 'TEACHER';
  action: string;
  module: string;
  targetTitle: string;
}): Promise<void> {
  const logId = makeDocId('log');
  if (activePortalToken && activeActorMeta) {
    try {
      await createRecord('activity_logs', logId, {
        actorUid: activeActorMeta.uid,
        actorName: clampStr(params.actorName || activeActorMeta.name, 120) || 'Staff',
        actorRole: params.actorRole,
        action: clampStr(params.action, 80),
        module: clampStr(params.module, 60),
        targetTitle: clampStr(params.targetTitle, 160),
      });
    } catch {
      // Non-blocking audit log write
    }
    return;
  }

  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await setDoc(
      doc(db, 'activity_logs', logId),
      withCreateTimestamps({
        actorUid: uid,
        actorName: clampStr(params.actorName, 120) || 'Staff',
        actorRole: params.actorRole,
        action: clampStr(params.action, 80),
        module: clampStr(params.module, 60),
        targetTitle: clampStr(params.targetTitle, 160),
      }),
    );
  } catch {
    // Non-blocking audit log write
  }
}

export async function syncLinkedUserAccount(
  linkedEntityId: string,
  updates: {
    assignedClassIds?: string[];
    classId?: string;
    email?: string;
    status?: 'active' | 'suspended';
  },
): Promise<void> {
  if (activePortalToken) {
    return;
  }

  try {
    const q = query(
      collection(db, 'users'),
      where('linkedEntityId', '==', linkedEntityId),
      limit(5),
    );
    const snap = await getDocs(q);
    await Promise.all(
      snap.docs.map((d) => updateDoc(doc(db, 'users', d.id), withUpdateTimestamp(updates))),
    );
  } catch {
    // User may not have signed in yet; role_bindings remains source of truth
  }
}

export async function fetchPortalCredentials(): Promise<PortalCredentialSummary[]> {
  if (!activePortalToken) return [];
  const data = await portalApiFetch<{ credentials: PortalCredentialSummary[] }>('/api/auth/credentials');
  return data.credentials || [];
}

export async function savePortalCredential(payload: {
  linkedEntityId: string;
  role: UserRole;
  username: string;
  password?: string;
  displayName: string;
  classId?: string;
  assignedClassIds?: string[];
  status?: 'active' | 'suspended';
}): Promise<PortalCredentialSummary | null> {
  if (!activePortalToken) return null;
  const data = await portalApiFetch<{ credential: PortalCredentialSummary }>('/api/auth/credentials', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.credential;
}

export async function seedServerSchoolData(): Promise<void> {
  await portalApiFetch('/api/portal/seed', { method: 'POST' });
}
