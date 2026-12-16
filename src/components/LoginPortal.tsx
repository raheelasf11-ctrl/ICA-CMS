import React, { useEffect, useState } from 'react';
import {
  BookOpenCheck,
  Eye,
  EyeOff,
  KeyRound,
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
    bootstrapStaffCredentials,
    portalStatus,
    authError,
    unassignedEmail,
    logout,
  } = useAuth();

  const [selectedPortal, setSelectedPortal] = useState<UserRole>('ADMIN');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  // First-run staff password claim state (when unclaimed in portal database)
  const [showStaffClaim, setShowStaffClaim] = useState(false);
  const [setupAdminUser, setSetupAdminUser] = useState('admin24');
  const [setupAdminPwd, setSetupAdminPwd] = useState('');
  const [setupTeacherUser, setSetupTeacherUser] = useState('teach');
  const [setupTeacherPwd, setSetupTeacherPwd] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [setupDoneMsg, setSetupDoneMsg] = useState<string | null>(null);

  useEffect(() => {
    if (portalStatus) {
      setSetupAdminUser(portalStatus.suggestedAdminUsername || 'admin24');
      setSetupTeacherUser(portalStatus.suggestedTeacherUsername || 'teach');
    }
  }, [portalStatus]);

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

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    setSetupDoneMsg(null);
    setBusy(true);
    try {
      await bootstrapStaffCredentials({
        adminUsername: setupAdminUser.trim(),
        adminPassword: setupAdminPwd,
        teacherUsername: setupTeacherUser.trim(),
        teacherPassword: setupTeacherPwd,
      });
      setSelectedPortal('ADMIN');
      setUsername(setupAdminUser.trim());
      setPassword('');
      setSetupAdminPwd('');
      setSetupTeacherPwd('');
      setShowStaffClaim(false);
      setSetupDoneMsg(
        `Portal credentials saved for ${setupAdminUser.trim()} and ${setupTeacherUser.trim()}. You can sign in now.`,
      );
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Unable to save initial credentials.');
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

  const showSetupForm = Boolean(portalStatus?.needsInitialSetup || showStaffClaim);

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
            {showSetupForm ? (
              <div>
                <div className="mb-5 flex items-start justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 mb-1.5">
                      <KeyRound className="w-4 h-4" />
                      <span>Portal Credential Setup</span>
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 mb-1">
                      Activate Admin &amp; Teacher Logins
                    </h2>
                    <p className="text-sm text-slate-600">
                      Set the passwords for the Admin and Teacher accounts to enable portal login.
                    </p>
                  </div>
                  {!portalStatus?.needsInitialSetup && (
                    <button
                      type="button"
                      onClick={() => setShowStaffClaim(false)}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline shrink-0"
                    >
                      Back to Sign In
                    </button>
                  )}
                </div>

                <form onSubmit={handleBootstrap} className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <p className="text-xs font-semibold text-slate-900">Admin Account</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
                        <input
                          type="text"
                          required
                          value={setupAdminUser}
                          onChange={(e) => setSetupAdminUser(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                        <input
                          type="password"
                          required
                          minLength={4}
                          value={setupAdminPwd}
                          onChange={(e) => setSetupAdminPwd(e.target.value)}
                          placeholder="Set admin password"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <p className="text-xs font-semibold text-slate-900">Teacher Account</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
                        <input
                          type="text"
                          required
                          value={setupTeacherUser}
                          onChange={(e) => setSetupTeacherUser(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                        <input
                          type="password"
                          required
                          minLength={4}
                          value={setupTeacherPwd}
                          onChange={(e) => setSetupTeacherPwd(e.target.value)}
                          placeholder="Set teacher password"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  {setupError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                      {setupError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4" />
                    {busy ? 'Saving...' : 'Activate Portal Credentials'}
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
              </div>
            ) : (
              <div>
                <div className="mb-5">
                  <h2 className="text-xl font-bold text-slate-900 mb-1">
                    Sign in to Portal
                  </h2>
                  <p className="text-sm text-slate-600">
                    Choose your role and enter your assigned username and password.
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

                {setupDoneMsg && (
                  <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                    {setupDoneMsg}
                  </div>
                )}

                {unassignedEmail && (
                  <div className="mb-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
                    <div className="flex items-start gap-2.5">
                      <UserCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold mb-1">Account not enrolled yet</p>
                        <p className="text-xs text-amber-800 leading-relaxed mb-2">
                          The email <span className="font-mono">{unassignedEmail}</span> is not linked to an active
                          teacher or student profile.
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
                      Username
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={
                        selectedPortal === 'ADMIN'
                          ? 'Enter admin username'
                          : selectedPortal === 'TEACHER'
                            ? 'Enter teacher username'
                            : 'Enter student username'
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

                {portalStatus?.canClaimStaffAccounts && (
                  <div className="mt-4 p-3 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center justify-between gap-3">
                    <span className="text-xs text-blue-900">
                      First time using portal username login?
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowStaffClaim(true)}
                      className="text-xs font-semibold text-blue-700 hover:underline shrink-0"
                    >
                      Set Admin &amp; Teacher Passwords
                    </button>
                  </div>
                )}

                <p className="mt-4 text-xs text-slate-500 text-center leading-relaxed">
                  Student usernames and passwords are created by an Administrator or Teacher.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
