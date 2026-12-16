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
  updateDoc,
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
  withUpdateTimestamp,
} from '../lib/firebase';
import { formatFirebaseAuthError } from '../lib/schoolService';
import { clampStr, sanitizeId, todayIsoDate } from '../lib/validation';
import { RoleBinding, SchoolClass, UserAccount, UserRole } from '../types/school';

const SELECTED_PORTAL_STORAGE_KEY = 'ica_selected_portal_role';

export function readPersistedPortalRole(): UserRole | null {
  try {
    const val = window.localStorage.getItem(SELECTED_PORTAL_STORAGE_KEY);
    if (val === 'ADMIN' || val === 'TEACHER' || val === 'STUDENT') return val;
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function persistPortalRole(role: UserRole): void {
  try {
    window.localStorage.setItem(SELECTED_PORTAL_STORAGE_KEY, role);
  } catch {
    // Ignore storage access errors
  }
}

interface AuthContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  authReady: boolean;
  authError: string | null;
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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [previewTeacherId, setPreviewTeacherId] = useState<string>('');
  const [previewStudentId, setPreviewStudentId] = useState<string>('');
  const requestedPortalRef = useRef<UserRole | null>(null);
  const resolveSeqRef = useRef(0);

  const ensureRoleLinkedRecords = async (params: {
    user: User;
    role: UserRole;
    linkedEntityId: string;
    bindingId: string;
    cleanUsername: string;
    displayName: string;
    safeEmail: string;
    existingAssignedClassIds?: string[];
    existingClassId?: string;
  }): Promise<{ assignedClassIds: string[]; classId: string }> => {
    const {
      user,
      role,
      linkedEntityId,
      bindingId,
      cleanUsername,
      displayName,
      safeEmail,
      existingAssignedClassIds = [],
      existingClassId = '',
    } = params;

    let assignedClassIds = role === 'TEACHER' ? existingAssignedClassIds.slice(0, 20) : [];
    let studentClassId = role === 'STUDENT' ? existingClassId : '';

    try {
      if (role === 'TEACHER' || role === 'STUDENT') {
        const clsSnap = await getDocs(query(collection(db, 'classes'), limit(20)));
        const classList = clsSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as SchoolClass)
          .sort((a, b) => (a.gradeLevel || 0) - (b.gradeLevel || 0));

        if (role === 'TEACHER') {
          if (assignedClassIds.length === 0 && classList.length > 0) {
            assignedClassIds = classList.map((c) => c.id).slice(0, 20);
          }
          const tchRef = doc(db, 'teachers', linkedEntityId);
          const tchSnap = await getDoc(tchRef);
          if (!tchSnap.exists()) {
            await setDoc(
              tchRef,
              withCreateTimestamps({
                fullName: displayName,
                employeeCode: clampStr(`TCH_${cleanUsername}`.toUpperCase(), 32),
                email: safeEmail,
                phone: '',
                qualification: '',
                specialization: 'General',
                assignedClassIds,
                assignedSubjectIds: [],
                joinDate: todayIsoDate(),
                status: 'active',
              }),
            );
          }
        } else if (role === 'STUDENT') {
          if (!studentClassId && classList.length > 0) {
            studentClassId = classList[0].id;
          }
          if (studentClassId) {
            const targetClass = classList.find((c) => c.id === studentClassId) || classList[0];
            const stuRef = doc(db, 'students', linkedEntityId);
            const stuSnap = await getDoc(stuRef);
            if (!stuSnap.exists()) {
              await setDoc(
                stuRef,
                withCreateTimestamps({
                  fullName: displayName,
                  admissionNo: clampStr(`ADM-${user.uid.slice(0, 6).toUpperCase()}`, 40),
                  rollNo: '01',
                  classId: studentClassId,
                  className: targetClass?.name || 'Grade 1',
                  section: targetClass?.section || 'A',
                  guardianName: '',
                  guardianPhone: '',
                  email: safeEmail,
                  portalUsername: cleanUsername,
                  dateOfBirth: '',
                  gender: 'Male',
                  status: 'active',
                }),
              );
            }
          }
        }
      }

      const bindRef = doc(db, 'role_bindings', bindingId);
      const bindSnap = await getDoc(bindRef);
      const accessCode = role === 'ADMIN' ? 'ADM-2026' : role === 'TEACHER' ? 'TCH-2026' : 'STU-2026';
      if (!bindSnap.exists()) {
        await setDoc(
          bindRef,
          withCreateTimestamps({
            email: safeEmail,
            role,
            linkedEntityId,
            assignedClassIds,
            classId: studentClassId,
            portalUsername: cleanUsername,
            accessCode,
            status: 'active',
          }),
        );
      } else {
        await updateDoc(
          bindRef,
          withUpdateTimestamp({
            role,
            linkedEntityId,
            assignedClassIds,
            classId: studentClassId,
            portalUsername: cleanUsername,
            accessCode,
            status: 'active',
          }),
        );
      }
    } catch (secondaryErr) {
      console.warn('Secondary profile setup skipped:', secondaryErr);
    }

    return { assignedClassIds, classId: studentClassId };
  };

  const resolveFirebaseAccount = async (user: User | null, explicitPortalOverride?: UserRole) => {
    const seq = ++resolveSeqRef.current;

    if (!user) {
      setUserAccount(null);
      setPreviewRole(null);
      setPreviewTeacherId('');
      setPreviewStudentId('');
      setAuthReady(true);
      return;
    }

    const email = (user.email || '').toLowerCase();
    const expectedPortal = explicitPortalOverride || requestedPortalRef.current;
    if (explicitPortalOverride || requestedPortalRef.current) {
      requestedPortalRef.current = null;
    }

    setAuthError(null);

    try {
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);
      if (seq !== resolveSeqRef.current) return;

      let resolvedAccount: UserAccount | null = null;

      if (userSnap.exists()) {
        const data = { id: userSnap.id, ...(userSnap.data() as Record<string, unknown>) } as UserAccount;
        if (data.status === 'suspended') {
          await signOut(auth).catch(() => undefined);
          if (seq !== resolveSeqRef.current) return;
          setAuthError('This school account has been suspended by the Administrator.');
          setUserAccount(null);
          setAuthReady(true);
          return;
        }

        // Respect the role card selected on the login screen whenever user explicitly signs in
        if (expectedPortal && data.role !== expectedPortal) {
          const prefix =
            expectedPortal === 'ADMIN' ? 'adm' : expectedPortal === 'TEACHER' ? 'tch' : 'stu';
          const nextLinkedEntityId = sanitizeId(`${prefix}_${user.uid}`);
          const nextBindingId = sanitizeId(`bind_${nextLinkedEntityId}`);
          const cleanUsername =
            clampStr(data.username || (email ? email.split('@')[0] : user.uid.slice(0, 8)), 64) ||
            'user';
          const displayName = clampStr(
            data.displayName || user.displayName || cleanUsername || email || 'School User',
            120,
          );
          const safeEmail = clampStr(
            email || data.email || `${cleanUsername}@ica-school.local`,
            160,
          );

          await updateDoc(
            userRef,
            withUpdateTimestamp({
              role: expectedPortal,
              linkedEntityId: nextLinkedEntityId,
              bindingId: nextBindingId,
              assignedClassIds: [],
              classId: '',
            }),
          );
          if (seq !== resolveSeqRef.current) return;

          const { assignedClassIds, classId } = await ensureRoleLinkedRecords({
            user,
            role: expectedPortal,
            linkedEntityId: nextLinkedEntityId,
            bindingId: nextBindingId,
            cleanUsername,
            displayName,
            safeEmail,
          });
          if (seq !== resolveSeqRef.current) return;

          if (
            (expectedPortal === 'TEACHER' && assignedClassIds.length > 0) ||
            (expectedPortal === 'STUDENT' && classId)
          ) {
            await updateDoc(
              userRef,
              withUpdateTimestamp({
                assignedClassIds,
                classId,
              }),
            ).catch(() => undefined);
          }

          resolvedAccount = {
            ...data,
            role: expectedPortal,
            linkedEntityId: nextLinkedEntityId,
            bindingId: nextBindingId,
            assignedClassIds,
            classId,
          };
        } else {
          resolvedAccount = data;
          if (data.role === 'TEACHER' && (!data.assignedClassIds || data.assignedClassIds.length === 0)) {
            const clsSnap = await getDocs(query(collection(db, 'classes'), limit(20)));
            if (seq !== resolveSeqRef.current) return;
            const allIds = clsSnap.docs.map((d) => d.id).slice(0, 20);
            if (allIds.length > 0) {
              await updateDoc(userRef, withUpdateTimestamp({ assignedClassIds: allIds })).catch(
                () => undefined,
              );
              resolvedAccount = { ...resolvedAccount, assignedClassIds: allIds };
            }
          }
        }
      } else {
        // Check if an Admin/Teacher pre-created a matching role_binding for this email
        if (email) {
          const bindQ = query(
            collection(db, 'role_bindings'),
            where('email', '==', email),
            limit(5),
          );
          const bindSnap = await getDocs(bindQ);
          if (seq !== resolveSeqRef.current) return;

          const matchingBindingDoc = expectedPortal
            ? bindSnap.docs.find((d) => (d.data() as RoleBinding).role === expectedPortal)
            : bindSnap.docs[0];

          if (matchingBindingDoc) {
            const binding = {
              id: matchingBindingDoc.id,
              ...(matchingBindingDoc.data() as Record<string, unknown>),
            } as RoleBinding;

            if (binding.status !== 'active') {
              await signOut(auth).catch(() => undefined);
              if (seq !== resolveSeqRef.current) return;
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
              bindingId: matchingBindingDoc.id,
              assignedClassIds: binding.assignedClassIds || [],
              classId: binding.classId || '',
              status: 'active',
            };
            await setDoc(userRef, withCreateTimestamps(linkedAccount));
            if (seq !== resolveSeqRef.current) return;
            resolvedAccount = { id: user.uid, ...linkedAccount };
          }
        }

        // Auto-create Firestore profile with the selected login portal role if still missing
        if (!resolvedAccount) {
          const fallbackDefaultRole: UserRole =
            email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() ? 'ADMIN' : 'ADMIN';
          const chosenRole: UserRole =
            expectedPortal || readPersistedPortalRole() || fallbackDefaultRole;
          const prefix =
            chosenRole === 'ADMIN' ? 'adm' : chosenRole === 'TEACHER' ? 'tch' : 'stu';
          const linkedEntityId =
            chosenRole === 'ADMIN' && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
              ? 'admin_root'
              : sanitizeId(`${prefix}_${user.uid}`);
          const bindingId =
            linkedEntityId === 'admin_root'
              ? 'admin_root_binding'
              : sanitizeId(`bind_${linkedEntityId}`);
          const fallbackName = email ? email.split('@')[0] : user.uid.slice(0, 8);
          const cleanUsername =
            clampStr(fallbackName.replace(/[^a-zA-Z0-9_.-]/g, ''), 64) || 'user';
          const displayName = clampStr(
            user.displayName || cleanUsername || email || 'School User',
            120,
          );
          const safeEmail = clampStr(email || `${cleanUsername}@ica-school.local`, 160);

          const baseAccount: Omit<UserAccount, 'id' | 'createdAt' | 'updatedAt'> = {
            uid: user.uid,
            email: safeEmail,
            username: cleanUsername,
            displayName,
            role: chosenRole,
            linkedEntityId,
            bindingId,
            assignedClassIds: [],
            classId: '',
            status: 'active',
          };

          await setDoc(userRef, withCreateTimestamps(baseAccount));
          if (seq !== resolveSeqRef.current) return;
          resolvedAccount = { id: user.uid, ...baseAccount };

          const { assignedClassIds, classId } = await ensureRoleLinkedRecords({
            user,
            role: chosenRole,
            linkedEntityId,
            bindingId,
            cleanUsername,
            displayName,
            safeEmail,
          });
          if (seq !== resolveSeqRef.current) return;

          if (
            (chosenRole === 'TEACHER' && assignedClassIds.length > 0) ||
            (chosenRole === 'STUDENT' && classId)
          ) {
            await updateDoc(
              userRef,
              withUpdateTimestamp({
                assignedClassIds,
                classId,
              }),
            ).catch(() => undefined);
            resolvedAccount = {
              ...resolvedAccount,
              assignedClassIds,
              classId,
            };
          }
        }
      }

      if (seq !== resolveSeqRef.current) return;
      persistPortalRole(resolvedAccount.role);
      setPreviewRole(null);
      setPreviewTeacherId('');
      setPreviewStudentId('');
      setUserAccount(resolvedAccount);
      setAuthReady(true);
    } catch (error) {
      if (seq !== resolveSeqRef.current) return;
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
    const authEmail = toPortalAuthEmail(usernameOrEmail);
    if (!authEmail || !password) {
      const msg = 'Username/email and password are required.';
      setAuthError(msg);
      throw new Error(msg);
    }
    if (portalRole) {
      persistPortalRole(portalRole);
      requestedPortalRef.current = portalRole;
    } else {
      requestedPortalRef.current = null;
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, authEmail, password);
      if (portalRole) {
        await resolveFirebaseAccount(cred.user, portalRole);
      }
    } catch (error) {
      requestedPortalRef.current = null;
      const friendly = formatFirebaseAuthError(error, 'login');
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const signInWithGoogle = async (preferredPortal?: UserRole) => {
    setAuthError(null);
    if (preferredPortal) {
      persistPortalRole(preferredPortal);
      requestedPortalRef.current = preferredPortal;
    } else {
      requestedPortalRef.current = null;
    }
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (preferredPortal) {
        await resolveFirebaseAccount(cred.user, preferredPortal);
      }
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
