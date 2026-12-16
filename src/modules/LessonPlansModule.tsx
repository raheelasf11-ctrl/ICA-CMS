import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { createRecord, deleteRecord, updateRecord } from '../lib/schoolService';
import { clampStr, makeDocId, todayIsoDate } from '../lib/validation';
import { LessonPlan, SchoolClass, Subject, Teacher } from '../types/school';

interface LessonPlansModuleProps {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  lessonPlans: LessonPlan[];
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function LessonPlansModule({
  classes,
  subjects,
  teachers,
  lessonPlans,
  onRefresh,
  notify,
}: LessonPlansModuleProps) {
  const { activeRole, userAccount, previewTeacherId } = useAuth();

  const currentTeacher = useMemo(() => {
    if (activeRole !== 'TEACHER') return null;
    const tid = previewTeacherId || userAccount?.linkedEntityId || '';
    return teachers.find((t) => t.id === tid) || null;
  }, [activeRole, previewTeacherId, userAccount, teachers]);

  const authorizedClasses = useMemo(() => {
    if (activeRole === 'ADMIN') return classes;
    const ids = currentTeacher?.assignedClassIds || userAccount?.assignedClassIds || [];
    return classes.filter((c) => ids.includes(c.id));
  }, [activeRole, classes, currentTeacher, userAccount]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [classId, setClassId] = useState(authorizedClasses[0]?.id || '');
  const [subjectId, setSubjectId] = useState('');
  const [chapter, setChapter] = useState('');
  const [topic, setTopic] = useState('');
  const [objectives, setObjectives] = useState('');
  const [activities, setActivities] = useState('');
  const [assignments, setAssignments] = useState('');
  const [plannedDate, setPlannedDate] = useState(todayIsoDate());
  const [status, setStatus] = useState<'Pending' | 'Completed'>('Pending');
  const [filterStatus, setFilterStatus] = useState<'All' | 'Pending' | 'Completed'>('All');
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.classId === (classId || authorizedClasses[0]?.id)),
    [subjects, classId, authorizedClasses],
  );

  const visiblePlans = useMemo(() => {
    const allowedIds = authorizedClasses.map((c) => c.id);
    return lessonPlans
      .filter(
        (p) =>
          (activeRole === 'ADMIN' || allowedIds.includes(p.classId)) &&
          (filterStatus === 'All' || p.status === filterStatus),
      )
      .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
  }, [lessonPlans, authorizedClasses, activeRole, filterStatus]);

  const resetForm = () => {
    setEditingId(null);
    setChapter('');
    setTopic('');
    setObjectives('');
    setActivities('');
    setAssignments('');
    setStatus('Pending');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClassId = classId || authorizedClasses[0]?.id || '';
    const targetSubId = subjectId || classSubjects[0]?.id || '';
    if (!topic.trim() || !targetClassId || !targetSubId) {
      notify('error', 'Topic, class, and subject are required.');
      return;
    }
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === targetClassId);
      const sub = subjects.find((s) => s.id === targetSubId);
      const teacherName = currentTeacher?.fullName || userAccount?.displayName || 'Faculty';
      const teacherId = currentTeacher?.id || userAccount?.uid || 'staff';

      const payload = {
        classId: targetClassId,
        className: cls ? `${cls.name} - ${cls.section}` : '',
        subjectId: targetSubId,
        subjectName: sub?.name || '',
        chapter: clampStr(chapter, 140),
        topic: clampStr(topic, 160),
        objectives: clampStr(objectives, 1200),
        activities: clampStr(activities, 1200),
        assignments: clampStr(assignments, 1200),
        plannedDate,
        status,
        teacherId,
        teacherName: clampStr(teacherName, 120),
      };

      if (editingId) {
        await updateRecord('lesson_plans', editingId, payload);
        notify('success', 'Lesson plan updated.');
      } else {
        await createRecord('lesson_plans', makeDocId('plan'), payload);
        notify('success', 'Lesson plan saved.');
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save lesson plan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSave}
        className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5"
      >
        <h2 className="text-base font-semibold text-slate-900">
          {editingId ? 'Edit Lesson Plan' : 'Create Lesson Plan'}
        </h2>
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
            placeholder="Chapter 4: Optics"
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Lesson Topic</label>
          <input
            type="text"
            required
            maxLength={160}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Refraction through prisms"
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Teaching Objectives</label>
          <textarea
            rows={2}
            maxLength={1200}
            value={objectives}
            onChange={(e) => setObjectives(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Teaching Activities</label>
          <textarea
            rows={2}
            maxLength={1200}
            value={activities}
            onChange={(e) => setActivities(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Assignments</label>
          <input
            type="text"
            maxLength={1200}
            value={assignments}
            onChange={(e) => setAssignments(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Date</label>
            <input
              type="date"
              value={plannedDate}
              onChange={(e) => setPlannedDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'Pending' | 'Completed')}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="Pending">Pending</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            <Plus className="w-4 h-4" />
            {editingId ? 'Save Changes' : 'Add Lesson Plan'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="lg:col-span-8 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex items-center justify-between gap-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Lesson Plans ({visiblePlans.length})
          </h3>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['All', 'Pending', 'Completed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1 text-xs font-semibold rounded-md ${
                  filterStatus === st ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {visiblePlans.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No lesson plans match the current filter.
          </div>
        ) : (
          visiblePlans.map((plan) => (
            <div key={plan.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h4 className="text-base font-semibold text-slate-900">{plan.topic}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {plan.className} · {plan.subjectName} · {plan.chapter || 'Unit'} · {plan.plannedDate}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const next = plan.status === 'Completed' ? 'Pending' : 'Completed';
                      await updateRecord('lesson_plans', plan.id, { status: next });
                      notify('success', `Marked as ${next}.`);
                      await onRefresh();
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg ${
                      plan.status === 'Completed'
                        ? 'text-emerald-700 bg-emerald-50'
                        : 'text-amber-700 bg-amber-50'
                    }`}
                  >
                    {plan.status === 'Completed' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    {plan.status}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(plan.id);
                      setClassId(plan.classId);
                      setSubjectId(plan.subjectId);
                      setChapter(plan.chapter);
                      setTopic(plan.topic);
                      setObjectives(plan.objectives);
                      setActivities(plan.activities);
                      setAssignments(plan.assignments);
                      setPlannedDate(plan.plannedDate);
                      setStatus(plan.status);
                    }}
                    className="p-1.5 text-slate-500 hover:text-blue-700 rounded-lg"
                    aria-label="Edit lesson plan"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteId(plan.id)}
                    className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
                    aria-label="Delete lesson plan"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="grid sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs text-slate-700">
                <div>
                  <p className="font-semibold text-slate-500 mb-0.5">Objectives</p>
                  <p>{plan.objectives || '—'}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-500 mb-0.5">Activities</p>
                  <p>{plan.activities || '—'}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-500 mb-0.5">Assignment</p>
                  <p>{plan.assignments || '—'}</p>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete Lesson Plan?"
        description="This lesson plan will be permanently removed."
        onConfirm={async () => {
          if (!deleteId) return;
          await deleteRecord('lesson_plans', deleteId);
          setDeleteId(null);
          notify('success', 'Lesson plan deleted.');
          await onRefresh();
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
