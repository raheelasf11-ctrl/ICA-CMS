import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { createRecord, deleteRecord } from '../lib/schoolService';
import { clampStr, makeDocId } from '../lib/validation';
import {
  DayOfWeek,
  SchoolClass,
  Student,
  StudentVisibilitySettings,
  Subject,
  Teacher,
  TimetableEntry,
} from '../types/school';

const DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface TimetableModuleProps {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  timetables: TimetableEntry[];
  visibility: StudentVisibilitySettings | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function TimetableModule({
  classes,
  subjects,
  teachers,
  students,
  timetables,
  visibility,
  onRefresh,
  notify,
}: TimetableModuleProps) {
  const { activeRole, userAccount, previewStudentId } = useAuth();
  const isAdmin = activeRole === 'ADMIN';
  const isStudent = activeRole === 'STUDENT';

  const studentClassId = useMemo(() => {
    if (!isStudent) return '';
    const stu = students.find((s) => s.id === (previewStudentId || userAccount?.linkedEntityId));
    return stu?.classId || userAccount?.classId || '';
  }, [isStudent, students, previewStudentId, userAccount]);

  const [selectedClassId, setSelectedClassId] = useState(
    isStudent ? studentClassId : classes[0]?.id || '',
  );
  const effectiveClassId = isStudent ? studentClassId : selectedClassId || classes[0]?.id || '';

  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>('Monday');
  const [periodNumber, setPeriodNumber] = useState(1);
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('09:15');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [roomNumber, setRoomNumber] = useState('Room 101');
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.classId === effectiveClassId),
    [subjects, effectiveClassId],
  );

  const classEntries = useMemo(
    () =>
      timetables
        .filter((t) => t.classId === effectiveClassId)
        .sort((a, b) => a.periodNumber - b.periodNumber),
    [timetables, effectiveClassId],
  );

  if (isStudent && visibility?.showTimetable === false) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">Timetable Restricted</p>
        <p className="text-xs text-slate-500 mt-1">
          Class timetables are currently hidden by school administration.
        </p>
      </div>
    );
  }

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveClassId) {
      notify('error', 'Select a class first.');
      return;
    }
    const targetSubId = subjectId || classSubjects[0]?.id || '';
    const sub = subjects.find((s) => s.id === targetSubId);
    const teacher =
      teachers.find((t) => t.id === (teacherId || sub?.teacherId)) || teachers[0] || null;
    const cls = classes.find((c) => c.id === effectiveClassId);

    setSaving(true);
    try {
      await createRecord('timetables', makeDocId('tt'), {
        classId: effectiveClassId,
        className: cls ? `${cls.name} - ${cls.section}` : '',
        dayOfWeek,
        periodNumber: Math.max(1, Math.min(12, Number(periodNumber) || 1)),
        startTime: clampStr(startTime, 16),
        endTime: clampStr(endTime, 16),
        subjectId: sub?.id || '',
        subjectName: sub?.name || 'General Period',
        teacherId: teacher?.id || '',
        teacherName: teacher?.fullName || 'TBA',
        roomNumber: clampStr(roomNumber || cls?.roomNumber || 'Main', 32),
      });
      notify('success', 'Timetable slot added.');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not add slot.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {!isStudent && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">Viewing Timetable For:</label>
            <select
              value={effectiveClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - Section {c.section}
                </option>
              ))}
            </select>
          </div>
          <span className="text-xs text-slate-500">
            {classEntries.length} scheduled periods
          </span>
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleAddSlot}
          className="bg-white border border-slate-200 rounded-xl p-5 grid sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Day</label>
            <select
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value as DayOfWeek)}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Period #</label>
            <input
              type="number"
              min={1}
              max={10}
              value={periodNumber}
              onChange={(e) => setPeriodNumber(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Time</label>
            <div className="flex gap-1">
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-1.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-1.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
            <select
              value={subjectId || classSubjects[0]?.id || ''}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              {classSubjects.length === 0 && <option value="">General</option>}
              {classSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Teacher</label>
            <select
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="">Auto from Subject</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Room</label>
            <input
              type="text"
              maxLength={32}
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            <Plus className="w-4 h-4" />
            Add Period
          </button>
        </form>
      )}

      {/* Weekly Schedule Grid */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {DAYS.map((day) => {
          const daySlots = classEntries.filter((e) => e.dayOfWeek === day);
          return (
            <div key={day} className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-slate-900 pb-3 border-b border-slate-100">
                {day}
              </h3>
              {daySlots.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No classes scheduled</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {daySlots.map((slot) => (
                    <div key={slot.id} className="py-3 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          P{slot.periodNumber}. {slot.subjectName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono">
                            {slot.startTime}–{slot.endTime}
                          </span>{' '}
                          · {slot.teacherName} · {slot.roomNumber}
                        </p>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setDeleteId(slot.id)}
                          className="p-1 text-slate-400 hover:text-red-700 rounded"
                          aria-label="Remove slot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Remove Timetable Slot?"
        description="This period will be removed from the weekly class schedule."
        onConfirm={async () => {
          if (!deleteId) return;
          await deleteRecord('timetables', deleteId);
          setDeleteId(null);
          notify('success', 'Timetable slot removed.');
          await onRefresh();
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
