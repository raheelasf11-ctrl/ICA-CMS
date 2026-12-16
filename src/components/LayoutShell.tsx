import React, { useState } from 'react';
import {
  Bell,
  BookOpen,
  BookOpenCheck,
  Calendar,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  NotebookPen,
  Settings,
  Shield,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NoticeItem, SchoolGeneralSettings, Student, Teacher, UserRole } from '../types/school';

export type NavSectionId =
  | 'overview'
  | 'manage_students'
  | 'classes_subjects'
  | 'teachers_students'
  | 'attendance'
  | 'weekly_diary'
  | 'question_papers'
  | 'tests_marks'
  | 'results_reports'
  | 'lesson_plans'
  | 'resources'
  | 'timetable'
  | 'notices'
  | 'settings';

export interface NavItem {
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN', 'TEACHER', 'STUDENT'] },
  {
    id: 'manage_students',
    label: 'Manage Students (Class 1st to 10th)',
    icon: UserPlus,
    roles: ['ADMIN', 'TEACHER'],
  },
  { id: 'classes_subjects', label: 'Classes & Subjects', icon: GraduationCap, roles: ['ADMIN'] },
  { id: 'teachers_students', label: 'Teachers & Students', icon: Users, roles: ['ADMIN', 'TEACHER'] },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck, roles: ['ADMIN', 'TEACHER', 'STUDENT'] },
  { id: 'weekly_diary', label: 'Weekly Diary', icon: NotebookPen, roles: ['ADMIN', 'TEACHER', 'STUDENT'] },
  { id: 'question_papers', label: 'Question Papers', icon: FileText, roles: ['ADMIN', 'TEACHER', 'STUDENT'] },
  { id: 'tests_marks', label: 'Marks & Assessments', icon: FileSpreadsheet, roles: ['ADMIN', 'TEACHER', 'STUDENT'] },
  { id: 'results_reports', label: 'Results & Reports', icon: FileText, roles: ['ADMIN', 'TEACHER', 'STUDENT'] },
  { id: 'lesson_plans', label: 'Lesson Plans', icon: BookOpen, roles: ['ADMIN', 'TEACHER'] },
  { id: 'resources', label: 'Study Resources', icon: FolderOpen, roles: ['ADMIN', 'TEACHER', 'STUDENT'] },
  { id: 'timetable', label: 'Timetable', icon: CalendarDays, roles: ['ADMIN', 'TEACHER', 'STUDENT'] },
  { id: 'notices', label: 'Notice Board & Calendar', icon: Megaphone, roles: ['ADMIN', 'TEACHER', 'STUDENT'] },
  { id: 'settings', label: 'School Settings', icon: Settings, roles: ['ADMIN'] },
];

interface LayoutShellProps {
  activeSection: NavSectionId;
  onSelectSection: (id: NavSectionId) => void;
  schoolSettings: SchoolGeneralSettings | null;
  notices: NoticeItem[];
  teachers: Teacher[];
  students: Student[];
  children: React.ReactNode;
}

