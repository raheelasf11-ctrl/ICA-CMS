import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { ClassDirectoryAndImport } from '../components/ClassDirectoryAndImport';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import {
  createRecord,
  deleteRecord,
  logActivity,
  syncLinkedUserAccount,
  updateRecord,
} from '../lib/schoolService';
import { clampStr, makeDocId } from '../lib/validation';
import { AcademicSession, SchoolClass, Student, Subject, Teacher } from '../types/school';

interface ClassesSubjectsModuleProps {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  sessions: AcademicSession[];
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function ClassesSubjectsModule({
  classes,
  subjects,
  teachers,
  students,
  sessions,
  onRefresh,
  notify,
}: ClassesSubjectsModuleProps) {
  const [tab, setTab] = useState<'directory' | 'classes' | 'subjects' | 'sessions'>('directory');
  const [saving, setSaving] = useState(false);

  // Class form state
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [gradeLevel, setGradeLevel] = useState(1);
  const [section, setSection] = useState('A');
  const [roomNumber, setRoomNumber] = useState('');
  const [classTeacherId, setClassTeacherId] = useState('');
  const [capacity, setCapacity] = useState(35);
  const [sessionId, setSessionId] = useState(sessions[0]?.id || '');

  // Subject form state
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectClassId, setSubjectClassId] = useState('');
  const [subjectTeacherId, setSubjectTeacherId] = useState('');
  const [weeklyPeriods, setWeeklyPeriods] = useState(5);

  // Session form state
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [sessionName, setSessionName] = useState('2026-2027');
  const [startDate, setStartDate] = useState('2026-08-15');
  const [endDate, setEndDate] = useState('2027-05-30');
  const [isCurrent, setIsCurrent] = useState(true);
  const [sessionStatus, setSessionStatus] = useState<'active' | 'archived'>('active');

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<{
    collection: 'classes' | 'subjects' | 'academic_sessions';
    id: string;
    label: string;
  } | null>(null);

  const resetClassForm = () => {
    setEditingClassId(null);
    setGradeLevel(1);
    setSection('A');
    setRoomNumber('');
    setClassTeacherId('');
    setCapacity(35);
  };

