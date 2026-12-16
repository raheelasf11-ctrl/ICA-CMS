import { useCallback, useEffect, useState } from 'react';
import { orderBy, where } from 'firebase/firestore';
import { ClassDirectoryAndImport } from './components/ClassDirectoryAndImport';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LayoutShell, NavSectionId } from './components/LayoutShell';
import { LoginPortal } from './components/LoginPortal';
import { ToastContainer, ToastMessage } from './components/ui/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import {
  fetchCollection,
  fetchDocument,
} from './lib/schoolService';
import { seedSampleSchoolData } from './lib/seedData';
import { AttendanceModule } from './modules/AttendanceModule';
import { ClassesSubjectsModule } from './modules/ClassesSubjectsModule';
import { LessonPlansModule } from './modules/LessonPlansModule';
import { NoticeBoardModule } from './modules/NoticeBoardModule';
import { OverviewDashboard } from './modules/OverviewDashboard';
import { PaperManagementModule } from './modules/PaperManagementModule';
import { ResourcesModule } from './modules/ResourcesModule';
import { ResultsReportsModule } from './modules/ResultsReportsModule';
import { SchoolSettingsModule } from './modules/SchoolSettingsModule';
import { TeachersStudentsModule } from './modules/TeachersStudentsModule';
import { TestsMarksModule } from './modules/TestsMarksModule';
import { TimetableModule } from './modules/TimetableModule';
import { WeeklyDiaryModule } from './modules/WeeklyDiaryModule';
import {
  AcademicSession,
  ActivityLog,
  AttendanceRecord,
  LessonPlan,
  MarkRecord,
  NoticeItem,
  QuestionPaper,
  ReportDocument,
  ResultSummary,
  RoleBinding,
  SchoolClass,
  SchoolGeneralSettings,
  Student,
  StudentVisibilitySettings,
  StudyMaterial,
  Subject,
  Teacher,
  TestItem,
  TimetableEntry,
  UserAccount,
  WeeklyDiary,
} from './types/school';

