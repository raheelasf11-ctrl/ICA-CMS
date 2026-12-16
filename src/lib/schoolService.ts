import { createUserWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  getProvisioningAuth,
  handleFirestoreError,
  OperationType,
  toPortalAuthEmail,
  withCreateTimestamps,
  withUpdateTimestamp,
} from './firebase';
import { clampStr, makeDocId } from './validation';
import { UserRole } from '../types/school';

export async function fetchCollection<T>(
  collectionName: string,
  constraints: QueryConstraint[] = [],
  maxItems = 200,
): Promise<T[]> {
  try {
    const q = query(collection(db, collectionName), ...constraints, limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function fetchDocument<T>(collectionName: string, docId: string): Promise<T | null> {
  if (!docId) return null;
  try {
    const snap = await getDoc(doc(db, collectionName, docId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Record<string, unknown>) } as T;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${collectionName}/${docId}`);
  }
}

export async function createRecord(
  collectionName: string,
  docId: string,
  payload: Record<string, unknown>,
): Promise<void> {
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
  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
      const chunk = entries.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      const ts = serverTimestamp();
      for (const entry of chunk) {
        const ref = doc(db, collectionName, entry.docId);
        if (entry.isUpdate) {
          batch.update(ref, { ...entry.payload, updatedAt: ts });
        } else {
          batch.set(ref, { ...entry.payload, createdAt: ts, updatedAt: ts });
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionName);
  }
}

export async function deleteRecord(collectionName: string, docId: string): Promise<void> {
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
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const logId = makeDocId('log');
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
    displayName?: string;
    username?: string;
    status?: 'active' | 'suspended';
  },
): Promise<void> {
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
    // User may not have a Firebase Auth /users doc yet
  }
}

export function formatFirebaseAuthError(error: unknown, context: 'login' | 'provision'): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');

  if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not enabled yet in Firebase Console. Open Firebase Console → Authentication → Sign-in method and enable Email/Password.';
  }
  if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
    return 'This website domain is not authorized yet in Firebase Authentication. Add this domain in Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (code === 'auth/email-already-in-use' || msg.includes('auth/email-already-in-use')) {
    return 'This username or email already has a Firebase Authentication account. Try a different username.';
  }
  if (code === 'auth/weak-password' || msg.includes('auth/weak-password')) {
    return 'Password must be at least 6 characters for Firebase Authentication.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/user-not-found' ||
    code === 'auth/wrong-password' ||
    msg.includes('auth/invalid-credential')
  ) {
    return context === 'login'
      ? 'Invalid username/email or password, or account has not been created in Firebase Authentication yet.'
      : 'Invalid credentials.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many login attempts. Please wait a few moments before trying again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before finishing.';
  }
  return msg || 'Authentication request failed.';
}

export async function provisionPortalAuthUser(params: {
  usernameOrEmail: string;
  password: string;
  role: UserRole;
  displayName: string;
  linkedEntityId: string;
  bindingId: string;
  classId?: string;
  assignedClassIds?: string[];
  status?: 'active' | 'suspended';
}): Promise<{ uid: string; authEmail: string; username: string }> {
  const raw = params.usernameOrEmail.trim().toLowerCase();
  const authEmail = toPortalAuthEmail(raw);
  const cleanUsername = raw.includes('@') ? raw.split('@')[0] : raw;

  if (!authEmail) {
    throw new Error('A valid username or email is required.');
  }
  if (params.password.length < 6) {
    throw new Error('Password must be at least 6 characters for Firebase Authentication.');
  }

  const provAuth = getProvisioningAuth();
  let newUid = '';

  try {
    const cred = await createUserWithEmailAndPassword(provAuth, authEmail, params.password);
    newUid = cred.user.uid;
  } catch (error) {
    throw new Error(formatFirebaseAuthError(error, 'provision'));
  } finally {
    await signOut(provAuth).catch(() => undefined);
  }

  const accountDoc = {
    uid: newUid,
    email: clampStr(authEmail, 160),
    username: clampStr(cleanUsername, 64),
    displayName: clampStr(params.displayName || cleanUsername, 120),
    role: params.role,
    linkedEntityId: params.linkedEntityId,
    bindingId: params.bindingId,
    assignedClassIds: params.role === 'TEACHER' ? (params.assignedClassIds || []) : [],
    classId: params.role === 'STUDENT' ? (params.classId || '') : '',
    status: params.status || 'active',
  };

  try {
    await setDoc(doc(db, 'users', newUid), withCreateTimestamps(accountDoc));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${newUid}`);
  }

  return { uid: newUid, authEmail, username: cleanUsername };
}

export async function sendPortalPasswordReset(emailOrUsername: string): Promise<void> {
  const email = toPortalAuthEmail(emailOrUsername);
  await sendPasswordResetEmail(auth, email);
}
