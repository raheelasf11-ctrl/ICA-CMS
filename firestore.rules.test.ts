/**
 * Security Rules Verification Spec for Oakridge Smart School CMS.
 * Validates the 12 adversarial payloads against the Firestore security rules invariants.
 */

export interface AdversarialTestCase {
  id: string;
  name: string;
  actorRole: 'UNAUTHENTICATED' | 'STUDENT' | 'TEACHER_CLASS_1A' | 'UNVERIFIED_ADMIN_SPOOF';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 'DD-01',
    name: 'Self-Admin Escalation on /users',
    actorRole: 'STUDENT',
    operation: 'update',
    path: 'users/student_uid_1',
    payload: { role: 'ADMIN', status: 'active' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Shadow Field Injection on weekly_diaries',
    actorRole: 'TEACHER_CLASS_1A',
    operation: 'create',
    path: 'weekly_diaries/diary_999',
    payload: { classId: 'class_1a', homework: 'Page 10', isApprovedOverride: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Unverified Email Spoof as Admin',
    actorRole: 'UNVERIFIED_ADMIN_SPOOF',
    operation: 'update',
    path: 'school_settings/general',
    payload: { schoolName: 'Hijacked School' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Student Marks Tampering',
    actorRole: 'STUDENT',
    operation: 'update',
    path: 'marks/mark_1',
    payload: { obtainedMarks: 100, grade: 'A+' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Student Attendance Creation',
    actorRole: 'STUDENT',
    operation: 'create',
    path: 'attendance/att_99',
    payload: { studentId: 'student_1', classId: 'class_1a', status: 'Present' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Cross-Class Teacher Write',
    actorRole: 'TEACHER_CLASS_1A',
    operation: 'create',
    path: 'question_papers/paper_unauth',
    payload: { classId: 'class_5b', title: 'Unauthorized Paper' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Cross-Student PII Read',
    actorRole: 'STUDENT',
    operation: 'get',
    path: 'students/student_2',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Unpublished Diary Read by Student',
    actorRole: 'STUDENT',
    operation: 'get',
    path: 'weekly_diaries/diary_draft',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Oversized Document ID Poisoning',
    actorRole: 'TEACHER_CLASS_1A',
    operation: 'create',
    path: `lesson_plans/${'x'.repeat(200)}`,
    payload: { classId: 'class_1a', topic: 'Overflow ID' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Immutable createdAt Mutation',
    actorRole: 'TEACHER_CLASS_1A',
    operation: 'update',
    path: 'lesson_plans/plan_1',
    payload: { createdAt: '2020-01-01T00:00:00Z', status: 'Completed' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Teacher Class Creation Escalation',
    actorRole: 'TEACHER_CLASS_1A',
    operation: 'create',
    path: 'classes/class_10x',
    payload: { name: 'Grade 10', gradeLevel: 10, section: 'X' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Client-Spoofed Timestamp on Notice',
    actorRole: 'TEACHER_CLASS_1A',
    operation: 'create',
    path: 'notices/notice_spoof',
    payload: { title: 'Fake Date', createdAt: '1999-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
];
