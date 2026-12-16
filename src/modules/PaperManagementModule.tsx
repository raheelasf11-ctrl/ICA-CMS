import React, { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { downloadQuestionPaperPdf } from '../lib/pdfReports';
import { createRecord, deleteRecord, logActivity, updateRecord } from '../lib/schoolService';
import { clampStr, makeDocId, todayIsoDate } from '../lib/validation';
import {
  McqItem,
  QuestionPaper,
  SchoolClass,
  SchoolGeneralSettings,
  Student,
  StudentVisibilitySettings,
  Subject,
  Teacher,
  TextQuestionItem,
} from '../types/school';

interface PaperManagementModuleProps {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  papers: QuestionPaper[];
  schoolSettings: SchoolGeneralSettings | null;
  visibility: StudentVisibilitySettings | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function PaperManagementModule({
  classes,
  subjects,
  teachers,
  students,
  papers,
  schoolSettings,
  visibility,
  onRefresh,
  notify,
}: PaperManagementModuleProps) {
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

  const [filterClassId, setFilterClassId] = useState('');
  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [selectedPaper, setSelectedPaper] = useState<QuestionPaper | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Builder state
  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState(authorizedClasses[0]?.id || '');
  const [subjectId, setSubjectId] = useState('');
  const [chapter, setChapter] = useState('');
  const [examType, setExamType] = useState<QuestionPaper['examType']>('Monthly');
  const [examDate, setExamDate] = useState(todayIsoDate());
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [totalMarks, setTotalMarks] = useState(50);
  const [instructions, setInstructions] = useState('Attempt all sections neatly. Show steps where required.');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [mcqs, setMcqs] = useState<McqItem[]>([
    { question: '', options: ['', '', '', ''], correctIndex: 0, marks: 1 },
  ]);
  const [shortQuestions, setShortQuestions] = useState<TextQuestionItem[]>([
    { question: '', marks: 3 },
  ]);
  const [longQuestions, setLongQuestions] = useState<TextQuestionItem[]>([
    { question: '', marks: 8 },
  ]);

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.classId === (classId || authorizedClasses[0]?.id)),
    [subjects, classId, authorizedClasses],
  );

  const visiblePapers = useMemo(() => {
    if (isStudent) {
      const stu = students.find((s) => s.id === (previewStudentId || userAccount?.linkedEntityId));
      const stuClassId = stu?.classId || userAccount?.classId || '';
      return papers
        .filter((p) => p.classId === stuClassId && p.status === 'published')
        .sort((a, b) => b.examDate.localeCompare(a.examDate));
    }
    const allowedIds = authorizedClasses.map((c) => c.id);
    return papers
      .filter(
        (p) =>
          (activeRole === 'ADMIN' || allowedIds.includes(p.classId)) &&
          (!filterClassId || p.classId === filterClassId) &&
          (!filterSubjectId || p.subjectId === filterSubjectId),
      )
      .sort((a, b) => b.examDate.localeCompare(a.examDate));
  }, [isStudent, students, previewStudentId, userAccount, papers, authorizedClasses, activeRole, filterClassId, filterSubjectId]);

  if (isStudent && visibility?.showQuestionPapers === false) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">Question Papers Restricted</p>
        <p className="text-xs text-slate-500 mt-1">
          Published question papers are currently hidden by school administration.
        </p>
      </div>
    );
  }

  const resetBuilder = () => {
    setEditingId(null);
    setTitle('');
    setChapter('');
    setMcqs([{ question: '', options: ['', '', '', ''], correctIndex: 0, marks: 1 }]);
    setShortQuestions([{ question: '', marks: 3 }]);
    setLongQuestions([{ question: '', marks: 8 }]);
    setStatus('draft');
  };

  const handleSavePaper = async (targetStatus: 'draft' | 'published') => {
    const targetClassId = classId || authorizedClasses[0]?.id || '';
    const targetSubId = subjectId || classSubjects[0]?.id || '';
    if (!title.trim() || !targetClassId || !targetSubId) {
      notify('error', 'Paper title, class, and subject are required.');
      return;
    }
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === targetClassId);
      const sub = subjects.find((s) => s.id === targetSubId);
      const teacherName = currentTeacher?.fullName || userAccount?.displayName || 'Faculty';
      const teacherId = currentTeacher?.id || userAccount?.uid || 'staff';

      const cleanMcqs = mcqs
        .filter((m) => m.question.trim())
        .slice(0, 50)
        .map((m) => ({
          question: clampStr(m.question, 300),
          options: [
            clampStr(m.options[0], 120),
            clampStr(m.options[1], 120),
            clampStr(m.options[2], 120),
            clampStr(m.options[3], 120),
          ] as [string, string, string, string],
          correctIndex: m.correctIndex,
          marks: Number(m.marks) || 1,
        }));

      const cleanShorts = shortQuestions
        .filter((q) => q.question.trim())
        .slice(0, 30)
        .map((q) => ({ question: clampStr(q.question, 400), marks: Number(q.marks) || 2 }));

      const cleanLongs = longQuestions
        .filter((q) => q.question.trim())
        .slice(0, 20)
        .map((q) => ({ question: clampStr(q.question, 600), marks: Number(q.marks) || 5 }));

      const payload = {
        title: clampStr(title, 160),
        classId: targetClassId,
        className: cls ? `${cls.name} - ${cls.section}` : '',
        subjectId: targetSubId,
        subjectName: sub?.name || '',
        chapter: clampStr(chapter, 160),
        examType,
        examDate,
        durationMinutes: Math.max(5, Math.min(360, Number(durationMinutes) || 60)),
        totalMarks: Math.max(1, Math.min(500, Number(totalMarks) || 50)),
        mcqs: cleanMcqs,
        shortQuestions: cleanShorts,
        longQuestions: cleanLongs,
        instructions: clampStr(instructions, 1000),
        status: targetStatus,
        teacherId,
        teacherName: clampStr(teacherName, 120),
      };

      if (editingId) {
        await updateRecord('question_papers', editingId, payload);
        notify('success', `Question paper updated (${targetStatus}).`);
      } else {
        await createRecord('question_papers', makeDocId('paper'), payload);
        notify('success', `Question paper saved as ${targetStatus}.`);
      }

      await logActivity({
        actorName: teacherName,
        actorRole: activeRole === 'ADMIN' ? 'ADMIN' : 'TEACHER',
        action: targetStatus === 'published' ? 'Published question paper' : 'Saved paper draft',
        module: 'Question Papers',
        targetTitle: payload.title,
      });

      resetBuilder();
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save question paper.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {selectedPaper && (
        <div className="bg-white border border-blue-200 rounded-xl p-6 print-sheet">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs text-slate-500">
                {schoolSettings?.schoolName || 'ICA SECONDARY SCHOOL'} · {selectedPaper.examType}
              </p>
              <h2 className="text-xl font-bold text-slate-900 mt-1">{selectedPaper.title}</h2>
              <p className="text-xs text-slate-600 mt-1">
                {selectedPaper.className} · {selectedPaper.subjectName} · Chapter: {selectedPaper.chapter || 'General'} · Time: {selectedPaper.durationMinutes} mins · Marks: {selectedPaper.totalMarks}
              </p>
            </div>
            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={() => void downloadQuestionPaperPdf(selectedPaper, schoolSettings)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={() => setSelectedPaper(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Close
              </button>
            </div>
          </div>

          {selectedPaper.instructions && (
            <p className="text-xs italic text-slate-600 py-3 border-b border-slate-100">
              Instructions: {selectedPaper.instructions}
            </p>
          )}

          <div className="space-y-6 pt-4 text-sm">
            {selectedPaper.mcqs.length > 0 && (
              <div>
                <h3 className="font-semibold text-slate-900 mb-3">Section A: Multiple Choice Questions</h3>
                <div className="space-y-3">
                  {selectedPaper.mcqs.map((m, i) => (
                    <div key={i}>
                      <p className="font-medium text-slate-900">
                        {i + 1}. {m.question}{' '}
                        <span className="text-xs text-slate-500">({m.marks} marks)</span>
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-1.5 text-xs text-slate-700 pl-4">
                        {m.options.map((opt, oi) => (
                          <span key={oi}>
                            {String.fromCharCode(65 + oi)}) {opt}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedPaper.shortQuestions.length > 0 && (
              <div>
                <h3 className="font-semibold text-slate-900 mb-2">Section B: Short Questions</h3>
                <ol className="space-y-2 list-decimal pl-5">
                  {selectedPaper.shortQuestions.map((q, i) => (
                    <li key={i} className="text-slate-800">
                      {q.question} <span className="text-xs text-slate-500">[{q.marks} marks]</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {selectedPaper.longQuestions.length > 0 && (
              <div>
                <h3 className="font-semibold text-slate-900 mb-2">Section C: Long Questions</h3>
                <ol className="space-y-2 list-decimal pl-5">
                  {selectedPaper.longQuestions.map((q, i) => (
                    <li key={i} className="text-slate-800">
                      {q.question} <span className="text-xs text-slate-500">[{q.marks} marks]</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      <div className={`grid ${isStudent ? 'grid-cols-1' : 'lg:grid-cols-12'} gap-6 items-start no-print`}>
        {!isStudent && (
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              {editingId ? 'Edit Question Paper' : 'Question Paper Builder'}
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Paper Title</label>
              <input
                type="text"
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Mid-Term Science Examination"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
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

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Chapter / Unit</label>
                <input
                  type="text"
                  maxLength={160}
                  value={chapter}
                  onChange={(e) => setChapter(e.target.value)}
                  placeholder="Unit 3: Motion"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Duration (min)</label>
                <input
                  type="number"
                  min={5}
                  max={360}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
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
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Exam Type</label>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as QuestionPaper['examType'])}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Weekly">Weekly</option>
                  <option value="Monthly">Monthly</option>
                  <option value="Mid-Term">Mid-Term</option>
                  <option value="Final">Final</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Exam Date</label>
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {/* MCQs */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">MCQs ({mcqs.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setMcqs((p) => [
                      ...p,
                      { question: '', options: ['', '', '', ''], correctIndex: 0, marks: 1 },
                    ])
                  }
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  + Add MCQ
                </button>
              </div>
              {mcqs.map((m, idx) => (
                <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={m.question}
                      onChange={(e) =>
                        setMcqs((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, question: e.target.value } : item)),
                        )
                      }
                      placeholder={`MCQ ${idx + 1} prompt`}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                    />
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={m.marks}
                      onChange={(e) =>
                        setMcqs((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, marks: Number(e.target.value) } : item)),
                        )
                      }
                      className="w-14 px-2 py-1.5 text-xs bg-white border border-slate-200 rounded"
                      title="Marks"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {m.options.map((opt, oi) => (
                      <input
                        key={oi}
                        type="text"
                        value={opt}
                        onChange={(e) =>
                          setMcqs((prev) =>
                            prev.map((item, i) => {
                              if (i !== idx) return item;
                              const nextOpts = [...item.options] as [string, string, string, string];
                              nextOpts[oi] = e.target.value;
                              return { ...item, options: nextOpts };
                            }),
                          )
                        }
                        placeholder={`Option ${String.fromCharCode(65 + oi)}`}
                        className="px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Short Questions */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Short Questions ({shortQuestions.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShortQuestions((p) => [...p, { question: '', marks: 3 }])}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  + Add Short Question
                </button>
              </div>
              {shortQuestions.map((sq, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={sq.question}
                    onChange={(e) =>
                      setShortQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, question: e.target.value } : item)),
                      )
                    }
                    placeholder={`Short question ${idx + 1}`}
                    className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={sq.marks}
                    onChange={(e) =>
                      setShortQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, marks: Number(e.target.value) } : item)),
                      )
                    }
                    className="w-16 px-2 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              ))}
            </div>

            {/* Long Questions */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Long Questions ({longQuestions.length})
                </span>
                <button
                  type="button"
                  onClick={() => setLongQuestions((p) => [...p, { question: '', marks: 8 }])}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  + Add Long Question
                </button>
              </div>
              {longQuestions.map((lq, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={lq.question}
                    onChange={(e) =>
                      setLongQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, question: e.target.value } : item)),
                      )
                    }
                    placeholder={`Long question ${idx + 1}`}
                    className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={lq.marks}
                    onChange={(e) =>
                      setLongQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, marks: Number(e.target.value) } : item)),
                      )
                    }
                    className="w-16 px-2 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Instructions</label>
              <input
                type="text"
                maxLength={1000}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePaper('draft')}
                className="px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePaper('published')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Plus className="w-4 h-4" />
                {editingId && status === 'published' ? 'Update Published Paper' : 'Publish Question Paper'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetBuilder}
                  className="px-3 py-2 text-sm font-medium text-slate-600"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        <div className={`${isStudent ? '' : 'lg:col-span-6'} space-y-4`}>
          {!isStudent && (
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Examination Archive ({visiblePapers.length})
              </h3>
              <div className="flex items-center gap-2">
                <select
                  value={filterClassId}
                  onChange={(e) => setFilterClassId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="">All Classes</option>
                  {authorizedClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.section}
                    </option>
                  ))}
                </select>
                <select
                  value={filterSubjectId}
                  onChange={(e) => setFilterSubjectId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="">All Subjects</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {visiblePapers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm font-semibold text-slate-900">No question papers available</p>
              <p className="text-xs text-slate-500 mt-1">
                {isStudent
                  ? 'No published exam papers for your class yet.'
                  : 'Create a question paper on the left to build your exam archive.'}
              </p>
            </div>
          ) : (
            visiblePapers.map((paper) => (
              <div key={paper.id} className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">{paper.title}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {paper.className} · {paper.subjectName} · {paper.examType} · {paper.examDate}
                    </p>
                    <p className="text-xs text-slate-600 mt-1 font-mono">
                      {paper.totalMarks} Marks · {paper.durationMinutes} Mins ·{' '}
                      <span className={paper.status === 'published' ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                        {paper.status === 'published' ? 'Published' : 'Draft'}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedPaper(paper)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                    >
                      View &amp; Print
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadQuestionPaperPdf(paper, schoolSettings)}
                      className="p-1.5 text-slate-600 hover:text-blue-700 rounded-lg"
                      title="Download PDF"
                      aria-label="Download PDF"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    {!isStudent && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(paper.id);
                            setTitle(paper.title);
                            setClassId(paper.classId);
                            setSubjectId(paper.subjectId);
                            setChapter(paper.chapter);
                            setExamType(paper.examType);
                            setExamDate(paper.examDate);
                            setDurationMinutes(paper.durationMinutes);
                            setTotalMarks(paper.totalMarks);
                            setInstructions(paper.instructions);
                            setStatus(paper.status);
                            setMcqs(
                              paper.mcqs.length > 0
                                ? paper.mcqs
                                : [{ question: '', options: ['', '', '', ''], correctIndex: 0, marks: 1 }],
                            );
                            setShortQuestions(
                              paper.shortQuestions.length > 0
                                ? paper.shortQuestions
                                : [{ question: '', marks: 3 }],
                            );
                            setLongQuestions(
                              paper.longQuestions.length > 0
                                ? paper.longQuestions
                                : [{ question: '', marks: 8 }],
                            );
                          }}
                          className="p-1.5 text-slate-500 hover:text-blue-700 rounded-lg"
                          aria-label="Edit paper"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteId(paper.id)}
                          className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
                          aria-label="Delete paper"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete Question Paper?"
        description="This question paper will be permanently removed from the examination archive."
        onConfirm={async () => {
          if (!deleteId) return;
          await deleteRecord('question_papers', deleteId);
          setDeleteId(null);
          notify('success', 'Question paper deleted.');
          await onRefresh();
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
