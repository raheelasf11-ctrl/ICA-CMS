import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Download,
  History,
  Plus,
  Printer,
  Save,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import { GRADE_LEVELS, formatGradeOrdinal } from '../components/ClassDirectoryAndImport';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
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
  sanitizeId,
  todayIsoDate,
} from '../lib/validation';
import {
  MarkRecord,
  SchoolClass,
  Student,
  StudentVisibilitySettings,
  Subject,
  Teacher,
  TestCategory,
  TestItem,
} from '../types/school';

const PRIMARY_ASSESSMENT_CATEGORIES: TestCategory[] = [
  'Daily Test',
  'Assessment 1',
  'Assessment 2',
  'Final Paper',
];

const ALL_TEST_CATEGORIES: TestCategory[] = [
  'Daily Test',
  'Assessment 1',
  'Assessment 2',
  'Final Paper',
  'Weekly',
  'Monthly',
  'Chapter-wise',
  'Term',
];

const COMMON_SUBJECT_PRESETS = [
  'Math',
  'English',
  'Science',
  'Urdu',
  'Islamiat',
  'Social Studies',
  'Computer Science',
];

const TOTAL_MARKS_PRESETS = [10, 25, 50, 100];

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
  const isAdmin = activeRole === 'ADMIN';

  const currentTeacher = useMemo(() => {
    if (activeRole !== 'TEACHER') return null;
    const tid = previewTeacherId || userAccount?.linkedEntityId || '';
    return teachers.find((t) => t.id === tid) || null;
  }, [activeRole, previewTeacherId, userAccount, teachers]);

  const authorizedClasses = useMemo(() => {
    if (isAdmin) return classes;
    if (activeRole === 'TEACHER') {
      const ids = currentTeacher?.assignedClassIds || userAccount?.assignedClassIds || [];
      return classes.filter((c) => ids.includes(c.id));
    }
    return classes;
  }, [isAdmin, activeRole, classes, currentTeacher, userAccount]);

  const [tab, setTab] = useState<'entry' | 'history' | 'tests'>('entry');

  // Table-wise Marks Entry State (Class 1st to 10th)
  const [selectedGrade, setSelectedGrade] = useState<number>(() => {
    const first = authorizedClasses[0]?.gradeLevel || classes[0]?.gradeLevel || 1;
    return first;
  });
  const [selectedSectionClassId, setSelectedSectionClassId] = useState<string>('');
  const [entryCategory, setEntryCategory] = useState<TestCategory>('Daily Test');
  const [entrySubjectName, setEntrySubjectName] = useState<string>('Math');
  const [customSubjectInput, setCustomSubjectInput] = useState<string>('');
  const [entryDate, setEntryDate] = useState<string>(todayIsoDate());
  const [entryTotalMarks, setEntryTotalMarks] = useState<number>(25);
  const [entryPublished, setEntryPublished] = useState<boolean>(true);
  const [draftMarks, setDraftMarks] = useState<
    Record<string, { obtained: string; remarks: string }>
  >({});

  // View Marks History Filters
  const [historyGradeFilter, setHistoryGradeFilter] = useState<string>('ALL');
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState<string>('ALL');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
  const [historySearch, setHistorySearch] = useState<string>('');

  // Schedule Test Tab State
  const [title, setTitle] = useState('');
  const [testType, setTestType] = useState<TestCategory>('Daily Test');
  const [classId, setClassId] = useState(authorizedClasses[0]?.id || '');
  const [subjectId, setSubjectId] = useState('');
  const [chapter, setChapter] = useState('');
  const [testDate, setTestDate] = useState(todayIsoDate());
  const [totalMarks, setTotalMarks] = useState(25);
  const [passingMarks, setPassingMarks] = useState(10);
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTestId, setDeleteTestId] = useState<string | null>(null);

  const gradeClasses = useMemo(
    () =>
      classes
        .filter((c) => c.gradeLevel === selectedGrade)
        .sort((a, b) => a.section.localeCompare(b.section)),
    [classes, selectedGrade],
  );

  const activeEntryClass = useMemo(() => {
    if (gradeClasses.length === 0) return null;
    return gradeClasses.find((c) => c.id === selectedSectionClassId) || gradeClasses[0];
  }, [gradeClasses, selectedSectionClassId]);

  const isTeacherAllowedForEntryClass = useMemo(() => {
    if (isAdmin) return true;
    if (!activeEntryClass) return false;
    return authorizedClasses.some((c) => c.id === activeEntryClass.id);
  }, [isAdmin, activeEntryClass, authorizedClasses]);

  const entryClassSubjects = useMemo(() => {
    if (!activeEntryClass) return [];
    return subjects.filter((s) => s.classId === activeEntryClass.id);
  }, [subjects, activeEntryClass]);

  const subjectOptions = useMemo(() => {
    const names = new Set<string>();
    entryClassSubjects.forEach((s) => names.add(s.name));
    COMMON_SUBJECT_PRESETS.forEach((name) => names.add(name));
    return Array.from(names);
  }, [entryClassSubjects]);

  const resolvedSubjectName = useMemo(() => {
    if (entrySubjectName === '__CUSTOM__') {
      return clampStr(customSubjectInput, 80);
    }
    return clampStr(entrySubjectName, 80);
  }, [entrySubjectName, customSubjectInput]);

  const entryStudents = useMemo(() => {
    if (!activeEntryClass) return [];
    return students
      .filter((s) => s.classId === activeEntryClass.id)
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }));
  }, [activeEntryClass, students]);

  // Check if a TestItem + marks already exist for (classId, category, subjectName, date)
  const matchingExistingTest = useMemo(() => {
    if (!activeEntryClass || !resolvedSubjectName || !entryDate) return null;
    const subLower = resolvedSubjectName.toLowerCase();
    return (
      tests.find(
        (t) =>
          t.classId === activeEntryClass.id &&
          t.testType === entryCategory &&
          t.testDate === entryDate &&
          t.subjectName.toLowerCase() === subLower,
      ) || null
    );
  }, [activeEntryClass, entryCategory, resolvedSubjectName, entryDate, tests]);

  // Populate draftMarks whenever class / category / subject / date / saved marks change
  useEffect(() => {
    if (!activeEntryClass) {
      setDraftMarks({});
      return;
    }

    const subLower = resolvedSubjectName.toLowerCase();
    const matchedMarks = marks.filter((m) => {
      if (matchingExistingTest && m.testId === matchingExistingTest.id) return true;
      return (
        m.classId === activeEntryClass.id &&
        m.testType === entryCategory &&
        m.testDate === entryDate &&
        m.subjectName.toLowerCase() === subLower
      );
    });

    if (matchingExistingTest) {
      setEntryTotalMarks(matchingExistingTest.totalMarks);
      setEntryPublished(matchingExistingTest.published);
    }

    const next: Record<string, { obtained: string; remarks: string }> = {};
    entryStudents.forEach((stu) => {
      const existing = matchedMarks.find((m) => m.studentId === stu.id);
      next[stu.id] = {
        obtained: existing ? String(existing.obtainedMarks) : '',
        remarks: existing?.remarks || '',
      };
    });
    setDraftMarks(next);
  }, [
    activeEntryClass,
    entryStudents,
    entryCategory,
    resolvedSubjectName,
    entryDate,
    matchingExistingTest,
    marks,
  ]);

  const allowedTests = useMemo(() => {
    if (isStudent) {
      const stu = students.find(
        (s) => s.id === (previewStudentId || userAccount?.linkedEntityId),
      );
      const stuClassId = stu?.classId || userAccount?.classId || '';
      return tests.filter((t) => t.classId === stuClassId && t.published);
    }
    const ids = authorizedClasses.map((c) => c.id);
    return tests.filter((t) => isAdmin || ids.includes(t.classId));
  }, [isStudent, students, previewStudentId, userAccount, tests, authorizedClasses, isAdmin]);

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.classId === (classId || authorizedClasses[0]?.id)),
    [subjects, classId, authorizedClasses],
  );

  // Filtered History Marks (Shared logic for Teacher, Admin, and Read-only Student)
  const filteredHistoryMarks = useMemo(() => {
    const stuId = previewStudentId || userAccount?.linkedEntityId || '';
    const authorizedIds = authorizedClasses.map((c) => c.id);
    const base = isStudent
      ? marks.filter((m) => m.studentId === stuId && m.published)
      : marks.filter((m) => isAdmin || authorizedIds.includes(m.classId));

    const q = historySearch.trim().toLowerCase();

    return base
      .filter((m) => {
        if (!isStudent && historyGradeFilter !== 'ALL') {
          const cls = classes.find((c) => c.id === m.classId);
          if (!cls || String(cls.gradeLevel) !== historyGradeFilter) return false;
        }
        if (historyCategoryFilter !== 'ALL' && m.testType !== historyCategoryFilter) {
          return false;
        }
        if (historyDateFilter && m.testDate !== historyDateFilter) {
          return false;
        }
        if (q) {
          const hay = `${m.studentName} ${m.rollNo} ${m.subjectName} ${m.testTitle} ${m.testType} ${m.className}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateCmp = (b.testDate || '').localeCompare(a.testDate || '');
        if (dateCmp !== 0) return dateCmp;
        return a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true });
      });
  }, [
    isStudent,
    isAdmin,
    previewStudentId,
    userAccount,
    authorizedClasses,
    marks,
    classes,
    historyGradeFilter,
    historyCategoryFilter,
    historyDateFilter,
    historySearch,
  ]);

  const historySummary = useMemo(() => {
    if (filteredHistoryMarks.length === 0) return null;
    const avgPct =
      Math.round(
        (filteredHistoryMarks.reduce((acc, m) => acc + m.percentage, 0) /
          filteredHistoryMarks.length) *
          10,
      ) / 10;
    const highestPct = Math.max(...filteredHistoryMarks.map((m) => m.percentage));
    const passCount = filteredHistoryMarks.filter((m) => m.percentage >= 50).length;
    return {
      count: filteredHistoryMarks.length,
      avgPct,
      highestPct,
      passCount,
    };
  }, [filteredHistoryMarks]);

  const liveTableStats = useMemo(() => {
    const safeTotal = Math.max(1, Number(entryTotalMarks) || 25);
    const enteredScores: number[] = [];
    entryStudents.forEach((stu) => {
      const val = draftMarks[stu.id]?.obtained;
      if (val !== undefined && val !== '' && !Number.isNaN(Number(val))) {
        enteredScores.push(Math.max(0, Math.min(safeTotal, Number(val))));
      }
    });
    if (enteredScores.length === 0) {
      return { entered: 0, totalStudents: entryStudents.length, avgPct: 0, highest: 0, passCount: 0 };
    }
    const pcts = enteredScores.map((s) => computePercentage(s, safeTotal));
    const avgPct = Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10;
    const highest = Math.max(...enteredScores);
    const passCount = pcts.filter((p) => p >= 50).length;
    return {
      entered: enteredScores.length,
      totalStudents: entryStudents.length,
      avgPct,
      highest,
      passCount,
    };
  }, [entryStudents, draftMarks, entryTotalMarks]);

  // STUDENT READ-ONLY VIEW (With View Marks History Filter!)
  if (isStudent) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Marks &amp; Assessment History
              </h2>
              <p className="text-xs text-slate-500">
                Filter your Daily Tests, Assessments, and Final Papers by date or exam category.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Marks
            </button>
          </div>

          {visibility?.showTestResults === false ? (
            <p className="p-6 text-sm text-slate-500">
              Test results are currently hidden by Administration.
            </p>
          ) : (
            <>
              <div className="p-4 bg-slate-50/70 border-b border-slate-200 grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Exam Type / Category
                  </label>
                  <select
                    value={historyCategoryFilter}
                    onChange={(e) => setHistoryCategoryFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="ALL">All Exam Types</option>
                    {ALL_TEST_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Filter by Date
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={historyDateFilter}
                      onChange={(e) => setHistoryDateFilter(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                    {historyDateFilter && (
                      <button
                        type="button"
                        onClick={() => setHistoryDateFilter('')}
                        className="px-2 py-2 text-xs text-slate-600 bg-slate-200 rounded-lg"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Search Subject / Test
                  </label>
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="e.g., Math, Science..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {filteredHistoryMarks.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">
                  No published test marks match the selected filter.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3">Subject</th>
                        <th className="px-4 py-3">Test</th>
                        <th className="px-4 py-3 text-right">Obtained</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 text-right">%</th>
                        <th className="px-4 py-3">Grade</th>
                        <th className="px-4 py-3">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredHistoryMarks.map((m) => (
                        <tr key={m.id}>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">
                            {m.testDate || '—'}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                            {m.testType}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900">{m.subjectName}</td>
                          <td className="px-4 py-3 text-xs text-slate-600">{m.testTitle}</td>
                          <td className="px-4 py-3 text-right font-mono">{m.obtainedMarks}</td>
                          <td className="px-4 py-3 text-right font-mono">{m.totalMarks}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold">
                            {m.percentage}%
                          </td>
                          <td className="px-4 py-3 font-semibold text-blue-700">{m.grade}</td>
                          <td className="px-4 py-3 text-slate-600 text-xs">{m.remarks}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>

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
                      {t.subjectName} · {t.testType} · {t.chapter ? `Chapter: ${t.chapter}` : 'General'}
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
      </div>
    );
  }

  // TEACHER & ADMIN OPERATIONS
  const handleSaveTableMarks = async () => {
    if (!activeEntryClass) {
      notify('error', `Class ${formatGradeOrdinal(selectedGrade)} is not initialized yet.`);
      return;
    }
    if (!resolvedSubjectName) {
      notify('error', 'Please select or enter a Subject Name.');
      return;
    }
    if (!entryDate) {
      notify('error', 'Please select the test date.');
      return;
    }
    const cleanTotalMarks = Math.round(Math.max(1, Math.min(500, Number(entryTotalMarks) || 25)));
    const cleanPassingMarks = Math.round(cleanTotalMarks * 0.4);

    const populatedStudents = entryStudents.filter((stu) => {
      const val = draftMarks[stu.id]?.obtained;
      return val !== undefined && val !== '' && !Number.isNaN(Number(val));
    });

    if (populatedStudents.length === 0) {
      notify('error', 'Enter obtained marks for at least one student before saving.');
      return;
    }

    setSaving(true);
    try {
      const teacherName = currentTeacher?.fullName || userAccount?.displayName || 'Faculty';
      const teacherId = currentTeacher?.id || userAccount?.uid || 'staff';

      const matchedSubject = entryClassSubjects.find(
        (s) => s.name.toLowerCase() === resolvedSubjectName.toLowerCase(),
      );
      const resolvedSubjectId =
        matchedSubject?.id ||
        sanitizeId(`sub_g${activeEntryClass.gradeLevel}_${resolvedSubjectName.toLowerCase()}`);

      const deterministicTestId =
        matchingExistingTest?.id ||
        sanitizeId(
          `tst_${activeEntryClass.id}_${entryCategory.toLowerCase()}_${resolvedSubjectName.toLowerCase()}_${entryDate}`,
        );

      const testTitle = clampStr(
        matchingExistingTest?.title ||
          `${entryCategory} — ${resolvedSubjectName} (${entryDate})`,
        140,
      );
      const classLabel = `${activeEntryClass.name} - ${activeEntryClass.section}`;

      // 1. Create or update the parent TestItem record (integers required by firestore.rules)
      if (matchingExistingTest) {
        await updateRecord('tests', matchingExistingTest.id, {
          title: testTitle,
          testType: entryCategory,
          subjectId: resolvedSubjectId,
          subjectName: clampStr(resolvedSubjectName, 80),
          chapter: matchingExistingTest.chapter || '',
          testDate: entryDate,
          totalMarks: cleanTotalMarks,
          passingMarks: cleanPassingMarks,
          published: entryPublished,
        });
      } else {
        await createRecord('tests', deterministicTestId, {
          title: testTitle,
          testType: entryCategory,
          classId: activeEntryClass.id,
          className: clampStr(classLabel, 80),
          subjectId: resolvedSubjectId,
          subjectName: clampStr(resolvedSubjectName, 80),
          chapter: '',
          testDate: entryDate,
          totalMarks: cleanTotalMarks,
          passingMarks: cleanPassingMarks,
          published: entryPublished,
          teacherId,
          teacherName: clampStr(teacherName, 120),
        });
      }

      // 2. Batch upsert student mark rows
      const entries: { docId: string; isUpdate: boolean; payload: Record<string, unknown> }[] = [];
      for (const stu of populatedStudents) {
        const entry = draftMarks[stu.id];
        const obtained = Math.max(0, Math.min(cleanTotalMarks, Number(entry.obtained) || 0));
        const percentage = computePercentage(obtained, cleanTotalMarks);
        const { grade, remark } = computeGrade(percentage);
        const docId = sanitizeId(`mrk_${deterministicTestId}_${stu.id}`);
        const existing = marks.find(
          (m) => m.id === docId || (m.testId === deterministicTestId && m.studentId === stu.id),
        );

        const payload: Record<string, unknown> = existing
          ? {
              obtainedMarks: obtained,
              totalMarks: cleanTotalMarks,
              percentage,
              grade,
              remarks: clampStr(entry.remarks || remark, 240),
              published: entryPublished,
            }
          : {
              testId: deterministicTestId,
              testTitle,
              testType: entryCategory,
              testDate: entryDate,
              classId: activeEntryClass.id,
              className: clampStr(classLabel, 80),
              subjectId: resolvedSubjectId,
              subjectName: clampStr(resolvedSubjectName, 80),
              studentId: stu.id,
              studentName: clampStr(stu.fullName, 120),
              rollNo: clampStr(stu.rollNo, 24),
              obtainedMarks: obtained,
              totalMarks: cleanTotalMarks,
              percentage,
              grade,
              remarks: clampStr(entry.remarks || remark, 240),
              published: entryPublished,
              teacherId,
            };

        entries.push({
          docId: existing ? existing.id : docId,
          isUpdate: Boolean(existing),
          payload,
        });
      }

      await batchUpsertRecords('marks', entries);
      await logActivity({
        actorName: teacherName,
        actorRole: isAdmin ? 'ADMIN' : 'TEACHER',
        action: `Saved ${entryCategory} marks`,
        module: 'Marks',
        targetTitle: `${classLabel} · ${resolvedSubjectName} (${populatedStudents.length} students)`,
      });

      notify(
        'success',
        `Saved ${populatedStudents.length} student marks for ${classLabel} · ${resolvedSubjectName} (${entryDate}).`,
      );
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save marks to Firebase.');
    } finally {
      setSaving(false);
    }
  };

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
      const cleanTotal = Math.round(Math.max(1, Math.min(500, Number(totalMarks) || 25)));
      const cleanPass = Math.round(Math.max(0, Math.min(cleanTotal, Number(passingMarks) || 10)));

      const payload = {
        title: clampStr(title, 140),
        testType,
        classId: targetClassId,
        className: cls ? `${cls.name} - ${cls.section}` : '',
        subjectId: targetSubId,
        subjectName: sub?.name || '',
        chapter: clampStr(chapter, 140),
        testDate,
        totalMarks: cleanTotal,
        passingMarks: cleanPass,
        published,
        teacherId,
        teacherName: clampStr(teacherName, 120),
      };
      await createRecord('tests', newId, payload);
      await logActivity({
        actorName: teacherName,
        actorRole: isAdmin ? 'ADMIN' : 'TEACHER',
        action: 'Created test',
        module: 'Tests',
        targetTitle: payload.title,
      });
      setTitle('');
      setChapter('');
      notify('success', 'Test schedule created.');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create test.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportHistoryCsv = () => {
    if (filteredHistoryMarks.length === 0) return;
    const headers = [
      'Date',
      'Class',
      'Category',
      'Subject',
      'Roll No',
      'Student Name',
      'Obtained Marks',
      'Total Marks',
      'Percentage',
      'Grade',
      'Remarks',
    ];
    const csvRows = [
      headers.join(','),
      ...filteredHistoryMarks.map((m) =>
        [
          m.testDate,
          m.className,
          m.testType,
          m.subjectName,
          m.rollNo,
          `"${(m.studentName || '').replace(/"/g, '""')}"`,
          m.obtainedMarks,
          m.totalMarks,
          `${m.percentage}%`,
          m.grade,
          `"${(m.remarks || '').replace(/"/g, '""')}"`,
        ].join(','),
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ICA_Marks_History_${todayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Top Mode Switcher */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl no-print">
        <button
          type="button"
          onClick={() => setTab('entry')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'entry' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Table2 className="w-3.5 h-3.5" />
          Daily Test &amp; Assessment Marks (Table)
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'history' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          View Marks History ({marks.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('tests')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'tests' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          Test Schedules ({allowedTests.length})
        </button>
      </div>

      {/* TAB 1: TABLE-WISE DAILY TEST & ASSESSMENT MARKS ENTRY */}
      {tab === 'entry' && (
        <div className="space-y-5">
          {/* Class Selector (1st to 10th) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  1. Select Class (Class 1st – 10th)
                </h2>
                <p className="text-xs text-slate-500">
                  Selecting a class loads all enrolled students into the marks spreadsheet below.
                </p>
              </div>
              {gradeClasses.length > 1 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-600">Section:</span>
                  <select
                    value={activeEntryClass?.id || ''}
                    onChange={(e) => setSelectedSectionClassId(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium"
                  >
                    {gradeClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        Section {c.section}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
              {GRADE_LEVELS.map((grade) => {
                const active = selectedGrade === grade;
                const clsIds = classes.filter((c) => c.gradeLevel === grade).map((c) => c.id);
                const stuCount = students.filter((s) => clsIds.includes(s.classId)).length;
                const exists = clsIds.length > 0;
                return (
                  <button
                    key={grade}
                    type="button"
                    onClick={() => {
                      setSelectedGrade(grade);
                      setSelectedSectionClassId('');
                    }}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                        : exists
                          ? 'bg-slate-50 text-slate-800 border-slate-200 hover:border-blue-300'
                          : 'bg-white text-slate-400 border-dashed border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold">Class {formatGradeOrdinal(grade)}</p>
                    <p className={`text-[11px] font-mono ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                      {exists ? `${stuCount} std` : 'Empty'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Assessment Controls Above Spreadsheet */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">
                2. Test &amp; Assessment Details
              </h2>
              {matchingExistingTest && (
                <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                  Loaded existing saved record for {entryDate}
                </span>
              )}
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Test Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Test Category
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {PRIMARY_ASSESSMENT_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setEntryCategory(cat)}
                      className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                        entryCategory === cat
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Subject Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Subject Name
                </label>
                <select
                  value={entrySubjectName}
                  onChange={(e) => setEntrySubjectName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-medium"
                >
                  {subjectOptions.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                  <option value="__CUSTOM__">+ Type Custom Subject...</option>
                </select>
                {entrySubjectName === '__CUSTOM__' && (
                  <input
                    type="text"
                    maxLength={80}
                    value={customSubjectInput}
                    onChange={(e) => setCustomSubjectInput(e.target.value)}
                    placeholder="Enter subject name (e.g., Physics)"
                    className="mt-2 w-full px-3 py-1.5 text-xs bg-white border border-blue-300 rounded-lg"
                  />
                )}
              </div>

              {/* Date Picker */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Test Date
                </label>
                <input
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
                <label className="flex items-center gap-2 text-xs text-slate-600 mt-2.5">
                  <input
                    type="checkbox"
                    checked={entryPublished}
                    onChange={(e) => setEntryPublished(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Visible to Students immediately
                </label>
              </div>

              {/* Total Marks */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Total Marks
                </label>
                <div className="flex items-center gap-1.5 mb-2">
                  {TOTAL_MARKS_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setEntryTotalMarks(preset)}
                      className={`flex-1 py-1.5 text-xs font-mono font-semibold rounded-md border ${
                        entryTotalMarks === preset
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={entryTotalMarks}
                  onChange={(e) => setEntryTotalMarks(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Live Spreadsheet Summary Cards */}
          {activeEntryClass && entryStudents.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Entered Marks</p>
                <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                  {liveTableStats.entered} / {liveTableStats.totalStudents}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Class Average</p>
                <p className="text-xl font-bold font-mono text-blue-700 mt-1">
                  {liveTableStats.avgPct}%
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Highest Score</p>
                <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                  {liveTableStats.highest} / {entryTotalMarks}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
                <BarChart3 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Passing (&ge;50%)</p>
                  <p className="text-sm font-bold font-mono text-emerald-700">
                    {liveTableStats.passCount} student{liveTableStats.passCount === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Spreadsheet-style Marks Entry Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeEntryClass
                    ? `Class ${formatGradeOrdinal(selectedGrade)} (${activeEntryClass.section}) · ${entryCategory} · ${resolvedSubjectName || 'Select Subject'} · ${entryDate}`
                    : `Class ${formatGradeOrdinal(selectedGrade)}`}
                </h3>
                <p className="text-xs text-slate-500">
                  Type obtained marks directly into the table. Percentages and grades calculate automatically.
                </p>
              </div>
              <button
                type="button"
                disabled={
                  saving ||
                  !activeEntryClass ||
                  !isTeacherAllowedForEntryClass ||
                  entryStudents.length === 0
                }
                onClick={() => void handleSaveTableMarks()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 shadow-sm"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving to Firebase...' : 'Submit / Save Marks'}
              </button>
            </div>

            {!activeEntryClass ? (
              <p className="p-10 text-center text-sm text-slate-500">
                Class {formatGradeOrdinal(selectedGrade)} has not been created yet. Initialize it from Class Directory first.
              </p>
            ) : !isTeacherAllowedForEntryClass ? (
              <p className="p-10 text-center text-sm text-slate-500">
                You are not assigned to Class {formatGradeOrdinal(selectedGrade)}. Select one of your assigned classes above.
              </p>
            ) : entryStudents.length === 0 ? (
              <p className="p-10 text-center text-sm text-slate-500">
                No students found in Class {formatGradeOrdinal(selectedGrade)}. Enroll or bulk-import students from Class Directory first.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3 w-24 border-r border-slate-200/70">Roll No</th>
                      <th className="px-4 py-3 min-w-[180px] border-r border-slate-200/70">Student Name</th>
                      <th className="px-4 py-3 min-w-[160px] border-r border-slate-200/70">Father&apos;s Name</th>
                      <th className="px-4 py-3 w-40 border-r border-slate-200/70">
                        Obtained (/ {entryTotalMarks})
                      </th>
                      <th className="px-4 py-3 w-24 text-right border-r border-slate-200/70">Auto %</th>
                      <th className="px-4 py-3 w-24 text-center border-r border-slate-200/70">Grade</th>
                      <th className="px-4 py-3 min-w-[200px]">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 text-sm">
                    {entryStudents.map((stu, idx) => {
                      const entry = draftMarks[stu.id] || { obtained: '', remarks: '' };
                      const rawNum = entry.obtained === '' ? null : Number(entry.obtained);
                      const validNum =
                        rawNum !== null && !Number.isNaN(rawNum)
                          ? Math.max(0, Math.min(entryTotalMarks, rawNum))
                          : null;
                      const pct =
                        validNum !== null ? computePercentage(validNum, entryTotalMarks) : null;
                      const gradeInfo = pct !== null ? computeGrade(pct) : null;

                      return (
                        <tr
                          key={stu.id}
                          className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}
                        >
                          <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-700 border-r border-slate-100">
                            {stu.rollNo}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-slate-900 border-r border-slate-100">
                            {stu.fullName}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600 border-r border-slate-100">
                            {stu.guardianName || '—'}
                          </td>
                          <td className="px-4 py-2 border-r border-slate-100">
                            <input
                              type="number"
                              min={0}
                              max={entryTotalMarks}
                              step="0.5"
                              value={entry.obtained}
                              onChange={(e) =>
                                setDraftMarks((prev) => ({
                                  ...prev,
                                  [stu.id]: { ...entry, obtained: e.target.value },
                                }))
                              }
                              placeholder="—"
                              className="w-28 px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 focus:border-blue-600 focus:outline-none rounded-md"
                            />
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold border-r border-slate-100">
                            {pct !== null ? (
                              <span
                                className={
                                  pct >= 50 ? 'text-slate-900' : 'text-red-600'
                                }
                              >
                                {pct}%
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-center border-r border-slate-100">
                            {gradeInfo ? (
                              <span
                                className={`font-bold text-xs px-2 py-0.5 rounded ${
                                  gradeInfo.grade === 'F'
                                    ? 'bg-red-50 text-red-700'
                                    : 'bg-blue-50 text-blue-700'
                                }`}
                              >
                                {gradeInfo.grade}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2">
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
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 focus:border-blue-600 focus:outline-none rounded-md"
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

      {/* TAB 2: VIEW MARKS HISTORY */}
      {tab === 'history' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Marks &amp; Assessment History
                </h2>
                <p className="text-xs text-slate-500">
                  Review saved Daily Test, Assessment 1, Assessment 2, and Final Paper results by class, date, and exam type.
                </p>
              </div>
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  disabled={filteredHistoryMarks.length === 0}
                  onClick={handleExportHistoryCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Class (1st – 10th)
                </label>
                <select
                  value={historyGradeFilter}
                  onChange={(e) => setHistoryGradeFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="ALL">All Classes (1st – 10th)</option>
                  {GRADE_LEVELS.map((g) => (
                    <option key={g} value={String(g)}>
                      Class {formatGradeOrdinal(g)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Exam Type / Category
                </label>
                <select
                  value={historyCategoryFilter}
                  onChange={(e) => setHistoryCategoryFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="ALL">All Exam Types</option>
                  {ALL_TEST_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Test Date
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={historyDateFilter}
                    onChange={(e) => setHistoryDateFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                  {historyDateFilter && (
                    <button
                      type="button"
                      onClick={() => setHistoryDateFilter('')}
                      className="px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-200 rounded-lg"
                    >
                      All
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Search Student or Subject
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Name, Roll No, Math..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>

          {historySummary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Matching Entries</p>
                <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                  {historySummary.count}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Average Score</p>
                <p className="text-xl font-bold font-mono text-blue-700 mt-1">
                  {historySummary.avgPct}%
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Highest %</p>
                <p className="text-xl font-bold font-mono text-slate-900 mt-1">
                  {historySummary.highestPct}%
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Passed (&ge;50%)</p>
                <p className="text-xl font-bold font-mono text-emerald-700 mt-1">
                  {historySummary.passCount} / {historySummary.count}
                </p>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredHistoryMarks.length === 0 ? (
              <p className="p-10 text-center text-sm text-slate-500">
                No historical marks match your selected filters.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Class</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Roll No</th>
                      <th className="px-4 py-3">Student Name</th>
                      <th className="px-4 py-3 text-right">Marks</th>
                      <th className="px-4 py-3 text-right">%</th>
                      <th className="px-4 py-3 text-center">Grade</th>
                      <th className="px-4 py-3">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredHistoryMarks.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {m.testDate || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800">
                          {m.className}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-blue-700">
                          {m.testType}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-900">
                          {m.subjectName}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{m.rollNo}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{m.studentName}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs">
                          {m.obtainedMarks} / {m.totalMarks}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold">
                          {m.percentage}%
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-blue-700 text-xs">
                          {m.grade}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{m.remarks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SCHEDULED TESTS & VISIBILITY MANAGEMENT */}
      {tab === 'tests' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateTest}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5"
          >
            <h2 className="text-base font-semibold text-slate-900">Schedule New Test / Paper</h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Test Title</label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Daily Math Quiz: Fractions"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Test Category</label>
                <select
                  value={testType}
                  onChange={(e) => setTestType(e.target.value as TestCategory)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {ALL_TEST_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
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
              Create Test Schedule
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
                          const cls = classes.find((c) => c.id === t.classId);
                          if (cls) {
                            setSelectedGrade(cls.gradeLevel);
                            setSelectedSectionClassId(cls.id);
                          }
                          setEntryCategory(t.testType);
                          setEntrySubjectName(t.subjectName || 'Math');
                          setEntryDate(t.testDate);
                          setEntryTotalMarks(t.totalMarks);
                          setEntryPublished(t.published);
                          setTab('entry');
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
