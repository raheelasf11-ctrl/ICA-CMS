import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

type UserRole = 'ADMIN' | 'TEACHER' | 'STUDENT';

interface StoredCredential {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  salt: string;
  role: UserRole;
  displayName: string;
  linkedEntityId: string;
  assignedClassIds: string[];
  classId: string;
  status: 'active' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

interface SchoolDb {
  credentials: StoredCredential[];
  collections: Record<string, Record<string, Record<string, unknown>>>;
}

interface TokenClaims {
  sub: string;
  username: string;
  role: UserRole;
  displayName: string;
  linkedEntityId: string;
  assignedClassIds: string[];
  classId: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: TokenClaims;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.join(DATA_DIR, 'school-db.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

const ALLOWED_COLLECTIONS = new Set([
  'school_settings',
  'academic_sessions',
  'classes',
  'subjects',
  'teachers',
  'students',
  'role_bindings',
  'attendance',
  'weekly_diaries',
  'question_papers',
  'tests',
  'marks',
  'results',
  'reports',
  'timetables',
  'notices',
  'study_materials',
  'lesson_plans',
  'activity_logs',
]);

const TEACHER_WRITABLE_COLLECTIONS = new Set([
  'students',
  'role_bindings',
  'attendance',
  'weekly_diaries',
  'question_papers',
  'tests',
  'marks',
  'results',
  'reports',
  'study_materials',
  'lesson_plans',
  'notices',
  'activity_logs',
]);

const TEACHER_DELETABLE_COLLECTIONS = new Set([
  'weekly_diaries',
  'question_papers',
  'tests',
  'marks',
  'results',
  'reports',
  'study_materials',
  'lesson_plans',
  'notices',
]);

function nowIso(): string {
  return new Date().toISOString();
}

function defaultDb(): SchoolDb {
  const ts = nowIso();
  return {
    credentials: [],
    collections: {
      school_settings: {
        general: {
          id: 'general',
          settingType: 'general',
          schoolName: 'ICA SECONDARY SCHOOL',
          tagline: 'Committed to Excellence in Education · Grades 1 to 10',
          academicYear: '2026-2027',
          address: 'Campus Road, Education District',
          phone: '+1 (555) 482-9100',
          email: 'office@ica-school.edu',
          updatedBy: 'admin_root',
          createdAt: ts,
          updatedAt: ts,
        },
        visibility: {
          id: 'visibility',
          settingType: 'visibility',
          showWeeklyDiary: true,
          showQuestionPapers: true,
          showTestResults: true,
          showProgressReports: true,
          showAttendance: true,
          showTimetable: true,
          showStudyMaterials: true,
          showNotices: true,
          updatedBy: 'admin_root',
          createdAt: ts,
          updatedAt: ts,
        },
      },
    },
  };
}

function readDb(): SchoolDb {
  try {
    if (!fs.existsSync(DB_PATH)) {
      const fresh = defaultDb();
      writeDb(fresh);
      return fresh;
    }
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SchoolDb>;
    const base = defaultDb();
    return {
      credentials: Array.isArray(parsed.credentials) ? parsed.credentials : [],
      collections: {
        ...base.collections,
        ...(parsed.collections && typeof parsed.collections === 'object' ? parsed.collections : {}),
      },
    };
  } catch {
    return defaultDb();
  }
}

function writeDb(db: SchoolDb): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function ensureCollection(db: SchoolDb, name: string): Record<string, Record<string, unknown>> {
  if (!db.collections[name] || typeof db.collections[name] !== 'object') {
    db.collections[name] = {};
  }
  return db.collections[name];
}

function isSafeId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function isValidUsername(username: string): boolean {
  return typeof username === 'string' && /^[a-zA-Z0-9._-]{3,64}$/.test(username.trim());
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHexHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(crypto.createHash('sha256').update(a).digest());
  const bufB = Buffer.from(crypto.createHash('sha256').update(b).digest());
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(claims: Omit<TokenClaims, 'exp'>): string {
  const full: TokenClaims = { ...claims, exp: Date.now() + TOKEN_TTL_MS };
  const payload = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): TokenClaims | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    if (!safeEqualStrings(sig, expectedSig)) return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as TokenClaims;
    if (!claims || typeof claims.exp !== 'number' || claims.exp < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

function getEnvStaffConfig() {
  return {
    adminUsername: (process.env.ADMIN_USERNAME || 'admin24').trim(),
    adminPassword: process.env.ADMIN_PASSWORD || '',
    teacherUsername: (process.env.TEACHER_USERNAME || 'teach').trim(),
    teacherPassword: process.env.TEACHER_PASSWORD || '',
  };
}

function ensurePrimaryTeacherProfile(db: SchoolDb, teacherUsername: string) {
  const teachers = ensureCollection(db, 'teachers');
  const classes = ensureCollection(db, 'classes');
  const allClassIds = Object.keys(classes);
  if (!teachers.tch_primary) {
    const ts = nowIso();
    teachers.tch_primary = {
      id: 'tch_primary',
      fullName: 'Faculty Teacher',
      employeeCode: teacherUsername,
      email: `${teacherUsername.toLowerCase()}@ica-school.edu`,
      phone: '',
      qualification: 'Faculty Member',
      specialization: 'General Studies',
      assignedClassIds: allClassIds,
      assignedSubjectIds: [],
      joinDate: ts.slice(0, 10),
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
    };
  }
  return teachers.tch_primary;
}

function resolveLiveUserClaims(db: SchoolDb, base: TokenClaims): TokenClaims | null {
  if (base.role === 'ADMIN') {
    return base;
  }
  const cred = db.credentials.find((c) => c.id === base.sub || c.linkedEntityId === base.linkedEntityId);
  if (cred && cred.status !== 'active') {
    return null;
  }

  if (base.role === 'TEACHER') {
    const teachers = ensureCollection(db, 'teachers');
    const teacherDoc = teachers[base.linkedEntityId];
    if (teacherDoc && teacherDoc.status === 'inactive') {
      return null;
    }
    const classes = ensureCollection(db, 'classes');
    const docClasses = Array.isArray(teacherDoc?.assignedClassIds)
      ? (teacherDoc.assignedClassIds as string[])
      : cred?.assignedClassIds || base.assignedClassIds;
    // Primary teacher (`tch_primary`) falls back to all classes if none explicitly constrained yet
    const resolvedClasses =
      base.linkedEntityId === 'tch_primary' && docClasses.length === 0
        ? Object.keys(classes)
        : docClasses;
    return {
      ...base,
      displayName: String(teacherDoc?.fullName || cred?.displayName || base.displayName),
      assignedClassIds: resolvedClasses,
    };
  }

  if (base.role === 'STUDENT') {
    const students = ensureCollection(db, 'students');
    const studentDoc = students[base.linkedEntityId];
    if (studentDoc && studentDoc.status === 'inactive') {
      return null;
    }
    return {
      ...base,
      displayName: String(studentDoc?.fullName || cred?.displayName || base.displayName),
      classId: String(studentDoc?.classId || cred?.classId || base.classId),
    };
  }

  return base;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const parsed = verifyToken(token);
  if (!parsed) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const db = readDb();
  const live = resolveLiveUserClaims(db, parsed);
  if (!live) {
    res.status(403).json({ error: 'This account is inactive or suspended.' });
    return;
  }
  req.authUser = live;
  next();
}

function toUserAccountPayload(claims: TokenClaims) {
  return {
    id: claims.sub,
    uid: claims.sub,
    email: `${claims.username.toLowerCase()}@ica-school.local`,
    username: claims.username,
    displayName: claims.displayName,
    role: claims.role,
    linkedEntityId: claims.linkedEntityId,
    bindingId: `bind_${claims.linkedEntityId}`,
    assignedClassIds: claims.assignedClassIds,
    classId: claims.classId,
    status: 'active' as const,
  };
}

function sanitizeCredentialRow(c: StoredCredential) {
  return {
    id: c.id,
    username: c.username,
    role: c.role,
    displayName: c.displayName,
    linkedEntityId: c.linkedEntityId,
    assignedClassIds: c.assignedClassIds,
    classId: c.classId,
    status: c.status,
    updatedAt: c.updatedAt,
  };
}

function canTeacherAccessRecord(
  collectionName: string,
  record: Record<string, unknown>,
  teacher: TokenClaims,
): boolean {
  const assigned = new Set(teacher.assignedClassIds);
  if (
    collectionName === 'school_settings' ||
    collectionName === 'classes' ||
    collectionName === 'subjects' ||
    collectionName === 'academic_sessions' ||
    collectionName === 'timetables' ||
    collectionName === 'notices'
  ) {
    return true;
  }
  if (collectionName === 'teachers') {
    return record.id === teacher.linkedEntityId || String(record.employeeCode || '').toLowerCase() === teacher.username.toLowerCase();
  }
  const recClassId = String(record.classId || '');
  return assigned.has(recClassId);
}

function canStudentReadRecord(
  collectionName: string,
  record: Record<string, unknown>,
  student: TokenClaims,
): boolean {
  const stuId = student.linkedEntityId;
  const clsId = student.classId;
  switch (collectionName) {
    case 'school_settings':
    case 'classes':
    case 'subjects':
    case 'academic_sessions':
      return true;
    case 'students':
      return record.id === stuId;
    case 'attendance':
      return record.studentId === stuId;
    case 'marks':
    case 'results':
      return record.studentId === stuId && record.published === true;
    case 'reports':
      return (
        record.published === true &&
        (record.studentId === stuId || (record.studentId === '' && record.classId === clsId))
      );
    case 'weekly_diaries':
    case 'tests':
    case 'study_materials':
      return Boolean(clsId) && record.classId === clsId && record.published === true;
    case 'question_papers':
      return Boolean(clsId) && record.classId === clsId && record.status === 'published';
    case 'timetables':
      return Boolean(clsId) && record.classId === clsId;
    case 'notices':
      return (
        record.published === true &&
        (record.targetAudience === 'All' ||
          record.targetAudience === 'Students' ||
          (record.targetAudience === 'Class' && record.targetClassId === clsId))
      );
    default:
      return false;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // 1. Auth Status (public, returns only boolean setup state & suggested usernames — never secrets)
  app.get('/api/auth/status', (_req, res) => {
    const db = readDb();
    const env = getEnvStaffConfig();
    const hasDbAdmin = db.credentials.some((c) => c.role === 'ADMIN');
    const hasAdminCred = Boolean(env.adminPassword) || hasDbAdmin;
    const hasTeacherCred = Boolean(env.teacherPassword) || db.credentials.some((c) => c.role === 'TEACHER');
    res.json({
      needsInitialSetup: !hasAdminCred,
      canClaimStaffAccounts: !hasDbAdmin,
      adminConfigured: hasAdminCred,
      teacherConfigured: hasTeacherCred,
      suggestedAdminUsername: !hasDbAdmin && env.adminUsername === 'admin' ? 'admin24' : env.adminUsername,
      suggestedTeacherUsername:
        !hasDbAdmin && env.teacherUsername === 'Teach' ? 'teach' : env.teacherUsername,
    });
  });

  // 2. One-time initial Admin & Teacher password setup (locks permanently once DB Admin exists)
  app.post('/api/auth/bootstrap', (req, res) => {
    const env = getEnvStaffConfig();
    const db = readDb();
    const hasDbAdmin = db.credentials.some((c) => c.role === 'ADMIN');
    if (hasDbAdmin) {
      res.status(409).json({ error: 'Initial staff credentials have already been configured.' });
      return;
    }

    const adminUsername = String(req.body?.adminUsername || env.adminUsername).trim();
    const adminPassword = String(req.body?.adminPassword || '');
    const teacherUsername = String(req.body?.teacherUsername || env.teacherUsername).trim();
    const teacherPassword = String(req.body?.teacherPassword || '');

    if (!isValidUsername(adminUsername) || !isValidUsername(teacherUsername)) {
      res.status(400).json({ error: 'Usernames must be 3–64 characters (letters, numbers, ., _, -).' });
      return;
    }
    if (adminUsername.toLowerCase() === teacherUsername.toLowerCase()) {
      res.status(400).json({ error: 'Admin and Teacher usernames must be different.' });
      return;
    }
    if (adminPassword.length < 4 || adminPassword.length > 128 || teacherPassword.length < 4 || teacherPassword.length > 128) {
      res.status(400).json({ error: 'Passwords must be between 4 and 128 characters.' });
      return;
    }

    const adminCollision = db.credentials.find(
      (c) =>
        (c.usernameLower === adminUsername.toLowerCase() ||
          c.usernameLower === teacherUsername.toLowerCase()) &&
        c.id !== 'cred_admin_root' &&
        c.id !== 'cred_tch_primary',
    );
    if (adminCollision) {
      res.status(409).json({ error: `Username "${adminCollision.username}" is already in use.` });
      return;
    }

    const ts = nowIso();
    const adminHashed = hashPassword(adminPassword);
    const teacherHashed = hashPassword(teacherPassword);
    const teacherProfile = ensurePrimaryTeacherProfile(db, teacherUsername);

    const remaining = db.credentials.filter(
      (c) => c.id !== 'cred_admin_root' && c.id !== 'cred_tch_primary',
    );

    db.credentials = [
      ...remaining,
      {
        id: 'cred_admin_root',
        username: adminUsername,
        usernameLower: adminUsername.toLowerCase(),
        passwordHash: adminHashed.hash,
        salt: adminHashed.salt,
        role: 'ADMIN',
        displayName: 'School Administrator',
        linkedEntityId: 'admin_root',
        assignedClassIds: [],
        classId: '',
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: 'cred_tch_primary',
        username: teacherUsername,
        usernameLower: teacherUsername.toLowerCase(),
        passwordHash: teacherHashed.hash,
        salt: teacherHashed.salt,
        role: 'TEACHER',
        displayName: String(teacherProfile.fullName || 'Faculty Teacher'),
        linkedEntityId: 'tch_primary',
        assignedClassIds: Array.isArray(teacherProfile.assignedClassIds)
          ? (teacherProfile.assignedClassIds as string[])
          : [],
        classId: '',
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    writeDb(db);
    res.json({ ok: true });
  });

  // 3. Username & Password Login
  app.post('/api/auth/login', (req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const portalRole = req.body?.portalRole as UserRole | undefined;

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const db = readDb();
    const env = getEnvStaffConfig();
    const lower = username.toLowerCase();

    let matchedClaims: Omit<TokenClaims, 'exp'> | null = null;

    // Env var overrides for Admin and Teacher (fall through to DB credential if claimed)
    if (
      env.adminPassword &&
      lower === env.adminUsername.toLowerCase() &&
      safeEqualStrings(password, env.adminPassword)
    ) {
      matchedClaims = {
        sub: 'cred_admin_env',
        username: env.adminUsername,
        role: 'ADMIN',
        displayName: 'School Administrator',
        linkedEntityId: 'admin_root',
        assignedClassIds: [],
        classId: '',
      };
    } else if (
      env.teacherPassword &&
      lower === env.teacherUsername.toLowerCase() &&
      safeEqualStrings(password, env.teacherPassword)
    ) {
      const teacherProfile = ensurePrimaryTeacherProfile(db, env.teacherUsername);
      writeDb(db);
      matchedClaims = {
        sub: 'cred_teacher_env',
        username: env.teacherUsername,
        role: 'TEACHER',
        displayName: String(teacherProfile.fullName || 'Faculty Teacher'),
        linkedEntityId: 'tch_primary',
        assignedClassIds: Array.isArray(teacherProfile.assignedClassIds)
          ? (teacherProfile.assignedClassIds as string[])
          : [],
        classId: '',
      };
    } else {
      const cred = db.credentials.find((c) => c.usernameLower === lower);
      if (!cred || !verifyPassword(password, cred.salt, cred.passwordHash)) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      if (cred.status !== 'active') {
        res.status(403).json({ error: 'This school account is suspended. Contact an Administrator.' });
        return;
      }

      if (cred.role === 'TEACHER') {
        ensurePrimaryTeacherProfile(db, cred.username);
        writeDb(db);
      }

      const live = resolveLiveUserClaims(db, {
        sub: cred.id,
        username: cred.username,
        role: cred.role,
        displayName: cred.displayName,
        linkedEntityId: cred.linkedEntityId,
        assignedClassIds: cred.assignedClassIds,
        classId: cred.classId,
        exp: Date.now() + TOKEN_TTL_MS,
      });
      if (!live) {
        res.status(403).json({ error: 'This school profile is currently inactive.' });
        return;
      }
      matchedClaims = {
        sub: live.sub,
        username: live.username,
        role: live.role,
        displayName: live.displayName,
        linkedEntityId: live.linkedEntityId,
        assignedClassIds: live.assignedClassIds,
        classId: live.classId,
      };
    }

    if (portalRole && matchedClaims.role !== portalRole) {
      const label =
        matchedClaims.role === 'ADMIN'
          ? 'Admin Office'
          : matchedClaims.role === 'TEACHER'
            ? 'Teacher Portal'
            : 'Student Portal';
      res.status(403).json({
        error: `This account belongs to the ${label}. Please select the ${label} tab to sign in.`,
      });
      return;
    }

    const token = signToken(matchedClaims);
    res.json({
      token,
      account: toUserAccountPayload({ ...matchedClaims, exp: Date.now() + TOKEN_TTL_MS }),
    });
  });

  // 4. Current Session Profile
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ account: toUserAccountPayload(req.authUser!) });
  });

  // 5. List Portal Credentials (Admin: all, Teacher: students in assigned classes)
  app.get('/api/auth/credentials', requireAuth, (req: AuthenticatedRequest, res) => {
    const caller = req.authUser!;
    if (caller.role === 'STUDENT') {
      res.status(403).json({ error: 'Students have read-only access.' });
      return;
    }
    const db = readDb();
    const list =
      caller.role === 'ADMIN'
        ? db.credentials.map(sanitizeCredentialRow)
        : db.credentials
            .filter(
              (c) =>
                c.role === 'STUDENT' &&
                (caller.assignedClassIds.includes(c.classId) || caller.assignedClassIds.length === 0),
            )
            .map(sanitizeCredentialRow);
    res.json({ credentials: list });
  });

  // 6. Create or Update Student / Teacher / Staff Username & Password
  app.post('/api/auth/credentials', requireAuth, (req: AuthenticatedRequest, res) => {
    const caller = req.authUser!;
    if (caller.role === 'STUDENT') {
      res.status(403).json({ error: 'Students cannot modify credentials.' });
      return;
    }

    const linkedEntityId = String(req.body?.linkedEntityId || '').trim();
    const role = String(req.body?.role || 'STUDENT') as UserRole;
    const username = String(req.body?.username || '').trim();
    const password = req.body?.password !== undefined ? String(req.body.password) : '';
    const displayName = String(req.body?.displayName || username).trim().slice(0, 120);
    const classId = String(req.body?.classId || '').trim();
    const assignedClassIds = Array.isArray(req.body?.assignedClassIds)
      ? (req.body.assignedClassIds as unknown[]).map(String).slice(0, 20)
      : [];
    const status = req.body?.status === 'suspended' ? 'suspended' : 'active';

    if (!isSafeId(linkedEntityId)) {
      res.status(400).json({ error: 'Valid target account ID is required.' });
      return;
    }
    if (!['ADMIN', 'TEACHER', 'STUDENT'].includes(role)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    if (!isValidUsername(username)) {
      res.status(400).json({ error: 'Username must be 3–64 characters (letters, numbers, ., _, -).' });
      return;
    }

    // Teacher authorization: strictly STUDENT role inside assigned classes
    if (caller.role === 'TEACHER') {
      if (role !== 'STUDENT') {
        res.status(403).json({ error: 'Teachers can only manage Student login credentials.' });
        return;
      }
      if (caller.assignedClassIds.length > 0 && classId && !caller.assignedClassIds.includes(classId)) {
        res.status(403).json({ error: 'You can only manage credentials for students in your assigned classes.' });
        return;
      }
    }

    const db = readDb();
    const lower = username.toLowerCase();
    const existingByEntity = db.credentials.find((c) => c.linkedEntityId === linkedEntityId);
    const conflictByUsername = db.credentials.find(
      (c) => c.usernameLower === lower && c.linkedEntityId !== linkedEntityId,
    );
    if (conflictByUsername) {
      res.status(409).json({ error: `Username "${username}" is already assigned to another account.` });
      return;
    }

    if (!existingByEntity && password.length < 4) {
      res.status(400).json({ error: 'Password is required (minimum 4 characters) when setting up a new account.' });
      return;
    }
    if (password && (password.length < 4 || password.length > 128)) {
      res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      return;
    }

    const ts = nowIso();
    let updatedCred: StoredCredential;
    if (existingByEntity) {
      const nextHash = password ? hashPassword(password) : null;
      updatedCred = {
        ...existingByEntity,
        username,
        usernameLower: lower,
        passwordHash: nextHash ? nextHash.hash : existingByEntity.passwordHash,
        salt: nextHash ? nextHash.salt : existingByEntity.salt,
        displayName: displayName || existingByEntity.displayName,
        assignedClassIds: role === 'TEACHER' ? assignedClassIds : [],
        classId: role === 'STUDENT' ? classId || existingByEntity.classId : '',
        status,
        updatedAt: ts,
      };
      db.credentials = db.credentials.map((c) => (c.id === existingByEntity.id ? updatedCred : c));
    } else {
      const nextHash = hashPassword(password);
      updatedCred = {
        id: `cred_${linkedEntityId}`,
        username,
        usernameLower: lower,
        passwordHash: nextHash.hash,
        salt: nextHash.salt,
        role,
        displayName: displayName || username,
        linkedEntityId,
        assignedClassIds: role === 'TEACHER' ? assignedClassIds : [],
        classId: role === 'STUDENT' ? classId : '',
        status,
        createdAt: ts,
        updatedAt: ts,
      };
      db.credentials.push(updatedCred);
    }

    // Keep linked student/teacher/binding records synchronized
    const bindings = ensureCollection(db, 'role_bindings');
    const bindId = `bind_${linkedEntityId}`;
    if (bindings[bindId]) {
      bindings[bindId] = {
        ...bindings[bindId],
        portalUsername: username,
        status,
        updatedAt: ts,
      };
    }
    if (role === 'STUDENT') {
      const students = ensureCollection(db, 'students');
      if (students[linkedEntityId]) {
        students[linkedEntityId] = {
          ...students[linkedEntityId],
          portalUsername: username,
          updatedAt: ts,
        };
      }
    }

    writeDb(db);
    res.json({ credential: sanitizeCredentialRow(updatedCred) });
  });

  // 7. Read Collection (RBAC Scoped)
  app.get('/api/portal/collections/:name', requireAuth, (req: AuthenticatedRequest, res) => {
    const name = String(req.params.name || '');
    if (!ALLOWED_COLLECTIONS.has(name)) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }

    const caller = req.authUser!;
    const db = readDb();
    const rawMap = ensureCollection(db, name);
    const items: Record<string, unknown>[] = Object.entries(rawMap).map(([id, doc]) => ({
      ...doc,
      id,
    }));

    let filtered = items;
    if (caller.role === 'STUDENT') {
      filtered = items.filter((rec) => canStudentReadRecord(name, rec, caller));
    } else if (caller.role === 'TEACHER') {
      if (name === 'role_bindings') {
        filtered = items.filter(
          (rec) =>
            rec.role === 'STUDENT' &&
            (caller.assignedClassIds.includes(String(rec.classId || '')) || caller.assignedClassIds.length === 0),
        );
      } else if (name === 'activity_logs') {
        filtered = [];
      } else {
        filtered = items.filter((rec) => canTeacherAccessRecord(name, rec, caller));
      }
    }

    res.json({ items: filtered });
  });

  // 8. Create / Set Document
  app.put('/api/portal/collections/:name/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const name = String(req.params.name || '');
    const id = String(req.params.id || '');
    if (!ALLOWED_COLLECTIONS.has(name) || !isSafeId(id)) {
      res.status(400).json({ error: 'Invalid collection or document ID.' });
      return;
    }

    const caller = req.authUser!;
    if (caller.role === 'STUDENT') {
      res.status(403).json({ error: 'Student accounts are strictly read-only.' });
      return;
    }

    const payload = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    if (caller.role === 'TEACHER') {
      if (!TEACHER_WRITABLE_COLLECTIONS.has(name)) {
        res.status(403).json({ error: 'Only an Administrator can modify this section.' });
        return;
      }
      if (name === 'role_bindings') {
        if (payload.role !== 'STUDENT') {
          res.status(403).json({ error: 'Teachers can only provision Student bindings.' });
          return;
        }
      }
      if (
        ['students', 'role_bindings', 'attendance', 'weekly_diaries', 'question_papers', 'tests', 'marks', 'results', 'reports', 'study_materials', 'lesson_plans'].includes(name)
      ) {
        const targetClassId = String(payload.classId || '');
        if (caller.assignedClassIds.length > 0 && targetClassId && !caller.assignedClassIds.includes(targetClassId)) {
          res.status(403).json({ error: 'You can only save records for your assigned classes.' });
          return;
        }
      }
    }

    const db = readDb();
    const col = ensureCollection(db, name);
    const ts = nowIso();
    const existing = col[id];
    col[id] = {
      ...payload,
      id,
      createdAt: existing?.createdAt || ts,
      updatedAt: ts,
    };

    // If Admin creates/updates a class and primary teacher exists with empty/default access, keep primary teacher synced if desired?
    // No silent override; Admin explicitly manages class assignments on Teachers tab.

    writeDb(db);
    res.json({ item: col[id] });
  });

  // 9. Update Document
  app.patch('/api/portal/collections/:name/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const name = String(req.params.name || '');
    const id = String(req.params.id || '');
    if (!ALLOWED_COLLECTIONS.has(name) || !isSafeId(id)) {
      res.status(400).json({ error: 'Invalid collection or document ID.' });
      return;
    }

    const caller = req.authUser!;
    if (caller.role === 'STUDENT') {
      res.status(403).json({ error: 'Student accounts are strictly read-only.' });
      return;
    }

    const db = readDb();
    const col = ensureCollection(db, name);
    const existing = col[id];
    if (!existing) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }

    const updates = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    if (caller.role === 'TEACHER') {
      if (!TEACHER_WRITABLE_COLLECTIONS.has(name)) {
        res.status(403).json({ error: 'Only an Administrator can update this section.' });
        return;
      }
      if (name === 'role_bindings' && existing.role !== 'STUDENT') {
        res.status(403).json({ error: 'Teachers can only update Student bindings.' });
        return;
      }
      const existingClassId = String(existing.classId || '');
      if (
        caller.assignedClassIds.length > 0 &&
        existingClassId &&
        !caller.assignedClassIds.includes(existingClassId)
      ) {
        res.status(403).json({ error: 'You can only update records in your assigned classes.' });
        return;
      }
    }

    col[id] = {
      ...existing,
      ...updates,
      id,
      createdAt: existing.createdAt || nowIso(),
      updatedAt: nowIso(),
    };
    writeDb(db);
    res.json({ item: col[id] });
  });

