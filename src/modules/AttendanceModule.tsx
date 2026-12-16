import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, Download, Save } from 'lucide-react';
import { batchUpsertRecords } from '../lib/schoolService';
import { useAuth } from '../context/AuthContext';
import { currentMonthIso, todayIsoDate, clampStr } from '../lib/validation';
import { downloadReportPdf } from '../lib/pdfReports';
import {
  AttendanceRecord,
  AttendanceStatus,
  SchoolClass,
  SchoolGeneralSettings,
  Student,
  StudentVisibilitySettings,
  Teacher,
} from '../types/school';

interface AttendanceModuleProps {
  classes: SchoolClass[];
  students: Student[];
  teachers: Teacher[];
  attendance: AttendanceRecord[];
  schoolSettings: SchoolGeneralSettings | null;
  visibility: StudentVisibilitySettings | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function AttendanceModule({
  classes,
  students,
  teachers,
  attendance,
  schoolSettings,
  visibility,
  onRefresh,
  notify,
}: AttendanceModuleProps) {
  const { activeRole, userAccount, previewTeacherId, previewStudentId } = useAuth();
  const isReadOnlyStudent = activeRole === 'STUDENT';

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
    return [];
  }, [activeRole, classes, currentTeacher, userAccount]);

  const [viewMode, setViewMode] = useState<'daily' | 'monthly'>('daily');
  const [selectedClassId, setSelectedClassId] = useState(authorizedClasses[0]?.id || '');
  const [selectedDate, setSelectedDate] = useState(todayIsoDate());
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIso());
  const [draftStatuses, setDraftStatuses] = useState<
    Record<string, { status: AttendanceStatus; remarks: string }>
  >({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedClassId && authorizedClasses.length > 0) {
      setSelectedClassId(authorizedClasses[0].id);
    }
  }, [authorizedClasses, selectedClassId]);

  const classStudents = useMemo(
    () => students.filter((s) => s.classId === selectedClassId),
    [students, selectedClassId],
  );

  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    classStudents.forEach((stu) => {
      const existing = attendance.find(
        (a) => a.studentId === stu.id && a.date === selectedDate,
      );
      next[stu.id] = {
        status: existing?.status || 'Present',
        remarks: existing?.remarks || '',
      };
    });
    setDraftStatuses(next);
  }, [classStudents, attendance, selectedDate]);

  // STUDENT READ-ONLY VIEW
  if (isReadOnlyStudent) {
    if (visibility?.showAttendance === false) {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <p className="text-sm font-semibold text-slate-900">Attendance View Restricted</p>
          <p className="text-xs text-slate-500 mt-1">
            Attendance records are currently hidden by school administration.
          </p>
        </div>
      );
    }

    const stuId = previewStudentId || userAccount?.linkedEntityId || '';
    const myRecords = attendance
      .filter((a) => a.studentId === stuId)
      .sort((a, b) => b.date.localeCompare(a.date));
    const present = myRecords.filter((r) => r.status === 'Present').length;
    const absent = myRecords.filter((r) => r.status === 'Absent').length;
    const leave = myRecords.filter((r) => r.status === 'Leave').length;
    const pct = myRecords.length > 0 ? Math.round((present / myRecords.length) * 100) : 100;

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Attendance Percentage</p>
            <p className="text-2xl font-bold text-blue-700 font-mono tabular-nums mt-1">{pct}%</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Present Days</p>
            <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">{present}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Absent Days</p>
            <p className="text-2xl font-bold text-red-700 font-mono tabular-nums mt-1">{absent}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">Approved Leave</p>
            <p className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1">{leave}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Your Attendance History</h2>
          </div>
          {myRecords.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No attendance entries recorded yet.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Remarks</th>
                  <th className="px-4 py-3">Marked By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {myRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-800">{r.date}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          r.status === 'Present'
                            ? 'text-emerald-700'
                            : r.status === 'Leave'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.remarks || '—'}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs">{r.markedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  // TEACHER & ADMIN ATTENDANCE OPERATIONS
  const handleSaveAttendance = async () => {
    if (!selectedClassId || classStudents.length === 0) return;
    setSaving(true);
    try {
      const month = selectedDate.slice(0, 7);
      const markerName = currentTeacher?.fullName || userAccount?.displayName || 'Administrator';
      const markerId = currentTeacher?.id || userAccount?.uid || 'admin';

      const entries = classStudents.map((stu) => {
        const entry = draftStatuses[stu.id] || { status: 'Present', remarks: '' };
        const existing = attendance.find(
          (a) => a.studentId === stu.id && a.date === selectedDate,
        );
        const docId = existing ? existing.id : `att_${stu.id}_${selectedDate}`;
        return {
          docId,
          isUpdate: Boolean(existing),
          payload: existing
            ? {
                status: entry.status,
                remarks: clampStr(entry.remarks, 240),
                markedBy: markerId,
                markedByName: clampStr(markerName, 120),
              }
            : {
                studentId: stu.id,
                studentName: stu.fullName,
                rollNo: stu.rollNo,
                classId: selectedClassId,
                date: selectedDate,
                month,
                status: entry.status,
                remarks: clampStr(entry.remarks, 240),
                markedBy: markerId,
                markedByName: clampStr(markerName, 120),
              },
        };
      });

      await batchUpsertRecords('attendance', entries);
      notify('success', `Attendance saved for ${classStudents.length} students on ${selectedDate}.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  const monthlySummary = useMemo(() => {
    const monthRecords = attendance.filter(
      (a) => a.classId === selectedClassId && a.month === selectedMonth,
    );
    return classStudents.map((stu) => {
      const stuLogs = monthRecords.filter((r) => r.studentId === stu.id);
      const present = stuLogs.filter((r) => r.status === 'Present').length;
      const absent = stuLogs.filter((r) => r.status === 'Absent').length;
      const leave = stuLogs.filter((r) => r.status === 'Leave').length;
      const total = stuLogs.length;
      const pct = total > 0 ? Math.round((present / total) * 100) : 0;
      return { stu, present, absent, leave, total, pct };
    });
  }, [attendance, selectedClassId, selectedMonth, classStudents]);

  const handleExportMonthlyAttendance = async () => {
    const cls = classes.find((c) => c.id === selectedClassId);
    const avgRate =
      monthlySummary.length > 0
        ? Math.round(
            monthlySummary.reduce((acc, row) => acc + row.pct, 0) / monthlySummary.length,
          )
        : 0;

    await downloadReportPdf(
      {
        id: 'att_export',
        reportType: 'Attendance',
        title: `Monthly Attendance Summary (${selectedMonth})`,
        classId: selectedClassId,
        className: cls ? `${cls.name} - ${cls.section}` : 'Class',
        studentId: '',
        studentName: '',
        periodLabel: selectedMonth,
        summaryText: monthlySummary
          .map(
            (r) =>
              `Roll ${r.stu.rollNo} ${r.stu.fullName}: ${r.present} Present, ${r.absent} Absent, ${r.leave} Leave (${r.pct}%)`,
          )
          .join('\n'),
        summaryStats: {
          attendanceRate: avgRate,
          studentCount: monthlySummary.length,
        },
        teacherRemarks: 'Compiled from daily class attendance registers.',
        published: true,
        generatedBy: userAccount?.uid || 'staff',
        generatedByName: currentTeacher?.fullName || userAccount?.displayName || 'Faculty',
      },
      schoolSettings,
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'daily' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              Daily Register
            </button>
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'monthly' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              Monthly Percentage Report
            </button>
          </div>

          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          >
            {authorizedClasses.length === 0 && <option value="">No authorized classes</option>}
            {authorizedClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} - Section {c.section}
              </option>
            ))}
          </select>

          {viewMode === 'daily' ? (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          ) : (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          )}
        </div>

        {viewMode === 'daily' ? (
          <button
            type="button"
            disabled={saving || classStudents.length === 0}
            onClick={() => void handleSaveAttendance()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Attendance'}
          </button>
        ) : (
          <button
            type="button"
            disabled={monthlySummary.length === 0}
            onClick={() => void handleExportMonthlyAttendance()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            <Download className="w-4 h-4" />
            Download PDF Report
          </button>
        )}
      </div>

      {viewMode === 'daily' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {classStudents.length === 0 ? (
            <div className="p-10 text-center">
              <CalendarDays className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-900">No students in selected class</p>
              <p className="text-xs text-slate-500 mt-1">
                Enroll students in this class or pick another authorized class above.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Roll No</th>
                    <th className="px-4 py-3">Student Name</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {classStudents.map((stu) => {
                    const current = draftStatuses[stu.id] || { status: 'Present', remarks: '' };
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">{stu.rollNo}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{stu.fullName}</td>
                        <td className="px-4 py-3">
                          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                            {(['Present', 'Absent', 'Leave'] as AttendanceStatus[]).map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  setDraftStatuses((prev) => ({
                                    ...prev,
                                    [stu.id]: { ...current, status: st },
                                  }))
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                                  current.status === st
                                    ? st === 'Present'
                                      ? 'bg-emerald-700 text-white'
                                      : st === 'Leave'
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-red-600 text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {current.status === st && <Check className="w-3 h-3" />}
                                {st}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            maxLength={240}
                            value={current.remarks}
                            onChange={(e) =>
                              setDraftStatuses((prev) => ({
                                ...prev,
                                [stu.id]: { ...current, remarks: e.target.value },
                              }))
                            }
                            placeholder="Optional note..."
                            className="w-full max-w-xs px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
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
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Roll No</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3 text-right">Present</th>
                  <th className="px-4 py-3 text-right">Absent</th>
                  <th className="px-4 py-3 text-right">Leave</th>
                  <th className="px-4 py-3 text-right">Recorded Days</th>
                  <th className="px-4 py-3 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {monthlySummary.map((row) => (
                  <tr key={row.stu.id}>
                    <td className="px-4 py-3 font-mono text-xs">{row.stu.rollNo}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{row.stu.fullName}</td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700">{row.present}</td>
                    <td className="px-4 py-3 text-right font-mono text-red-700">{row.absent}</td>
                    <td className="px-4 py-3 text-right font-mono text-amber-700">{row.leave}</td>
                    <td className="px-4 py-3 text-right font-mono">{row.total}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {row.pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
