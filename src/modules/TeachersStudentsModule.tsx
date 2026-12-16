import React, { useEffect, useState } from 'react';
import { KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import { DataTable, ColumnDef } from '../components/ui/DataTable';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import {
  createRecord,
  deleteRecord,
  logActivity,
  savePortalCredential,
  syncLinkedUserAccount,
  updateRecord,
} from '../lib/schoolService';
import { clampStr, makeDocId } from '../lib/validation';
import {
  PortalCredentialSummary,
  RoleBinding,
  SchoolClass,
  Student,
  Teacher,
  UserRole,
} from '../types/school';

interface TeachersStudentsModuleProps {
  teachers: Teacher[];
  students: Student[];
  classes: SchoolClass[];
  roleBindings: RoleBinding[];
  credentials: PortalCredentialSummary[];
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function TeachersStudentsModule({
  teachers,
  students,
  classes,
  roleBindings,
  credentials,
  onRefresh,
  notify,
}: TeachersStudentsModuleProps) {
  const { activeRole, authMode, userAccount, refreshAccount } = useAuth();
  const isAdmin = activeRole === 'ADMIN';
  const isServerAuth = authMode === 'server';

  const [tab, setTab] = useState<'teachers' | 'students' | 'credentials'>(
    isAdmin ? 'teachers' : 'students',
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin && tab === 'teachers') {
      setTab('students');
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

  // Server credential edit state
  const [editingCredTarget, setEditingCredTarget] = useState<{
    linkedEntityId: string;
    role: UserRole;
    displayName: string;
    classId: string;
    assignedClassIds: string[];
  } | null>(null);
  const [cUsername, setCUsername] = useState('');
  const [cPassword, setCPassword] = useState('');
  const [cStatus, setCStatus] = useState<'active' | 'suspended'>('active');

  // Firebase role_binding edit state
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

  const openCredentialEditorForStudent = (s: Student) => {
    const existingCred = credentials.find((c) => c.linkedEntityId === s.id);
    setTab('credentials');
    if (isServerAuth) {
      setEditingCredTarget({
        linkedEntityId: s.id,
        role: 'STUDENT',
        displayName: s.fullName,
        classId: s.classId,
        assignedClassIds: [],
      });
      setCUsername(existingCred?.username || s.portalUsername || '');
      setCPassword('');
      setCStatus(existingCred?.status || (s.status === 'active' ? 'active' : 'suspended'));
    } else {
      const bind = roleBindings.find((b) => b.linkedEntityId === s.id);
      if (bind) {
        setEditingBindingId(bind.id);
        setBEmail(bind.email);
        setBUsername(bind.portalUsername);
        setBAccessCode(bind.accessCode);
        setBStatus(bind.status);
      }
    }
  };

  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!tName.trim() || (!tEmail.trim() && !tUsername.trim())) {
      notify('error', 'Teacher full name and email or portal username are required.');
      return;
    }
    setSaving(true);
    try {
      const id = editingTeacherId || makeDocId('tch');
      const username = clampStr(
        tUsername || (tCode || tName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)),
        64,
      );
      const emailLower = clampStr(tEmail || `${username.toLowerCase()}@ica-school.edu`, 160).toLowerCase();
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
        portalUsername: clampStr(username.toLowerCase(), 64),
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
          email: emailLower,
          status: tStatus === 'active' ? 'active' : 'suspended',
        });
      } else {
        await createRecord('teachers', id, payload);
        await createRecord('role_bindings', bindingId, bindingPayload);
      }

      if (isServerAuth && username && (tPassword || credentials.some((c) => c.linkedEntityId === id))) {
        await savePortalCredential({
          linkedEntityId: id,
          role: 'TEACHER',
          username,
          password: tPassword || undefined,
          displayName: payload.fullName,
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

      notify('success', editingTeacherId ? 'Teacher updated.' : 'Teacher added.');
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
      sUsername.trim() ||
        `${sName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}${sRollNo || '01'}`,
      64,
    );

    if (isServerAuth) {
      const existingCred = editingStudentId
        ? credentials.find((c) => c.linkedEntityId === editingStudentId)
        : null;
      if (!existingCred && sPassword.length < 4) {
        notify('error', 'Please set a student login password (at least 4 characters).');
        return;
      }
      if (sPassword && sPassword.length < 4) {
        notify('error', 'Student password must be at least 4 characters.');
        return;
      }
    } else if (!sEmail.trim()) {
      notify('error', 'Student email is required.');
      return;
    }

    setSaving(true);
    try {
      const id = editingStudentId || makeDocId('stu');
      const cls = classes.find((c) => c.id === sClassId);
      const emailLower = clampStr(
        sEmail.trim() || `${derivedUsername.toLowerCase()}@student.ica-school.edu`,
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
        accessCode: clampStr(sAccessCode || 'Set by Staff', 64),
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
          email: emailLower,
          status: sStatus === 'active' ? 'active' : 'suspended',
        });
      } else {
        await createRecord('students', id, payload);
        await createRecord('role_bindings', bindingId, bindingPayload);
      }

      if (isServerAuth) {
        await savePortalCredential({
          linkedEntityId: id,
          role: 'STUDENT',
          username: derivedUsername,
          password: sPassword || undefined,
          displayName: payload.fullName,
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
        editingStudentId
          ? `Student ${payload.fullName} updated.`
          : `Student ${payload.fullName} created with username "${derivedUsername}".`,
      );
      resetStudentForm();
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save student.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveServerCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCredTarget) return;
    if (!cUsername.trim()) {
      notify('error', 'Username is required.');
      return;
    }
    const existingCred = credentials.find((c) => c.linkedEntityId === editingCredTarget.linkedEntityId);
    if (!existingCred && cPassword.length < 4) {
      notify('error', 'Password is required (minimum 4 characters) for a new login.');
      return;
    }
    if (cPassword && cPassword.length < 4) {
      notify('error', 'Password must be at least 4 characters.');
      return;
    }

    setSaving(true);
    try {
      await savePortalCredential({
        linkedEntityId: editingCredTarget.linkedEntityId,
        role: editingCredTarget.role,
        username: cUsername.trim(),
        password: cPassword || undefined,
        displayName: editingCredTarget.displayName,
        classId: editingCredTarget.classId,
        assignedClassIds: editingCredTarget.assignedClassIds,
        status: cStatus,
      });

      await logActivity({
        actorName: userAccount?.displayName || (isAdmin ? 'Administrator' : 'Teacher'),
        actorRole: isAdmin ? 'ADMIN' : 'TEACHER',
        action: 'Updated login credentials',
        module: 'Credentials',
        targetTitle: `${editingCredTarget.displayName} (@${cUsername.trim()})`,
      });

      if (editingCredTarget.linkedEntityId === userAccount?.linkedEntityId) {
        await refreshAccount();
      }

      notify('success', `Credentials saved for @${cUsername.trim()}.`);
      setEditingCredTarget(null);
      setCPassword('');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update credentials.');
    } finally {
      setSaving(false);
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
      notify('success', 'Login credentials updated.');
      setEditingBindingId(null);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update credentials.');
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
            ? 'All / Unassigned'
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
      key: 'status',
      header: 'Status',
      render: (t) => (
        <span className={t.status === 'active' ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
          {t.status === 'active' ? 'Active' : 'Inactive'}
        </span>
      ),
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
              const cred = credentials.find((c) => c.linkedEntityId === t.id);
              setEditingTeacherId(t.id);
              setTName(t.fullName);
              setTCode(t.employeeCode);
              setTEmail(t.email);
              setTPhone(t.phone);
              setTQual(t.qualification);
              setTSpec(t.specialization);
              setTUsername(cred?.username || t.employeeCode.toLowerCase());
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
        const cred = credentials.find((c) => c.linkedEntityId === s.id);
        const uname = cred?.username || s.portalUsername;
        return (
          <div>
            <span className="font-mono text-xs text-slate-900">{uname || 'Not set'}</span>
            {isServerAuth && (
              <p className={`text-[11px] ${cred ? 'text-emerald-700' : 'text-amber-700'}`}>
                {cred ? 'Password active' : 'Password not set'}
              </p>
            )}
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
            onClick={() => openCredentialEditorForStudent(s)}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
            title="Set Username & Password"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Login</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const cred = credentials.find((c) => c.linkedEntityId === s.id);
              setEditingStudentId(s.id);
              setSName(s.fullName);
              setSAdmNo(s.admissionNo);
              setSRollNo(s.rollNo);
              setSClassId(s.classId);
              setSGuardian(s.guardianName);
              setSPhone(s.guardianPhone);
              setSEmail(s.email);
              setSUsername(cred?.username || s.portalUsername);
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

  const credentialCols: ColumnDef<PortalCredentialSummary>[] = [
    {
      key: 'username',
      header: 'Login Username',
      sortValue: (c) => c.username,
      render: (c) => <span className="font-mono text-xs font-semibold text-slate-900">{c.username}</span>,
    },
    {
      key: 'name',
      header: 'Account Holder',
      sortValue: (c) => c.displayName,
      render: (c) => <span className="text-sm text-slate-800">{c.displayName}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      sortValue: (c) => c.role,
      render: (c) => <span className="text-xs font-semibold text-slate-700">{c.role}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => (
        <span className={c.status === 'active' ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
          {c.status === 'active' ? 'Active' : 'Suspended'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Manage',
      align: 'right',
      render: (c) => (
        <button
          type="button"
          onClick={() => {
            setEditingCredTarget({
              linkedEntityId: c.linkedEntityId,
              role: c.role,
              displayName: c.displayName,
              classId: c.classId,
              assignedClassIds: c.assignedClassIds,
            });
            setCUsername(c.username);
            setCPassword('');
            setCStatus(c.status);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
        >
          <KeyRound className="w-3.5 h-3.5" />
          Set Username / Password
        </button>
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
            setEditingBindingId(b.id);
            setBEmail(b.email);
            setBUsername(b.portalUsername);
            setBAccessCode(b.accessCode);
            setBStatus(b.status);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
        >
          <KeyRound className="w-3.5 h-3.5" />
          Edit Access
        </button>
      ),
    },
  ];

  const studentsWithoutCreds = isServerAuth
    ? students.filter((s) => !credentials.some((c) => c.linkedEntityId === s.id))
    : [];

  return (
    <div className="space-y-6">
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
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
          Students ({students.length})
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
            {isServerAuth && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Portal Username</label>
                  <input
                    type="text"
                    maxLength={64}
                    value={tUsername}
                    onChange={(e) => setTUsername(e.target.value)}
                    placeholder="eleanor.t"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {editingTeacherId ? 'New Password' : 'Portal Password'}
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    maxLength={128}
                    value={tPassword}
                    onChange={(e) => setTPassword(e.target.value)}
                    placeholder={editingTeacherId ? 'Keep current' : 'Optional'}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email {isServerAuth ? '(Optional)' : '(Google Login)'}
              </label>
              <input
                type="email"
                required={!isServerAuth}
                maxLength={160}
                value={tEmail}
                onChange={(e) => setTEmail(e.target.value)}
                placeholder="teacher@ica-school.edu"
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Authorized Classes ({tAssignedClasses.length} selected)
              </label>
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
              <p className="text-xs font-semibold text-blue-900">Student Login Credentials</p>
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
                {isServerAuth ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {editingStudentId ? 'New Password' : 'Password'}
                    </label>
                    <input
                      type="password"
                      minLength={4}
                      maxLength={128}
                      value={sPassword}
                      onChange={(e) => setSPassword(e.target.value)}
                      placeholder={editingStudentId ? 'Keep current' : 'Min 4 chars'}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Access Code</label>
                    <input
                      type="text"
                      maxLength={64}
                      value={sAccessCode}
                      onChange={(e) => setSAccessCode(e.target.value)}
                      placeholder="STU-2026"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student Email {isServerAuth ? '(Optional)' : '(Google Login)'}
              </label>
              <input
                type="email"
                required={!isServerAuth}
                maxLength={160}
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
                placeholder="student@ica-school.edu"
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
              emptyDescription="Enroll students and set their read-only portal username and password."
            />
          </div>
        </div>
      )}

      {tab === 'credentials' && isServerAuth && (
        <div className="space-y-6">
          {isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">Portal Login Accounts</p>
                <p className="text-xs text-slate-500">
                  Manage Admin, Teacher, and Student usernames and passwords.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingCredTarget({
                    linkedEntityId: makeDocId('staff'),
                    role: 'ADMIN',
                    displayName: '',
                    classId: '',
                    assignedClassIds: [],
                  });
                  setCUsername('');
                  setCPassword('');
                  setCStatus('active');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Staff Login
              </button>
            </div>
          )}

          {studentsWithoutCreds.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-amber-900">
                  {studentsWithoutCreds.length} student{studentsWithoutCreds.length > 1 ? 's' : ''} need a login password
                </p>
                <p className="text-xs text-amber-800">
                  Click any student below to assign their portal username and password.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {studentsWithoutCreds.slice(0, 6).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openCredentialEditorForStudent(s)}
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
            {editingCredTarget && (
              <form
                onSubmit={handleSaveServerCredential}
                className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Set Portal Login Credentials
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {editingCredTarget.displayName || 'New Staff Account'} ({editingCredTarget.role})
                  </p>
                </div>
                {isAdmin && editingCredTarget.linkedEntityId.startsWith('staff_') && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Account Role</label>
                      <select
                        value={editingCredTarget.role}
                        onChange={(e) =>
                          setEditingCredTarget({
                            ...editingCredTarget,
                            role: e.target.value as UserRole,
                          })
                        }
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
                        value={editingCredTarget.displayName}
                        onChange={(e) =>
                          setEditingCredTarget({
                            ...editingCredTarget,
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={cUsername}
                    onChange={(e) => setCUsername(e.target.value)}
                    placeholder="portal.username"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {credentials.some((c) => c.linkedEntityId === editingCredTarget.linkedEntityId)
                      ? 'New Password (leave blank to keep current)'
                      : 'Password'}
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    maxLength={128}
                    value={cPassword}
                    onChange={(e) => setCPassword(e.target.value)}
                    placeholder="Minimum 4 characters"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Account Status</label>
                  <select
                    value={cStatus}
                    onChange={(e) => setCStatus(e.target.value as 'active' | 'suspended')}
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
                    Save Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCredTarget(null);
                      setCPassword('');
                    }}
                    className="px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className={editingCredTarget ? 'lg:col-span-8' : 'lg:col-span-12'}>
              <DataTable
                data={credentials}
                columns={credentialCols}
                searchPlaceholder="Search login accounts by username, name, or role..."
                searchPredicate={(c, q) =>
                  `${c.username} ${c.displayName} ${c.role}`.toLowerCase().includes(q)
                }
                emptyTitle="No login credentials yet"
                emptyDescription="Add a student or teacher to create their login username and password."
              />
            </div>
          </div>
        </div>
      )}

      {tab === 'credentials' && !isServerAuth && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {editingBindingId && (
            <form
              onSubmit={handleSaveBinding}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">Edit Portal Credentials</h2>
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
                  Save Credentials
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

          <div className={editingBindingId ? 'lg:col-span-8' : 'lg:col-span-12'}>
            <DataTable
              data={roleBindings}
              columns={bindingCols}
              searchPlaceholder="Search accounts by email, username, or role..."
              searchPredicate={(b, q) =>
                `${b.email} ${b.portalUsername} ${b.role}`.toLowerCase().includes(q)
              }
              emptyTitle="No account bindings yet"
              emptyDescription="Adding a teacher or student automatically provisions their portal account binding."
            />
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