  // 10. Delete Document
  app.delete('/api/portal/collections/:name/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const name = String(req.params.name || '');
    const id = String(req.params.id || '');
    if (!ALLOWED_COLLECTIONS.has(name) || !isSafeId(id)) {
      res.status(400).json({ error: 'Invalid collection or document ID.' });
      return;
    }

    const caller = req.authUser!;
    if (caller.role === 'STUDENT') {
      res.status(403).json({ error: 'Student accounts are strictly read-only.' });
      return;
    }

    const db = readDb();
    const col = ensureCollection(db, name);
    const existing = col[id];
    if (!existing) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }

    if (caller.role === 'TEACHER') {
      if (!TEACHER_DELETABLE_COLLECTIONS.has(name)) {
        res.status(403).json({ error: 'Only an Administrator can delete this record.' });
        return;
      }
      const existingClassId = String(existing.classId || '');
      if (
        caller.assignedClassIds.length > 0 &&
        existingClassId &&
        !caller.assignedClassIds.includes(existingClassId)
      ) {
        res.status(403).json({ error: 'You can only delete records in your assigned classes.' });
        return;
      }
    }

    delete col[id];

    if (name === 'students' || name === 'teachers') {
      db.credentials = db.credentials.filter((c) => c.linkedEntityId !== id);
    }

