import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Save } from 'lucide-react';
import { createRecord, updateRecord } from '../lib/schoolService';
import { clampStr } from '../lib/validation';
import { useAuth } from '../context/AuthContext';
import {
  NoticeItem,
  QuestionPaper,
  ReportDocument,
  ResultSummary,
  SchoolGeneralSettings,
  StudentVisibilitySettings,
} from '../types/school';

interface SchoolSettingsModuleProps {
  general: SchoolGeneralSettings | null;
  visibility: StudentVisibilitySettings | null;
  notices: NoticeItem[];
  papers: QuestionPaper[];
  results: ResultSummary[];
  reports: ReportDocument[];
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function SchoolSettingsModule({
  general,
  visibility,
  notices,
  papers,
  results,
  reports,
  onRefresh,
  notify,
}: SchoolSettingsModuleProps) {
  const { userAccount } = useAuth();
  const [saving, setSaving] = useState(false);

  const [schoolName, setSchoolName] = useState(general?.schoolName || 'ICA SECONDARY SCHOOL');
  const [tagline, setTagline] = useState(general?.tagline || 'Committed to Excellence in Education · Grades 1 to 10');
  const [academicYear, setAcademicYear] = useState(general?.academicYear || '2026-2027');
  const [address, setAddress] = useState(general?.address || '420 Scholar Avenue, Cambridge District');
  const [phone, setPhone] = useState(general?.phone || '+1 (555) 482-9100');
  const [email, setEmail] = useState(general?.email || userAccount?.email || '');

  const [vis, setVis] = useState({
    showWeeklyDiary: visibility?.showWeeklyDiary ?? true,
    showQuestionPapers: visibility?.showQuestionPapers ?? true,
    showTestResults: visibility?.showTestResults ?? true,
    showProgressReports: visibility?.showProgressReports ?? true,
    showAttendance: visibility?.showAttendance ?? true,
    showTimetable: visibility?.showTimetable ?? true,
    showStudyMaterials: visibility?.showStudyMaterials ?? true,
    showNotices: visibility?.showNotices ?? true,
  });

  useEffect(() => {
    if (general) {
      setSchoolName(general.schoolName || 'ICA SECONDARY SCHOOL');
      setTagline(general.tagline || '');
      setAcademicYear(general.academicYear || '2026-2027');
      setAddress(general.address || '');
      setPhone(general.phone || '');
      setEmail(general.email || '');
    }
    if (visibility) {
      setVis({
        showWeeklyDiary: visibility.showWeeklyDiary,
        showQuestionPapers: visibility.showQuestionPapers,
        showTestResults: visibility.showTestResults,
        showProgressReports: visibility.showProgressReports,
        showAttendance: visibility.showAttendance,
        showTimetable: visibility.showTimetable,
        showStudyMaterials: visibility.showStudyMaterials,
        showNotices: visibility.showNotices,
      });
    }
  }, [general, visibility]);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        settingType: 'general',
        schoolName: clampStr(schoolName, 120),
        tagline: clampStr(tagline, 180),
        academicYear: clampStr(academicYear, 40),
        address: clampStr(address, 240),
        phone: clampStr(phone, 40),
        email: clampStr(email, 160),
        updatedBy: userAccount?.uid || 'admin',
      };
      if (general) {
        await updateRecord('school_settings', 'general', payload);
      } else {
        await createRecord('school_settings', 'general', payload);
      }
      notify('success', 'School profile settings saved.');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVisibility = async () => {
    setSaving(true);
    try {
      const payload = {
        settingType: 'visibility',
        ...vis,
        updatedBy: userAccount?.uid || 'admin',
      };
      if (visibility) {
        await updateRecord('school_settings', 'visibility', payload);
      } else {
        await createRecord('school_settings', 'visibility', payload);
      }
      notify('success', 'Student visibility rules updated.');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (
    col: 'notices' | 'question_papers' | 'results' | 'reports',
    id: string,
    currentVal: boolean | string,
  ) => {
    try {
      if (col === 'question_papers') {
        const nextStatus = currentVal === 'published' ? 'draft' : 'published';
        await updateRecord(col, id, { status: nextStatus });
      } else {
        await updateRecord(col, id, { published: !currentVal });
      }
      notify('success', 'Publication status updated.');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  const visibilityItems: { key: keyof typeof vis; label: string; desc: string }[] = [
    { key: 'showWeeklyDiary', label: 'Weekly Diary & Homework', desc: 'Allow students to view published homework & classwork entries' },
    { key: 'showQuestionPapers', label: 'Published Question Papers', desc: 'Allow students to view & download published exam papers' },
    { key: 'showTestResults', label: 'Test Marks & Results', desc: 'Allow students to view published weekly/monthly test scores' },
    { key: 'showProgressReports', label: 'Progress Reports', desc: 'Allow students to view and download published PDF progress reports' },
    { key: 'showAttendance', label: 'Attendance Records', desc: 'Allow students to view their daily attendance history' },
    { key: 'showTimetable', label: 'Class Timetable', desc: 'Allow students to view their weekly class timetable' },
    { key: 'showStudyMaterials', label: 'Notes & Worksheets', desc: 'Allow students to view uploaded study materials & question banks' },
    { key: 'showNotices', label: 'Central Notice Board', desc: 'Allow students to view published school announcements & calendar' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveGeneral}
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">School Identity &amp; Printable Header</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">School Name</label>
            <input
              type="text"
              required
              maxLength={120}
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tagline</label>
              <input
                type="text"
                maxLength={180}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
              <input
                type="text"
                maxLength={40}
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">School Address</label>
            <input
              type="text"
              maxLength={240}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Official Email</label>
              <input
                type="email"
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            <Save className="w-4 h-4" />
            Save School Profile
          </button>
        </form>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Student Portal Visibility Controls</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Control exactly which modules are visible inside the Student Portal
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveVisibility()}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              Apply Rules
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {visibilityItems.map((item) => (
              <label
                key={item.key}
                className="py-3 flex items-center justify-between gap-4 cursor-pointer"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{item.label}</p>
                  <p className="text-xs text-slate-500">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={vis[item.key]}
                  onChange={(e) => setVis((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Central Publish / Unpublish Control Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-1">
          Publication Control Center
        </h2>
        <p className="text-xs text-slate-500 mb-5">
          Publish or unpublish notices, question papers, results, and reports for student visibility.
        </p>

        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-5">
          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Notices ({notices.length})</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {notices.map((n) => (
                <div key={n.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-800 truncate">{n.title}</span>
                  <button
                    type="button"
                    onClick={() => void togglePublish('notices', n.id, n.published)}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded ${
                      n.published ? 'text-emerald-700 bg-emerald-50' : 'text-slate-600 bg-slate-200'
                    }`}
                  >
                    {n.published ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    {n.published ? 'Published' : 'Hidden'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Question Papers ({papers.length})</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {papers.map((p) => (
                <div key={p.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-800 truncate">{p.title}</span>
                  <button
                    type="button"
                    onClick={() => void togglePublish('question_papers', p.id, p.status)}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded ${
                      p.status === 'published' ? 'text-emerald-700 bg-emerald-50' : 'text-slate-600 bg-slate-200'
                    }`}
                  >
                    {p.status === 'published' ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    {p.status === 'published' ? 'Published' : 'Draft'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Term Results ({results.length})</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {results.map((r) => (
                <div key={r.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-800 truncate">{r.studentName}</span>
                  <button
                    type="button"
                    onClick={() => void togglePublish('results', r.id, r.published)}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded ${
                      r.published ? 'text-emerald-700 bg-emerald-50' : 'text-slate-600 bg-slate-200'
                    }`}
                  >
                    {r.published ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    {r.published ? 'Published' : 'Hidden'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Reports ({reports.length})</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {reports.map((rep) => (
                <div key={rep.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-800 truncate">{rep.title}</span>
                  <button
                    type="button"
                    onClick={() => void togglePublish('reports', rep.id, rep.published)}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded ${
                      rep.published ? 'text-emerald-700 bg-emerald-50' : 'text-slate-600 bg-slate-200'
                    }`}
                  >
                    {rep.published ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    {rep.published ? 'Published' : 'Hidden'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
