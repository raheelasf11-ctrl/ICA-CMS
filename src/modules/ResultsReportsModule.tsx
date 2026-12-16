import React, { useMemo, useState } from 'react';
import { Download, Eye, EyeOff, FileText, Plus, Printer, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { downloadReportPdf, downloadResultCardPdf } from '../lib/pdfReports';
import { createRecord, deleteRecord, logActivity, updateRecord } from '../lib/schoolService';
import { clampStr, computeGrade, computePercentage, makeDocId } from '../lib/validation';
import {
  AttendanceRecord,
  MarkRecord,
  ReportDocument,
  ReportType,
  ResultSummary,
  SchoolClass,
  SchoolGeneralSettings,
  Student,
  StudentVisibilitySettings,
  Subject,
  Teacher,
  WeeklyDiary,
} from '../types/school';

interface ResultsReportsModuleProps {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  marks: MarkRecord[];
  attendance: AttendanceRecord[];
  diaries: WeeklyDiary[];
  results: ResultSummary[];
  reports: ReportDocument[];
  schoolSettings: SchoolGeneralSettings | null;
  visibility: StudentVisibilitySettings | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

const REPORT_TYPES: ReportType[] = [
  'Individual Student',
  'Class Performance',
  'Weekly Test',
  'Monthly Test',
  'Attendance',
  'Subject Result',
  'Homework Completion',
];

export function ResultsReportsModule({
  classes,
  subjects,
  teachers,
  students,
  marks,
  attendance,
  diaries,
  results,
  reports,
  schoolSettings,
  visibility,
  onRefresh,
  notify,
}: ResultsReportsModuleProps) {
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

  const [tab, setTab] = useState<'reports' | 'results'>('reports');
  const [saving, setSaving] = useState(false);
  const [previewReport, setPreviewReport] = useState<ReportDocument | null>(null);
  const [previewResult, setPreviewResult] = useState<ResultSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    col: 'reports' | 'results';
    id: string;
  } | null>(null);

  // Report generator form
  const [reportType, setReportType] = useState<ReportType>('Individual Student');
  const [reportTitle, setReportTitle] = useState('');
  const [repClassId, setRepClassId] = useState(authorizedClasses[0]?.id || '');
  const [repStudentId, setRepStudentId] = useState('');
  const [periodLabel, setPeriodLabel] = useState('December 2026');
  const [teacherRemarks, setTeacherRemarks] = useState('');
  const [repPublished, setRepPublished] = useState(true);

  // Result compiler form
  const [resTitle, setResTitle] = useState('Term 1 Progress Card');
  const [resTerm, setResTerm] = useState('Term 1 · 2026');
  const [resClassId, setResClassId] = useState(authorizedClasses[0]?.id || '');
  const [resStudentId, setResStudentId] = useState('');
  const [resRemarks, setResRemarks] = useState('');
  const [resPublished, setResPublished] = useState(true);

  const repStudents = useMemo(
    () => students.filter((s) => s.classId === (repClassId || authorizedClasses[0]?.id)),
    [students, repClassId, authorizedClasses],
  );

  const resStudents = useMemo(
    () => students.filter((s) => s.classId === (resClassId || authorizedClasses[0]?.id)),
    [students, resClassId, authorizedClasses],
  );

  const visibleResults = useMemo(() => {
    if (isStudent) {
      const stuId = previewStudentId || userAccount?.linkedEntityId || '';
      return results.filter((r) => r.studentId === stuId && r.published);
    }
    const ids = authorizedClasses.map((c) => c.id);
    return results.filter((r) => activeRole === 'ADMIN' || ids.includes(r.classId));
  }, [isStudent, previewStudentId, userAccount, results, authorizedClasses, activeRole]);

  const visibleReports = useMemo(() => {
    if (isStudent) {
      const stu = students.find((s) => s.id === (previewStudentId || userAccount?.linkedEntityId));
      const stuId = stu?.id || userAccount?.linkedEntityId || '';
      const stuClassId = stu?.classId || userAccount?.classId || '';
      return reports.filter(
        (rep) =>
          rep.published &&
          (rep.studentId === stuId || (rep.studentId === '' && rep.classId === stuClassId)),
      );
    }
    const ids = authorizedClasses.map((c) => c.id);
    return reports.filter((rep) => activeRole === 'ADMIN' || ids.includes(rep.classId));
  }, [isStudent, students, previewStudentId, userAccount, reports, authorizedClasses, activeRole]);

  const handleGenerateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClassId = repClassId || authorizedClasses[0]?.id || '';
    if (!targetClassId) {
      notify('error', 'Select a class first.');
      return;
    }
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === targetClassId);
      const stu = repStudents.find((s) => s.id === repStudentId) || null;
      const clsMarks = marks.filter((m) =>
        stu ? m.studentId === stu.id : m.classId === targetClassId,
      );
      const clsAtt = attendance.filter((a) =>
        stu ? a.studentId === stu.id : a.classId === targetClassId,
      );
      const clsDiaries = diaries.filter((d) => d.classId === targetClassId && d.published);

      const obtainedSum = clsMarks.reduce((acc, m) => acc + m.obtainedMarks, 0);
      const totalSum = clsMarks.reduce((acc, m) => acc + m.totalMarks, 0);
      const pct = totalSum > 0 ? computePercentage(obtainedSum, totalSum) : 0;
      const { grade, remark } = computeGrade(pct);
      const presentCount = clsAtt.filter((a) => a.status === 'Present').length;
      const attRate = clsAtt.length > 0 ? Math.round((presentCount / clsAtt.length) * 100) : 100;

      const summaryParts: string[] = [];
      if (reportType === 'Attendance') {
        summaryParts.push(
          `Attendance Summary: ${presentCount} present out of ${clsAtt.length} recorded entries (${attRate}%).`,
        );
      } else if (reportType === 'Homework Completion') {
        summaryParts.push(
          `Homework & Diary Tracking: ${clsDiaries.length} published homework assignments tracked for ${cls?.name || 'class'}.`,
        );
      } else {
        summaryParts.push(
          `Assessment Aggregate: ${obtainedSum} / ${totalSum} marks (${pct}%, Grade ${grade}) across ${clsMarks.length} graded test entries. Attendance rate: ${attRate}%.`,
        );
      }

      const staffName = currentTeacher?.fullName || userAccount?.displayName || 'Faculty';
      const staffId = currentTeacher?.id || userAccount?.uid || 'staff';
      const payload = {
        reportType,
        title: clampStr(reportTitle || `${reportType} — ${stu ? stu.fullName : cls?.name || 'Class'}`, 160),
        classId: targetClassId,
        className: cls ? `${cls.name} - ${cls.section}` : '',
        studentId: stu?.id || '',
        studentName: stu?.fullName || '',
        periodLabel: clampStr(periodLabel, 80),
        summaryText: clampStr(summaryParts.join(' '), 1200),
        summaryStats: {
          obtainedMarks: obtainedSum,
          totalMarks: totalSum,
          percentage: pct,
          attendanceRate: attRate,
          grade: totalSum > 0 ? grade : 'N/A',
          studentCount: stu ? 1 : repStudents.length,
          completedCount: clsDiaries.length,
        },
        teacherRemarks: clampStr(teacherRemarks || remark, 400),
        published: repPublished,
        generatedBy: staffId,
        generatedByName: clampStr(staffName, 120),
      };

      const id = makeDocId('rep');
      await createRecord('reports', id, payload);
      await logActivity({
        actorName: staffName,
        actorRole: activeRole === 'ADMIN' ? 'ADMIN' : 'TEACHER',
        action: 'Generated report',
        module: 'Reports',
        targetTitle: payload.title,
      });

      setReportTitle('');
      setTeacherRemarks('');
      setPreviewReport({ id, ...payload });
      notify('success', `${reportType} report generated.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setSaving(false);
    }
  };

  const handleCompileResult = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClassId = resClassId || authorizedClasses[0]?.id || '';
    const targetStu = resStudents.find((s) => s.id === resStudentId) || resStudents[0];
    if (!targetClassId || !targetStu) {
      notify('error', 'Select a class and enrolled student.');
      return;
    }
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === targetClassId);
      const classSubjects = subjects.filter((s) => s.classId === targetClassId);
      const stuMarks = marks.filter((m) => m.studentId === targetStu.id);

      const breakdown = classSubjects.map((sub) => {
        const subMarks = stuMarks.filter((m) => m.subjectId === sub.id);
        const obtained = subMarks.reduce((acc, m) => acc + m.obtainedMarks, 0);
        const max = subMarks.reduce((acc, m) => acc + m.totalMarks, 0);
        const pct = max > 0 ? computePercentage(obtained, max) : 0;
        const { grade } = computeGrade(pct);
        return {
          subjectName: sub.name,
          obtained,
          max: max || 100,
          grade: max > 0 ? grade : 'N/A',
        };
      });

      const totalObtained = breakdown.reduce((acc, b) => acc + b.obtained, 0);
      const totalMax = breakdown.reduce((acc, b) => acc + b.max, 0) || 100;
      const percentage = computePercentage(totalObtained, totalMax);
      const { grade, remark } = computeGrade(percentage);

      const payload = {
        title: clampStr(resTitle, 140),
        term: clampStr(resTerm, 60),
        classId: targetClassId,
        className: cls ? `${cls.name} - ${cls.section}` : '',
        studentId: targetStu.id,
        studentName: targetStu.fullName,
        rollNo: targetStu.rollNo,
        subjectBreakdown: breakdown.slice(0, 20),
        totalObtained,
        totalMax,
        percentage,
        grade,
        remarks: clampStr(resRemarks || remark, 300),
        published: resPublished,
        generatedBy: userAccount?.uid || 'staff',
      };

      const id = makeDocId('res');
      await createRecord('results', id, payload);
      notify('success', `Result card compiled for ${targetStu.fullName}.`);
      setPreviewResult({ id, ...payload });
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to compile result card.');
    } finally {
      setSaving(false);
    }
  };

  if (isStudent && visibility?.showProgressReports === false) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">Results &amp; Reports Restricted</p>
        <p className="text-xs text-slate-500 mt-1">
          Progress reports are currently hidden by school administration.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl no-print">
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            tab === 'reports' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
          }`}
        >
          Printable Reports ({visibleReports.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('results')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            tab === 'results' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
          }`}
        >
          Student Result Cards ({visibleResults.length})
        </button>
      </div>

      {/* Printable Preview Sheet for Report */}
      {previewReport && (
        <div className="bg-white border border-blue-200 rounded-xl p-6 print-sheet space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/image_12ab9c3b.png"
                alt="ICA Secondary School Logo"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-lg bg-white object-contain p-0.5 border border-slate-200"
              />
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {schoolSettings?.schoolName || 'ICA SECONDARY SCHOOL'}
                </h2>
                <p className="text-xs text-slate-500">
                  {previewReport.reportType} Report · {previewReport.title}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={() =>
                  void downloadReportPdf(
                    previewReport,
                    schoolSettings,
                    marks.filter((m) =>
                      previewReport.studentId
                        ? m.studentId === previewReport.studentId
                        : m.classId === previewReport.classId,
                    ),
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={() => setPreviewReport(null)}
                className="px-2.5 py-1.5 text-xs text-slate-600"
              >
                Close
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-xs text-slate-500">Class</p>
              <p className="font-semibold text-slate-900">{previewReport.className}</p>
            </div>
            {previewReport.studentName && (
              <div>
                <p className="text-xs text-slate-500">Student</p>
                <p className="font-semibold text-slate-900">{previewReport.studentName}</p>
              </div>
            )}
            <div>
              <p className="text-xs text-slate-500">Percentage</p>
              <p className="font-mono font-bold text-blue-700">
                {previewReport.summaryStats.percentage ?? 0}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Attendance</p>
              <p className="font-mono font-bold text-emerald-700">
                {previewReport.summaryStats.attendanceRate ?? 0}%
              </p>
            </div>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{previewReport.summaryText}</p>
          <p className="text-sm text-slate-900">
            <span className="font-semibold">Teacher Remarks:</span> {previewReport.teacherRemarks}
          </p>
        </div>
      )}

      {/* Printable Preview Sheet for Result Card */}
      {previewResult && (
        <div className="bg-white border border-blue-200 rounded-xl p-6 print-sheet space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/image_12ab9c3b.png"
                alt="ICA Secondary School Logo"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-lg bg-white object-contain p-0.5 border border-slate-200"
              />
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {schoolSettings?.schoolName || 'ICA SECONDARY SCHOOL'}
                </h2>
                <p className="text-xs text-slate-500">
                  {previewResult.title} · {previewResult.term}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={() => void downloadResultCardPdf(previewResult, schoolSettings)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={() => setPreviewResult(null)}
                className="px-2.5 py-1.5 text-xs text-slate-600"
              >
                Close
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 text-sm">
            <span>
              <strong>Student:</strong> {previewResult.studentName}
            </span>
            <span>
              <strong>Roll No:</strong> <span className="font-mono">{previewResult.rollNo}</span>
            </span>
            <span>
              <strong>Class:</strong> {previewResult.className}
            </span>
            <span>
              <strong>Overall:</strong>{' '}
              <span className="font-mono font-bold text-blue-700">
                {previewResult.percentage}% ({previewResult.grade})
              </span>
            </span>
          </div>

          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-y border-slate-200 text-xs font-semibold text-slate-600">
                <th className="px-3 py-2">Subject</th>
                <th className="px-3 py-2 text-right">Obtained</th>
                <th className="px-3 py-2 text-right">Maximum</th>
                <th className="px-3 py-2 text-right">Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {previewResult.subjectBreakdown.map((item, idx) => (
                <tr key={idx}>
                  <td className="px-3 py-2">{item.subjectName}</td>
                  <td className="px-3 py-2 text-right font-mono">{item.obtained}</td>
                  <td className="px-3 py-2 text-right font-mono">{item.max}</td>
                  <td className="px-3 py-2 text-right font-semibold">{item.grade}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-sm text-slate-700">
            <strong>Teacher Remarks:</strong> {previewResult.remarks}
          </p>
        </div>
      )}

      {tab === 'reports' && (
        <div className={`grid ${isStudent ? 'grid-cols-1' : 'lg:grid-cols-12'} gap-6 items-start no-print`}>
          {!isStudent && (
            <form
              onSubmit={handleGenerateReport}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5"
            >
              <h2 className="text-base font-semibold text-slate-900">Generate School Report</h2>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Report Type</label>
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value as ReportType)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {REPORT_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt} Report
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Report Title</label>
                <input
                  type="text"
                  maxLength={160}
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  placeholder="December Academic Progress"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
                  <select
                    value={repClassId || authorizedClasses[0]?.id || ''}
                    onChange={(e) => {
                      setRepClassId(e.target.value);
                      setRepStudentId('');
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">Student (Optional)</label>
                  <select
                    value={repStudentId}
                    onChange={(e) => setRepStudentId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="">Entire Class</option>
                    {repStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Period Label</label>
                <input
                  type="text"
                  maxLength={80}
                  value={periodLabel}
                  onChange={(e) => setPeriodLabel(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Teacher Remarks</label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={teacherRemarks}
                  onChange={(e) => setTeacherRemarks(e.target.value)}
                  placeholder="Optional custom remarks..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={repPublished}
                  onChange={(e) => setRepPublished(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Publish to Student Portal
              </label>
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <FileText className="w-4 h-4" />
                Generate Report
              </button>
            </form>
          )}

          <div className={`${isStudent ? '' : 'lg:col-span-8'} space-y-3`}>
            {visibleReports.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                <p className="text-sm font-semibold text-slate-900">No reports generated yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Generated reports include school branding, calculated averages, and PDF export.
                </p>
              </div>
            ) : (
              visibleReports.map((rep) => (
                <div key={rep.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">{rep.title}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {rep.reportType} · {rep.className}
                      {rep.studentName ? ` · ${rep.studentName}` : ''} · {rep.periodLabel}
                    </p>
                    <p className="text-xs text-slate-600 mt-1 font-mono">
                      Score: {rep.summaryStats.percentage ?? 0}% · Attendance: {rep.summaryStats.attendanceRate ?? 0}%
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewReport(rep)}
                      className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void downloadReportPdf(
                          rep,
                          schoolSettings,
                          marks.filter((m) =>
                            rep.studentId ? m.studentId === rep.studentId : m.classId === rep.classId,
                          ),
                        )
                      }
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
                          onClick={async () => {
                            await updateRecord('reports', rep.id, { published: !rep.published });
                            await onRefresh();
                          }}
                          className="p-1.5 text-slate-600 hover:text-emerald-700 rounded-lg"
                          title={rep.published ? 'Unpublish' : 'Publish'}
                        >
                          {rep.published ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ col: 'reports', id: rep.id })}
                          className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
                          aria-label="Delete report"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'results' && (
        <div className={`grid ${isStudent ? 'grid-cols-1' : 'lg:grid-cols-12'} gap-6 items-start no-print`}>
          {!isStudent && (
            <form
              onSubmit={handleCompileResult}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5"
            >
              <h2 className="text-base font-semibold text-slate-900">Compile Student Result Card</h2>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Result Title</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Academic Term</label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={resTerm}
                  onChange={(e) => setResTerm(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
                <select
                  value={resClassId || authorizedClasses[0]?.id || ''}
                  onChange={(e) => {
                    setResClassId(e.target.value);
                    setResStudentId('');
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
                <select
                  value={resStudentId || resStudents[0]?.id || ''}
                  onChange={(e) => setResStudentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {resStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} (Roll {s.rollNo})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Teacher Remarks</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={resRemarks}
                  onChange={(e) => setResRemarks(e.target.value)}
                  placeholder="Optional custom remarks..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={resPublished}
                  onChange={(e) => setResPublished(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Publish result card to Student Portal
              </label>
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Plus className="w-4 h-4" />
                Compile &amp; Save Result Card
              </button>
            </form>
          )}

          <div className={`${isStudent ? '' : 'lg:col-span-8'} space-y-3`}>
            {visibleResults.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                <p className="text-sm font-semibold text-slate-900">No compiled result cards</p>
                <p className="text-xs text-slate-500 mt-1">
                  Compile subject-wise marks into official printable student transcripts.
                </p>
              </div>
            ) : (
              visibleResults.map((res) => (
                <div key={res.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">
                      {res.studentName} · {res.title}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {res.className} · Roll {res.rollNo} · {res.term}
                    </p>
                    <p className="text-xs font-mono text-slate-700 mt-1">
                      {res.totalObtained}/{res.totalMax} ({res.percentage}%) · Grade {res.grade}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewResult(res)}
                      className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                    >
                      View Card
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadResultCardPdf(res, schoolSettings)}
                      className="p-1.5 text-slate-600 hover:text-blue-700 rounded-lg"
                      title="Download PDF"
                      aria-label="Download PDF"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    {!isStudent && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ col: 'results', id: res.id })}
                        className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
                        aria-label="Delete result"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Record?"
        description="This report or result summary will be permanently removed."
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteRecord(deleteTarget.col, deleteTarget.id);
          setDeleteTarget(null);
          notify('success', 'Record removed.');
          await onRefresh();
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
