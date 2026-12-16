import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { createRecord, deleteRecord, logActivity, updateRecord } from '../lib/schoolService';
import { clampStr, makeDocId, todayIsoDate } from '../lib/validation';
import {
  SchoolClass,
  Student,
  StudentVisibilitySettings,
  Subject,
  Teacher,
  WeeklyDiary,
} from '../types/school';

interface WeeklyDiaryModuleProps {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  diaries: WeeklyDiary[];
  visibility: StudentVisibilitySettings | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function WeeklyDiaryModule({
  classes,
  subjects,
  teachers,
  students,
  diaries,
  visibility,
  onRefresh,
  notify,
}: WeeklyDiaryModuleProps) {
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [classId, setClassId] = useState(authorizedClasses[0]?.id || '');
  const [subjectId, setSubjectId] = useState('');
  const [weekLabel, setWeekLabel] = useState('Week 15 · December 2026');
  const [date, setDate] = useState(todayIsoDate());
  const [topicsCovered, setTopicsCovered] = useState('');
  const [classwork, setClasswork] = useState('');
  const [homework, setHomework] = useState('');
  const [upcomingTopics, setUpcomingTopics] = useState('');
  const [submissionDate, setSubmissionDate] = useState(todayIsoDate());
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.classId === (classId || authorizedClasses[0]?.id)),
    [subjects, classId, authorizedClasses],
  );

  const visibleDiaries = useMemo(() => {
    if (isStudent) {
      const stu = students.find((s) => s.id === (previewStudentId || userAccount?.linkedEntityId));
      const myClassId = stu?.classId || userAccount?.classId || '';
      return diaries
        .filter((d) => d.classId === myClassId && d.published)
        .sort((a, b) => b.date.localeCompare(a.date));
    }
    const allowedIds = authorizedClasses.map((c) => c.id);
    return diaries
      .filter(
        (d) =>
          (activeRole === 'ADMIN' || allowedIds.includes(d.classId)) &&
          (!filterClassId || d.classId === filterClassId),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [isStudent, students, previewStudentId, userAccount, diaries, authorizedClasses, activeRole, filterClassId]);

  if (isStudent && visibility?.showWeeklyDiary === false) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">Weekly Diary Restricted</p>
        <p className="text-xs text-slate-500 mt-1">
          Weekly diary access is currently paused by Administration.
        </p>
      </div>
    );
  }

  const resetForm = () => {
    setEditingId(null);
    setTopicsCovered('');
    setClasswork('');
    setHomework('');
    setUpcomingTopics('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClassId = classId || authorizedClasses[0]?.id || '';
    const targetSubId = subjectId || classSubjects[0]?.id || '';
    if (!targetClassId || !targetSubId) {
      notify('error', 'Select a class and subject first.');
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
        teacherId,
        teacherName: clampStr(teacherName, 120),
        weekLabel: clampStr(weekLabel, 80),
        date,
        topicsCovered: clampStr(topicsCovered, 1200),
        classwork: clampStr(classwork, 1200),
        homework: clampStr(homework, 1200),
        upcomingTopics: clampStr(upcomingTopics, 1200),
        submissionDate,
        published,
      };

      if (editingId) {
        await updateRecord('weekly_diaries', editingId, payload);
        notify('success', 'Weekly diary entry updated.');
      } else {
        await createRecord('weekly_diaries', makeDocId('diary'), payload);
        notify('success', 'Weekly diary entry saved.');
      }

      await logActivity({
        actorName: teacherName,
        actorRole: activeRole === 'ADMIN' ? 'ADMIN' : 'TEACHER',
        action: editingId ? 'Updated weekly diary' : 'Added weekly diary',
        module: 'Weekly Diary',
        targetTitle: `${payload.subjectName} (${payload.className})`,
      });

      resetForm();
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save diary entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`grid ${isStudent ? 'grid-cols-1' : 'lg:grid-cols-12'} gap-6 items-start`}>
      {!isStudent && (
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5"
        >
          <h2 className="text-base font-semibold text-slate-900">
            {editingId ? 'Edit Weekly Diary Entry' : 'Add Weekly Diary Entry'}
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                required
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
                required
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Week Label</label>
              <input
                type="text"
                required
                maxLength={80}
                value={weekLabel}
                onChange={(e) => setWeekLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Topics Covered in Class</label>
            <textarea
              rows={2}
              maxLength={1200}
              value={topicsCovered}
              onChange={(e) => setTopicsCovered(e.target.value)}
              placeholder="Concepts explained during lecture..."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Daily Classwork</label>
            <textarea
              rows={2}
              maxLength={1200}
              value={classwork}
              onChange={(e) => setClasswork(e.target.value)}
              placeholder="In-class exercises completed..."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Daily Homework</label>
            <textarea
              rows={2}
              required
              maxLength={1200}
              value={homework}
              onChange={(e) => setHomework(e.target.value)}
              placeholder="Assigned homework task..."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Upcoming Topics</label>
              <input
                type="text"
                maxLength={1200}
                value={upcomingTopics}
                onChange={(e) => setUpcomingTopics(e.target.value)}
                placeholder="Next lesson focus"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Homework Due Date</label>
              <input
                type="date"
                value={submissionDate}
                onChange={(e) => setSubmissionDate(e.target.value)}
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
            Publish immediately for students
          </label>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {editingId ? 'Save Diary Entry' : 'Publish Diary Entry'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      <div className={`${isStudent ? '' : 'lg:col-span-7'} space-y-4`}>
        {!isStudent && (
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Weekly Diary Entries ({visibleDiaries.length})
            </h3>
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="">All Authorized Classes</option>
              {authorizedClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                </option>
              ))}
            </select>
          </div>
        )}

        {visibleDiaries.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <p className="text-sm font-semibold text-slate-900">No weekly diary entries</p>
            <p className="text-xs text-slate-500 mt-1">
              {isStudent
                ? 'Your teachers have not published diary entries for your class yet.'
                : 'Add daily homework, classwork, and upcoming topics using the form.'}
            </p>
          </div>
        ) : (
          visibleDiaries.map((d) => (
            <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h4 className="text-base font-semibold text-slate-900">
                    {d.subjectName} · {d.className}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {d.weekLabel} · Date: <span className="font-mono">{d.date}</span> · Teacher: {d.teacherName}
                  </p>
                </div>
                {!isStudent && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await updateRecord('weekly_diaries', d.id, { published: !d.published });
                        notify('success', d.published ? 'Diary unpublished.' : 'Diary published.');
                        await onRefresh();
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg ${
                        d.published ? 'text-emerald-700 bg-emerald-50' : 'text-slate-600 bg-slate-100'
                      }`}
                    >
                      {d.published ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      {d.published ? 'Published' : 'Draft'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(d.id);
                        setClassId(d.classId);
                        setSubjectId(d.subjectId);
                        setWeekLabel(d.weekLabel);
                        setDate(d.date);
                        setTopicsCovered(d.topicsCovered);
                        setClasswork(d.classwork);
                        setHomework(d.homework);
                        setUpcomingTopics(d.upcomingTopics);
                        setSubmissionDate(d.submissionDate);
                        setPublished(d.published);
                      }}
                      className="p-1.5 text-slate-500 hover:text-blue-700 rounded-lg"
                      aria-label="Edit diary"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(d.id)}
                      className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
                      aria-label="Delete diary"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-sm">
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Topics Covered</p>
                  <p className="text-slate-800">{d.topicsCovered || '—'}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Classwork</p>
                  <p className="text-slate-800">{d.classwork || '—'}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-blue-700 mb-1">
                    Homework (Due: {d.submissionDate || 'Next Class'})
                  </p>
                  <p className="text-slate-900 font-medium">{d.homework}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Upcoming Topics</p>
                  <p className="text-slate-800">{d.upcomingTopics || '—'}</p>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete Weekly Diary Entry?"
        description="This homework and classwork entry will be permanently removed."
        onConfirm={async () => {
          if (!deleteId) return;
          await deleteRecord('weekly_diaries', deleteId);
          setDeleteId(null);
          notify('success', 'Diary entry deleted.');
          await onRefresh();
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
