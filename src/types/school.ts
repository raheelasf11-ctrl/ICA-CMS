export type UserRole = 'ADMIN' | 'TEACHER' | 'STUDENT';

export interface UserAccount {
  id: string;
  uid: string;
  email: string;
  username?: string;
  displayName: string;
  role: UserRole;
  linkedEntityId: string;
  bindingId: string;
  assignedClassIds: string[];
  classId: string;
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PortalCredentialSummary {
  id: string;
  username: string;
  role: UserRole;
  displayName: string;
  linkedEntityId: string;
  assignedClassIds: string[];
  classId: string;
  status: 'active' | 'suspended';
  updatedAt?: string;
}

export interface RoleBinding {
  id: string;
  email: string;
  role: UserRole;
  linkedEntityId: string;
  assignedClassIds: string[];
  classId: string;
  portalUsername: string;
  accessCode: string;
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolGeneralSettings {
  id: string;
  settingType: 'general';
  schoolName: string;
  tagline: string;
  academicYear: string;
  address: string;
  phone: string;
  email: string;
  updatedBy: string;
}

export interface StudentVisibilitySettings {
  id: string;
  settingType: 'visibility';
  showWeeklyDiary: boolean;
  showQuestionPapers: boolean;
  showTestResults: boolean;
  showProgressReports: boolean;
  showAttendance: boolean;
  showTimetable: boolean;
  showStudyMaterials: boolean;
  showNotices: boolean;
  updatedBy: string;
}

export interface AcademicSession {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: 'active' | 'archived';
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: number;
  section: string;
  roomNumber: string;
  classTeacherId: string;
  classTeacherName: string;
  capacity: number;
  sessionId: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  classId: string;
  className: string;
  teacherId: string;
  teacherName: string;
  weeklyPeriods: number;
}

export interface Teacher {
  id: string;
  fullName: string;
  employeeCode: string;
  email: string;
  phone: string;
  qualification: string;
  specialization: string;
  assignedClassIds: string[];
  assignedSubjectIds: string[];
  joinDate: string;
  status: 'active' | 'inactive';
}

export interface Student {
  id: string;
  fullName: string;
  admissionNo: string;
  rollNo: string;
  classId: string;
  className: string;
  section: string;
  guardianName: string;
  guardianPhone: string;
  email: string;
  portalUsername: string;
  dateOfBirth: string;
  gender: 'Male' | 'Female' | 'Other';
  status: 'active' | 'inactive';
}

export type AttendanceStatus = 'Present' | 'Absent' | 'Leave';

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  classId: string;
  date: string;
  month: string;
  status: AttendanceStatus;
  remarks: string;
  markedBy: string;
  markedByName: string;
}

export interface WeeklyDiary {
  id: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  weekLabel: string;
  date: string;
  topicsCovered: string;
  classwork: string;
  homework: string;
  upcomingTopics: string;
  submissionDate: string;
  published: boolean;
}

export interface McqItem {
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  marks: number;
}

export interface TextQuestionItem {
  question: string;
  marks: number;
}

export interface QuestionPaper {
  id: string;
  title: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  chapter: string;
  examType: 'Weekly' | 'Monthly' | 'Mid-Term' | 'Final';
  examDate: string;
  durationMinutes: number;
  totalMarks: number;
  mcqs: McqItem[];
  shortQuestions: TextQuestionItem[];
  longQuestions: TextQuestionItem[];
  instructions: string;
  status: 'draft' | 'published';
  teacherId: string;
  teacherName: string;
}

export type TestCategory =
  | 'Daily Test'
  | 'Assessment 1'
  | 'Assessment 2'
  | 'Final Paper'
  | 'Weekly'
  | 'Monthly'
  | 'Chapter-wise'
  | 'Term';

export interface TestItem {
  id: string;
  title: string;
  testType: TestCategory;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  chapter: string;
  testDate: string;
  totalMarks: number;
  passingMarks: number;
  published: boolean;
  teacherId: string;
  teacherName: string;
}

export interface ExtractedStudentRow {
  tempId: string;
  fullName: string;
  rollNo: string;
  fatherName: string;
  admissionNo?: string;
  gender?: 'Male' | 'Female' | 'Other';
}

export interface MarkRecord {
  id: string;
  testId: string;
  testTitle: string;
  testType: string;
  testDate: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  grade: string;
  remarks: string;
  published: boolean;
  teacherId: string;
}

export interface SubjectBreakdownItem {
  subjectName: string;
  obtained: number;
  max: number;
  grade: string;
}

export interface ResultSummary {
  id: string;
  title: string;
  term: string;
  classId: string;
  className: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  subjectBreakdown: SubjectBreakdownItem[];
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  remarks: string;
  published: boolean;
  generatedBy: string;
}

export type ReportType =
  | 'Individual Student'
  | 'Class Performance'
  | 'Weekly Test'
  | 'Monthly Test'
  | 'Attendance'
  | 'Subject Result'
  | 'Homework Completion';

export interface ReportDocument {
  id: string;
  reportType: ReportType;
  title: string;
  classId: string;
  className: string;
  studentId: string;
  studentName: string;
  periodLabel: string;
  summaryText: string;
  summaryStats: {
    totalMarks?: number;
    obtainedMarks?: number;
    percentage?: number;
    attendanceRate?: number;
    grade?: string;
    studentCount?: number;
    completedCount?: number;
  };
  teacherRemarks: string;
  published: boolean;
  generatedBy: string;
  generatedByName: string;
}

export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';

export interface TimetableEntry {
  id: string;
  classId: string;
  className: string;
  dayOfWeek: DayOfWeek;
  periodNumber: number;
  startTime: string;
  endTime: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  roomNumber: string;
}

export type NoticeCategory =
  | 'Announcement'
  | 'Exam Schedule'
  | 'Holiday'
  | 'Test Date'
  | 'School Event'
  | 'Homework Reminder'
  | 'Instruction';

export interface NoticeItem {
  id: string;
  title: string;
  category: NoticeCategory;
  content: string;
  targetAudience: 'All' | 'Teachers' | 'Students' | 'Class';
  targetClassId: string;
  targetClassName: string;
  eventDate: string;
  published: boolean;
  authorId: string;
  authorName: string;
  authorRole: 'ADMIN' | 'TEACHER';
}

export interface StudyMaterial {
  id: string;
  title: string;
  materialType: 'PDF Notes' | 'Worksheet' | 'Question Bank' | 'Study Guide';
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  chapter: string;
  description: string;
  fileName: string;
  fileSizeLabel: string;
  externalUrl: string;
  contentPreview: string;
  published: boolean;
  teacherId: string;
  teacherName: string;
}

export interface LessonPlan {
  id: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  chapter: string;
  topic: string;
  objectives: string;
  activities: string;
  assignments: string;
  plannedDate: string;
  status: 'Pending' | 'Completed';
  teacherId: string;
  teacherName: string;
}

export interface ActivityLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: 'ADMIN' | 'TEACHER';
  action: string;
  module: string;
  targetTitle: string;
  createdAt?: unknown;
}
