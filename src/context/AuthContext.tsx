import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  toPortalAuthEmail,
  withCreateTimestamps,
} from '../lib/firebase';
import { formatFirebaseAuthError } from '../lib/schoolService';
import { clampStr } from '../lib/validation';
import { RoleBinding, UserAccount, UserRole } from '../types/school';

interface AuthContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  authReady: boolean;
  authError: string | null;
  unassignedEmail: string | null;
  activeRole: UserRole;
  previewRole: UserRole | null;
  previewTeacherId: string;
  previewStudentId: string;
  setPreviewMode: (role: UserRole | null, entityId?: string) => void;
  signInWithCredentials: (
    usernameOrEmail: string,
    password: string,
    portalRole?: UserRole,
  ) => Promise<void>;
  signInWithGoogle: (preferredPortal?: UserRole) => Promise<void>;
  logout: () => Promise<void>;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function portalLabelForRole(role: UserRole): string {
  if (role === 'ADMIN') return 'Admin Office';
  if (role === 'TEACHER') return 'Teacher Portal';
  return 'Student Portal';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unassignedEmail, setUnassignedEmail] = useState<string | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [previewTeacherId, setPreviewTeacherId] = useState<string>('');
  const [previewStudentId, setPreviewStudentId] = useState<string>('');
  const requestedPortalRef = useRef<UserRole | null>(null);

  const resolveFirebaseAccount = async (user: User | null) => {
    if (!user) {
      setUserAccount(null);
      setUnassignedEmail(null);
      setPreviewRole(null);
      setAuthReady(true);
      return;
    }

    const email = (user.email || '').toLowerCase();
    const expectedPortal = requestedPortalRef.current;
    requestedPortalRef.current = null;

    setAuthError(null);
    setUnassignedEmail(null);

    try {
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);

      let resolvedAccount: UserAccount | null = null;

      if (userSnap.exists()) {
        const data = { id: userSnap.id, ...(userSnap.data() as Record<string, unknown>) } as UserAccount;
        if (data.status === 'suspended') {
          await signOut(auth).catch(() => undefined);
          setAuthError('This school account has been suspended by the Administrator.');
          setUserAccount(null);
          setAuthReady(true);
          return;
        }
        resolvedAccount = data;
      } else if (email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && user.emailVerified) {
        const newAdmin: Omit<UserAccount, 'id' | 'createdAt' | 'updatedAt'> = {
          uid: user.uid,
          email,
          username: 'admin',
          displayName: clampStr(user.displayName || 'School Administrator', 120),
          role: 'ADMIN',
          linkedEntityId: 'admin_root',
          bindingId: 'admin_root_binding',
          assignedClassIds: [],
          classId: '',
          status: 'active',
        };
        await setDoc(userRef, withCreateTimestamps(newAdmin));
        resolvedAccount = { id: user.uid, ...newAdmin };
      } else if (user.emailVerified && email) {
        const bindQ = query(
          collection(db, 'role_bindings'),
          where('email', '==', email),
          limit(1),
        );
        const bindSnap = await getDocs(bindQ);
        if (!bindSnap.empty) {
          const bDoc = bindSnap.docs[0];
          const binding = { id: bDoc.id, ...(bDoc.data() as Record<string, unknown>) } as RoleBinding;
          if (binding.status !== 'active') {
            await signOut(auth).catch(() => undefined);
            setAuthError('Your school portal access is currently inactive. Contact the school office.');
            setUserAccount(null);
            setAuthReady(true);
            return;
          }
          const linkedAccount: Omit<UserAccount, 'id' | 'createdAt' | 'updatedAt'> = {
            uid: user.uid,
            email,
            username: clampStr(binding.portalUsername || email.split('@')[0], 64),
            displayName: clampStr(user.displayName || binding.portalUsername || email, 120),
            role: binding.role,
            linkedEntityId: binding.linkedEntityId,
            bindingId: bDoc.id,
            assignedClassIds: binding.assignedClassIds || [],
            classId: binding.classId || '',
            status: 'active',
          };
          await setDoc(userRef, withCreateTimestamps(linkedAccount));
          resolvedAccount = { id: user.uid, ...linkedAccount };
        }
      }

      if (!resolvedAccount) {
        setUnassignedEmail(email || 'Unlinked account');
        setUserAccount(null);
        setAuthReady(true);
        return;
      }

      if (expectedPortal && resolvedAccount.role !== expectedPortal) {
        const label = portalLabelForRole(resolvedAccount.role);
        await signOut(auth).catch(() => undefined);
        setUserAccount(null);
        setAuthError(`This account belongs to the ${label}. Please select the ${label} tab to sign in.`);
        setAuthReady(true);
        return;
      }

      setUserAccount(resolvedAccount);
      setAuthReady(true);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
      } catch (e) {
        setAuthError(e instanceof Error ? e.message : 'Unable to verify school account.');
      }
      setAuthReady(true);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(false);
      void resolveFirebaseAccount(user);
    });
    return unsub;
  }, []);

  const signInWithCredentials = async (
    usernameOrEmail: string,
    password: string,
    portalRole?: UserRole,
  ) => {
    setAuthError(null);
    setUnassignedEmail(null);
    const authEmail = toPortalAuthEmail(usernameOrEmail);
    if (!authEmail || !password) {
      const msg = 'Username/email and password are required.';
      setAuthError(msg);
      throw new Error(msg);
    }
    requestedPortalRef.current = portalRole || null;
    try {
      await signInWithEmailAndPassword(auth, authEmail, password);
    } catch (error) {
      requestedPortalRef.current = null;
      const friendly = formatFirebaseAuthError(error, 'login');
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const signInWithGoogle = async (preferredPortal?: UserRole) => {
    setAuthError(null);
    setUnassignedEmail(null);
    requestedPortalRef.current = preferredPortal || null;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      requestedPortalRef.current = null;
      setAuthError(formatFirebaseAuthError(error, 'login'));
    }
  };

  const logout = async () => {
    requestedPortalRef.current = null;
    setPreviewRole(null);
    setPreviewTeacherId('');
    setPreviewStudentId('');
    setUserAccount(null);
    setUnassignedEmail(null);
    setAuthError(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
  };

  const refreshAccount = async () => {
    await resolveFirebaseAccount(auth.currentUser);
  };

  const setPreviewMode = (role: UserRole | null, entityId = '') => {
    if (userAccount?.role !== 'ADMIN') return;
    setPreviewRole(role);
    if (role === 'TEACHER') {
      setPreviewTeacherId(entityId);
      setPreviewStudentId('');
    } else if (role === 'STUDENT') {
      setPreviewStudentId(entityId);
      setPreviewTeacherId('');
    } else {
      setPreviewTeacherId('');
      setPreviewStudentId('');
    }
  };

  const activeRole: UserRole =
    userAccount?.role === 'ADMIN' && previewRole ? previewRole : userAccount?.role || 'STUDENT';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userAccount,
        authReady,
        authError,
        unassignedEmail,
        activeRole,
        previewRole,
        previewTeacherId,
        previewStudentId,
        setPreviewMode,
        signInWithCredentials,
        signInWithGoogle,
        logout,
        refreshAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
