import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Database, Lock, Plus, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NavSectionId } from '../components/LayoutShell';
import {
  ActivityLog,
  AttendanceRecord,
  LessonPlan,
  MarkRecord,
  NoticeItem,
  QuestionPaper,
  ReportDocument,
  SchoolClass,
  Student,
  StudentVisibilitySettings,
  Subject,
  Teacher,
  TestItem,
  WeeklyDiary,
} from '../types/school';

interface OverviewDashboardProps {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  attendance: AttendanceRecord[];
  tests: TestItem[];
  marks: MarkRecord[];
  reports: ReportDocument[];
  diaries: WeeklyDiary[];
  lessonPlans: LessonPlan[];
  notices: NoticeItem[];
  papers: QuestionPaper[];
  activityLogs: ActivityLog[];
  visibility: StudentVisibilitySettings | null;
  onNavigate: (section: NavSectionId) => void;
  onSeedSampleData: () => Promise<void>;
  seeding: boolean;
}

export function OverviewDashboard({
  classes,
  subjects,
  teachers,
  students,
  attendance,
  tests,
  marks,
  reports,
  diaries,
  lessonPlans,
  notices,
  papers,
  activityLogs,
  visibility,
  onNavigate,
  onSeedSampleData,
  seeding,
}: OverviewDashboardProps) {
  const { activeRole, userAccount, previewTeacherId, previewStudentId } = useAuth();

  const currentTeacher = useMemo(() => {
    if (activeRole !== 'TEACHER') return null;
    const targetId = previewTeacherId || userAccount?.linkedEntityId || '';
    return teachers.find((t) => t.id === targetId) || teachers[0] || null;
  }, [activeRole, previewTeacherId, userAccount, teachers]);

  const currentStudent = useMemo(() => {
    if (activeRole !== 'STUDENT') return null;
    const targetId = previewStudentId || userAccount?.linkedEntityId || '';
    return students.find((s) => s.id === targetId) || students[0] || null;
  }, [activeRole, previewStudentId, userAccount, students]);

  const today = new Date().toISOString().slice(0, 10);
  const upcomingTests = useMemo(
    () => tests.filter((t) => t.testDate >= today),
    [tests, today],
  );
  const pendingReports = useMemo(
    () => reports.filter((r) => !r.published),
    [reports],
  );

  const attendanceChartData = useMemo(() => {
    if (classes.length === 0) return [];
    return classes.slice(0, 6).map((cls) => {
      const clsAtt = attendance.filter((a) => a.classId === cls.id);
      return {
        name: `${cls.name}-${cls.section}`,
        Present: clsAtt.filter((a) => a.status === 'Present').length,
        Absent: clsAtt.filter((a) => a.status === 'Absent').length,
        Leave: clsAtt.filter((a) => a.status === 'Leave').length,
      };
    });
  }, [classes, attendance]);

  // STUDENT PORTAL OVERVIEW (READ-ONLY)
  if (activeRole === 'STUDENT') {
    const stuClassId = currentStudent?.classId || userAccount?.classId || '';
    const myAttendance = attendance.filter((a) => a.studentId === currentStudent?.id);
    const presentCount = myAttendance.filter((a) => a.status === 'Present').length;
    const attPct = myAttendance.length > 0 ? Math.round((presentCount / myAttendance.length) * 100) : 100;
    const myTests = tests.filter((t) => t.classId === stuClassId && t.published);
    const myMarks = marks.filter((m) => m.studentId === currentStudent?.id && m.published);
    const myDiaries = diaries.filter((d) => d.classId === stuClassId && d.published);
    const myNotices = notices.filter(
      (n) =>
        n.published &&
        (n.targetAudience === 'All' ||
          n.targetAudience === 'Students' ||
          (n.targetAudience === 'Class' && n.targetClassId === stuClassId)),
    );

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-700 mb-1 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Student Portal · Read-Only Access
            </p>
            <h2 className="text-xl font-bold text-slate-900">
              {currentStudent ? currentStudent.fullName : userAccount?.displayName || 'Student Profile'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {currentStudent
                ? `${currentStudent.className} - Section ${currentStudent.section} · Roll No ${currentStudent.rollNo} · Admission ${currentStudent.admissionNo}`
                : 'Academic overview for your enrolled class'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('timetable')}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap self-start sm:self-center"
          >
            View Class Timetable
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Attendance Rate</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {visibility?.showAttendance === false ? 'Hidden' : `${attPct}%`}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {myAttendance.length} recorded days
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Published Tests</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {myTests.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Active class schedule</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Graded Assessments</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {visibility?.showTestResults === false ? 'Hidden' : myMarks.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Published marks records</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Weekly Diary Entries</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {visibility?.showWeeklyDiary === false ? 'Hidden' : myDiaries.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Homework &amp; classwork</p>
          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">Recent Homework &amp; Classwork</h3>
              <button
                type="button"
                onClick={() => onNavigate('weekly_diary')}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Open Diary
              </button>
            </div>
            {visibility?.showWeeklyDiary === false ? (
              <p className="text-sm text-slate-500">Weekly diary visibility is currently disabled by Administration.</p>
            ) : myDiaries.length === 0 ? (
              <p className="text-sm text-slate-500">No published diary entries for your class yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myDiaries.slice(0, 4).map((d) => (
                  <div key={d.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {d.subjectName} · {d.weekLabel}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Due: {d.submissionDate || 'N/A'} · Teacher: {d.teacherName}
                    </p>
                    <p className="text-sm text-slate-700 mt-1.5">{d.homework}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">Important Announcements</h3>
              <button
                type="button"
                onClick={() => onNavigate('notices')}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Notice Board
              </button>
            </div>
            {visibility?.showNotices === false ? (
              <p className="text-sm text-slate-500">Notice board visibility is currently restricted.</p>
            ) : myNotices.length === 0 ? (
              <p className="text-sm text-slate-500">No active school announcements.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myNotices.slice(0, 4).map((n) => (
                  <div key={n.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {n.category} · {n.eventDate || 'General Notice'}
                    </p>
                    <p className="text-sm text-slate-700 mt-1 line-clamp-2">{n.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // TEACHER PORTAL OVERVIEW
  if (activeRole === 'TEACHER') {
    const assignedClassIds = currentTeacher?.assignedClassIds || [];
    const myClasses = classes.filter((c) => assignedClassIds.includes(c.id));
    const mySubjects = subjects.filter(
      (s) => s.teacherId === currentTeacher?.id || assignedClassIds.includes(s.classId),
    );
    const myPendingPlans = lessonPlans.filter(
      (p) => assignedClassIds.includes(p.classId) && p.status === 'Pending',
    );
    const myPapers = papers.filter((p) => assignedClassIds.includes(p.classId));

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-700 mb-1">Faculty Workspace</p>
            <h2 className="text-xl font-bold text-slate-900">
              {currentTeacher ? currentTeacher.fullName : userAccount?.displayName}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {currentTeacher
                ? `${currentTeacher.specialization} · Assigned to ${myClasses.length} classes`
                : 'Manage attendance, diaries, tests, papers, and lesson plans for your assigned classes.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('manage_students')}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Manage Students (Class 1st to 10th)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tests_marks')}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Marks &amp; Assessments
            </button>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Mark Attendance
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Assigned Classes</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {myClasses.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">{mySubjects.length} subjects</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Question Papers</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {myPapers.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Draft &amp; published</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Pending Lesson Plans</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {myPendingPlans.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Upcoming topics</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Upcoming Tests</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {upcomingTests.filter((t) => assignedClassIds.includes(t.classId)).length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Scheduled assessments</p>
          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-4">Your Assigned Classes</h3>
            {myClasses.length === 0 ? (
              <p className="text-sm text-slate-500">No classes assigned yet. Contact the Administrator.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myClasses.map((c) => {
                  const count = students.filter((s) => s.classId === c.id).length;
                  return (
                    <div key={c.id} className="py-3 flex items-center justify-between first:pt-0 last:pb-0">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {c.name} · Section {c.section}
                        </p>
                        <p className="text-xs text-slate-500">
                          {c.roomNumber || 'Main Wing'} · {count} enrolled students
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('weekly_diary')}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        Update Diary
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-4">Pending Lesson Plans</h3>
            {myPendingPlans.length === 0 ? (
              <p className="text-sm text-slate-500">All scheduled lesson plans are completed.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myPendingPlans.slice(0, 5).map((plan) => (
                  <div key={plan.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-slate-900">{plan.topic}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {plan.className} · {plan.subjectName} · Target: {plan.plannedDate}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ADMIN DASHBOARD OVERVIEW
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-indigo-700 mb-1">Admin Office · Full Control</p>
          <h2 className="text-xl font-bold text-slate-900">
            {userAccount?.displayName || 'School Administrator'}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Manage classes 1st to 10th, teachers, student bulk imports, timetables, marks, and school settings.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('manage_students')}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Manage Students (Class 1st to 10th)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('teachers_students')}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            Teachers &amp; Logins
          </button>
        </div>
      </div>

      {classes.length === 0 && students.length === 0 && (
        <div className="bg-white border border-blue-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Initialize Your School Workspace
              </h2>
              <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                Load realistic sample data (Grades 5–10 classes, teachers, students, attendance, weekly
                diaries, question papers, timetables, and notices) to test all modules immediately, or
                add your own school records directly.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={seeding}
              onClick={() => void onSeedSampleData()}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {seeding ? 'Loading Sample Data...' : 'Load Sample School Data'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('classes_subjects')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Class
            </button>
          </div>
        </div>
      )}

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Students</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {students.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {students.filter((s) => s.status === 'active').length} active
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Teachers</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {teachers.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {teachers.filter((t) => t.status === 'active').length} active faculty
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Classes</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {classes.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Grades 1 to 10</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Subjects</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {subjects.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Curriculum mapped</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Upcoming Tests</p>
          <p className="text-2xl font-bold text-blue-700 font-mono tabular-nums mt-1">
            {upcomingTests.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">{tests.length} total tests</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Pending Reports</p>
          <p className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1">
            {pendingReports.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">{reports.length} generated</p>
        </div>
      </div>

      {/* Attendance Overview Chart & Recent Activities */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Attendance Overview</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Present, Absent, and Leave counts recorded by class
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Open Attendance
            </button>
          </div>

          {attendanceChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-slate-100">
              Add classes and mark attendance to see class attendance distribution.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={attendanceChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Present" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Leave" fill="#d97706" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Absent" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900">Recent Activities</h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {activityLogs.length} events
            </span>
          </div>

          {activityLogs.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm text-slate-600 mb-1">No recent activity logged yet</p>
              <p className="text-xs text-slate-400">
                Actions taken across classes, marks, papers, and notices appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-y-auto max-h-64">
              {activityLogs.slice(0, 8).map((log) => (
                <div key={log.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-sm font-medium text-slate-900">
                    {log.action}: <span className="font-semibold">{log.targetTitle}</span>
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {log.actorName} · {log.module} · {log.actorRole}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Operations Row */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">Administrative Shortcuts</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('manage_students')}
            className="p-4 text-left border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 rounded-xl transition-colors"
          >
            <p className="text-sm font-semibold text-slate-900">Manage Students (1st to 10th)</p>
            <p className="text-xs text-slate-500 mt-1">
              Import student lists from picture, Excel, or CSV per class
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('timetable')}
            className="p-4 text-left border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 rounded-xl transition-colors"
          >
            <p className="text-sm font-semibold text-slate-900">Timetable Builder</p>
            <p className="text-xs text-slate-500 mt-1">
              Schedule weekly periods and teacher room slots
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('results_reports')}
            className="p-4 text-left border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 rounded-xl transition-colors"
          >
            <p className="text-sm font-semibold text-slate-900">Publish Results &amp; PDFs</p>
            <p className="text-xs text-slate-500 mt-1">
              Generate student report cards and export PDF sheets
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="p-4 text-left border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 rounded-xl transition-colors"
          >
            <p className="text-sm font-semibold text-slate-900">Student Visibility Controls</p>
            <p className="text-xs text-slate-500 mt-1">
              Control which modules and publications students view
            </p>
          </button>
        </div>
      </div>
    </div>
  );
}
