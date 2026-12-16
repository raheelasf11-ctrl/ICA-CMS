import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export async function seedSampleSchoolData(adminUid: string, adminEmail: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    const ts = serverTimestamp();

    // 1. School settings (general & visibility)
    batch.set(doc(db, 'school_settings', 'general'), {
      settingType: 'general',
      schoolName: 'ICA SECONDARY SCHOOL',
      tagline: 'Committed to Excellence in Education · Grades 1 to 10',
      academicYear: '2026-2027',
      address: '420 Scholar Avenue, Cambridge District',
      phone: '+1 (555) 482-9100',
      email: adminEmail,
      updatedBy: adminUid,
      createdAt: ts,
      updatedAt: ts,
    });

    batch.set(doc(db, 'school_settings', 'visibility'), {
      settingType: 'visibility',
      showWeeklyDiary: true,
      showQuestionPapers: true,
      showTestResults: true,
      showProgressReports: true,
      showAttendance: true,
      showTimetable: true,
      showStudyMaterials: true,
      showNotices: true,
      updatedBy: adminUid,
      createdAt: ts,
      updatedAt: ts,
    });

    // 2. Academic Sessions
    batch.set(doc(db, 'academic_sessions', 'sess_2026_2027'), {
      name: '2026-2027',
      startDate: '2026-08-15',
      endDate: '2027-05-30',
      isCurrent: true,
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
    });

    // 3. Teachers
    const teachers = [
      {
        id: 'tch_eleanor',
        fullName: 'Dr. Eleanor Vance',
        employeeCode: 'TCH-101',
        email: 'eleanor.vance@oakridge.edu',
        phone: '+1 555-310-1001',
        qualification: 'Ph.D. Mathematics',
        specialization: 'Mathematics & Statistics',
        assignedClassIds: ['cls_grade_8a', 'cls_grade_10a'],
        assignedSubjectIds: ['sub_math_8a', 'sub_math_10a'],
        joinDate: '2022-08-01',
        status: 'active',
      },
      {
        id: 'tch_marcus',
        fullName: 'Prof. Marcus Sterling',
        employeeCode: 'TCH-102',
        email: 'marcus.sterling@oakridge.edu',
        phone: '+1 555-310-1002',
        qualification: 'M.Sc. Physics',
        specialization: 'Physical Sciences',
        assignedClassIds: ['cls_grade_8a', 'cls_grade_10a'],
        assignedSubjectIds: ['sub_sci_8a', 'sub_phys_10a'],
        joinDate: '2023-01-15',
        status: 'active',
      },
      {
        id: 'tch_claire',
        fullName: 'Ms. Claire Bennett',
        employeeCode: 'TCH-103',
        email: 'claire.bennett@oakridge.edu',
        phone: '+1 555-310-1003',
        qualification: 'M.A. English Literature',
        specialization: 'English & Humanities',
        assignedClassIds: ['cls_grade_5a', 'cls_grade_8a'],
        assignedSubjectIds: ['sub_eng_5a', 'sub_eng_8a'],
        joinDate: '2021-09-01',
        status: 'active',
      },
    ];

    teachers.forEach((t) => {
      batch.set(doc(db, 'teachers', t.id), { ...t, createdAt: ts, updatedAt: ts });
      batch.set(doc(db, 'role_bindings', `bind_${t.id}`), {
        email: t.email,
        role: 'TEACHER',
        linkedEntityId: t.id,
        assignedClassIds: t.assignedClassIds,
        classId: '',
        portalUsername: t.employeeCode.toLowerCase(),
        accessCode: 'TCH-2026',
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      });
    });

    // 4. Classes (Grades 1, 5, 8, 10 ready as realistic sample)
    const classes = [
      { id: 'cls_grade_5a', name: 'Grade 5', gradeLevel: 5, section: 'A', roomNumber: 'Room 201', classTeacherId: 'tch_claire', classTeacherName: 'Ms. Claire Bennett', capacity: 32, sessionId: 'sess_2026_2027' },
      { id: 'cls_grade_8a', name: 'Grade 8', gradeLevel: 8, section: 'A', roomNumber: 'Room 304', classTeacherId: 'tch_eleanor', classTeacherName: 'Dr. Eleanor Vance', capacity: 35, sessionId: 'sess_2026_2027' },
      { id: 'cls_grade_10a', name: 'Grade 10', gradeLevel: 10, section: 'A', roomNumber: 'Room 402', classTeacherId: 'tch_marcus', classTeacherName: 'Prof. Marcus Sterling', capacity: 30, sessionId: 'sess_2026_2027' },
    ];
    classes.forEach((c) => batch.set(doc(db, 'classes', c.id), { ...c, createdAt: ts, updatedAt: ts }));

    // 5. Subjects
    const subjects = [
      { id: 'sub_eng_5a', name: 'English Literature', code: 'ENG-501', classId: 'cls_grade_5a', className: 'Grade 5 - A', teacherId: 'tch_claire', teacherName: 'Ms. Claire Bennett', weeklyPeriods: 5 },
      { id: 'sub_math_8a', name: 'Algebra & Geometry', code: 'MTH-801', classId: 'cls_grade_8a', className: 'Grade 8 - A', teacherId: 'tch_eleanor', teacherName: 'Dr. Eleanor Vance', weeklyPeriods: 6 },
      { id: 'sub_sci_8a', name: 'General Science', code: 'SCI-802', classId: 'cls_grade_8a', className: 'Grade 8 - A', teacherId: 'tch_marcus', teacherName: 'Prof. Marcus Sterling', weeklyPeriods: 5 },
      { id: 'sub_eng_8a', name: 'English Language', code: 'ENG-803', classId: 'cls_grade_8a', className: 'Grade 8 - A', teacherId: 'tch_claire', teacherName: 'Ms. Claire Bennett', weeklyPeriods: 5 },
      { id: 'sub_math_10a', name: 'Advanced Mathematics', code: 'MTH-1001', classId: 'cls_grade_10a', className: 'Grade 10 - A', teacherId: 'tch_eleanor', teacherName: 'Dr. Eleanor Vance', weeklyPeriods: 6 },
      { id: 'sub_phys_10a', name: 'Physics', code: 'PHY-1002', classId: 'cls_grade_10a', className: 'Grade 10 - A', teacherId: 'tch_marcus', teacherName: 'Prof. Marcus Sterling', weeklyPeriods: 5 },
    ];
    subjects.forEach((s) => batch.set(doc(db, 'subjects', s.id), { ...s, createdAt: ts, updatedAt: ts }));

    // 6. Students
    const students = [
      { id: 'stu_aarav', fullName: 'Aarav Patel', admissionNo: 'ADM-2026-001', rollNo: '01', classId: 'cls_grade_8a', className: 'Grade 8', section: 'A', guardianName: 'Rajesh Patel', guardianPhone: '+1 555-701-1101', email: 'aarav.patel@student.oakridge.edu', portalUsername: 'aarav.001', dateOfBirth: '2012-04-12', gender: 'Male', status: 'active' },
      { id: 'stu_sophia', fullName: 'Sophia Lin', admissionNo: 'ADM-2026-002', rollNo: '02', classId: 'cls_grade_8a', className: 'Grade 8', section: 'A', guardianName: 'David Lin', guardianPhone: '+1 555-701-1102', email: 'sophia.lin@student.oakridge.edu', portalUsername: 'sophia.002', dateOfBirth: '2012-09-21', gender: 'Female', status: 'active' },
      { id: 'stu_liam', fullName: 'Liam OConnor', admissionNo: 'ADM-2026-003', rollNo: '03', classId: 'cls_grade_8a', className: 'Grade 8', section: 'A', guardianName: 'Sarah OConnor', guardianPhone: '+1 555-701-1103', email: 'liam.oconnor@student.oakridge.edu', portalUsername: 'liam.003', dateOfBirth: '2012-02-05', gender: 'Male', status: 'active' },
      { id: 'stu_maya', fullName: 'Maya Hassan', admissionNo: 'ADM-2026-004', rollNo: '01', classId: 'cls_grade_10a', className: 'Grade 10', section: 'A', guardianName: 'Tariq Hassan', guardianPhone: '+1 555-701-1104', email: 'maya.hassan@student.oakridge.edu', portalUsername: 'maya.004', dateOfBirth: '2010-11-18', gender: 'Female', status: 'active' },
      { id: 'stu_ethan', fullName: 'Ethan Brooks', admissionNo: 'ADM-2026-005', rollNo: '01', classId: 'cls_grade_5a', className: 'Grade 5', section: 'A', guardianName: 'Laura Brooks', guardianPhone: '+1 555-701-1105', email: 'ethan.brooks@student.oakridge.edu', portalUsername: 'ethan.005', dateOfBirth: '2015-07-03', gender: 'Male', status: 'active' },
    ];
    students.forEach((st) => {
      batch.set(doc(db, 'students', st.id), { ...st, createdAt: ts, updatedAt: ts });
      batch.set(doc(db, 'role_bindings', `bind_${st.id}`), {
        email: st.email,
        role: 'STUDENT',
        linkedEntityId: st.id,
        assignedClassIds: [],
        classId: st.classId,
        portalUsername: st.portalUsername,
        accessCode: 'STU-2026',
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      });
    });

    // 7. Attendance (recent dates)
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    const attEntries = [
      { id: 'att_1', studentId: 'stu_aarav', studentName: 'Aarav Patel', rollNo: '01', classId: 'cls_grade_8a', status: 'Present', remarks: '' },
      { id: 'att_2', studentId: 'stu_sophia', studentName: 'Sophia Lin', rollNo: '02', classId: 'cls_grade_8a', status: 'Present', remarks: '' },
      { id: 'att_3', studentId: 'stu_liam', studentName: 'Liam OConnor', rollNo: '03', classId: 'cls_grade_8a', status: 'Leave', remarks: 'Medical appointment' },
      { id: 'att_4', studentId: 'stu_maya', studentName: 'Maya Hassan', rollNo: '01', classId: 'cls_grade_10a', status: 'Present', remarks: '' },
    ];
    attEntries.forEach((a) =>
      batch.set(doc(db, 'attendance', a.id), {
        ...a,
        date: today,
        month,
        markedBy: 'tch_eleanor',
        markedByName: 'Dr. Eleanor Vance',
        createdAt: ts,
        updatedAt: ts,
      }),
    );

    // 8. Weekly Diaries
    batch.set(doc(db, 'weekly_diaries', 'diary_sample_1'), {
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      teacherId: 'tch_eleanor',
      teacherName: 'Dr. Eleanor Vance',
      weekLabel: 'Week 14 · December 2026',
      date: today,
      topicsCovered: 'Linear equations in two variables and slope-intercept graphing.',
      classwork: 'Solved Exercise 4.2 questions 1 to 8 on graph paper.',
      homework: 'Complete Worksheet 4B (problems 1–12) and verify intercepts.',
      upcomingTopics: 'Simultaneous linear equations by elimination method.',
      submissionDate: '2026-12-20',
      published: true,
      createdAt: ts,
      updatedAt: ts,
    });

    // 9. Question Paper
    batch.set(doc(db, 'question_papers', 'paper_sample_1'), {
      title: 'Monthly Mathematics Assessment — Linear Algebra',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      chapter: 'Chapter 4: Linear Equations',
      examType: 'Monthly',
      examDate: '2026-12-22',
      durationMinutes: 60,
      totalMarks: 25,
      mcqs: [
        {
          question: 'What is the slope of the line y = 3x - 5?',
          options: ['3', '-5', '5', '-3'],
          correctIndex: 0,
          marks: 2,
        },
        {
          question: 'Which point lies on the line x + y = 7?',
          options: ['(2, 4)', '(3, 4)', '(1, 5)', '(4, 4)'],
          correctIndex: 1,
          marks: 2,
        },
      ],
      shortQuestions: [
        { question: 'Find the x-intercept and y-intercept of 2x + 3y = 12.', marks: 5 },
        { question: 'Solve for x: 4(x - 2) = 2x + 10.', marks: 6 },
      ],
      longQuestions: [
        { question: 'Plot the equations y = 2x + 1 and y = -x + 7 on the same grid and determine their point of intersection.', marks: 10 },
      ],
      instructions: 'Show all algebraic steps clearly. Calculators are permitted for verification only.',
      status: 'published',
      teacherId: 'tch_eleanor',
      teacherName: 'Dr. Eleanor Vance',
      createdAt: ts,
      updatedAt: ts,
    });

    // 10. Tests & Marks
    batch.set(doc(db, 'tests', 'test_sample_1'), {
      title: 'Weekly Quiz: Linear Equations',
      testType: 'Weekly',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      chapter: 'Chapter 4: Linear Equations',
      testDate: '2026-12-21',
      totalMarks: 25,
      passingMarks: 10,
      published: true,
      teacherId: 'tch_eleanor',
      teacherName: 'Dr. Eleanor Vance',
      createdAt: ts,
      updatedAt: ts,
    });

    const marks = [
      { id: 'mrk_1', studentId: 'stu_aarav', studentName: 'Aarav Patel', rollNo: '01', obtainedMarks: 23, percentage: 92, grade: 'A+', remarks: 'Outstanding accuracy' },
      { id: 'mrk_2', studentId: 'stu_sophia', studentName: 'Sophia Lin', rollNo: '02', obtainedMarks: 21, percentage: 84, grade: 'A', remarks: 'Clear working steps' },
      { id: 'mrk_3', studentId: 'stu_liam', studentName: 'Liam OConnor', rollNo: '03', obtainedMarks: 18, percentage: 72, grade: 'B', remarks: 'Good effort; review graphing' },
    ];
    marks.forEach((m) =>
      batch.set(doc(db, 'marks', m.id), {
        ...m,
        testId: 'test_sample_1',
        testTitle: 'Weekly Quiz: Linear Equations',
        testType: 'Weekly',
        testDate: '2026-12-21',
        classId: 'cls_grade_8a',
        className: 'Grade 8 - A',
        subjectId: 'sub_math_8a',
        subjectName: 'Algebra & Geometry',
        totalMarks: 25,
        published: true,
        teacherId: 'tch_eleanor',
        createdAt: ts,
        updatedAt: ts,
      }),
    );

    // 11. Result Summary & Report
    batch.set(doc(db, 'results', 'res_aarav_t1'), {
      title: 'First Term Academic Transcript',
      term: 'Term 1 · 2026',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      studentId: 'stu_aarav',
      studentName: 'Aarav Patel',
      rollNo: '01',
      subjectBreakdown: [
        { subjectName: 'Algebra & Geometry', obtained: 92, max: 100, grade: 'A+' },
        { subjectName: 'General Science', obtained: 88, max: 100, grade: 'A' },
        { subjectName: 'English Language', obtained: 85, max: 100, grade: 'A' },
      ],
      totalObtained: 265,
      totalMax: 300,
      percentage: 88.3,
      grade: 'A',
      remarks: 'Demonstrates strong analytical reasoning and consistent classroom participation.',
      published: true,
      generatedBy: adminUid,
      createdAt: ts,
      updatedAt: ts,
    });

    batch.set(doc(db, 'reports', 'rep_sample_1'), {
      reportType: 'Individual Student',
      title: 'Mid-Term Progress & Attendance Summary',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      studentId: 'stu_aarav',
      studentName: 'Aarav Patel',
      periodLabel: 'December 2026',
      summaryText: 'Student maintains 100% attendance this month and ranks in the top decile for Algebra & Geometry.',
      summaryStats: {
        obtainedMarks: 265,
        totalMarks: 300,
        percentage: 88.3,
        attendanceRate: 98,
        grade: 'A',
      },
      teacherRemarks: 'Keep up the dedicated focus ahead of winter assessments.',
      published: true,
      generatedBy: 'tch_eleanor',
      generatedByName: 'Dr. Eleanor Vance',
      createdAt: ts,
      updatedAt: ts,
    });

    // 12. Timetables
    const timetableRows = [
      { id: 'tt_1', classId: 'cls_grade_8a', className: 'Grade 8 - A', dayOfWeek: 'Monday', periodNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: 'sub_math_8a', subjectName: 'Algebra & Geometry', teacherId: 'tch_eleanor', teacherName: 'Dr. Eleanor Vance', roomNumber: 'Room 304' },
      { id: 'tt_2', classId: 'cls_grade_8a', className: 'Grade 8 - A', dayOfWeek: 'Monday', periodNumber: 2, startTime: '09:20', endTime: '10:05', subjectId: 'sub_sci_8a', subjectName: 'General Science', teacherId: 'tch_marcus', teacherName: 'Prof. Marcus Sterling', roomNumber: 'Lab 2' },
      { id: 'tt_3', classId: 'cls_grade_8a', className: 'Grade 8 - A', dayOfWeek: 'Tuesday', periodNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: 'sub_eng_8a', subjectName: 'English Language', teacherId: 'tch_claire', teacherName: 'Ms. Claire Bennett', roomNumber: 'Room 304' },
      { id: 'tt_4', classId: 'cls_grade_8a', className: 'Grade 8 - A', dayOfWeek: 'Wednesday', periodNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: 'sub_math_8a', subjectName: 'Algebra & Geometry', teacherId: 'tch_eleanor', teacherName: 'Dr. Eleanor Vance', roomNumber: 'Room 304' },
    ];
    timetableRows.forEach((row) => batch.set(doc(db, 'timetables', row.id), { ...row, createdAt: ts, updatedAt: ts }));

    // 13. Notices
    const notices = [
      {
        id: 'not_1',
        title: 'Winter Examination Schedule Published',
        category: 'Exam Schedule',
        content: 'Monthly and mid-term assessments for Grades 1 to 10 begin December 21. Students must arrive 15 minutes prior to their scheduled exam hall slot.',
        targetAudience: 'All',
        targetClassId: '',
        targetClassName: 'All Classes',
        eventDate: '2026-12-21',
        published: true,
        authorId: adminUid,
        authorName: 'School Administration',
        authorRole: 'ADMIN',
      },
      {
        id: 'not_2',
        title: 'Grade 8 Science Lab Safety Briefing',
        category: 'Instruction',
        content: 'All Grade 8 Section A students should bring their lab notebooks and safety coats for Thursday practical evaluations.',
        targetAudience: 'Class',
        targetClassId: 'cls_grade_8a',
        targetClassName: 'Grade 8 - A',
        eventDate: '2026-12-19',
        published: true,
        authorId: adminUid,
        authorName: 'Prof. Marcus Sterling',
        authorRole: 'ADMIN',
      },
    ];
    notices.forEach((n) => batch.set(doc(db, 'notices', n.id), { ...n, createdAt: ts, updatedAt: ts }));

    // 14. Study Materials
    batch.set(doc(db, 'study_materials', 'mat_sample_1'), {
      title: 'Linear Equations Formula & Graph Guide',
      materialType: 'PDF Notes',
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      chapter: 'Chapter 4: Linear Equations',
      description: 'Comprehensive revision sheet covering slope-intercept form, standard form, and worked coordinate plotting examples.',
      fileName: 'Linear_Equations_Revision_Notes.pdf',
      fileSizeLabel: '245 KB',
      externalUrl: '',
      contentPreview: '1. Slope-Intercept Form: y = mx + c where m is gradient and c is y-intercept.\n2. Standard Form: Ax + By = C.\n3. Parallel lines share identical slopes (m1 = m2).\n4. Perpendicular lines satisfy m1 * m2 = -1.',
      published: true,
      teacherId: 'tch_eleanor',
      teacherName: 'Dr. Eleanor Vance',
      createdAt: ts,
      updatedAt: ts,
    });

    // 15. Lesson Plans
    batch.set(doc(db, 'lesson_plans', 'plan_sample_1'), {
      classId: 'cls_grade_8a',
      className: 'Grade 8 - A',
      subjectId: 'sub_math_8a',
      subjectName: 'Algebra & Geometry',
      chapter: 'Chapter 4: Linear Equations',
      topic: 'Graphical Solution of Simultaneous Linear Equations',
      objectives: 'Students will plot two linear equations on the Cartesian plane and interpret intersection points.',
      activities: 'Guided board demonstration followed by paired graph-paper plotting challenge.',
      assignments: 'Workbook Exercise 4.3 Problems 1 to 6.',
      plannedDate: '2026-12-18',
      status: 'Pending',
      teacherId: 'tch_eleanor',
      teacherName: 'Dr. Eleanor Vance',
      createdAt: ts,
      updatedAt: ts,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_sample_school_data');
  }
}