export function LayoutShell({
  activeSection,
  onSelectSection,
  schoolSettings,
  notices,
  teachers,
  students,
  children,
}: LayoutShellProps) {
  const {
    userAccount,
    activeRole,
    previewRole,
    previewTeacherId,
    previewStudentId,
    setPreviewMode,
    logout,
  } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(activeRole)).map((item) =>
    item.id === 'teachers_students' && activeRole === 'TEACHER'
      ? { ...item, label: 'Student Accounts & Logins' }
      : item,
  );
  const currentNav = visibleNav.find((item) => item.id === activeSection) || visibleNav[0];
  const recentNotices = notices.filter((n) => n.published).slice(0, 5);

  const roleLabel =
    activeRole === 'ADMIN'
      ? 'Admin Dashboard'
      : activeRole === 'TEACHER'
        ? 'Teacher Portal'
        : 'Student Portal (Read Only)';

  const handleNavClick = (id: NavSectionId) => {
    onSelectSection(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0 no-print">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-3">
          <img
            src="/assets/aistudio/image_12ab9c3b.png"
            alt="ICA Secondary School Logo"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-lg bg-white object-contain p-0.5 border border-slate-200 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">
              {schoolSettings?.schoolName || 'ICA SECONDARY SCHOOL'}
            </p>
            <p className="text-xs text-slate-500 truncate">{roleLabel}</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors text-left ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <div className="flex items-center gap-3 mb-3">
            <img
              src="/src/assets/images/avatar_principal_1797425062289.jpg"
              alt="User Avatar"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {userAccount?.displayName || 'School User'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {userAccount?.username ? `@${userAccount.username}` : userAccount?.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 truncate">
                {schoolSettings?.schoolName || 'ICA SECONDARY SCHOOL'}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg text-left ${
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {currentNav?.label || 'Dashboard'}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                  activeRole === 'ADMIN'
                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                    : activeRole === 'TEACHER'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {activeRole === 'ADMIN' && <ShieldCheck className="w-3.5 h-3.5" />}
                {activeRole === 'TEACHER' && <BookOpenCheck className="w-3.5 h-3.5" />}
                {activeRole === 'STUDENT' && <Lock className="w-3.5 h-3.5" />}
                {activeRole === 'ADMIN'
                  ? 'Admin Dashboard'
                  : activeRole === 'TEACHER'
                    ? 'Teacher Portal'
                    : 'Student Portal (Read Only)'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-500">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>Session {schoolSettings?.academicYear || '2026-2027'}</span>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                aria-label="Open notifications"
              >
                <Bell className="w-4 h-4 text-slate-600" />
                <span className="hidden sm:inline">Notices</span>
                <span className="font-mono text-[11px] text-blue-700 font-semibold">
                  {recentNotices.length}
                </span>
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-40 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Recent School Notices
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectSection('notices');
                      }}
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      View All
                    </button>
                  </div>
                  {recentNotices.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      No published notices yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {recentNotices.map((n) => (
                        <div key={n.id} className="pb-2.5 border-b border-slate-100 last:border-0 last:pb-0">
                          <p className="text-xs font-semibold text-slate-900 line-clamp-1">
                            {n.title}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {n.category} · {n.eventDate || 'General'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Admin Portal Preview Toolbar (Only visible to verified Admin) */}
        {userAccount?.role === 'ADMIN' && (
          <div className="bg-blue-50/70 border-b border-blue-100 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2 text-xs text-blue-900">
              <Shield className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span className="font-semibold">Administrator Workspace Switcher:</span>
              <span className="text-blue-700">
                {previewRole
                  ? `Previewing ${previewRole === 'TEACHER' ? 'Teacher Dashboard' : 'Student Portal (Read-Only)'}`
                  : 'Full Admin Mode'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreviewMode(null);
                  onSelectSection('overview');
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  !previewRole
                    ? 'bg-blue-700 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Admin View
              </button>

              <button
                type="button"
                onClick={() => {
                  setPreviewMode('TEACHER', previewTeacherId || teachers[0]?.id || '');
                  onSelectSection('overview');
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  previewRole === 'TEACHER'
                    ? 'bg-blue-700 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Teacher View
              </button>

              {previewRole === 'TEACHER' && teachers.length > 0 && (
                <select
                  value={previewTeacherId || teachers[0]?.id || ''}
                  onChange={(e) => setPreviewMode('TEACHER', e.target.value)}
                  className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
                  aria-label="Select teacher to preview"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => {
                  setPreviewMode('STUDENT', previewStudentId || students[0]?.id || '');
                  onSelectSection('overview');
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  previewRole === 'STUDENT'
                    ? 'bg-blue-700 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Student Portal (Read Only)
              </button>

              {previewRole === 'STUDENT' && students.length > 0 && (
                <select
                  value={previewStudentId || students[0]?.id || ''}
                  onChange={(e) => setPreviewMode('STUDENT', e.target.value)}
                  className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
                  aria-label="Select student to preview"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.className})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 p-5 lg:p-7 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
