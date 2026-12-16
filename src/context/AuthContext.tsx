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
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [previewTeacherId, setPreviewTeacherId] = useState<string>('');
  const [previewStudentId, setPreviewStudentId] = useState<string>('');
  const requestedPortalRef = useRef<UserRole | null>(null);

  const resolveFirebaseAccount = async (user: User | null) => {
    if (!user) {
      setUserAccount(null);
      setPreviewRole(null);
      setAuthReady(true);
      return;
    }

    const email = (user.email || '').toLowerCase();
    const expectedPortal = requestedPortalRef.current;
    requestedPortalRef.current = null;

    setAuthError(null);

    try {
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);

      let resolvedAccount: UserAccount | null = null;
      let newlyAutoCreated = false;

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
        newlyAutoCreated = true;
      } else {
        // Check if an Admin/Teacher pre-created a role_binding for this email
        if (email) {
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

        // Auto-create Firestore profile with the role selected on the login screen if still missing
        if (!resolvedAccount) {
          const chosenRole: UserRole = expectedPortal || readPersistedPortalRole() || 'TEACHER';
          const prefix = chosenRole === 'ADMIN' ? 'adm' : chosenRole === 'TEACHER' ? 'tch' : 'stu';
          const linkedEntityId = sanitizeId(`${prefix}_${user.uid}`);
          const bindingId = sanitizeId(`bind_${linkedEntityId}`);
          const fallbackName = email ? email.split('@')[0] : user.uid.slice(0, 8);
          const cleanUsername = clampStr(fallbackName.replace(/[^a-zA-Z0-9_.-]/g, ''), 64) || 'user';
          const displayName = clampStr(user.displayName || cleanUsername || email || 'School User', 120);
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
          resolvedAccount = { id: user.uid, ...baseAccount };
          newlyAutoCreated = true;

          // Provision linked Teacher / Student / RoleBinding record so dashboard features work immediately
          try {
            let assignedClassIds: string[] = [];
            let studentClassId = '';
            let studentClassName = '';
            let studentSection = 'A';

            if (chosenRole === 'TEACHER' || chosenRole === 'STUDENT') {
              const clsSnap = await getDocs(query(collection(db, 'classes'), limit(20)));
              const classList = clsSnap.docs
                .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as SchoolClass)
                .sort((a, b) => (a.gradeLevel || 0) - (b.gradeLevel || 0));

              if (chosenRole === 'TEACHER') {
                assignedClassIds = classList.map((c) => c.id).slice(0, 20);
                if (assignedClassIds.length > 0) {
                  await updateDoc(userRef, withUpdateTimestamp({ assignedClassIds }));
                  resolvedAccount = { ...resolvedAccount, assignedClassIds };
                }
                await setDoc(
                  doc(db, 'teachers', linkedEntityId),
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
              } else if (chosenRole === 'STUDENT' && classList.length > 0) {
                const firstClass = classList[0];
                studentClassId = firstClass.id;
                studentClassName = firstClass.name || 'Grade 1';
                studentSection = firstClass.section || 'A';
                await updateDoc(userRef, withUpdateTimestamp({ classId: studentClassId }));
                resolvedAccount = { ...resolvedAccount, classId: studentClassId };

                await setDoc(
                  doc(db, 'students', linkedEntityId),
                  withCreateTimestamps({
                    fullName: displayName,
                    admissionNo: clampStr(`ADM-${user.uid.slice(0, 6).toUpperCase()}`, 40),
                    rollNo: '01',
                    classId: studentClassId,
                    className: studentClassName,
                    section: studentSection,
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

            await setDoc(
              doc(db, 'role_bindings', bindingId),
              withCreateTimestamps({
                email: safeEmail,
                role: chosenRole,
                linkedEntityId,
                assignedClassIds: chosenRole === 'TEACHER' ? assignedClassIds : [],
                classId: chosenRole === 'STUDENT' ? studentClassId : '',
                portalUsername: cleanUsername,
                accessCode:
                  chosenRole === 'ADMIN'
                    ? 'ADM-2026'
                    : chosenRole === 'TEACHER'
                      ? 'TCH-2026'
                      : 'STU-2026',
                status: 'active',
              }),
            );
          } catch (secondaryErr) {
            console.warn('Secondary profile setup skipped:', secondaryErr);
          }
        }
      }

      if (!newlyAutoCreated && expectedPortal && resolvedAccount.role !== expectedPortal) {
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
    if (preferredPortal) {
      persistPortalRole(preferredPortal);
      requestedPortalRef.current = preferredPortal;
    } else {
      requestedPortalRef.current = null;
    }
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
