import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Plus, Save, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import {
  batchUpsertRecords,
  createRecord,
  deleteRecord,
  logActivity,
  updateRecord,
} from '../lib/schoolService';
import {
  clampStr,
  computeGrade,
  computePercentage,
  makeDocId,
  todayIsoDate,
} from '../lib/validation';
import {
  MarkRecord,
  SchoolClass,
  Student,
  StudentVisibilitySettings,
  Subject,
  Teacher,
  TestItem,
} from '../types/school';

interface TestsMarksModuleProps {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  tests: TestItem[];
  marks: MarkRecord[];
  visibility: StudentVisibilitySettings | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function TestsMarksModule({
  classes,
  subjects,
  teachers,
  students,
  tests,
  marks,
  visibility,
  onRefresh,
  notify,
}: TestsMarksModuleProps) {
  const { activeRole, userAccount, previewTeacherId, previewStudentId } = useAuth();
  const isStudent = activeRole === 'STUDENT';

  const currentTeacher = useMemo(() => {
    if (activeRole !== 'TEACHER') return null;
    const tid = previewTeacherId || userAccount?.linkedEntityId || '';
    return teachers.find((t) => t.id === tid) || null;
  }, [activeRole, previewTeacherId, userAccount, teachers]);

  const authorizedClasses = useMemo(() => {
    if (activeRole === 'ADMIN') return classes;
    if (activeRole === 'TEACHER') {
      const ids = currentTeacher?.assignedClassIds || userAccount?.assignedClassIds || [];
      return classes.filter((c) => ids.includes(c.id));
    }
    return classes;
  }, [activeRole, classes, currentTeacher, userAccount]);

  const [tab, setTab] = useState<'tests' | 'marks'>('tests');
  const [title, setTitle] = useState('');
  const [testType, setTestType] = useState<TestItem['testType']>('Weekly');
  const [classId, setClassId] = useState(authorizedClasses[0]?.id || '');
  const [subjectId, setSubjectId] = useState('');
  const [chapter, setChapter] = useState('');
  const [testDate, setTestDate] = useState(todayIsoDate());
  const [totalMarks, setTotalMarks] = useState(25);
  const [passingMarks, setPassingMarks] = useState(10);
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTestId, setDeleteTestId] = useState<string | null>(null);