  const resetSubjectForm = () => {
    setEditingSubjectId(null);
    setSubjectName('');
    setSubjectCode('');
    setSubjectClassId('');
    setSubjectTeacherId('');
    setWeeklyPeriods(5);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const teacher = teachers.find((t) => t.id === classTeacherId);
      const className = `Grade ${gradeLevel}`;
      const payload = {
        name: className,
        gradeLevel: Number(gradeLevel),
        section: clampStr(section || 'A', 16).toUpperCase(),
        roomNumber: clampStr(roomNumber, 32),
        classTeacherId: teacher?.id || '',
        classTeacherName: teacher?.fullName || 'Unassigned',
        capacity: Math.max(1, Math.min(200, Number(capacity) || 35)),
        sessionId: sessionId || sessions[0]?.id || '',
      };

      const targetId = editingClassId || makeDocId('cls');
      if (editingClassId) {
        await updateRecord('classes', editingClassId, payload);
        await logActivity({
          actorName: 'Administrator',
          actorRole: 'ADMIN',
          action: 'Updated class',
          module: 'Classes',
          targetTitle: `${className} - ${payload.section}`,
        });
        notify('success', 'Class updated successfully.');
      } else {
        await createRecord('classes', targetId, payload);
        await logActivity({
          actorName: 'Administrator',
          actorRole: 'ADMIN',
          action: 'Created class',
          module: 'Classes',
          targetTitle: `${className} - ${payload.section}`,
        });
        notify('success', 'Class created successfully.');
      }

      // If class teacher selected, ensure classId is in teacher's assignedClassIds
      if (teacher && !teacher.assignedClassIds.includes(targetId)) {
        const nextClasses = [...teacher.assignedClassIds, targetId].slice(0, 20);
        await updateRecord('teachers', teacher.id, { assignedClassIds: nextClasses });
        await syncLinkedUserAccount(teacher.id, { assignedClassIds: nextClasses });
      }

      resetClassForm();
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save class.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectName.trim() || !subjectCode.trim() || !subjectClassId) {
      notify('error', 'Subject name, code, and target class are required.');
      return;
    }
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === subjectClassId);
      const teacher = teachers.find((t) => t.id === subjectTeacherId);
      const payload = {
        name: clampStr(subjectName, 80),
        code: clampStr(subjectCode, 24).toUpperCase(),
        classId: subjectClassId,
        className: cls ? `${cls.name} - ${cls.section}` : '',
        teacherId: teacher?.id || '',
        teacherName: teacher?.fullName || 'Unassigned',
        weeklyPeriods: Math.max(1, Math.min(20, Number(weeklyPeriods) || 5)),
      };

      const targetId = editingSubjectId || makeDocId('sub');
      if (editingSubjectId) {
        await updateRecord('subjects', editingSubjectId, payload);
        notify('success', 'Subject updated.');
      } else {
        await createRecord('subjects', targetId, payload);
        notify('success', 'Subject added and assigned.');
      }

      if (teacher) {
        const nextClasses = teacher.assignedClassIds.includes(subjectClassId)
          ? teacher.assignedClassIds
          : [...teacher.assignedClassIds, subjectClassId].slice(0, 20);
        const nextSubs = teacher.assignedSubjectIds.includes(targetId)
          ? teacher.assignedSubjectIds
          : [...teacher.assignedSubjectIds, targetId].slice(0, 30);
        await updateRecord('teachers', teacher.id, {
          assignedClassIds: nextClasses,
          assignedSubjectIds: nextSubs,
        });
        await syncLinkedUserAccount(teacher.id, { assignedClassIds: nextClasses });
      }

      await logActivity({
        actorName: 'Administrator',
        actorRole: 'ADMIN',
        action: editingSubjectId ? 'Updated subject' : 'Assigned subject',
        module: 'Subjects',
        targetTitle: `${payload.name} (${payload.className})`,
      });

      resetSubjectForm();
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save subject.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionName.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: clampStr(sessionName, 60),
        startDate,
        endDate,
        isCurrent,
        status: sessionStatus,
      };
      if (editingSessionId) {
        await updateRecord('academic_sessions', editingSessionId, payload);
        notify('success', 'Academic session updated.');
      } else {
        await createRecord('academic_sessions', makeDocId('sess'), payload);
        notify('success', 'Academic session created.');
      }
      setEditingSessionId(null);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save session.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteRecord(deleteTarget.collection, deleteTarget.id);
      notify('success', `${deleteTarget.label} removed.`);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setSaving(false);
    }
  };

  const classColumns: ColumnDef<SchoolClass>[] = [
    {
      key: 'name',
      header: 'Class & Section',
      sortValue: (c) => c.gradeLevel,
      render: (c) => (
        <div>
          <span className="font-semibold text-slate-900">
            {c.name} - {c.section}
          </span>
          <p className="text-xs text-slate-500">Room {c.roomNumber || 'TBA'}</p>
        </div>
      ),
    },
    {
      key: 'teacher',
      header: 'Class Teacher',
      sortValue: (c) => c.classTeacherName,
      render: (c) => <span>{c.classTeacherName || 'Unassigned'}</span>,
    },
    {
      key: 'capacity',
      header: 'Seat Capacity',
      align: 'right',
      sortValue: (c) => c.capacity,
      render: (c) => <span className="font-mono">{c.capacity}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (c) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setEditingClassId(c.id);
              setGradeLevel(c.gradeLevel);
              setSection(c.section);
              setRoomNumber(c.roomNumber);
              setClassTeacherId(c.classTeacherId);
              setCapacity(c.capacity);
              setSessionId(c.sessionId);
            }}
            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-lg"
            aria-label={`Edit ${c.name}`}
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              setDeleteTarget({
                collection: 'classes',
                id: c.id,
                label: `${c.name} - ${c.section}`,
              })
            }
            className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
            aria-label={`Delete ${c.name}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  const subjectColumns: ColumnDef<Subject>[] = [
    {
      key: 'name',
      header: 'Subject',
      sortValue: (s) => s.name,
      render: (s) => (
        <div>
          <span className="font-semibold text-slate-900">{s.name}</span>
          <p className="text-xs font-mono text-slate-500">{s.code}</p>
        </div>
      ),
    },
    {
      key: 'class',
      header: 'Class',
      sortValue: (s) => s.className,
      render: (s) => <span>{s.className}</span>,
    },
    {
      key: 'teacher',
      header: 'Assigned Teacher',
      sortValue: (s) => s.teacherName,
      render: (s) => <span>{s.teacherName || 'Unassigned'}</span>,
    },
    {
      key: 'periods',
      header: 'Periods / Wk',
      align: 'right',
      sortValue: (s) => s.weeklyPeriods,
      render: (s) => <span className="font-mono">{s.weeklyPeriods}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setEditingSubjectId(s.id);
              setSubjectName(s.name);
              setSubjectCode(s.code);
              setSubjectClassId(s.classId);
              setSubjectTeacherId(s.teacherId);
              setWeeklyPeriods(s.weeklyPeriods);
            }}
            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-lg"
            aria-label={`Edit ${s.name}`}
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              setDeleteTarget({
                collection: 'subjects',
                id: s.id,
                label: s.name,
              })
            }
            className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
            aria-label={`Delete ${s.name}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
        <button
          type="button"
          onClick={() => setTab('directory')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'directory' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Class Directory &amp; Import (1st–10th)
        </button>
        <button
          type="button"
          onClick={() => setTab('classes')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'classes' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Create &amp; Edit Classes
        </button>
        <button
          type="button"
          onClick={() => setTab('subjects')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'subjects' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Subjects &amp; Teacher Assignment
        </button>
        <button
          type="button"
          onClick={() => setTab('sessions')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'sessions' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Academic Sessions
        </button>
      </div>

      {tab === 'directory' && (
        <ClassDirectoryAndImport
          classes={classes}
          students={students}
          sessions={sessions}
          onRefresh={onRefresh}
          notify={notify}
        />
      )}

      {tab === 'classes' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveClass}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              {editingClassId ? 'Edit Class' : 'Create Class (Grade 1–10)'}
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Grade Level</label>
                <select
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((g) => (
                    <option key={g} value={g}>
                      Grade {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                <input
                  type="text"
                  required
                  maxLength={16}
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="A"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Room No</label>
                <input
                  type="text"
                  maxLength={32}
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                  placeholder="Room 204"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Capacity</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Teacher</label>
              <select
                value={classTeacherId}
                onChange={(e) => setClassTeacherId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="">Select Teacher (Optional)</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Academic Session</label>
              <select
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="">Default Session</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {editingClassId ? 'Save Changes' : 'Create Class'}
              </button>
              {editingClassId && (
                <button
                  type="button"
                  onClick={resetClassForm}
                  className="px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-8">
            <DataTable
              data={classes}
              columns={classColumns}
              searchPlaceholder="Search classes by grade, section, or teacher..."
              searchPredicate={(c, q) =>
                `${c.name} ${c.section} ${c.classTeacherName} ${c.roomNumber}`
                  .toLowerCase()
                  .includes(q)
              }
              emptyTitle="No classes created"
              emptyDescription="Create Grade 1 to Grade 10 classes using the form on the left."
            />
          </div>
        </div>
      )}

      {tab === 'subjects' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveSubject}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              {editingSubjectId ? 'Edit Subject' : 'Add & Assign Subject'}
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Name</label>
              <input
                type="text"
                required
                maxLength={80}
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Mathematics"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject Code</label>
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  placeholder="MTH-801"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Weekly Periods</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={weeklyPeriods}
                  onChange={(e) => setWeeklyPeriods(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Class</label>
              <select
                required
                value={subjectClassId}
                onChange={(e) => setSubjectClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="">Select Class</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - Section {c.section}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assign Teacher</label>
              <select
                value={subjectTeacherId}
                onChange={(e) => setSubjectTeacherId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="">Select Teacher</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName} ({t.specialization})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {editingSubjectId ? 'Save Subject' : 'Add Subject'}
              </button>
              {editingSubjectId && (
                <button
                  type="button"
                  onClick={resetSubjectForm}
                  className="px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-8">
            <DataTable
              data={subjects}
              columns={subjectColumns}
              searchPlaceholder="Search subjects, codes, classes, or teachers..."
              searchPredicate={(s, q) =>
                `${s.name} ${s.code} ${s.className} ${s.teacherName}`.toLowerCase().includes(q)
              }
              emptyTitle="No subjects added"
              emptyDescription="Create subjects and link them to classes and teachers."
            />
          </div>
        </div>
      )}

      {tab === 'sessions' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveSession}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              {editingSessionId ? 'Edit Academic Session' : 'Create Academic Session'}
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Session Name</label>
              <input
                type="text"
                required
                maxLength={60}
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                placeholder="2026-2027"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={isCurrent}
                  onChange={(e) => setIsCurrent(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Current active session
              </label>
              <select
                value={sessionStatus}
                onChange={(e) => setSessionStatus(e.target.value as 'active' | 'archived')}
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              {editingSessionId ? 'Update Session' : 'Create Session'}
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {sessions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No academic sessions defined yet.
              </div>
            ) : (
              sessions.map((s) => (
                <div key={s.id} className="p-5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {s.name} {s.isCurrent ? '· Current Session' : ''}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono">
                      {s.startDate} to {s.endDate} · {s.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSessionId(s.id);
                        setSessionName(s.name);
                        setStartDate(s.startDate);
                        setEndDate(s.endDate);
                        setIsCurrent(s.isCurrent);
                        setSessionStatus(s.status);
                      }}
                      className="p-1.5 text-slate-500 hover:text-blue-700 rounded-lg"
                      aria-label={`Edit ${s.name}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          collection: 'academic_sessions',
                          id: s.id,
                          label: s.name,
                        })
                      }
                      className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
                      aria-label={`Delete ${s.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Remove ${deleteTarget?.label || 'record'}?`}
        description="This record will be permanently deleted from the school database."
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
        busy={saving}
      />
    </div>
  );
}