    writeDb(db);
    res.json({ ok: true });
  });

  // 11. Seed Sample School Data (Admin only)
  app.post('/api/portal/seed', requireAuth, (req: AuthenticatedRequest, res) => {
    const caller = req.authUser!;
    if (caller.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only an Administrator can load sample school data.' });
      return;
    }

    const db = readDb();
    const ts = nowIso();
    const today = ts.slice(0, 10);
    const month = ts.slice(0, 7);

    const setDoc = (colName: string, docId: string, data: Record<string, unknown>) => {
      const col = ensureCollection(db, colName);
      col[docId] = { ...data, id: docId, createdAt: ts, updatedAt: ts };
    };

    setDoc('school_settings', 'general', {
      settingType: 'general',
      schoolName: 'ICA SECONDARY SCHOOL',
      tagline: 'Committed to Excellence in Education · Grades 1 to 10',
      academicYear: '2026-2027',
      address: 'Campus Road, Education District',
      phone: '+1 (555) 482-9100',
      email: 'office@ica-school.edu',
      updatedBy: caller.linkedEntityId,
    });

    setDoc('school_settings', 'visibility', {
      settingType: 'visibility',
      showWeeklyDiary: true,
      showQuestionPapers: true,
      showTestResults: true,
      showProgressReports: true,
      showAttendance: true,
      showTimetable: true,
      showStudyMaterials: true,
      showNotices: true,
      updatedBy: caller.linkedEntityId,
    });

    setDoc('academic_sessions', 'sess_2026_2027', {
      name: '2026-2027',
      startDate: '2026-08-15',
      endDate: '2027-05-30',
      isCurrent: true,
      status: 'active',
    });

    const env = getEnvStaffConfig();
    const primaryTeacherCred = db.credentials.find((c) => c.role === 'TEACHER');
    const primaryUsername = primaryTeacherCred?.username || env.teacherUsername;

    const sampleClasses = [
      { id: 'cls_grade_5a', name: 'Grade 5', gradeLevel: 5, section: 'A', roomNumber: 'Room 201', classTeacherId: 'tch_primary', classTeacherName: 'Faculty Teacher', capacity: 32, sessionId: 'sess_2026_2027' },
      { id: 'cls_grade_8a', name: 'Grade 8', gradeLevel: 8, section: 'A', roomNumber: 'Room 304', classTeacherId: 'tch_eleanor', classTeacherName: 'Dr. Eleanor Vance', capacity: 35, sessionId: 'sess_2026_2027' },
      { id: 'cls_grade_10a', name: 'Grade 10', gradeLevel: 10, section: 'A', roomNumber: 'Room 402', classTeacherId: 'tch_marcus', classTeacherName: 'Prof. Marcus Sterling', capacity: 30, sessionId: 'sess_2026_2027' },
    ];
    sampleClasses.forEach((c) => setDoc('classes', c.id, c));

    const sampleTeachers = [
      { id: 'tch_primary', fullName: 'Faculty Teacher', employeeCode: primaryUsername, email: `${primaryUsername.toLowerCase()}@ica-school.edu`, phone: '+1 555-310-1000', qualification: 'M.Ed. Curriculum', specialization: 'Core Academics', assignedClassIds: ['cls_grade_5a', 'cls_grade_8a', 'cls_grade_10a'], assignedSubjectIds: ['sub_eng_5a', 'sub_math_8a'], joinDate: '2024-08-01', status: 'active' },
      { id: 'tch_eleanor', fullName: 'Dr. Eleanor Vance', employeeCode: 'TCH-101', email: 'eleanor.vance@ica-school.edu', phone: '+1 555-310-1001', qualification: 'Ph.D. Mathematics', specialization: 'Mathematics & Statistics', assignedClassIds: ['cls_grade_8a', 'cls_grade_10a'], assignedSubjectIds: ['sub_math_8a', 'sub_math_10a'], joinDate: '2022-08-01', status: 'active' },
      { id: 'tch_marcus', fullName: 'Prof. Marcus Sterling', employeeCode: 'TCH-102', email: 'marcus.sterling@ica-school.edu', phone: '+1 555-310-1002', qualification: 'M.Sc. Physics', specialization: 'Physical Sciences', assignedClassIds: ['cls_grade_8a', 'cls_grade_10a'], assignedSubjectIds: ['sub_sci_8a', 'sub_phys_10a'], joinDate: '2023-01-15', status: 'active' },
    ];
    sampleTeachers.forEach((t) => {
      setDoc('teachers', t.id, t);
      setDoc('role_bindings', `bind_${t.id}`, {
        email: t.email,
        role: 'TEACHER',
        linkedEntityId: t.id,
        assignedClassIds: t.assignedClassIds,
        classId: '',
        portalUsername: t.employeeCode.toLowerCase(),
        accessCode: 'Active',
        status: 'active',
      });
    });

    if (primaryTeacherCred) {
      primaryTeacherCred.assignedClassIds = ['cls_grade_5a', 'cls_grade_8a', 'cls_grade_10a'];
      primaryTeacherCred.updatedAt = ts;
    }

    const sampleSubjects = [
      { id: 'sub_eng_5a', name: 'English Literature', code: 'ENG-501', classId: 'cls_grade_5a', className: 'Grade 5 - A', teacherId: 'tch_primary', teacherName: 'Faculty Teacher', weeklyPeriods: 5 },
      { id: 'sub_math_8a', name: 'Algebra & Geometry', code: 'MTH-801', classId: 'cls_grade_8a', className: 'Grade 8 - A', teacherId: 'tch_eleanor', teacherName: 'Dr. Eleanor Vance', weeklyPeriods: 6 },
      { id: 'sub_sci_8a', name: 'General Science', code: 'SCI-802', classId: 'cls_grade_8a', className: 'Grade 8 - A', teacherId: 'tch_marcus', teacherName: 'Prof. Marcus Sterling', weeklyPeriods: 5 },
      { id: 'sub_math_10a', name: 'Advanced Mathematics', code: 'MTH-1001', classId: 'cls_grade_10a', className: 'Grade 10 - A', teacherId: 'tch_eleanor', teacherName: 'Dr. Eleanor Vance', weeklyPeriods: 6 },
      { id: 'sub_phys_10a', name: 'Physics', code: 'PHY-1002', classId: 'cls_grade_10a', className: 'Grade 10 - A', teacherId: 'tch_marcus', teacherName: 'Prof. Marcus Sterling', weeklyPeriods: 5 },
    ];
    sampleSubjects.forEach((s) => setDoc('subjects', s.id, s));

    const sampleStudents = [
      { id: 'stu_aarav', fullName: 'Aarav Patel', admissionNo: 'ADM-2026-001', rollNo: '01', classId: 'cls_grade_8a', className: 'Grade 8', section: 'A', guardianName: 'Rajesh Patel', guardianPhone: '+1 555-701-1101', email: 'aarav.patel@ica-school.edu', portalUsername: 'aarav01', dateOfBirth: '2012-04-12', gender: 'Male', status: 'active' },
      { id: 'stu_sophia', fullName: 'Sophia Lin', admissionNo: 'ADM-2026-002', rollNo: '02', classId: 'cls_grade_8a', className: 'Grade 8', section: 'A', guardianName: 'David Lin', guardianPhone: '+1 555-701-1102', email: 'sophia.lin@ica-school.edu', portalUsername: 'sophia02', dateOfBirth: '2012-09-21', gender: 'Female', status: 'active' },
      { id: 'stu_maya', fullName: 'Maya Hassan', admissionNo: 'ADM-2026-004', rollNo: '01', classId: 'cls_grade_10a', className: 'Grade 10', section: 'A', guardianName: 'Tariq Hassan', guardianPhone: '+1 555-701-1104', email: 'maya.hassan@ica-school.edu', portalUsername: 'maya01', dateOfBirth: '2010-11-18', gender: 'Female', status: 'active' },
      { id: 'stu_ethan', fullName: 'Ethan Brooks', admissionNo: 'ADM-2026-005', rollNo: '01', classId: 'cls_grade_5a', className: 'Grade 5', section: 'A', guardianName: 'Laura Brooks', guardianPhone: '+1 555-701-1105', email: 'ethan.brooks@ica-school.edu', portalUsername: 'ethan01', dateOfBirth: '2015-07-03', gender: 'Male', status: 'active' },
    ];
    sampleStudents.forEach((st) => {
      setDoc('students', st.id, st);
      setDoc('role_bindings', `bind_${st.id}`, {
        email: st.email,
        role: 'STUDENT',
        linkedEntityId: st.id,
        assignedClassIds: [],
        classId: st.classId,
        portalUsername: st.portalUsername,
        accessCode: 'Set by Staff',
        status: 'active',
      });
    });

    setDoc('attendance', 'att_1', { studentId: 'stu_aarav', studentName: 'Aarav Patel', rollNo: '01', classId: 'cls_grade_8a', date: today, month, status: 'Present', remarks: '', markedBy: 'tch_primary', markedByName: 'Faculty Teacher' });
    setDoc('attendance', 'att_2', { studentId: 'stu_sophia', studentName: 'Sophia Lin', rollNo: '02', classId: 'cls_grade_8a', date: today, month, status: 'Present', remarks: '', markedBy: 'tch_primary', markedByName: 'Faculty Teacher' });
    setDoc('attendance', 'att_3', { studentId: 'stu_maya', studentName: 'Maya Hassan', rollNo: '01', classId: 'cls_grade_10a', date: today, month, status: 'Present', remarks: '', markedBy: 'tch_primary', markedByName: 'Faculty Teacher' });

    setDoc('weekly_diaries', 'diary_sample_1', {
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      teacherId: 'tch_primary',
      teacherName: 'Faculty Teacher',
      weekLabel: 'Week 14 · December 2026',
      date: today,
      topicsCovered: 'Linear equations in two variables and slope-intercept graphing.',
      classwork: 'Solved Exercise 4.2 questions 1 to 8 on graph paper.',
      homework: 'Complete Worksheet 4B (problems 1–12) and verify intercepts.',
      upcomingTopics: 'Simultaneous linear equations by elimination method.',
      submissionDate: '2026-12-20',
      published: true,
    });

    setDoc('question_papers', 'paper_sample_1', {
      title: 'Monthly Mathematics Assessment — Linear Algebra',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      chapter: 'Chapter 4: Linear Equations',
      examType: 'Monthly',
      examDate: '2026-12-22',
      durationMinutes: 60,
      totalMarks: 25,
      mcqs: [
        { question: 'What is the slope of the line y = 3x - 5?', options: ['3', '-5', '5', '-3'], correctIndex: 0, marks: 2 },
        { question: 'Which point lies on the line x + y = 7?', options: ['(2, 4)', '(3, 4)', '(1, 5)', '(4, 4)'], correctIndex: 1, marks: 2 },
      ],
      shortQuestions: [
        { question: 'Find the x-intercept and y-intercept of 2x + 3y = 12.', marks: 5 },
        { question: 'Solve for x: 4(x - 2) = 2x + 10.', marks: 6 },
      ],
      longQuestions: [
        { question: 'Plot the equations y = 2x + 1 and y = -x + 7 on the same grid and determine their point of intersection.', marks: 10 },
      ],
      instructions: 'Show all algebraic steps clearly.',
      status: 'published',
      teacherId: 'tch_primary',
      teacherName: 'Faculty Teacher',
    });

    setDoc('tests', 'test_sample_1', {
      title: 'Weekly Quiz: Linear Equations',
      testType: 'Weekly',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      chapter: 'Chapter 4: Linear Equations',
      testDate: '2026-12-21',
      totalMarks: 25,
      passingMarks: 10,
      published: true,
      teacherId: 'tch_primary',
      teacherName: 'Faculty Teacher',
    });

    setDoc('marks', 'mark_1', { testId: 'test_sample_1', testTitle: 'Weekly Quiz: Linear Equations', testType: 'Weekly', testDate: '2026-12-21', classId: 'cls_grade_8a', className: 'Grade 8 - A', subjectId: 'sub_math_8a', subjectName: 'Algebra & Geometry', studentId: 'stu_aarav', studentName: 'Aarav Patel', rollNo: '01', obtainedMarks: 23, totalMarks: 25, percentage: 92, grade: 'A+', remarks: 'Excellent analytical clarity.', published: true, teacherId: 'tch_primary' });
    setDoc('marks', 'mark_2', { testId: 'test_sample_1', testTitle: 'Weekly Quiz: Linear Equations', testType: 'Weekly', testDate: '2026-12-21', classId: 'cls_grade_8a', className: 'Grade 8 - A', subjectId: 'sub_math_8a', subjectName: 'Algebra & Geometry', studentId: 'stu_sophia', studentName: 'Sophia Lin', rollNo: '02', obtainedMarks: 21, totalMarks: 25, percentage: 84, grade: 'A', remarks: 'Very good graphing precision.', published: true, teacherId: 'tch_primary' });

    setDoc('results', 'res_aarav_t1', {
      title: 'Term 1 Academic Transcript',
      term: 'Term 1 · 2026',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      studentId: 'stu_aarav',
      studentName: 'Aarav Patel',
      rollNo: '01',
      subjectBreakdown: [
        { subjectName: 'Algebra & Geometry', obtained: 92, max: 100, grade: 'A+' },
        { subjectName: 'General Science', obtained: 88, max: 100, grade: 'A' },
      ],
      totalObtained: 180,
      totalMax: 200,
      percentage: 90,
      grade: 'A+',
      remarks: 'Consistent academic excellence across all subjects.',
      published: true,
      generatedBy: 'tch_primary',
    });

    setDoc('reports', 'rep_aarav_1', {
      reportType: 'Individual Student',
      title: 'Aarav Patel — Term 1 Progress Report',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      studentId: 'stu_aarav',
      studentName: 'Aarav Patel',
      periodLabel: 'December 2026',
      summaryText: 'Strong academic progress across Mathematics and Science.',
      summaryStats: { totalMarks: 200, obtainedMarks: 180, percentage: 90, attendanceRate: 100, grade: 'A+' },
      teacherRemarks: 'Demonstrates leadership in problem-solving exercises.',
      published: true,
      generatedBy: 'tch_primary',
      generatedByName: 'Faculty Teacher',
    });

    setDoc('timetables', 'tt_1', { classId: 'cls_grade_8a', className: 'Grade 8 - A', dayOfWeek: 'Monday', periodNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: 'sub_math_8a', subjectName: 'Algebra & Geometry', teacherId: 'tch_eleanor', teacherName: 'Dr. Eleanor Vance', roomNumber: 'Room 304' });
    setDoc('timetables', 'tt_2', { classId: 'cls_grade_8a', className: 'Grade 8 - A', dayOfWeek: 'Monday', periodNumber: 2, startTime: '09:20', endTime: '10:05', subjectId: 'sub_sci_8a', subjectName: 'General Science', teacherId: 'tch_marcus', teacherName: 'Prof. Marcus Sterling', roomNumber: 'Lab 2' });

    setDoc('notices', 'notice_1', {
      title: 'Winter Examination Schedule Released',
      category: 'Exam Schedule',
      content: 'Term examinations for Grades 1 to 10 begin December 22. Check your class timetable and question bank notes.',
      targetAudience: 'All',
      targetClassId: '',
      targetClassName: '',
      eventDate: '2026-12-22',
      published: true,
      authorId: 'admin_root',
      authorName: 'ICA SECONDARY SCHOOL Admin',
      authorRole: 'ADMIN',
    });

    setDoc('study_materials', 'mat_1', {
      title: 'Linear Equations Solved Practice Sheet',
      materialType: 'Worksheet',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      chapter: 'Chapter 4: Linear Equations',
      description: 'Step-by-step practice sheet with slope-intercept and graphing exercises.',
      fileName: 'Linear_Equations_Practice_Sheet.pdf',
      fileSizeLabel: '420 KB',
      externalUrl: '',
      contentPreview: '1. Find the slope of 3x - 2y = 8.\n2. Graph y = -2x + 5 and mark intercepts.',
      published: true,
      teacherId: 'tch_primary',
      teacherName: 'Faculty Teacher',
    });

    setDoc('lesson_plans', 'plan_1', {
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      chapter: 'Chapter 4: Linear Equations',
      topic: 'Solving Systems by Elimination',
      objectives: 'Students will solve pairs of linear equations using addition and subtraction.',
      activities: 'Guided whiteboard examples followed by paired worksheet stations.',
      assignments: 'Exercise 4.4 problems 1–10.',
      plannedDate: '2026-12-18',
      status: 'Pending',
      teacherId: 'tch_primary',
      teacherName: 'Faculty Teacher',
    });

    writeDb(db);
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ICA Secondary School CMS running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
