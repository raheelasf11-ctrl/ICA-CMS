# Security Specification & Payload-First Verification

## 1. Core Data Invariants
1. **Strict Role-Based Access Control (RBAC)**:
   - Only `raheelasf11@gmail.com` (verified email) or an Admin-promoted active `ADMIN` user in `/users/{uid}` holds administrative privileges.
   - `TEACHER` accounts may only mutate attendance, weekly diaries, question papers, tests, marks, results, reports, study materials, and lesson plans for classes explicitly listed in their `users/{uid}.assignedClassIds` array (managed exclusively by Admin).
   - `STUDENT` accounts are strictly read-only across all collections and may only read their own `students/{studentId}`, `attendance`, `marks`, `results`, published `reports`, and published `weekly_diaries`, `question_papers`, `tests`, `timetables`, `study_materials`, and `notices` scoped to their own `classId`.
2. **Self-Assignment Prevention**: Users creating `/users/{uid}` cannot assign themselves `ADMIN` or `TEACHER` roles unless matched against a valid, active `/role_bindings/{bindingId}` document created by an Admin whose `email` matches `request.auth.token.email`.
3. **PII Isolation**: Student guardian phone numbers, teacher phone numbers/emails, and user emails are never readable via blanket `isSignedIn()` queries.
4. **Strict Timestamp & Schema Integrity**: Every write checks `createdAt == request.time` on creation, `createdAt == existing().createdAt` and `updatedAt == request.time` on update, strict field allowlisting (`hasAll` + `hasOnly`), and string/array length limits.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation**: A student sends `{ role: "ADMIN", status: "active" }` to `/users/{studentUid}`.
2. **Shadow Field Injection**: A teacher creates a `weekly_diaries` document with an extra ghost field `{ isApprovedOverride: true }`.
3. **Unverified Email Spoof**: An unverified auth token (`email_verified: false`) attempts to read or write `/school_settings/general`.
4. **Student Marks Tampering**: A student attempts `update` on `/marks/{markId}` to change `obtainedMarks`.
5. **Student Attendance Tampering**: A student attempts `create` or `update` on `/attendance/{attendanceId}`.
6. **Cross-Class Teacher Write**: Teacher assigned only to `class_1a` attempts to write a `question_papers` or `marks` doc with `classId: "class_5b"`.
7. **Cross-Student PII Read**: Student A (`student_1`) attempts `get` on `/students/student_2` or `list` on `/marks` without filtering `studentId == "student_1"`.
8. **Blanket Notice/Diary Scrape**: Student attempts `list` on `/weekly_diaries` for unpublished drafts (`published: false`).
9. **1MB Resource Poisoning**: User attempts to write a 200KB string into `title` or an unvalidated 1.5KB document ID (`id.size() > 128`).
10. **Immutable Field Mutation**: Teacher attempts to change `createdAt` or `classId` during an update on `/lesson_plans/{planId}`.
11. **Teacher Timetable/Class Takeover**: Teacher attempts to create or delete a `/classes/{classId}` or `/timetables/{id}` document.
12. **Client-Spoofed Timestamp**: Client sends a past `createdAt` timestamp instead of `serverTimestamp()` (`request.time`).
