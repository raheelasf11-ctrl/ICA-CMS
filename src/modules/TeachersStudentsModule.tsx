import React, { useEffect, useState } from 'react';
import { KeyRound, Mail, Pencil, Plus, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { ClassDirectoryAndImport } from '../components/ClassDirectoryAndImport';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { PORTAL_LOGIN_DOMAIN } from '../lib/firebase';
import {
  createRecord,
  deleteRecord,
  logActivity,
  provisionPortalAuthUser,
  sendPortalPasswordReset,
  syncLinkedUserAccount,
  updateRecord,
} from '../lib/schoolService';
import { clampStr, makeDocId } from '../lib/validation';
import {
  RoleBinding,
  SchoolClass,
  Student,
  Teacher,
  UserAccount,
  UserRole,
} from '../types/school';

interface TeachersStudentsModuleProps {
  teachers: Teacher[];
  students: Student[];
  classes: SchoolClass[];
  roleBindings: RoleBinding[];
  userAccounts: UserAccount[];
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function TeachersStudentsModule({
  teachers,
  students,
  classes,
  roleBindings,
  userAccounts,
  onRefresh,
  notify,
}: TeachersStudentsModuleProps) {
  const { activeRole, userAccount, refreshAccount } = useAuth();
  const isAdmin = activeRole === 'ADMIN';

  const [tab, setTab] = useState<'directory' | 'teachers' | 'students' | 'credentials'>(
    isAdmin ? 'directory' : 'directory',
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin && tab === 'teachers') {
      setTab('directory');
    }
  }, [isAdmin, tab]);

  const availableClasses =
    userAccount?.role === 'TEACHER' && userAccount.assignedClassIds.length > 0
      ? classes.filter((c) => userAccount.assignedClassIds.includes(c.id))
      : classes;

  // Teacher form (Admin only)
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [tName, setTName] = useState('');
  const [tCode, setTCode] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tQual, setTQual] = useState('');
  const [tSpec, setTSpec] = useState('');
  const [tUsername, setTUsername] = useState('');
  const [tPassword, setTPassword] = useState('');
  const [tAssignedClasses, setTAssignedClasses] = useState<string[]>([]);
  const [tStatus, setTStatus] = useState<'active' | 'inactive'>('active');

  // Student form (Admin & Teacher)
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [sName, setSName] = useState('');
  const [sAdmNo, setSAdmNo] = useState('');
  const [sRollNo, setSRollNo] = useState('');
  const [sClassId, setSClassId] = useState('');
  const [sGuardian, setSGuardian] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sUsername, setSUsername] = useState('');
  const [sPassword, setSPassword] = useState('');
  const [sAccessCode, setSAccessCode] = useState('STU-2026');
  const [sDob, setSDob] = useState('2013-05-10');
  const [sGender, setSGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [sStatus, setSStatus] = useState<'active' | 'inactive'>('active');

  // Firebase Auth user provisioning state
  const [provisioningTarget, setProvisioningTarget] = useState<{
    linkedEntityId: string;
    bindingId: string;
    role: UserRole;
    displayName: string;
    classId: string;
    assignedClassIds: string[];
  } | null>(null);
  const [pUsername, setPUsername] = useState('');
  const [pPassword, setPPassword] = useState('');
  const [pStatus, setPStatus] = useState<'active' | 'suspended'>('active');

  // Firebase role_binding edit state (for Google Sign-In linking)
  const [editingBindingId, setEditingBindingId] = useState<string | null>(null);
  const [bEmail, setBEmail] = useState('');
  const [bUsername, setBUsername] = useState('');
  const [bAccessCode, setBAccessCode] = useState('');
  const [bStatus, setBStatus] = useState<'active' | 'suspended'>('active');

  const [deleteTarget, setDeleteTarget] = useState<{
    collection: 'teachers' | 'students';
    id: string;
    label: string;
  } | null>(null);

  const resetTeacherForm = () => {
    setEditingTeacherId(null);
    setTName('');
    setTCode('');
    setTEmail('');
    setTPhone('');
    setTQual('');
    setTSpec('');
    setTUsername('');
    setTPassword('');
    setTAssignedClasses([]);
    setTStatus('active');
  };

  const resetStudentForm = () => {
    setEditingStudentId(null);
    setSName('');
    setSAdmNo('');
    setSRollNo('');
    setSClassId('');
    setSGuardian('');
    setSPhone('');
    setSEmail('');
    setSUsername('');
    setSPassword('');
    setSAccessCode('STU-2026');
    setSStatus('active');
  };

  const toggleTeacherClass = (cid: string) => {
    setTAssignedClasses((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid].slice(0, 20),
    );
  };

  const findAccountByEntity = (entityId: string) =>
    userAccounts.find((u) => u.linkedEntityId === entityId);

  const openLoginSetupForStudent = (s: Student) => {
    const existingAccount = findAccountByEntity(s.id);
    setTab('credentials');
    setEditingBindingId(null);
    setProvisioningTarget({
      linkedEntityId: s.id,
      bindingId: `bind_${s.id}`,
      role: 'STUDENT',
      displayName: s.fullName,
      classId: s.classId,
      assignedClassIds: [],
    });
    setPUsername(existingAccount?.username || s.portalUsername || '');
    setPPassword('');
    setPStatus(existingAccount?.status || (s.status === 'active' ? 'active' : 'suspended'));
  };

  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!tName.trim() || (!tEmail.trim() && !tUsername.trim())) {
      notify('error', 'Teacher full name and email or portal username are required.');
      return;
    }
    if (tPassword && tPassword.length < 6) {
      notify('error', 'Firebase Authentication password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      const id = editingTeacherId || makeDocId('tch');
      const username = clampStr(
        (tUsername.trim() || tCode.trim() || tName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)).toLowerCase(),
        64,
      );
      const emailLower = clampStr(tEmail.trim() || `${username}@${PORTAL_LOGIN_DOMAIN}`, 160).toLowerCase();
      const payload = {
        fullName: clampStr(tName, 120),
        employeeCode: clampStr(tCode || username.toUpperCase(), 32),
        email: emailLower,
        phone: clampStr(tPhone, 40),
        qualification: clampStr(tQual, 120),
        specialization: clampStr(tSpec, 120),
        assignedClassIds: tAssignedClasses,
        assignedSubjectIds: editingTeacherId
          ? teachers.find((t) => t.id === editingTeacherId)?.assignedSubjectIds || []
          : [],
        joinDate: new Date().toISOString().slice(0, 10),
        status: tStatus,
      };

      const bindingId = `bind_${id}`;
      const existingBinding = roleBindings.find((b) => b.linkedEntityId === id || b.id === bindingId);
      const bindingPayload = {
        email: emailLower,
        role: 'TEACHER',
        linkedEntityId: id,
        assignedClassIds: tAssignedClasses,
        classId: '',
        portalUsername: username,
        accessCode: existingBinding?.accessCode || 'TCH-2026',
        status: tStatus === 'active' ? 'active' : 'suspended',
      };

      if (editingTeacherId) {
        await updateRecord('teachers', id, payload);
        if (existingBinding) {
          await updateRecord('role_bindings', existingBinding.id, bindingPayload);
        } else {
          await createRecord('role_bindings', bindingId, bindingPayload);
        }
        await syncLinkedUserAccount(id, {
          assignedClassIds: tAssignedClasses,
          displayName: payload.fullName,
          status: tStatus === 'active' ? 'active' : 'suspended',
        });
      } else {
        await createRecord('teachers', id, payload);
        await createRecord('role_bindings', bindingId, bindingPayload);
      }

      if (tPassword.trim().length >= 6) {
        await provisionPortalAuthUser({
          usernameOrEmail: username,
          password: tPassword,
          role: 'TEACHER',
          displayName: payload.fullName,
          linkedEntityId: id,
          bindingId,
          assignedClassIds: tAssignedClasses,
          status: tStatus === 'active' ? 'active' : 'suspended',
        });
      }

      await logActivity({
        actorName: userAccount?.displayName || 'Administrator',
        actorRole: 'ADMIN',
        action: editingTeacherId ? 'Updated teacher' : 'Added teacher',
        module: 'Teachers',
        targetTitle: payload.fullName,
      });

      notify(
        'success',
        tPassword.trim().length >= 6
          ? `Teacher ${payload.fullName} saved with login "${username}".`
          : editingTeacherId
            ? 'Teacher updated.'
            : 'Teacher added.',
      );
      resetTeacherForm();
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save teacher.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim() || !sClassId) {
      notify('error', 'Student full name and class are required.');
      return;
    }

    const derivedUsername = clampStr(
      (
        sUsername.trim() ||
        `${sName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}${sRollNo || '01'}`
      ).toLowerCase(),
      64,
    );

    const existingAuthAccount = editingStudentId ? findAccountByEntity(editingStudentId) : null;
    if (!existingAuthAccount && !sEmail.trim() && sPassword.trim().length < 6) {
      notify('error', 'Enter a portal password (minimum 6 characters) or a student Google email.');
      return;
    }
    if (sPassword.trim() && sPassword.trim().length < 6) {
      notify('error', 'Firebase Authentication password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      const id = editingStudentId || makeDocId('stu');
      const cls = classes.find((c) => c.id === sClassId);
      const emailLower = clampStr(
        sEmail.trim() || `${derivedUsername}@${PORTAL_LOGIN_DOMAIN}`,
        160,
      ).toLowerCase();

      const payload = {
        fullName: clampStr(sName, 120),
        admissionNo: clampStr(sAdmNo || `ADM-${Date.now().toString().slice(-5)}`, 40),
        rollNo: clampStr(sRollNo || '01', 24),
        classId: sClassId,
        className: cls?.name || 'Grade',
        section: cls?.section || 'A',
        guardianName: clampStr(sGuardian, 120),
        guardianPhone: clampStr(sPhone, 40),
        email: emailLower,
        portalUsername: derivedUsername,
        dateOfBirth: sDob,
        gender: sGender,
        status: sStatus,
      };

      const bindingId = `bind_${id}`;
      const existingBinding = roleBindings.find((b) => b.linkedEntityId === id || b.id === bindingId);
      const bindingPayload = {
        email: emailLower,
        role: 'STUDENT',
        linkedEntityId: id,
        assignedClassIds: [],
        classId: sClassId,
        portalUsername: derivedUsername,
        accessCode: clampStr(sAccessCode || 'STU-2026', 64),
        status: sStatus === 'active' ? 'active' : 'suspended',
      };

      if (editingStudentId) {
        await updateRecord('students', id, payload);
        if (existingBinding) {
          await updateRecord('role_bindings', existingBinding.id, bindingPayload);
        } else {
          await createRecord('role_bindings', bindingId, bindingPayload);
        }
        await syncLinkedUserAccount(id, {
          classId: sClassId,
          displayName: payload.fullName,
          status: sStatus === 'active' ? 'active' : 'suspended',
        });
      } else {
        await createRecord('students', id, payload);
        await createRecord('role_bindings', bindingId, bindingPayload);
      }

      if (sPassword.trim().length >= 6) {
        await provisionPortalAuthUser({
          usernameOrEmail: derivedUsername,
          password: sPassword,
          role: 'STUDENT',
          displayName: payload.fullName,
          linkedEntityId: id,
          bindingId,
          classId: sClassId,
          status: sStatus === 'active' ? 'active' : 'suspended',
        });
      }

      await logActivity({
        actorName: userAccount?.displayName || (isAdmin ? 'Administrator' : 'Teacher'),
        actorRole: isAdmin ? 'ADMIN' : 'TEACHER',
        action: editingStudentId ? 'Updated student & login' : 'Enrolled student & login',
        module: 'Students',
        targetTitle: `${payload.fullName} (@${derivedUsername})`,
      });

      notify(
        'success',
        sPassword.trim().length >= 6
          ? `Student ${payload.fullName} saved with Firebase login "${derivedUsername}".`
          : editingStudentId
            ? `Student ${payload.fullName} updated.`
            : `Student ${payload.fullName} enrolled.`,
      );
      resetStudentForm();
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save student.');
    } finally {
      setSaving(false);
    }
  };

  const handleProvisionAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provisioningTarget) return;
    if (!pUsername.trim()) {
      notify('error', 'Username or email is required.');
      return;
    }
    if (pPassword.length < 6) {
      notify('error', 'Firebase Authentication password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      const res = await provisionPortalAuthUser({
        usernameOrEmail: pUsername.trim(),
        password: pPassword,
        role: provisioningTarget.role,
        displayName: provisioningTarget.displayName || pUsername.trim(),
        linkedEntityId: provisioningTarget.linkedEntityId,
        bindingId: provisioningTarget.bindingId,
        classId: provisioningTarget.classId,
        assignedClassIds: provisioningTarget.assignedClassIds,
        status: pStatus,
      });

      if (provisioningTarget.role === 'STUDENT') {
        const studentDoc = students.find((s) => s.id === provisioningTarget.linkedEntityId);
        if (studentDoc) {
          await updateRecord('students', studentDoc.id, { portalUsername: res.username });
        }
        const bindDoc = roleBindings.find((b) => b.linkedEntityId === provisioningTarget.linkedEntityId);
        if (bindDoc) {
          await updateRecord('role_bindings', bindDoc.id, { portalUsername: res.username });
        }
      }

      await logActivity({
        actorName: userAccount?.displayName || (isAdmin ? 'Administrator' : 'Teacher'),
        actorRole: isAdmin ? 'ADMIN' : 'TEACHER',
        action: 'Created Firebase portal login',
        module: 'Credentials',
        targetTitle: `${provisioningTarget.displayName || res.username} (@${res.username})`,
      });

      notify(
        'success',
        `Firebase login created for @${res.username} (${provisioningTarget.role}).`,
      );
      setProvisioningTarget(null);
      setPUsername('');
      setPPassword('');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not create Firebase login.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAccountStatus = async (acct: UserAccount) => {
    const nextStatus = acct.status === 'active' ? 'suspended' : 'active';
    setSaving(true);
    try {
      await updateRecord('users', acct.id, { status: nextStatus });
      const bind = roleBindings.find((b) => b.linkedEntityId === acct.linkedEntityId);
      if (bind) {
        await updateRecord('role_bindings', bind.id, { status: nextStatus });
      }
      if (acct.id === userAccount?.id) {
        await refreshAccount();
      }
      notify('success', `${acct.displayName} is now ${nextStatus}.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendResetEmail = async (acct: UserAccount) => {
    if (acct.email.endsWith(`@${PORTAL_LOGIN_DOMAIN}`)) {
      notify(
        'error',
        `"@${acct.username || acct.displayName}" uses an internal school username without a real inbox. Create a new username login if needed.`,
      );
      return;
    }
    try {
      await sendPortalPasswordReset(acct.email);
      notify('success', `Password reset email sent to ${acct.email}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  const handleSaveBinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBindingId) return;
    setSaving(true);
    try {
      await updateRecord('role_bindings', editingBindingId, {
        email: clampStr(bEmail, 160).toLowerCase(),
        portalUsername: clampStr(bUsername, 64),
        accessCode: clampStr(bAccessCode, 64),
        status: bStatus,
      });
      const targetBinding = roleBindings.find((b) => b.id === editingBindingId);
      if (targetBinding) {
        await syncLinkedUserAccount(targetBinding.linkedEntityId, {
          email: clampStr(bEmail, 160).toLowerCase(),
          status: bStatus,
        });
      }
      notify('success', 'Role binding updated.');
      setEditingBindingId(null);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update binding.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !isAdmin) return;
    setSaving(true);
    try {
      await deleteRecord(deleteTarget.collection, deleteTarget.id);
      const binding = roleBindings.find((b) => b.linkedEntityId === deleteTarget.id);
      if (binding) {
        await deleteRecord('role_bindings', binding.id);
      }
      await syncLinkedUserAccount(deleteTarget.id, { status: 'suspended' });
      notify('success', `${deleteTarget.label} removed.`);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setSaving(false);
    }
  };

  const teacherCols: ColumnDef<Teacher>[] = [
    {
      key: 'name',
      header: 'Teacher',
      sortValue: (t) => t.fullName,
      render: (t) => (
        <div>
          <span className="font-semibold text-slate-900">{t.fullName}</span>
          <p className="text-xs text-slate-500">
            {t.employeeCode} · {t.email}
          </p>
        </div>
      ),
    },
    {
      key: 'spec',
      header: 'Specialization',
      render: (t) => (
        <div>
          <span>{t.specialization || 'General'}</span>
          <p className="text-xs text-slate-500">{t.qualification}</p>
        </div>
      ),
    },
    {
      key: 'classes',
      header: 'Assigned Classes',
      render: (t) => (
        <span className="text-xs text-slate-700">
          {t.assignedClassIds.length === 0
            ? 'Unassigned'
            : t.assignedClassIds
                .map((cid) => {
                  const c = classes.find((cl) => cl.id === cid);
                  return c ? `${c.name}-${c.section}` : cid;
                })
                .join(', ')}
        </span>
      ),
    },
    {
      key: 'login',
      header: 'Firebase Login',
      render: (t) => {
        const acct = findAccountByEntity(t.id);
        return acct ? (
          <span className="font-mono text-xs text-emerald-700">
            @{acct.username || acct.email.split('@')[0]}
          </span>
        ) : (
          <span className="text-xs text-amber-700">Not provisioned</span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (t) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              const acct = findAccountByEntity(t.id);
              setTab('credentials');
              setEditingBindingId(null);
              setProvisioningTarget({
                linkedEntityId: t.id,
                bindingId: `bind_${t.id}`,
                role: 'TEACHER',
                displayName: t.fullName,
                classId: '',
                assignedClassIds: t.assignedClassIds || [],
              });
              setPUsername(acct?.username || t.employeeCode.toLowerCase());
              setPPassword('');
              setPStatus(t.status === 'active' ? 'active' : 'suspended');
            }}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
            title="Create Firebase Login"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Login</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const acct = findAccountByEntity(t.id);
              setEditingTeacherId(t.id);
              setTName(t.fullName);
              setTCode(t.employeeCode);
              setTEmail(t.email);
              setTPhone(t.phone);
              setTQual(t.qualification);
              setTSpec(t.specialization);
              setTUsername(acct?.username || t.employeeCode.toLowerCase());
              setTPassword('');
              setTAssignedClasses(t.assignedClassIds || []);
              setTStatus(t.status);
            }}
            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-lg"
            aria-label={`Edit ${t.fullName}`}
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              setDeleteTarget({ collection: 'teachers', id: t.id, label: t.fullName })
            }
            className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
            aria-label={`Delete ${t.fullName}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  const studentCols: ColumnDef<Student>[] = [
    {
      key: 'name',
      header: 'Student',
      sortValue: (s) => s.fullName,
      render: (s) => (
        <div>
          <span className="font-semibold text-slate-900">{s.fullName}</span>
          <p className="text-xs text-slate-500">
            Adm: {s.admissionNo} · Roll: {s.rollNo}
          </p>
        </div>
      ),
    },
    {
      key: 'class',
      header: 'Class',
      sortValue: (s) => s.className,
      render: (s) => (
        <span>
          {s.className} - {s.section}
        </span>
      ),
    },
    {
      key: 'login',
      header: 'Portal Username',
      render: (s) => {
        const acct = findAccountByEntity(s.id);
        const uname = acct?.username || s.portalUsername;
        return (
          <div>
            <span className="font-mono text-xs text-slate-900">{uname || 'Not set'}</span>
            <p className={`text-[11px] ${acct ? 'text-emerald-700' : 'text-amber-700'}`}>
              {acct ? 'Firebase login active' : 'Password not created'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'guardian',
      header: 'Guardian & Contact',
      render: (s) => (
        <div>
          <span>{s.guardianName || 'N/A'}</span>
          <p className="text-xs text-slate-500">{s.guardianPhone}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => openLoginSetupForStudent(s)}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
            title="Create Student Firebase Login"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Login</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const acct = findAccountByEntity(s.id);
              setEditingStudentId(s.id);
              setSName(s.fullName);
              setSAdmNo(s.admissionNo);
              setSRollNo(s.rollNo);
              setSClassId(s.classId);
              setSGuardian(s.guardianName);
              setSPhone(s.guardianPhone);
              setSEmail(s.email);
              setSUsername(acct?.username || s.portalUsername);
              setSPassword('');
              setSDob(s.dateOfBirth);
              setSGender(s.gender);
              setSStatus(s.status);
            }}
            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-lg"
            aria-label={`Edit ${s.fullName}`}
          >
            <Pencil className="w-4 h-4" />
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() =>
                setDeleteTarget({ collection: 'students', id: s.id, label: s.fullName })
              }
              className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg"
              aria-label={`Delete ${s.fullName}`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const userCols: ColumnDef<UserAccount>[] = [
    {
      key: 'username',
      header: 'Username / Email',
      sortValue: (u) => u.username || u.email,
      render: (u) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">
            {u.username || u.email.split('@')[0]}
          </span>
          <p className="text-[11px] font-mono text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Account Holder',
      sortValue: (u) => u.displayName,
      render: (u) => <span className="text-sm text-slate-800">{u.displayName}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      sortValue: (u) => u.role,
      render: (u) => <span className="text-xs font-semibold text-slate-700">{u.role}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <span className={u.status === 'active' ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
          {u.status === 'active' ? 'Active' : 'Suspended'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Manage',
      align: 'right',
      render: (u) => (
        <div className="inline-flex items-center gap-1.5">
          {!u.email.endsWith(`@${PORTAL_LOGIN_DOMAIN}`) && (
            <button
              type="button"
              onClick={() => void handleSendResetEmail(u)}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              title="Send Firebase password reset email"
            >
              <Mail className="w-3.5 h-3.5" />
              Reset Email
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleToggleAccountStatus(u)}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg ${
              u.status === 'active'
                ? 'text-red-700 bg-red-50 hover:bg-red-100'
                : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
            }`}
          >
            {u.status === 'active' ? 'Suspend' : 'Activate'}
          </button>
        </div>
      ),
    },
  ];

  const bindingCols: ColumnDef<RoleBinding>[] = [
    {
      key: 'email',
      header: 'Registered Google Email',
      sortValue: (b) => b.email,
      render: (b) => <span className="font-mono text-xs text-slate-900">{b.email}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      sortValue: (b) => b.role,
      render: (b) => <span className="font-semibold text-slate-800">{b.role}</span>,
    },
    {
      key: 'username',
      header: 'Portal Username / Code',
      render: (b) => (
        <span className="font-mono text-xs text-slate-600">
          {b.portalUsername || 'N/A'} · {b.accessCode}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Account Status',
      render: (b) => (
        <span className={b.status === 'active' ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
          {b.status === 'active' ? 'Active' : 'Suspended'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Manage',
      align: 'right',
      render: (b) => (
        <button
          type="button"
          onClick={() => {
            setProvisioningTarget(null);
            setEditingBindingId(b.id);
            setBEmail(b.email);
            setBUsername(b.portalUsername);
            setBAccessCode(b.accessCode);
            setBStatus(b.status);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
        >
          <KeyRound className="w-3.5 h-3.5" />
          Edit Binding
        </button>
      ),
    },
  ];

  const studentsWithoutLogin = students.filter(
    (s) => !userAccounts.some((u) => u.linkedEntityId === s.id),
  );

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
          Class Directory (1st–10th) &amp; Bulk Import
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab('teachers')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              tab === 'teachers' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Teachers ({teachers.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('students')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'students' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Enroll / Edit Student ({students.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('credentials')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            tab === 'credentials' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {isAdmin ? 'Accounts & Login Credentials' : 'Student Login Credentials'}
        </button>
      </div>

      {tab === 'directory' && (
        <ClassDirectoryAndImport
          classes={classes}
          students={students}
          onRefresh={onRefresh}
          notify={notify}
          onAddSingleStudent={(cid) => {
            setSClassId(cid);
            setTab('students');
          }}
          onOpenStudentLogin={(stu) => openLoginSetupForStudent(stu)}
        />
      )}

      {isAdmin && tab === 'teachers' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveTeacher}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5"
          >
            <h2 className="text-base font-semibold text-slate-900">
              {editingTeacherId ? 'Edit Teacher' : 'Add New Teacher'}
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                maxLength={120}
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="Dr. Eleanor Vance"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Employee Code</label>
                <input
                  type="text"
                  maxLength={32}
                  value={tCode}
                  onChange={(e) => setTCode(e.target.value)}
                  placeholder="TCH-104"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  maxLength={40}
                  value={tPhone}
                  onChange={(e) => setTPhone(e.target.value)}
                  placeholder="+1 555-310-1004"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-100 space-y-3">
              <p className="text-xs font-semibold text-blue-900">Firebase Login Credentials</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Portal Username</label>
                  <input
                    type="text"
                    maxLength={64}
                    value={tUsername}
                    onChange={(e) => setTUsername(e.target.value)}
                    placeholder="teach"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {editingTeacherId ? 'Add New Password' : 'Password'}
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    maxLength={128}
                    value={tPassword}
                    onChange={(e) => setTPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Google Email (Optional for Google Sign-In)
              </label>
              <input
                type="email"
                maxLength={160}
                value={tEmail}
                onChange={(e) => setTEmail(e.target.value)}
                placeholder="teacher@gmail.com"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Qualification</label>
                <input
                  type="text"
                  maxLength={120}
                  value={tQual}
                  onChange={(e) => setTQual(e.target.value)}
                  placeholder="M.Sc. Mathematics"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Specialization</label>
                <input
                  type="text"
                  maxLength={120}
                  value={tSpec}
                  onChange={(e) => setTSpec(e.target.value)}
                  placeholder="Algebra & Physics"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Authorized Classes ({tAssignedClasses.length} selected)
                </label>
                {classes.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setTAssignedClasses(
                        tAssignedClasses.length === classes.length
                          ? []
                          : classes.map((c) => c.id).slice(0, 20),
                      )
                    }
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    {tAssignedClasses.length === classes.length ? 'Clear All' : 'Select All'}
                  </button>
                )}
              </div>
              <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2.5 bg-slate-50 space-y-1.5">
                {classes.length === 0 ? (
                  <p className="text-xs text-slate-500">Create classes first to assign them.</p>
                ) : (
                  classes.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={tAssignedClasses.includes(c.id)}
                        onChange={() => toggleTeacherClass(c.id)}
                        className="rounded border-slate-300 text-blue-700"
                      />
                      <span>
                        {c.name} - Section {c.section}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {editingTeacherId ? 'Update Teacher' : 'Add Teacher'}
              </button>
              {editingTeacherId && (
                <button
                  type="button"
                  onClick={resetTeacherForm}
                  className="px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-8">
            <DataTable
              data={teachers}
              columns={teacherCols}
              searchPlaceholder="Search teachers by name, code, or email..."
              searchPredicate={(t, q) =>
                `${t.fullName} ${t.employeeCode} ${t.email} ${t.specialization}`
                  .toLowerCase()
                  .includes(q)
              }
              emptyTitle="No teachers added"
              emptyDescription="Add teachers and authorize their assigned classes."
            />
          </div>
        </div>
      )}

      {tab === 'students' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveStudent}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3.5"
          >
            <h2 className="text-base font-semibold text-slate-900">
              {editingStudentId ? 'Edit Student & Login' : 'Enroll Student & Setup Login'}
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Full Name</label>
              <input
                type="text"
                required
                maxLength={120}
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Aarav Patel"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admission No</label>
                <input
                  type="text"
                  maxLength={40}
                  value={sAdmNo}
                  onChange={(e) => setSAdmNo(e.target.value)}
                  placeholder="ADM-2026-010"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Roll No</label>
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={sRollNo}
                  onChange={(e) => setSRollNo(e.target.value)}
                  placeholder="04"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class &amp; Section</label>
              <select
                required
                value={sClassId}
                onChange={(e) => setSClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="">Select Class</option>
                {availableClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - Section {c.section}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-100 space-y-3">
              <p className="text-xs font-semibold text-blue-900">Student Firebase Login</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={sUsername}
                    onChange={(e) => setSUsername(e.target.value)}
                    placeholder="aarav01"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {editingStudentId ? 'New Password' : 'Password'}
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    maxLength={128}
                    value={sPassword}
                    onChange={(e) => setSPassword(e.target.value)}
                    placeholder={editingStudentId ? 'Optional' : 'Min 6 chars'}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Google Email (Optional for Google Sign-In)
              </label>
              <input
                type="email"
                maxLength={160}
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
                placeholder="student@gmail.com"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Name</label>
                <input
                  type="text"
                  maxLength={120}
                  value={sGuardian}
                  onChange={(e) => setSGuardian(e.target.value)}
                  placeholder="Parent Name"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Phone</label>
                <input
                  type="text"
                  maxLength={40}
                  value={sPhone}
                  onChange={(e) => setSPhone(e.target.value)}
                  placeholder="+1 555-701-0000"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={sDob}
                  onChange={(e) => setSDob(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
                <select
                  value={sGender}
                  onChange={(e) => setSGender(e.target.value as 'Male' | 'Female' | 'Other')}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {editingStudentId ? 'Update Student' : 'Save Student & Login'}
              </button>
              {editingStudentId && (
                <button
                  type="button"
                  onClick={resetStudentForm}
                  className="px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-8">
            <DataTable
              data={students}
              columns={studentCols}
              searchPlaceholder="Search students by name, roll no, username, or class..."
              searchPredicate={(s, q) =>
                `${s.fullName} ${s.admissionNo} ${s.rollNo} ${s.className} ${s.portalUsername} ${s.email}`
                  .toLowerCase()
                  .includes(q)
              }
              emptyTitle="No students enrolled"
              emptyDescription="Enroll students and create their read-only Firebase portal username and password."
            />
          </div>
        </div>
      )}

      {tab === 'credentials' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Firebase Authentication &amp; Role Directory
                </p>
                <p className="text-xs text-slate-500">
                  {isAdmin
                    ? 'Create Admin, Teacher, and Student username/password logins directly in Firebase Auth.'
                    : 'Create and manage read-only Student portal logins for your assigned classes.'}
                </p>
              </div>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setEditingBindingId(null);
                  const staffId = makeDocId('staff');
                  setProvisioningTarget({
                    linkedEntityId: staffId,
                    bindingId: `bind_${staffId}`,
                    role: 'ADMIN',
                    displayName: '',
                    classId: '',
                    assignedClassIds: [],
                  });
                  setPUsername('');
                  setPPassword('');
                  setPStatus('active');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Create Staff Login (Admin / Teacher)
              </button>
            )}
          </div>

          {studentsWithoutLogin.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-amber-900">
                  {studentsWithoutLogin.length} student{studentsWithoutLogin.length > 1 ? 's' : ''} without a Firebase password login
                </p>
                <p className="text-xs text-amber-800">
                  Click any student to create their Firebase username and password (min 6 characters).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {studentsWithoutLogin.slice(0, 6).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openLoginSetupForStudent(s)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {s.fullName}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {provisioningTarget && (
              <form
                onSubmit={handleProvisionAccount}
                className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Create Firebase Portal Login
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {provisioningTarget.displayName || 'New Staff Account'} ({provisioningTarget.role})
                  </p>
                </div>

                {isAdmin && provisioningTarget.linkedEntityId.startsWith('staff_') && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Account Role</label>
                      <select
                        value={provisioningTarget.role}
                        onChange={(e) => {
                          const nextRole = e.target.value as UserRole;
                          setProvisioningTarget({
                            ...provisioningTarget,
                            role: nextRole,
                            assignedClassIds:
                              nextRole === 'TEACHER' ? classes.map((c) => c.id).slice(0, 20) : [],
                          });
                        }}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="TEACHER">TEACHER</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={provisioningTarget.displayName}
                        onChange={(e) =>
                          setProvisioningTarget({
                            ...provisioningTarget,
                            displayName: e.target.value,
                          })
                        }
                        placeholder="School Administrator / Teacher"
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Username (or Email)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={pUsername}
                    onChange={(e) => setPUsername(e.target.value)}
                    placeholder="admin24 or teach"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Password (minimum 6 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    maxLength={128}
                    value={pPassword}
                    onChange={(e) => setPPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={pStatus}
                    onChange={(e) => setPStatus(e.target.value as 'active' | 'suspended')}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
                  >
                    {saving ? 'Creating...' : 'Create Login'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProvisioningTarget(null);
                      setPPassword('');
                    }}
                    className="px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {editingBindingId && (
              <form
                onSubmit={handleSaveBinding}
                className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <h2 className="text-base font-semibold text-slate-900">Edit Google / Role Binding</h2>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Registered Email</label>
                  <input
                    type="email"
                    required
                    value={bEmail}
                    onChange={(e) => setBEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Portal Username</label>
                  <input
                    type="text"
                    value={bUsername}
                    onChange={(e) => setBUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Access Code</label>
                  <input
                    type="text"
                    value={bAccessCode}
                    onChange={(e) => setBAccessCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Portal Status</label>
                  <select
                    value={bStatus}
                    onChange={(e) => setBStatus(e.target.value as 'active' | 'suspended')}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    Save Binding
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBindingId(null)}
                    className="px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className={provisioningTarget || editingBindingId ? 'lg:col-span-8 space-y-6' : 'lg:col-span-12 space-y-6'}>
              <DataTable
                data={userAccounts}
                columns={userCols}
                searchPlaceholder="Search active Firebase users by username, email, name, or role..."
                searchPredicate={(u, q) =>
                  `${u.username || ''} ${u.email} ${u.displayName} ${u.role}`.toLowerCase().includes(q)
                }
                emptyTitle="No active Firebase user accounts yet"
                emptyDescription="Create a teacher, student, or staff login above to provision their Firebase account."
              />

              <DataTable
                data={roleBindings}
                columns={bindingCols}
                searchPlaceholder="Search Google & profile role bindings..."
                searchPredicate={(b, q) =>
                  `${b.email} ${b.portalUsername} ${b.role}`.toLowerCase().includes(q)
                }
                emptyTitle="No account bindings yet"
                emptyDescription="Adding a teacher or student automatically provisions their portal binding."
              />
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Remove ${deleteTarget?.label || 'record'}?`}
        description="This will remove the profile and revoke their portal access."
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
        busy={saving}
      />
    </div>
  );
}
