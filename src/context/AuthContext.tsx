import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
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
  withCreateTimestamps,
} from '../lib/firebase';
import { getPortalSessionToken, portalApiFetch, setPortalSessionToken } from '../lib/schoolService';
import { clampStr } from '../lib/validation';
import { RoleBinding, UserAccount, UserRole } from '../types/school';

export interface PortalAuthStatus {
  needsInitialSetup: boolean;
  canClaimStaffAccounts?: boolean;
  adminConfigured: boolean;
  teacherConfigured: boolean;
  suggestedAdminUsername: string;
  suggestedTeacherUsername: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  authMode: 'server' | 'firebase' | null;
  authReady: boolean;
  authError: string | null;
  unassignedEmail: string | null;
  portalStatus: PortalAuthStatus | null;
  activeRole: UserRole;
  previewRole: UserRole | null;
  previewTeacherId: string;
  previewStudentId: string;
  setPreviewMode: (role: UserRole | null, entityId?: string) => void;
  refreshPortalStatus: () => Promise<void>;
  bootstrapStaffCredentials: (params: {
    adminUsername: string;
    adminPassword: string;
    teacherUsername: string;
    teacherPassword: string;
  }) => Promise<void>;
  signInWithCredentials: (
    username: string,
    password: string,
    portalRole?: UserRole,
  ) => Promise<void>;
  signInWithGoogle: (preferredPortal?: UserRole) => Promise<void>;
  logout: () => Promise<void>;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [authMode, setAuthMode] = useState<'server' | 'firebase' | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unassignedEmail, setUnassignedEmail] = useState<string | null>(null);
  const [portalStatus, setPortalStatus] = useState<PortalAuthStatus | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [previewTeacherId, setPreviewTeacherId] = useState<string>('');
  const [previewStudentId, setPreviewStudentId] = useState<string>('');

  const refreshPortalStatus = async () => {
    try {
      const status = await portalApiFetch<PortalAuthStatus>('/api/auth/status');
      setPortalStatus(status);
    } catch {
      // Non-blocking fallback if server status check fails
    }
  };

  const resolveFirebaseAccount = async (user: User | null) => {
    // Do not clobber an active server username/password session
    if (getPortalSessionToken()) {
      setAuthReady(true);
      return;
    }

    if (!user) {
      setUserAccount(null);
      setAuthMode(null);
      setUnassignedEmail(null);
      setPreviewRole(null);
      setAuthReady(true);
      return;
    }

    const email = (user.email || '').toLowerCase();
    setAuthError(null);
    setUnassignedEmail(null);

    try {
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);

      if (userSnap.exists()) {
        const data = { id: userSnap.id, ...(userSnap.data() as Record<string, unknown>) } as UserAccount;
        if (data.status === 'suspended') {
          setAuthError('This school account has been suspended by the Administrator.');
          setUserAccount(null);
          setAuthMode(null);
          setAuthReady(true);
          return;
        }
        setUserAccount(data);
        setAuthMode('firebase');
        setAuthReady(true);
        return;
      }

      if (email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && user.emailVerified) {
        const newAdmin: Omit<UserAccount, 'id' | 'createdAt' | 'updatedAt'> = {
          uid: user.uid,
          email,
          displayName: clampStr(user.displayName || 'School Administrator', 120),
          role: 'ADMIN',
          linkedEntityId: 'admin_root',
          bindingId: 'admin_root_binding',
          assignedClassIds: [],
          classId: '',
          status: 'active',
        };
        await setDoc(userRef, withCreateTimestamps(newAdmin));
        setUserAccount({ id: user.uid, ...newAdmin });
        setAuthMode('firebase');
        setAuthReady(true);
        return;
      }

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
          setAuthError('Your school portal access is currently inactive. Contact the school office.');
          setUserAccount(null);
          setAuthMode(null);
          setAuthReady(true);
          return;
        }
        const linkedAccount: Omit<UserAccount, 'id' | 'createdAt' | 'updatedAt'> = {
          uid: user.uid,
          email,
          displayName: clampStr(user.displayName || binding.portalUsername || email, 120),
          role: binding.role,
          linkedEntityId: binding.linkedEntityId,
          bindingId: bDoc.id,
          assignedClassIds: binding.assignedClassIds || [],
          classId: binding.classId || '',
          status: 'active',
        };
        await setDoc(userRef, withCreateTimestamps(linkedAccount));
        setUserAccount({ id: user.uid, ...linkedAccount });
        setAuthMode('firebase');
        setAuthReady(true);
        return;
      }

      setUnassignedEmail(email);
      setUserAccount(null);
      setAuthMode(null);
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
    void refreshPortalStatus();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!getPortalSessionToken()) {
        setAuthReady(false);
        void resolveFirebaseAccount(user);
      }
    });
    return unsub;
  }, []);

  const bootstrapStaffCredentials = async (params: {
    adminUsername: string;
    adminPassword: string;
    teacherUsername: string;
    teacherPassword: string;
  }) => {
    setAuthError(null);
    await portalApiFetch('/api/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    await refreshPortalStatus();
  };

  const signInWithCredentials = async (
    username: string,
    password: string,
    portalRole?: UserRole,
  ) => {
    setAuthError(null);
    setUnassignedEmail(null);
    try {
      const res = await portalApiFetch<{ token: string; account: UserAccount }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password, portalRole }),
      });
      setPortalSessionToken(res.token, {
        uid: res.account.uid,
        name: res.account.displayName,
        role: res.account.role,
      });
      setUserAccount(res.account);
      setAuthMode('server');
      setAuthReady(true);
    } catch (error) {
      setPortalSessionToken(null, null);
      setAuthError(error instanceof Error ? error.message : 'Sign-in failed.');
      throw error;
    }
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    setPortalSessionToken(null, null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Google sign-in was cancelled or failed.');
    }
  };

  const logout = async () => {
    setPreviewRole(null);
    setPreviewTeacherId('');
    setPreviewStudentId('');
    setPortalSessionToken(null, null);
    setUserAccount(null);
    setAuthMode(null);
    setUnassignedEmail(null);
    setAuthError(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
  };

  const refreshAccount = async () => {
    if (getPortalSessionToken()) {
      const data = await portalApiFetch<{ account: UserAccount }>('/api/auth/me');
      setUserAccount(data.account);
      return;
    }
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
        authMode,
        authReady,
        authError,
        unassignedEmail,
        portalStatus,
        activeRole,
        previewRole,
        previewTeacherId,
        previewStudentId,
        setPreviewMode,
        refreshPortalStatus,
        bootstrapStaffCredentials,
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