  // Marks entry state
  const [selectedTestId, setSelectedTestId] = useState(tests[0]?.id || '');
  const [draftMarks, setDraftMarks] = useState<Record<string, { obtained: string; remarks: string }>>({});

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.classId === (classId || authorizedClasses[0]?.id)),
    [subjects, classId, authorizedClasses],
  );

  const allowedTests = useMemo(() => {
    if (isStudent) {
      const stu = students.find((s) => s.id === (previewStudentId || userAccount?.linkedEntityId));
      const stuClassId = stu?.classId || userAccount?.classId || '';
      return tests.filter((t) => t.classId === stuClassId && t.published);
    }
    const ids = authorizedClasses.map((c) => c.id);
    return tests.filter((t) => activeRole === 'ADMIN' || ids.includes(t.classId));
  }, [isStudent, students, previewStudentId, userAccount, tests, authorizedClasses, activeRole]);

  useEffect(() => {
    if (!selectedTestId && allowedTests.length > 0) {
      setSelectedTestId(allowedTests[0].id);
    }
  }, [allowedTests, selectedTestId]);

  const selectedTest = allowedTests.find((t) => t.id === selectedTestId) || null;
  const testStudents = useMemo(
    () => (selectedTest ? students.filter((s) => s.classId === selectedTest.classId) : []),
    [selectedTest, students],
  );

  useEffect(() => {
    if (!selectedTest) return;
    const next: Record<string, { obtained: string; remarks: string }> = {};
    testStudents.forEach((stu) => {
      const existing = marks.find((m) => m.testId === selectedTest.id && m.studentId === stu.id);
      next[stu.id] = {
        obtained: existing ? String(existing.obtainedMarks) : '',
        remarks: existing?.remarks || '',
      };
    });
    setDraftMarks(next);
  }, [selectedTest, testStudents, marks]);

  // STUDENT READ-ONLY VIEW
  if (isStudent) {
    const stuId = previewStudentId || userAccount?.linkedEntityId || '';
    const myMarks = marks.filter((m) => m.studentId === stuId && m.published);

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Published Test Schedules</h2>
          </div>
          {allowedTests.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No upcoming tests published for your class.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {allowedTests.map((t) => (
                <div key={t.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{t.title}</p>
                    <p className="text-xs text-slate-500">
                      {t.subjectName} · {t.testType} · Chapter: {t.chapter || 'General'}
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs text-slate-700">
                    <p className="font-semibold">{t.testDate}</p>
                    <p className="text-slate-500">{t.totalMarks} Marks</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Your Test Marks &amp; Grades</h2>
          </div>
          {visibility?.showTestResults === false ? (
            <p className="p-6 text-sm text-slate-500">Test results are currently hidden by Administration.</p>
          ) : myMarks.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No test marks published yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Test</th>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3 text-right">Obtained</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">%</th>
                    <th className="px-4 py-3">Grade</th>
                    <th className="px-4 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {myMarks.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{m.testTitle}</td>
                      <td className="px-4 py-3">{m.subjectName}</td>
                      <td className="px-4 py-3 text-right font-mono">{m.obtainedMarks}</td>
                      <td className="px-4 py-3 text-right font-mono">{m.totalMarks}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{m.percentage}%</td>
                      <td className="px-4 py-3 font-semibold text-blue-700">{m.grade}</td>
                      <td className="px-4 py-3 text-slate-600 text-xs">{m.remarks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // TEACHER & ADMIN OPERATIONS
  const handleCreateTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClassId = classId || authorizedClasses[0]?.id || '';
    const targetSubId = subjectId || classSubjects[0]?.id || '';
    if (!title.trim() || !targetClassId || !targetSubId) {
      notify('error', 'Test title, class, and subject are required.');
      return;
    }
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === targetClassId);
      const sub = subjects.find((s) => s.id === targetSubId);
      const teacherName = currentTeacher?.fullName || userAccount?.displayName || 'Faculty';
      const teacherId = currentTeacher?.id || userAccount?.uid || 'staff';
      const newId = makeDocId('tst');
      const payload = {
        title: clampStr(title, 140),
        testType,
        classId: targetClassId,
        className: cls ? `${cls.name} - ${cls.section}` : '',
        subjectId: targetSubId,
        subjectName: sub?.name || '',
        chapter: clampStr(chapter, 140),
        testDate,
        totalMarks: Math.max(1, Math.min(500, Number(totalMarks) || 25)),
        passingMarks: Math.max(0, Math.min(500, Number(passingMarks) || 10)),
        published,
        teacherId,
        teacherName: clampStr(teacherName, 120),
      };
      await createRecord('tests', newId, payload);
      await logActivity({
        actorName: teacherName,
        actorRole: activeRole === 'ADMIN' ? 'ADMIN' : 'TEACHER',
        action: 'Created test',
        module: 'Tests',
        targetTitle: payload.title,
      });
      setTitle('');
      setChapter('');
      setSelectedTestId(newId);
      notify('success', 'Test created.');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create test.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMarks = async () => {
    if (!selectedTest || testStudents.length === 0) return;
    setSaving(true);
    try {
      const teacherId = currentTeacher?.id || userAccount?.uid || 'staff';
      const entries: { docId: string; isUpdate: boolean; payload: Record<string, unknown> }[] = [];
      for (const stu of testStudents) {
        const entry = draftMarks[stu.id];
        if (!entry || entry.obtained === '') continue;
        const obtained = Math.max(0, Math.min(selectedTest.totalMarks, Number(entry.obtained) || 0));
        const percentage = computePercentage(obtained, selectedTest.totalMarks);
        const { grade, remark } = computeGrade(percentage);
        const existing = marks.find((m) => m.testId === selectedTest.id && m.studentId === stu.id);
        const docId = existing ? existing.id : `mrk_${selectedTest.id}_${stu.id}`;

        const payload: Record<string, unknown> = existing
          ? {
              obtainedMarks: obtained,
              totalMarks: selectedTest.totalMarks,
              percentage,
              grade,
              remarks: clampStr(entry.remarks || remark, 240),
              published: selectedTest.published,
            }
          : {
              testId: selectedTest.id,
              testTitle: selectedTest.title,
              testType: selectedTest.testType,
              testDate: selectedTest.testDate,
              classId: selectedTest.classId,
              className: selectedTest.className,
              subjectId: selectedTest.subjectId,
              subjectName: selectedTest.subjectName,
              studentId: stu.id,
              studentName: stu.fullName,
              rollNo: stu.rollNo,
              obtainedMarks: obtained,
              totalMarks: selectedTest.totalMarks,
              percentage,
              grade,
              remarks: clampStr(entry.remarks || remark, 240),
              published: selectedTest.published,
              teacherId,
            };

        entries.push({ docId, isUpdate: Boolean(existing), payload });
      }

      await batchUpsertRecords('marks', entries);
      notify('success', `Marks saved for ${selectedTest.title}.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save marks.');
    } finally {
      setSaving(false);
    }
  };

  const classPerformance = useMemo(() => {
    if (!selectedTest) return null;
    const testMarks = marks.filter((m) => m.testId === selectedTest.id);
    if (testMarks.length === 0) return null;
    const avg = Math.round(
      (testMarks.reduce((acc, m) => acc + m.percentage, 0) / testMarks.length) * 10,
    ) / 10;
    const highest = Math.max(...testMarks.map((m) => m.obtainedMarks));
    const passCount = testMarks.filter((m) => m.obtainedMarks >= selectedTest.passingMarks).length;
    return { avg, highest, passCount, count: testMarks.length };
  }, [selectedTest, marks]);

  return (
    <div className="space-y-6">
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
        <button
          type="button"
          onClick={() => setTab('tests')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            tab === 'tests' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
          }`}
        >
          Test Schedule &amp; History ({allowedTests.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('marks')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            tab === 'marks' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
          }`}
        >
          Enter Marks &amp; Analytics
        </button>
      </div>

      {tab === 'tests' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateTest}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5"
          >
            <h2 className="text-base font-semibold text-slate-900">Schedule New Test</h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Test Title</label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekly Quiz: Quadratic Equations"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Test Category</label>
                <select
                  value={testType}
                  onChange={(e) => setTestType(e.target.value as TestItem['testType'])}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Weekly">Weekly Test</option>
                  <option value="Monthly">Monthly Test</option>
                  <option value="Chapter-wise">Chapter-wise Test</option>
                  <option value="Term">Term Exam</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Test Date</label>
                <input
                  type="date"
                  required
                  value={testDate}
                  onChange={(e) => setTestDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
                <select
                  value={classId || authorizedClasses[0]?.id || ''}
                  onChange={(e) => {
                    setClassId(e.target.value);
                    setSubjectId('');
                  }}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {authorizedClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.section}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                <select
                  value={subjectId || classSubjects[0]?.id || ''}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {classSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Chapter / Unit</label>
              <input
                type="text"
                maxLength={140}
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="Chapter 5"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Total Marks</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={totalMarks}
                  onChange={(e) => setTotalMarks(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Passing Marks</label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={passingMarks}
                  onChange={(e) => setPassingMarks(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="rounded border-slate-300 text-blue-700"
              />
              Publish test schedule to students
            </label>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Create Test
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {allowedTests.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No tests created yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {allowedTests.map((t) => (
                  <div key={t.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{t.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {t.className} · {t.subjectName} · {t.testType} · {t.testDate} · Max {t.totalMarks} Marks
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTestId(t.id);
                          setTab('marks');
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                      >
                        Enter Marks
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await updateRecord('tests', t.id, { published: !t.published });
                          await onRefresh();
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                      >
                        {t.published ? 'Published' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTestId(t.id)}
                        className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
                        aria-label="Delete test"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'marks' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-semibold text-slate-700">Select Test:</label>
              <select
                value={selectedTestId}
                onChange={(e) => setSelectedTestId(e.target.value)}
                className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg min-w-[260px]"
              >
                {allowedTests.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.className} · {t.totalMarks} Marks)
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={saving || !selectedTest}
              onClick={() => void handleSaveMarks()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Marks...' : 'Save Student Marks'}
            </button>
          </div>

          {classPerformance && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Class Average</p>
                <p className="text-xl font-bold font-mono text-blue-700 mt-1">{classPerformance.avg}%</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Highest Score</p>
                <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                  {classPerformance.highest} / {selectedTest?.totalMarks}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Pass Count</p>
                <p className="text-xl font-bold font-mono text-emerald-700 mt-1">
                  {classPerformance.passCount} / {classPerformance.count}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
                <BarChart3 className="w-5 h-5 text-blue-700 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Grading Scale</p>
                  <p className="text-xs font-semibold text-slate-900">Auto A+ to F</p>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {!selectedTest || testStudents.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">
                Select a test with enrolled students to enter marks.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3">Roll No</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Obtained (/{selectedTest.totalMarks})</th>
                      <th className="px-4 py-3 text-right">Auto %</th>
                      <th className="px-4 py-3">Auto Grade</th>
                      <th className="px-4 py-3">Teacher Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {testStudents.map((stu) => {
                      const entry = draftMarks[stu.id] || { obtained: '', remarks: '' };
                      const numVal = entry.obtained === '' ? null : Number(entry.obtained);
                      const pct = numVal !== null ? computePercentage(numVal, selectedTest.totalMarks) : null;
                      const gradeInfo = pct !== null ? computeGrade(pct) : null;
                      return (
                        <tr key={stu.id}>
                          <td className="px-4 py-3 font-mono text-xs">{stu.rollNo}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">{stu.fullName}</td>
                          <td className="px-4 py-3">
                            <input
                              type="number"
                              min={0}
                              max={selectedTest.totalMarks}
                              step="0.5"
                              value={entry.obtained}
                              onChange={(e) =>
                                setDraftMarks((prev) => ({
                                  ...prev,
                                  [stu.id]: { ...entry, obtained: e.target.value },
                                }))
                              }
                              placeholder="0"
                              className="w-24 px-2.5 py-1.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                            />
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold">
                            {pct !== null ? `${pct}%` : '—'}
                          </td>
                          <td className="px-4 py-3 font-semibold text-blue-700">
                            {gradeInfo ? gradeInfo.grade : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="text"
                              maxLength={240}
                              value={entry.remarks}
                              onChange={(e) =>
                                setDraftMarks((prev) => ({
                                  ...prev,
                                  [stu.id]: { ...entry, remarks: e.target.value },
                                }))
                              }
                              placeholder={gradeInfo?.remark || 'Optional remarks'}
                              className="w-full max-w-xs px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTestId)}
        title="Delete Test?"
        description="This test schedule will be deleted from the database."
        onConfirm={async () => {
          if (!deleteTestId) return;
          await deleteRecord('tests', deleteTestId);
          setDeleteTestId(null);
          notify('success', 'Test removed.');
          await onRefresh();
        }}
        onCancel={() => setDeleteTestId(null)}
      />
    </div>
  );
}
