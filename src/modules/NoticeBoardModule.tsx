import React, { useMemo, useState } from 'react';
import { Calendar, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { createRecord, deleteRecord, logActivity, updateRecord } from '../lib/schoolService';
import { clampStr, makeDocId, todayIsoDate } from '../lib/validation';
import {
  NoticeCategory,
  NoticeItem,
  SchoolClass,
  Student,
  StudentVisibilitySettings,
  Teacher,
  TestItem,
} from '../types/school';

interface NoticeBoardModuleProps {
  classes: SchoolClass[];
  teachers: Teacher[];
  students: Student[];
  notices: NoticeItem[];
  tests: TestItem[];
  visibility: StudentVisibilitySettings | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

const CATEGORIES: NoticeCategory[] = [
  'Announcement',
  'Exam Schedule',
  'Holiday',
  'Test Date',
  'School Event',
  'Homework Reminder',
  'Instruction',
];

export function NoticeBoardModule({
  classes,
  teachers,
  students,
  notices,
  tests,
  visibility,
  onRefresh,
  notify,
}: NoticeBoardModuleProps) {
  const { activeRole, userAccount, previewTeacherId, previewStudentId } = useAuth();
  const isStudent = activeRole === 'STUDENT';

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

  const [viewTab, setViewTab] = useState<'board' | 'calendar'>('board');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<NoticeCategory>('Announcement');
  const [content, setContent] = useState('');
  const [targetAudience, setTargetAudience] = useState<NoticeItem['targetAudience']>(
    activeRole === 'TEACHER' ? 'Students' : 'All',
  );
  const [targetClassId, setTargetClassId] = useState('');
  const [eventDate, setEventDate] = useState(todayIsoDate());
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const visibleNotices = useMemo(() => {
    if (isStudent) {
      const stu = students.find((s) => s.id === (previewStudentId || userAccount?.linkedEntityId));
      const stuClassId = stu?.classId || userAccount?.classId || '';
      return notices.filter(
        (n) =>
          n.published &&
          (n.targetAudience === 'All' ||
            n.targetAudience === 'Students' ||
            (n.targetAudience === 'Class' && n.targetClassId === stuClassId)),
      );
    }
    return notices;
  }, [isStudent, students, previewStudentId, userAccount, notices]);

  const calendarEvents = useMemo(() => {
    const events: { date: string; title: string; type: string; detail: string }[] = [];
    visibleNotices.forEach((n) => {
      if (n.eventDate) {
        events.push({
          date: n.eventDate,
          title: n.title,
          type: n.category,
          detail: n.targetClassName || n.targetAudience,
        });
      }
    });
    tests.forEach((t) => {
      if (!isStudent || t.published) {
        events.push({
          date: t.testDate,
          title: t.title,
          type: `${t.testType} Test`,
          detail: `${t.className} · ${t.subjectName}`,
        });
      }
    });
    return events.sort((a, b) => a.date.localeCompare(b.date));
  }, [visibleNotices, tests, isStudent]);

  if (isStudent && visibility?.showNotices === false) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">Notice Board Restricted</p>
        <p className="text-xs text-slate-500 mt-1">
          School announcements are currently hidden by administration.
        </p>
      </div>
    );
  }

  const handlePublishNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      notify('error', 'Notice title and content are required.');
      return;
    }
    if (targetAudience === 'Class' && !targetClassId) {
      notify('error', 'Select a target class.');
      return;
    }
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === targetClassId);
      const authorName =
        activeRole === 'ADMIN'
          ? 'School Administration'
          : currentTeacher?.fullName || userAccount?.displayName || 'Faculty';

      const payload = {
        title: clampStr(title, 160),
        category,
        content: clampStr(content, 2500),
        targetAudience,
        targetClassId: targetAudience === 'Class' ? targetClassId : '',
        targetClassName: targetAudience === 'Class' && cls ? `${cls.name} - ${cls.section}` : targetAudience,
        eventDate,
        published,
        authorId: userAccount?.uid || 'staff',
        authorName: clampStr(authorName, 120),
        authorRole: activeRole === 'ADMIN' ? 'ADMIN' : 'TEACHER',
      };

      await createRecord('notices', makeDocId('not'), payload);
      await logActivity({
        actorName: authorName,
        actorRole: activeRole === 'ADMIN' ? 'ADMIN' : 'TEACHER',
        action: 'Published notice',
        module: 'Notice Board',
        targetTitle: payload.title,
      });

      setTitle('');
      setContent('');
      notify('success', 'Notice posted to school board.');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to post notice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
        <button
          type="button"
          onClick={() => setViewTab('board')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            viewTab === 'board' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
          }`}
        >
          Central Notice Board ({visibleNotices.length})
        </button>
        <button
          type="button"
          onClick={() => setViewTab('calendar')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            viewTab === 'calendar' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
          }`}
        >
          Academic Calendar &amp; Exam Dates ({calendarEvents.length})
        </button>
      </div>

      {viewTab === 'board' ? (
        <div className={`grid ${isStudent ? 'grid-cols-1' : 'lg:grid-cols-12'} gap-6 items-start`}>
          {!isStudent && (
            <form
              onSubmit={handlePublishNotice}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5"
            >
              <h2 className="text-base font-semibold text-slate-900">Publish School Notice</h2>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notice Title</label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Winter Break & Exam Guidelines"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as NoticeCategory)}
                    className="w-full px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Event / Notice Date</label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Audience</label>
                  <select
                    value={targetAudience}
                    onChange={(e) =>
                      setTargetAudience(e.target.value as NoticeItem['targetAudience'])
                    }
                    className="w-full px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {activeRole === 'ADMIN' && <option value="All">All School</option>}
                    {activeRole === 'ADMIN' && <option value="Teachers">Teachers Only</option>}
                    <option value="Students">All Students</option>
                    <option value="Class">Specific Class</option>
                  </select>
                </div>
                {targetAudience === 'Class' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Select Class</label>
                    <select
                      required
                      value={targetClassId}
                      onChange={(e) => setTargetClassId(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="">Choose class</option>
                      {authorizedClasses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} - {c.section}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Message Content</label>
                <textarea
                  rows={4}
                  required
                  maxLength={2500}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write official school notice details..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Publish immediately
              </label>
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Plus className="w-4 h-4" />
                Post Notice
              </button>
            </form>
          )}

          <div className={`${isStudent ? '' : 'lg:col-span-8'} space-y-4`}>
            {visibleNotices.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                No notices posted yet.
              </div>
            ) : (
              visibleNotices.map((n) => (
                <div key={n.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">{n.title}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {n.category} · Audience: {n.targetClassName || n.targetAudience} · Date:{' '}
                        <span className="font-mono">{n.eventDate || 'General'}</span> · By {n.authorName}
                      </p>
                    </div>
                    {!isStudent && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await updateRecord('notices', n.id, { published: !n.published });
                            await onRefresh();
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg ${
                            n.published ? 'text-emerald-700 bg-emerald-50' : 'text-slate-600 bg-slate-100'
                          }`}
                        >
                          {n.published ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          {n.published ? 'Published' : 'Hidden'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteId(n.id)}
                          className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
                          aria-label="Delete notice"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {n.content}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-700" />
            <h2 className="text-base font-semibold text-slate-900">Academic Calendar &amp; Scheduled Events</h2>
          </div>
          {calendarEvents.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              No scheduled calendar events or test dates yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {calendarEvents.map((ev, idx) => (
                <div key={idx} className="px-6 py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="px-3 py-2 bg-blue-50 text-blue-800 rounded-lg font-mono text-xs font-semibold shrink-0">
                      {ev.date}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{ev.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {ev.type} · {ev.detail}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete Notice?"
        description="This notice will be permanently removed from the central notice board."
        onConfirm={async () => {
          if (!deleteId) return;
          await deleteRecord('notices', deleteId);
          setDeleteId(null);
          notify('success', 'Notice deleted.');
          await onRefresh();
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
