import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderPlus,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PORTAL_LOGIN_DOMAIN } from '../lib/firebase';
import { extractStudentsFromFile } from '../lib/geminiStudentExtractor';
import {
  batchUpsertRecords,
  createRecord,
  logActivity,
  updateRecord,
} from '../lib/schoolService';
import { clampStr, makeDocId } from '../lib/validation';
import {
  AcademicSession,
  ExtractedStudentRow,
  SchoolClass,
  Student,
} from '../types/school';

export const GRADE_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function formatGradeOrdinal(grade: number): string {
  if (grade === 1) return '1st';
  if (grade === 2) return '2nd';
  if (grade === 3) return '3rd';
  return `${grade}th`;
}

interface ClassDirectoryAndImportProps {
  classes: SchoolClass[];
  students: Student[];
  sessions?: AcademicSession[];
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', text: string) => void;
  onAddSingleStudent?: (classId: string) => void;
  onOpenStudentLogin?: (student: Student) => void;
}

export function ClassDirectoryAndImport({
  classes,
  students,
  sessions = [],
  onRefresh,
  notify,
  onAddSingleStudent,
  onOpenStudentLogin,
}: ClassDirectoryAndImportProps) {
  const { activeRole, userAccount, refreshAccount } = useAuth();
  const isAdmin = activeRole === 'ADMIN';

  const [selectedGrade, setSelectedGrade] = useState<number>(1);
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');

  // Bulk import state
  const [importOpen, setImportOpen] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [initializingClasses, setInitializingClasses] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [sourceFileName, setSourceFileName] = useState('');
  const [sourceKind, setSourceKind] = useState<'gemini-vision' | 'spreadsheet' | null>(null);
  const [extractedRows, setExtractedRows] = useState<ExtractedStudentRow[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const gradeClasses = useMemo(
    () =>
      classes
        .filter((c) => c.gradeLevel === selectedGrade)
        .sort((a, b) => a.section.localeCompare(b.section)),
    [classes, selectedGrade],
  );

  const activeClass = useMemo(() => {
    if (gradeClasses.length === 0) return null;
    return gradeClasses.find((c) => c.id === selectedSectionId) || gradeClasses[0];
  }, [gradeClasses, selectedSectionId]);

  const isTeacherAuthorizedForClass = useMemo(() => {
    if (isAdmin) return true;
    if (!activeClass) return false;
    const assigned = userAccount?.assignedClassIds || [];
    return assigned.includes(activeClass.id);
  }, [isAdmin, activeClass, userAccount]);

  const classStudents = useMemo(() => {
    if (!activeClass) return [];
    const q = searchTerm.trim().toLowerCase();
    return students
      .filter((s) => s.classId === activeClass.id)
      .filter((s) => {
        if (!q) return true;
        return `${s.fullName} ${s.rollNo} ${s.guardianName} ${s.admissionNo} ${s.portalUsername}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }));
  }, [activeClass, students, searchTerm]);

  const countForGrade = (grade: number) => {
    const ids = classes.filter((c) => c.gradeLevel === grade).map((c) => c.id);
    return students.filter((s) => ids.includes(s.classId)).length;
  };

  const ensureGradeClassExists = async (grade: number): Promise<SchoolClass> => {
    const existing = classes.find((c) => c.gradeLevel === grade);
    if (existing) return existing;

    const newId = `cls_grade_${grade}a`;
    const newClass: SchoolClass = {
      id: newId,
      name: `Grade ${grade}`,
      gradeLevel: grade,
      section: 'A',
      roomNumber: `Room ${100 + grade}`,
      classTeacherId: '',
      classTeacherName: 'Unassigned',
      capacity: 40,
      sessionId: sessions[0]?.id || '',
    };
    await createRecord('classes', newId, {
      name: newClass.name,
      gradeLevel: newClass.gradeLevel,
      section: newClass.section,
      roomNumber: newClass.roomNumber,
      classTeacherId: newClass.classTeacherId,
      classTeacherName: newClass.classTeacherName,
      capacity: newClass.capacity,
      sessionId: newClass.sessionId,
    });
    return newClass;
  };

  const handleInitializeAllGrades = async () => {
    if (!isAdmin) return;
    setInitializingClasses(true);
    try {
      const missingGrades = GRADE_LEVELS.filter(
        (g) => !classes.some((c) => c.gradeLevel === g),
      );
      if (missingGrades.length === 0) {
        notify('success', 'All classes from Class 1st to Class 10th are already set up.');
        return;
      }
      const entries = missingGrades.map((grade) => ({
        docId: `cls_grade_${grade}a`,
        isUpdate: false,
        payload: {
          name: `Grade ${grade}`,
          gradeLevel: grade,
          section: 'A',
          roomNumber: `Room ${100 + grade}`,
          classTeacherId: '',
          classTeacherName: 'Unassigned',
          capacity: 40,
          sessionId: sessions[0]?.id || '',
        },
      }));
      await batchUpsertRecords('classes', entries);
      await logActivity({
        actorName: userAccount?.displayName || 'Administrator',
        actorRole: 'ADMIN',
        action: 'Initialized Grades 1-10',
        module: 'Classes',
        targetTitle: `Created ${missingGrades.length} classes`,
      });
      notify('success', `Initialized ${missingGrades.length} missing classes (Class 1st–10th).`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to initialize classes.');
    } finally {
      setInitializingClasses(false);
    }
  };

  const handleInitializeSingleGrade = async () => {
    if (!isAdmin) return;
    setInitializingClasses(true);
    try {
      const created = await ensureGradeClassExists(selectedGrade);
      setSelectedSectionId(created.id);
      notify('success', `Class ${formatGradeOrdinal(selectedGrade)} (Section A) initialized.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not create class.');
    } finally {
      setInitializingClasses(false);
    }
  };

  const resetImportState = () => {
    if (previewImageUrl) URL.revokeObjectURL(previewImageUrl);
    setPreviewImageUrl(null);
    setSourceFileName('');
    setSourceKind(null);
    setExtractedRows([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (previewImageUrl) URL.revokeObjectURL(previewImageUrl);
    const isImg =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|heic|heif|bmp|gif)$/i.test(file.name);
    setPreviewImageUrl(isImg ? URL.createObjectURL(file) : null);
    setSourceFileName(file.name);
    setExtracting(true);
    setExtractedRows([]);

    try {
      const result = await extractStudentsFromFile(file);
      setSourceKind(result.source);
      if (result.rows.length === 0) {
        notify(
          'error',
          'No student rows could be detected in that file. You can add rows manually below or try a clearer photo.',
        );
      } else {
        setExtractedRows(result.rows);
        notify(
          'success',
          `Extracted ${result.rows.length} student${result.rows.length === 1 ? '' : 's'} for preview.`,
        );
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not extract student list.');
    } finally {
      setExtracting(false);
    }
  };

  const handleUpdateExtractedRow = (
    tempId: string,
    field: keyof ExtractedStudentRow,
    value: string,
  ) => {
    setExtractedRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, [field]: value } : row)),
    );
  };

  const handleAddBlankRow = () => {
    setExtractedRows((prev) => [
      ...prev,
      {
        tempId: `manual_${Date.now()}_${prev.length}`,
        rollNo: String(prev.length + 1).padStart(2, '0'),
        fullName: '',
        fatherName: '',
        gender: 'Male',
      },
    ]);
  };

  const handleRemoveRow = (tempId: string) => {
    setExtractedRows((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const handleDownloadSampleCsv = () => {
    const csvContent = [
      'Roll No,Student Name,Father Name,Gender',
      '01,Aarav Patel,Rajesh Patel,Male',
      '02,Amina Khan,Tariq Khan,Female',
      '03,Bilal Ahmed,Salman Ahmed,Male',
    ].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Class_${formatGradeOrdinal(selectedGrade)}_Student_Template.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveAllToClass = async () => {
    const validRows = extractedRows.filter((r) => r.fullName.trim().length >= 2);
    if (validRows.length === 0) {
      notify('error', 'Add or extract at least one student with a valid name (2+ characters).');
      return;
    }

    setSavingBatch(true);
    try {
      let targetClass = activeClass;
      if (!targetClass) {
        targetClass = await ensureGradeClassExists(selectedGrade);
      }

      if (!isAdmin && userAccount && !userAccount.assignedClassIds.includes(targetClass.id)) {
        const nextAssigned = [...userAccount.assignedClassIds, targetClass.id].slice(0, 20);
        await updateRecord('users', userAccount.uid, {
          assignedClassIds: nextAssigned,
        });
        if (userAccount.linkedEntityId) {
          await updateRecord('teachers', userAccount.linkedEntityId, {
            assignedClassIds: nextAssigned,
          }).catch(() => undefined);
        }
        await refreshAccount();
      }

      const studentEntries: {
        docId: string;
        isUpdate: boolean;
        payload: Record<string, unknown>;
      }[] = [];
      const bindingEntries: {
        docId: string;
        isUpdate: boolean;
        payload: Record<string, unknown>;
      }[] = [];

      const usedUsernames = new Set(
        students.map((s) => s.portalUsername.toLowerCase()),
      );

      validRows.forEach((row, index) => {
        const stuId = makeDocId('stu');
        const cleanName = clampStr(row.fullName, 120);
        const cleanRoll = clampStr(row.rollNo || String(index + 1).padStart(2, '0'), 24);
        const cleanFather = clampStr(row.fatherName, 120);
        const baseUser =
          cleanName
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')
            .slice(0, 10) || 'student';
        let portalUsername = `${baseUser}_g${targetClass!.gradeLevel}_${cleanRoll.replace(/[^a-zA-Z0-9]/g, '')}`
          .toLowerCase()
          .slice(0, 48);
        if (usedUsernames.has(portalUsername)) {
          portalUsername = `${portalUsername}_${index + 1}`.slice(0, 64);
        }
        usedUsernames.add(portalUsername);

        const email = `${portalUsername}@${PORTAL_LOGIN_DOMAIN}`;
        const admNo = clampStr(
          row.admissionNo ||
            `ADM-G${targetClass!.gradeLevel}-${cleanRoll}-${Date.now().toString().slice(-4)}${index}`,
          40,
        );

        studentEntries.push({
          docId: stuId,
          isUpdate: false,
          payload: {
            fullName: cleanName,
            admissionNo: admNo,
            rollNo: cleanRoll,
            classId: targetClass!.id,
            className: targetClass!.name,
            section: targetClass!.section,
            guardianName: cleanFather,
            guardianPhone: '',
            email,
            portalUsername,
            dateOfBirth: '',
            gender: row.gender || 'Male',
            status: 'active',
          },
        });

        bindingEntries.push({
          docId: `bind_${stuId}`,
          isUpdate: false,
          payload: {
            email,
            role: 'STUDENT',
            linkedEntityId: stuId,
            assignedClassIds: [],
            classId: targetClass!.id,
            portalUsername,
            accessCode: 'STU-2026',
            status: 'active',
          },
        });
      });

      await batchUpsertRecords('students', studentEntries);
      await batchUpsertRecords('role_bindings', bindingEntries);

      await logActivity({
        actorName: userAccount?.displayName || (isAdmin ? 'Administrator' : 'Teacher'),
        actorRole: isAdmin ? 'ADMIN' : 'TEACHER',
        action: 'Bulk imported students',
        module: 'Students',
        targetTitle: `${validRows.length} students → ${targetClass.name} - ${targetClass.section}`,
      });

      notify(
        'success',
        `Saved ${validRows.length} student${validRows.length === 1 ? '' : 's'} to Class ${formatGradeOrdinal(selectedGrade)} (${targetClass.name} - ${targetClass.section}).`,
      );
      resetImportState();
      setImportOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save students to Firebase.');
    } finally {
      setSavingBatch(false);
    }
  };

  const missingGradesCount = GRADE_LEVELS.filter(
    (g) => !classes.some((c) => c.gradeLevel === g),
  ).length;

  return (
    <div className="space-y-5">
      {/* Header & Class 1st–10th Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Class Directory &amp; Student Roster (Class 1st – 10th)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any class from 1st to 10th to view enrolled students or bulk import from a photo, Excel, or CSV list.
            </p>
          </div>
          {isAdmin && missingGradesCount > 0 && (
            <button
              type="button"
              disabled={initializingClasses}
              onClick={() => void handleInitializeAllGrades()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg disabled:opacity-60"
            >
              <FolderPlus className="w-4 h-4" />
              {initializingClasses
                ? 'Initializing...'
                : `Setup Missing Classes (${missingGradesCount})`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
          {GRADE_LEVELS.map((grade) => {
            const active = selectedGrade === grade;
            const stuCount = countForGrade(grade);
            const hasClass = classes.some((c) => c.gradeLevel === grade);
            return (
              <button
                key={grade}
                type="button"
                onClick={() => {
                  setSelectedGrade(grade);
                  setSelectedSectionId('');
                  setImportOpen(false);
                  resetImportState();
                }}
                className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                  active
                    ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                    : hasClass
                      ? 'bg-slate-50 text-slate-800 border-slate-200 hover:border-blue-300 hover:bg-blue-50/40'
                      : 'bg-white text-slate-500 border-dashed border-slate-300 hover:border-slate-400'
                }`}
              >
                <p className="text-xs font-bold leading-tight">
                  Class {formatGradeOrdinal(grade)}
                </p>
                <p
                  className={`text-[11px] font-mono mt-0.5 ${
                    active ? 'text-blue-100' : 'text-slate-500'
                  }`}
                >
                  {hasClass ? `${stuCount} std` : 'Not setup'}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Class Details & Actions */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50/60">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-sm font-bold text-slate-900">
                  Class {formatGradeOrdinal(selectedGrade)}
                  {activeClass ? ` — Section ${activeClass.section}` : ''}
                </h3>
                {gradeClasses.length > 1 && (
                  <select
                    value={activeClass?.id || ''}
                    onChange={(e) => setSelectedSectionId(e.target.value)}
                    className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md font-medium"
                  >
                    {gradeClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        Section {c.section}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeClass
                  ? `Teacher: ${activeClass.classTeacherName || 'Unassigned'} · Room ${activeClass.roomNumber || 'TBA'} · ${classStudents.length} student${classStudents.length === 1 ? '' : 's'}`
                  : `Class ${formatGradeOrdinal(selectedGrade)} has not been initialized yet.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeClass && onAddSingleStudent && (
              <button
                type="button"
                onClick={() => onAddSingleStudent(activeClass.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Single Student
              </button>
            )}

            <button
              type="button"
              onClick={() => setImportOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-sm"
            >
              <Camera className="w-4 h-4" />
              Import Students from Picture / File
            </button>
          </div>
        </div>

        {/* AI Image & File Bulk Import Drawer */}
        {importOpen && (
          <div className="p-5 bg-blue-50/40 border-b border-blue-100 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-700" />
                  <h4 className="text-sm font-bold text-slate-900">
                    Bulk Import Students into Class {formatGradeOrdinal(selectedGrade)}
                  </h4>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Upload a photo of a handwritten/printed student list (extracted automatically via Gemini AI Vision) or an Excel (.xlsx) / CSV spreadsheet.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSampleCsv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV Template
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetImportState();
                    setImportOpen(false);
                  }}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                  aria-label="Close bulk import"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* File Upload Area */}
            <div className="grid md:grid-cols-12 gap-4 items-center">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFileSelected(e.dataTransfer.files?.[0]);
                }}
                className={`${previewImageUrl ? 'md:col-span-8' : 'md:col-span-12'} border-2 border-dashed border-blue-200 bg-white rounded-xl p-6 text-center`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.csv,.xlsx,.xls"
                  onChange={(e) => void handleFileSelected(e.target.files?.[0])}
                  className="hidden"
                />

                {extracting ? (
                  <div className="py-4 flex flex-col items-center gap-2">
                    <Loader2 className="w-7 h-7 text-blue-700 animate-spin" />
                    <p className="text-sm font-semibold text-slate-900">
                      Extracting Student Names, Roll Numbers &amp; Father&apos;s Names...
                    </p>
                    <p className="text-xs text-slate-500">
                      Analyzing {sourceFileName}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="w-11 h-11 rounded-full bg-blue-50 text-blue-700 mx-auto flex items-center justify-center">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {sourceFileName
                          ? `Selected: ${sourceFileName}`
                          : 'Drop a student register photo or spreadsheet here'}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Supports JPG, PNG, WebP photos (handwritten or printed) and .XLSX / .CSV files
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                        Choose Picture or File
                      </button>
                      <button
                        type="button"
                        onClick={handleAddBlankRow}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Row Manually
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {previewImageUrl && (
                <div className="md:col-span-4 bg-white border border-slate-200 rounded-xl p-2.5">
                  <img
                    src={previewImageUrl}
                    alt="Uploaded student list preview"
                    className="w-full max-h-44 object-contain rounded-lg bg-slate-50"
                  />
                  <p className="text-[11px] text-slate-500 mt-1.5 text-center truncate">
                    {sourceKind === 'gemini-vision'
                      ? 'Extracted with Gemini AI Vision'
                      : 'Uploaded image'}
                  </p>
                </div>
              )}
            </div>

            {/* Editable Preview Table */}
            {extractedRows.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
                  <div>
                    <h5 className="text-xs font-bold text-slate-900">
                      Editable Preview Table ({extractedRows.length} student{extractedRows.length === 1 ? '' : 's'})
                    </h5>
                    <p className="text-[11px] text-slate-500">
                      Review or correct any Roll Number, Student Name, or Father&apos;s Name before saving to Firebase.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddBlankRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Row
                    </button>
                    <button
                      type="button"
                      disabled={savingBatch}
                      onClick={() => void handleSaveAllToClass()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-60 shadow-sm"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {savingBatch
                        ? 'Saving Students...'
                        : `Save All Students (${extractedRows.length})`}
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 sticky top-0">
                        <th className="px-3 py-2.5 w-10">#</th>
                        <th className="px-3 py-2.5 w-28">Roll No</th>
                        <th className="px-3 py-2.5 min-w-[180px]">Student Name</th>
                        <th className="px-3 py-2.5 min-w-[180px]">Father&apos;s Name</th>
                        <th className="px-3 py-2.5 w-28">Gender</th>
                        <th className="px-3 py-2.5 w-12 text-right">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {extractedRows.map((row, idx) => (
                        <tr key={row.tempId} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 font-mono text-slate-400">{idx + 1}</td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              maxLength={24}
                              value={row.rollNo}
                              onChange={(e) =>
                                handleUpdateExtractedRow(row.tempId, 'rollNo', e.target.value)
                              }
                              className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-md font-mono text-xs"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              maxLength={120}
                              value={row.fullName}
                              onChange={(e) =>
                                handleUpdateExtractedRow(row.tempId, 'fullName', e.target.value)
                              }
                              placeholder="Student full name"
                              className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-medium"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              maxLength={120}
                              value={row.fatherName}
                              onChange={(e) =>
                                handleUpdateExtractedRow(row.tempId, 'fatherName', e.target.value)
                              }
                              placeholder="Father's / Guardian's name"
                              className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={row.gender || 'Male'}
                              onChange={(e) =>
                                handleUpdateExtractedRow(row.tempId, 'gender', e.target.value)
                              }
                              className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs"
                            >
                              <option value="Male">Male</option>
                              <option value="Female">Female</option>
                              <option value="Other">Other</option>
                            </select>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.tempId)}
                              className="p-1 text-slate-400 hover:text-red-600 rounded"
                              aria-label="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Enrolled Class Students Roster */}
        {!activeClass ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              Class {formatGradeOrdinal(selectedGrade)} is not created yet.
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {isAdmin
                ? 'Click "Initialize Class" below or import students directly—Class 1st–10th sections are saved to Cloud Firestore.'
                : 'Ask your school Administrator to initialize this class and assign it to your teacher profile.'}
            </p>
            {isAdmin && (
              <button
                type="button"
                disabled={initializingClasses}
                onClick={() => void handleInitializeSingleGrade()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <FolderPlus className="w-4 h-4" />
                Initialize Class {formatGradeOrdinal(selectedGrade)}
              </button>
            )}
          </div>
        ) : !isTeacherAuthorizedForClass ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              Not Assigned to Class {formatGradeOrdinal(selectedGrade)}
            </p>
            <p className="text-xs text-slate-500">
              Your teacher profile is only authorized to view and manage classes assigned to you by the Administrator.
            </p>
          </div>
        ) : (
          <div>
            <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={`Search Class ${formatGradeOrdinal(selectedGrade)} students...`}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <span className="text-xs text-slate-500 font-mono">
                Showing {classStudents.length} student{classStudents.length === 1 ? '' : 's'}
              </span>
            </div>

            {classStudents.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">
                  No students saved in Class {formatGradeOrdinal(selectedGrade)} yet.
                </p>
                <p className="text-xs text-slate-500">
                  Click &quot;Import Students from Picture / File&quot; above to upload a student register photo or Excel/CSV file.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3 w-24">Roll No</th>
                      <th className="px-4 py-3">Student Name</th>
                      <th className="px-4 py-3">Father&apos;s Name</th>
                      <th className="px-4 py-3">Admission No</th>
                      <th className="px-4 py-3">Portal Username</th>
                      {onOpenStudentLogin && <th className="px-4 py-3 text-right">Login</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {classStudents.map((stu) => (
                      <tr key={stu.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                          {stu.rollNo}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {stu.fullName}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {stu.guardianName || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          {stu.admissionNo}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {stu.portalUsername || '—'}
                        </td>
                        {onOpenStudentLogin && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenStudentLogin(stu)}
                              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                            >
                              Credentials
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
