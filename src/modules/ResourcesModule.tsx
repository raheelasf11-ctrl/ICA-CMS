import React, { useMemo, useState } from 'react';
import { Download, Eye, EyeOff, FileUp, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { downloadStudyMaterialPdf } from '../lib/pdfReports';
import { createRecord, deleteRecord, updateRecord } from '../lib/schoolService';
import { clampStr, isSafeHttpUrl, makeDocId } from '../lib/validation';
import {
  SchoolClass,
  SchoolGeneralSettings,
  Student,
  StudentVisibilitySettings,
  StudyMaterial,
  Subject,
  Teacher,
} from '../types/school';

interface ResourcesModuleProps {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  materials: StudyMaterial[];
  schoolSettings: SchoolGeneralSettings | null;
  visibility: StudentVisibilitySettings | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function ResourcesModule({
  classes,
  subjects,
  teachers,
  students,
  materials,
  schoolSettings,
  visibility,
  onRefresh,
  notify,
}: ResourcesModuleProps) {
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

  const [title, setTitle] = useState('');
  const [materialType, setMaterialType] = useState<StudyMaterial['materialType']>('PDF Notes');
  const [classId, setClassId] = useState(authorizedClasses[0]?.id || '');
  const [subjectId, setSubjectId] = useState('');
  const [chapter, setChapter] = useState('');
  const [description, setDescription] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSizeLabel, setFileSizeLabel] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [contentPreview, setContentPreview] = useState('');
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filterClassId, setFilterClassId] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.classId === (classId || authorizedClasses[0]?.id)),
    [subjects, classId, authorizedClasses],
  );

  const visibleMaterials = useMemo(() => {
    if (isStudent) {
      const stu = students.find((s) => s.id === (previewStudentId || userAccount?.linkedEntityId));
      const stuClassId = stu?.classId || userAccount?.classId || '';
      return materials.filter((m) => m.classId === stuClassId && m.published);
    }
    const ids = authorizedClasses.map((c) => c.id);
    return materials.filter(
      (m) =>
        (activeRole === 'ADMIN' || ids.includes(m.classId)) &&
        (!filterClassId || m.classId === filterClassId),
    );
  }, [isStudent, students, previewStudentId, userAccount, materials, authorizedClasses, activeRole, filterClassId]);

  if (isStudent && visibility?.showStudyMaterials === false) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">Study Resources Restricted</p>
        <p className="text-xs text-slate-500 mt-1">
          Notes and worksheets are currently hidden by school administration.
        </p>
      </div>
    );
  }

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(clampStr(file.name, 160));
    const kb = Math.max(1, Math.round(file.size / 1024));
    setFileSizeLabel(kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`);
    if (file.type.startsWith('text/') || file.name.endsWith('.md') || file.name.endsWith('.txt')) {
      const text = await file.text();
      setContentPreview(clampStr(text, 12000));
    } else if (!contentPreview) {
      setContentPreview(
        `Attached document: ${file.name} (${kb} KB). Add key study points or worksheet questions here for instant PDF export.`,
      );
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClassId = classId || authorizedClasses[0]?.id || '';
    const targetSubId = subjectId || classSubjects[0]?.id || '';
    if (!title.trim() || !targetClassId || !targetSubId) {
      notify('error', 'Title, class, and subject are required.');
      return;
    }
    if (!isSafeHttpUrl(externalUrl)) {
      notify('error', 'Resource URL must start with http:// or https://');
      return;
    }
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === targetClassId);
      const sub = subjects.find((s) => s.id === targetSubId);
      const teacherName = currentTeacher?.fullName || userAccount?.displayName || 'Faculty';
      const teacherId = currentTeacher?.id || userAccount?.uid || 'staff';

      await createRecord('study_materials', makeDocId('mat'), {
        title: clampStr(title, 160),
        materialType,
        classId: targetClassId,
        className: cls ? `${cls.name} - ${cls.section}` : '',
        subjectId: targetSubId,
        subjectName: sub?.name || '',
        chapter: clampStr(chapter, 140),
        description: clampStr(description, 800),
        fileName: clampStr(fileName || `${title.replace(/\s+/g, '_')}.pdf`, 160),
        fileSizeLabel: clampStr(fileSizeLabel || 'PDF Ready', 32),
        externalUrl: clampStr(externalUrl, 500),
        contentPreview: clampStr(contentPreview, 12000),
        published,
        teacherId,
        teacherName: clampStr(teacherName, 120),
      });

      setTitle('');
      setChapter('');
      setDescription('');
      setFileName('');
      setFileSizeLabel('');
      setExternalUrl('');
      setContentPreview('');
      notify('success', 'Study material uploaded.');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to upload resource.');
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
          <h2 className="text-base font-semibold text-slate-900">Upload Notes &amp; Question Banks</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Resource Title</label>
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Algebra Practice Worksheet 4"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={materialType}
                onChange={(e) => setMaterialType(e.target.value as StudyMaterial['materialType'])}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="PDF Notes">PDF Notes</option>
                <option value="Worksheet">Worksheet</option>
                <option value="Question Bank">Question Bank</option>
                <option value="Study Guide">Study Guide</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                value={classId || authorizedClasses[0]?.id || ''}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setSubjectId('');
                }}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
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
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Chapter / Unit</label>
              <input
                type="text"
                maxLength={140}
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="Chapter 4"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Attach File (PDF/TXT)</label>
              <label className="flex items-center gap-2 px-3 py-2 text-xs bg-slate-50 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100">
                <FileUp className="w-4 h-4 text-blue-700 shrink-0" />
                <span className="truncate">{fileName || 'Choose PDF or notes file'}</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md,.doc,.docx"
                  onChange={(e) => void handleFilePick(e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">External Document Link (Optional)</label>
            <input
              type="url"
              maxLength={500}
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes / Worksheet Content</label>
            <textarea
              rows={4}
              maxLength={12000}
              value={contentPreview}
              onChange={(e) => setContentPreview(e.target.value)}
              placeholder="Write or paste study notes, formulas, and practice questions (exports cleanly as a formatted PDF)..."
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
            Publish to Student Portal
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            <Plus className="w-4 h-4" />
            Save Study Resource
          </button>
        </form>
      )}

      <div className={`${isStudent ? '' : 'lg:col-span-7'} space-y-4`}>
        {!isStudent && (
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Resource Library ({visibleMaterials.length})
            </h3>
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="">All Classes</option>
              {authorizedClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                </option>
              ))}
            </select>
          </div>
        )}

        {visibleMaterials.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No study materials uploaded yet.
          </div>
        ) : (
          visibleMaterials.map((mat) => (
            <div key={mat.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-base font-semibold text-slate-900">{mat.title}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {mat.materialType} · {mat.className} · {mat.subjectName} · {mat.fileName} ({mat.fileSizeLabel})
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void downloadStudyMaterialPdf(mat, schoolSettings)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  {mat.externalUrl && isSafeHttpUrl(mat.externalUrl) && (
                    <a
                      href={mat.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Open Link
                    </a>
                  )}
                  {!isStudent && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await updateRecord('study_materials', mat.id, { published: !mat.published });
                          await onRefresh();
                        }}
                        className="p-1.5 text-slate-600 hover:text-emerald-700 rounded-lg"
                        title={mat.published ? 'Unpublish' : 'Publish'}
                      >
                        {mat.published ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteId(mat.id)}
                        className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
                        aria-label="Delete material"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              {mat.contentPreview && (
                <p className="text-xs text-slate-700 whitespace-pre-line bg-slate-50 border border-slate-100 rounded-lg p-3">
                  {mat.contentPreview}
                </p>
              )}
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete Study Material?"
        description="This uploaded note or worksheet will be permanently removed."
        onConfirm={async () => {
          if (!deleteId) return;
          await deleteRecord('study_materials', deleteId);
          setDeleteId(null);
          notify('success', 'Resource deleted.');
          await onRefresh();
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