function SchoolWorkspace() {
  const { userAccount, authReady, activeRole, refreshAccount } = useAuth();
  const [activeSection, setActiveSection] = useState<NavSectionId>('overview');
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Core collections state
  const [generalSettings, setGeneralSettings] = useState<SchoolGeneralSettings | null>(null);
  const [visibilitySettings, setVisibilitySettings] = useState<StudentVisibilitySettings | null>(null);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [roleBindings, setRoleBindings] = useState<RoleBinding[]>([]);
  const [userAccounts, setUserAccounts] = useState<UserAccount[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [diaries, setDiaries] = useState<WeeklyDiary[]>([]);
  const [papers, setPapers] = useState<QuestionPaper[]>([]);
  const [tests, setTests] = useState<TestItem[]>([]);
  const [marks, setMarks] = useState<MarkRecord[]>([]);
  const [results, setResults] = useState<ResultSummary[]>([]);
  const [reports, setReports] = useState<ReportDocument[]>([]);
  const [timetables, setTimetables] = useState<TimetableEntry[]>([]);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [lessonPlans, setLessonPlans] = useState<LessonPlan[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const loadSchoolData = useCallback(async () => {
    if (!userAccount) return;
    setLoading(true);
    try {
      const settingsList = await fetchCollection<Record<string, unknown>>('school_settings', [], 10);
      const gen = settingsList.find((s) => s.id === 'general' || s.settingType === 'general');
      const vis = settingsList.find((s) => s.id === 'visibility' || s.settingType === 'visibility');
      setGeneralSettings((gen as unknown as SchoolGeneralSettings) || null);
      setVisibilitySettings((vis as unknown as StudentVisibilitySettings) || null);

      const [clsList, subList, sessList] = await Promise.all([
        fetchCollection<SchoolClass>('classes', [], 100),
        fetchCollection<Subject>('subjects', [], 200),
        fetchCollection<AcademicSession>('academic_sessions', [], 20),
      ]);
      setClasses(clsList.sort((a, b) => a.gradeLevel - b.gradeLevel));
      setSubjects(subList);
      setSessions(sessList);

      if (userAccount.role === 'ADMIN') {
        const [
          tchList,
          stuList,
          bindList,
          acctList,
          attList,
          diaryList,
          paperList,
          testList,
          markList,
          resList,
          repList,
          ttList,
          notList,
          matList,
          planList,
          logList,
        ] = await Promise.all([
          fetchCollection<Teacher>('teachers', [], 150),
          fetchCollection<Student>('students', [], 200),
          fetchCollection<RoleBinding>('role_bindings', [], 200),
          fetchCollection<UserAccount>('users', [], 200),
          fetchCollection<AttendanceRecord>('attendance', [], 200),
          fetchCollection<WeeklyDiary>('weekly_diaries', [], 150),
          fetchCollection<QuestionPaper>('question_papers', [], 150),
          fetchCollection<TestItem>('tests', [], 150),
          fetchCollection<MarkRecord>('marks', [], 200),
          fetchCollection<ResultSummary>('results', [], 150),
          fetchCollection<ReportDocument>('reports', [], 150),
          fetchCollection<TimetableEntry>('timetables', [], 200),
          fetchCollection<NoticeItem>('notices', [], 100),
          fetchCollection<StudyMaterial>('study_materials', [], 150),
          fetchCollection<LessonPlan>('lesson_plans', [], 150),
          fetchCollection<ActivityLog>('activity_logs', [orderBy('createdAt', 'desc')], 30),
        ]);
        setTeachers(tchList);
        setStudents(stuList);
        setRoleBindings(bindList);
        setUserAccounts(acctList);
        setAttendance(attList);
        setDiaries(diaryList);
        setPapers(paperList);
        setTests(testList);
        setMarks(markList);
        setResults(resList);
        setReports(repList);
        setTimetables(ttList);
        setNotices(notList);
        setMaterials(matList);
        setLessonPlans(planList);
        setActivityLogs(logList);
      } else if (userAccount.role === 'TEACHER') {
        const assignedIds = userAccount.assignedClassIds.slice(0, 10);
        const [tchDoc, ttList, notList] = await Promise.all([
          userAccount.linkedEntityId
            ? fetchDocument<Teacher>('teachers', userAccount.linkedEntityId)
            : Promise.resolve(null),
          fetchCollection<TimetableEntry>('timetables', [], 200),
          fetchCollection<NoticeItem>('notices', [], 100),
        ]);
        const tchList = tchDoc
          ? [tchDoc]
          : await fetchCollection<Teacher>('teachers', [where('email', '==', userAccount.email)], 5);
        setTeachers(tchList);
        setTimetables(ttList);
        setNotices(notList);

        if (assignedIds.length > 0) {
          const classConstraints = [where('classId', 'in', assignedIds)];
          const [
            stuList,
            bindList,
            acctList,
            attList,
            diaryList,
            paperList,
            testList,
            markList,
            resList,
            repList,
            matList,
            planList,
          ] = await Promise.all([
            fetchCollection<Student>('students', classConstraints, 200),
            fetchCollection<RoleBinding>('role_bindings', [where('classId', 'in', assignedIds)], 200),
            fetchCollection<UserAccount>(
              'users',
              [where('role', '==', 'STUDENT'), where('classId', 'in', assignedIds)],
              200,
            ),
            fetchCollection<AttendanceRecord>('attendance', classConstraints, 200),
            fetchCollection<WeeklyDiary>('weekly_diaries', classConstraints, 150),
            fetchCollection<QuestionPaper>('question_papers', classConstraints, 150),
            fetchCollection<TestItem>('tests', classConstraints, 150),
            fetchCollection<MarkRecord>('marks', classConstraints, 200),
            fetchCollection<ResultSummary>('results', classConstraints, 150),
            fetchCollection<ReportDocument>('reports', classConstraints, 150),
            fetchCollection<StudyMaterial>('study_materials', classConstraints, 150),
            fetchCollection<LessonPlan>('lesson_plans', classConstraints, 150),
          ]);
          setStudents(stuList);
          setRoleBindings(bindList);
          setUserAccounts(acctList);
          setAttendance(attList);
          setDiaries(diaryList);
          setPapers(paperList);
          setTests(testList);
          setMarks(markList);
          setResults(resList);
          setReports(repList);
          setMaterials(matList);
          setLessonPlans(planList);
        }
      } else if (userAccount.role === 'STUDENT') {
        const stuId = userAccount.linkedEntityId;
        const stuClassId = userAccount.classId;
        const [
          stuDoc,
          attList,
          markList,
          resList,
          repOwnList,
          repClassList,
          diaryList,
          paperList,
          testList,
          ttList,
          matList,
          notGeneralList,
          notClassList,
        ] = await Promise.all([
          stuId ? fetchDocument<Student>('students', stuId) : Promise.resolve(null),
          fetchCollection<AttendanceRecord>('attendance', [where('studentId', '==', stuId)], 200),
          fetchCollection<MarkRecord>(
            'marks',
            [where('studentId', '==', stuId), where('published', '==', true)],
            200,
          ),
          fetchCollection<ResultSummary>(
            'results',
            [where('studentId', '==', stuId), where('published', '==', true)],
            50,
          ),
          fetchCollection<ReportDocument>(
            'reports',
            [where('studentId', '==', stuId), where('published', '==', true)],
            50,
          ),
          !stuClassId
            ? Promise.resolve([])
            : fetchCollection<ReportDocument>(
                'reports',
                [
                  where('studentId', '==', ''),
                  where('classId', '==', stuClassId),
                  where('published', '==', true),
                ],
                50,
              ),
          stuClassId
            ? fetchCollection<WeeklyDiary>(
                'weekly_diaries',
                [where('classId', '==', stuClassId), where('published', '==', true)],
                100,
              )
            : Promise.resolve([]),
          stuClassId
            ? fetchCollection<QuestionPaper>(
                'question_papers',
                [where('classId', '==', stuClassId), where('status', '==', 'published')],
                100,
              )
            : Promise.resolve([]),
          stuClassId
            ? fetchCollection<TestItem>(
                'tests',
                [where('classId', '==', stuClassId), where('published', '==', true)],
                100,
              )
            : Promise.resolve([]),
          stuClassId
            ? fetchCollection<TimetableEntry>('timetables', [where('classId', '==', stuClassId)], 100)
            : Promise.resolve([]),
          stuClassId
            ? fetchCollection<StudyMaterial>(
                'study_materials',
                [where('classId', '==', stuClassId), where('published', '==', true)],
                100,
              )
            : Promise.resolve([]),
          fetchCollection<NoticeItem>(
            'notices',
            [where('published', '==', true), where('targetAudience', 'in', ['All', 'Students'])],
            60,
          ),
          !stuClassId
            ? Promise.resolve([])
            : fetchCollection<NoticeItem>(
                'notices',
                [
                  where('published', '==', true),
                  where('targetAudience', '==', 'Class'),
                  where('targetClassId', '==', stuClassId),
                ],
                40,
              ),
        ]);

        const uniqueReports = Array.from(
          new Map([...repOwnList, ...repClassList].map((item) => [item.id, item])).values(),
        );
        const uniqueNotices = Array.from(
          new Map([...notGeneralList, ...notClassList].map((item) => [item.id, item])).values(),
        );

        const stuList = stuDoc
          ? [stuDoc]
          : await fetchCollection<Student>('students', [where('email', '==', userAccount.email)], 5);

        setStudents(stuList);
        setAttendance(attList);
        setMarks(markList);
        setResults(resList);
        setReports(uniqueReports);
        setDiaries(diaryList);
        setPapers(paperList);
        setTests(testList);
        setTimetables(ttList);
        setMaterials(matList);
        setNotices(uniqueNotices);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load school records.');
    } finally {
      setLoading(false);
    }
  }, [userAccount, notify]);

  useEffect(() => {
    if (authReady && userAccount) {
      void loadSchoolData();
    }
  }, [authReady, userAccount, loadSchoolData]);

  useEffect(() => {
    if (userAccount?.uid) {
      setActiveSection('overview');
    }
  }, [userAccount?.uid, userAccount?.role]);

  // Guard section navigation if role changes in Admin Preview Mode
  useEffect(() => {
    if (activeRole === 'STUDENT') {
      const blocked: NavSectionId[] = [
        'manage_students',
        'classes_subjects',
        'teachers_students',
        'lesson_plans',
        'settings',
      ];
      if (blocked.includes(activeSection)) {
        setActiveSection('overview');
      }
    } else if (activeRole === 'TEACHER') {
      const blocked: NavSectionId[] = ['classes_subjects', 'settings'];
      if (blocked.includes(activeSection)) {
        setActiveSection('overview');
      }
    }
  }, [activeRole, activeSection]);

  const handleSeedSampleData = async () => {
    if (!userAccount || userAccount.role !== 'ADMIN') return;
    setSeeding(true);
    try {
      await seedSampleSchoolData(userAccount.uid, userAccount.email);
      await refreshAccount();
      notify('success', 'Sample Grades 5–10 school data loaded successfully.');
      await loadSchoolData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not load sample data.');
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-6 text-center">
          <p className="text-sm font-semibold text-slate-900">Loading School Workspace...</p>
          <p className="text-xs text-slate-500 mt-1">Verifying role permissions</p>
        </div>
      </div>
    );
  }

  if (!userAccount) {
    return <LoginPortal />;
  }

  return (
    <LayoutShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      schoolSettings={generalSettings}
      notices={notices}
      teachers={teachers}
      students={students}
    >
      {loading && classes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Synchronizing school records...
        </div>
      ) : (
        <>
          {activeSection === 'overview' && (
            <OverviewDashboard
              classes={classes}
              subjects={subjects}
              teachers={teachers}
              students={students}
              attendance={attendance}
              tests={tests}
              marks={marks}
              reports={reports}
              diaries={diaries}
              lessonPlans={lessonPlans}
              notices={notices}
              papers={papers}
              activityLogs={activityLogs}
              visibility={visibilitySettings}
              onNavigate={setActiveSection}
              onSeedSampleData={handleSeedSampleData}
              seeding={seeding}
            />
          )}

          {activeSection === 'manage_students' &&
            (activeRole === 'ADMIN' || activeRole === 'TEACHER') && (
              <ClassDirectoryAndImport
                classes={classes}
                students={students}
                sessions={sessions}
                onRefresh={loadSchoolData}
                notify={notify}
                onAddSingleStudent={() => setActiveSection('teachers_students')}
              />
            )}

          {activeSection === 'classes_subjects' && activeRole === 'ADMIN' && (
            <ClassesSubjectsModule
              classes={classes}
              subjects={subjects}
              teachers={teachers}
              students={students}
              sessions={sessions}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'teachers_students' &&
            (activeRole === 'ADMIN' || activeRole === 'TEACHER') && (
              <TeachersStudentsModule
                teachers={teachers}
                students={students}
                classes={classes}
                roleBindings={roleBindings}
                userAccounts={userAccounts}
                onRefresh={loadSchoolData}
                notify={notify}
              />
            )}

          {activeSection === 'attendance' && (
            <AttendanceModule
              classes={classes}
              students={students}
              teachers={teachers}
              attendance={attendance}
              schoolSettings={generalSettings}
              visibility={visibilitySettings}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'weekly_diary' && (
            <WeeklyDiaryModule
              classes={classes}
              subjects={subjects}
              teachers={teachers}
              students={students}
              diaries={diaries}
              visibility={visibilitySettings}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'question_papers' && (
            <PaperManagementModule
              classes={classes}
              subjects={subjects}
              teachers={teachers}
              students={students}
              papers={papers}
              schoolSettings={generalSettings}
              visibility={visibilitySettings}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'tests_marks' && (
            <TestsMarksModule
              classes={classes}
              subjects={subjects}
              teachers={teachers}
              students={students}
              tests={tests}
              marks={marks}
              visibility={visibilitySettings}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'results_reports' && (
            <ResultsReportsModule
              classes={classes}
              subjects={subjects}
              teachers={teachers}
              students={students}
              marks={marks}
              attendance={attendance}
              diaries={diaries}
              results={results}
              reports={reports}
              schoolSettings={generalSettings}
              visibility={visibilitySettings}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'lesson_plans' && activeRole !== 'STUDENT' && (
            <LessonPlansModule
              classes={classes}
              subjects={subjects}
              teachers={teachers}
              lessonPlans={lessonPlans}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'resources' && (
            <ResourcesModule
              classes={classes}
              subjects={subjects}
              teachers={teachers}
              students={students}
              materials={materials}
              schoolSettings={generalSettings}
              visibility={visibilitySettings}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'timetable' && (
            <TimetableModule
              classes={classes}
              subjects={subjects}
              teachers={teachers}
              students={students}
              timetables={timetables}
              visibility={visibilitySettings}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'notices' && (
            <NoticeBoardModule
              classes={classes}
              teachers={teachers}
              students={students}
              notices={notices}
              tests={tests}
              visibility={visibilitySettings}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}

          {activeSection === 'settings' && activeRole === 'ADMIN' && (
            <SchoolSettingsModule
              general={generalSettings}
              visibility={visibilitySettings}
              notices={notices}
              papers={papers}
              results={results}
              reports={reports}
              onRefresh={loadSchoolData}
              notify={notify}
            />
          )}
        </>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </LayoutShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SchoolWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}
