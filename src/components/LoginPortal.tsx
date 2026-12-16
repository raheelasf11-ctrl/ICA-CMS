import React, { useState } from 'react';
import {
  BookOpenCheck,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types/school';

const PORTALS: { role: UserRole; label: string; subtitle: string; summary: string }[] = [
  {
    role: 'ADMIN',
    label: 'Admin Office',
    subtitle: 'Full School Control & Governance',
    summary:
      'Manage teachers, students, Grade 1–10 classes, subjects, timetables, visibility rules, and institutional reports.',
  },
  {
    role: 'TEACHER',
    label: 'Teacher Portal',
    subtitle: 'Class & Academic Operations',
    summary:
      'Create question papers, publish weekly diaries, mark attendance, manage tests, set student logins, and build lesson plans.',
  },
  {
    role: 'STUDENT',
    label: 'Student Portal',
    subtitle: 'Read-Only Academic Access',
    summary:
      'View personal profile, weekly homework diary, published test schedules, question papers, marks, attendance, and timetable.',
  },
];

export function LoginPortal() {
  const {
    signInWithCredentials,
    signInWithGoogle,
    authError,
    unassignedEmail,
    logout,
  } = useAuth();

  const [selectedPortal, setSelectedPortal] = useState<UserRole>('ADMIN');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const activePortal = PORTALS.find((p) => p.role === selectedPortal) || PORTALS[0];

  const handleCredentialSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await signInWithCredentials(username.trim(), password, selectedPortal);
    } catch {
      // Error surfaced via authError
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    try {
      await signInWithGoogle(selectedPortal);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <img
              src="/assets/aistudio/image_12ab9c3b.png"
              alt="ICA Secondary School Logo"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg bg-white object-contain p-0.5 border border-slate-200"
            />
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              ICA SECONDARY SCHOOL
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
            <span>Grades 1 to 10</span>
            <span aria-hidden="true">·</span>
            <span>Role-Verified Portal</span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-5xl w-full bg-white border border-slate-200 rounded-2xl overflow-hidden grid lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-[560px] bg-slate-900">
            <img
              src="/src/assets/images/campus_hero_banner_1797425062535.jpg"
              alt="Modern school campus library and courtyard"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/45 to-slate-900/20" />
            <div className="relative h-full p-8 flex flex-col justify-end text-white">
              <p className="text-xs font-medium text-blue-200 mb-2">
                Academic Management Platform
              </p>
              <h1 className="text-2xl lg:text-3xl font-bold tracking-tight leading-tight text-balance mb-3">
                Unified Operations for Administration, Faculty &amp; Students
              </h1>
              <p className="text-sm text-slate-200 leading-relaxed max-w-md">
                Every attendance sheet, weekly diary, examination paper, and academic transcript
                is validated against your school role permissions.
              </p>
            </div>
          </div>

          <div className="lg:col-span-6 p-8 lg:p-10 flex flex-col justify-center">
            <div>
              <div className="mb-5">
                <h2 className="text-xl font-bold text-slate-900 mb-1">
                  Sign in to Portal
                </h2>
                <p className="text-sm text-slate-600">
                  Choose your role and sign in with your Firebase school username/email or Google account.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl mb-5">
                {PORTALS.map((portal) => (
                  <button
                    key={portal.role}
                    type="button"
                    onClick={() => setSelectedPortal(portal.role)}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      selectedPortal === portal.role
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {portal.label}
                  </button>
                ))}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-5">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                    {selectedPortal === 'ADMIN' && <ShieldCheck className="w-4 h-4" />}
                    {selectedPortal === 'TEACHER' && <BookOpenCheck className="w-4 h-4" />}
                    {selectedPortal === 'STUDENT' && <Lock className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900">{activePortal.label}</h3>
                    <p className="text-xs text-slate-500">{activePortal.subtitle}</p>
                  </div>
                </div>
              </div>

              {unassignedEmail && (
                <div className="mb-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
                  <div className="flex items-start gap-2.5">
                    <UserCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold mb-1">Account not enrolled yet</p>
                      <p className="text-xs text-amber-800 leading-relaxed mb-2">
                        The account <span className="font-mono">{unassignedEmail}</span> is not linked to an active
                        administrator, teacher, or student profile in Firestore.
                      </p>
                      <button
                        type="button"
                        onClick={() => void logout()}
                        className="text-xs font-semibold text-amber-900 underline hover:no-underline"
                      >
                        Sign out and switch account
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {authError && (
                <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
                  {authError}
                </div>
              )}

              <form onSubmit={handleCredentialSignIn} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Username or Email
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={
                      selectedPortal === 'ADMIN'
                        ? 'admin24 or admin email'
                        : selectedPortal === 'TEACHER'
                          ? 'teach or teacher email'
                          : 'student username or email'
                    }
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  {busy ? 'Signing in...' : `Sign in to ${activePortal.label}`}
                </button>
              </form>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs text-slate-400">or</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleSignIn()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors disabled:opacity-60"
              >
                Continue with Google
              </button>

              <p className="mt-4 text-xs text-slate-500 text-center leading-relaxed">
                Root Admin can sign in with Google, then create Admin, Teacher, and Student username logins inside the portal.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
