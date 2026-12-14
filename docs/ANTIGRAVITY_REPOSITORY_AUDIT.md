# PAMS — Antigravity Repository Audit

**Audit Date:** 2026-12-14  
**Repository:** `polytechnic-academic-management` (`main` @ `a0ff4a3`)  
**Audited By:** Antigravity (Lead Architect / Full-Stack Engineer)

---

## 1. Current Architecture

### Frontend (`apps/mobile`)
- **Framework:** Flutter / Dart (`sdk: >=3.4.0 <4.0.0`), targeting Android, Windows desktop, and Linux desktop from one codebase.
- **Local Storage:** SQLite via `sqflite` (Android) and `sqflite_common_ffi` (Windows/Linux desktop). Separate SQLite databases: `pams_attendance.db` (`AttendanceDraftStore`, v4) and `pams_marks.db` (`MarksDraftStore`, v3).
- **Session Storage:** `flutter_secure_storage` via `AuthSessionStore` + `SessionController` (single-flight refresh token rotation).
- **UI Structure:** `main.dart` (1,660 lines) contains `PamsApp`, `PamsApi`, `PamsHomePage`, `SignInScreen`, `AttendanceHome`, and `RegisterScreen`. Separate files exist for `MarksHomeScreen`, `AcademicCalculatorsScreen`, `AttendanceDraftStore`, `MarksDraftStore`, `AuthSessionStore`, `SessionController`, `AcademicCalculations`, and `PamsTheme`.
- **Legacy/Secondary Web Client (`apps/web`):** React + Vite + TypeScript client with panels for Academic Structure, College Setup, College Import, Attendance, Marks, Reports, and AI Settings. Per product direction, **there is no separate web dashboard requirement**; the Flutter app (Android + Windows + Linux) is the primary user-facing product.

### Backend (`services/api`)
- **Runtime:** Node.js (`>=22`), Express 5, TypeScript (strict), Zod validation, Helmet, express-rate-limit, Argon2 password hashing, `jose` JWT tokens.
- **Database:** PostgreSQL with Prisma ORM (`^6.19.0`), 15 existing migrations in `services/api/prisma/migrations/`.
- **API Versioning:** Mounted under `/api/v1` in `services/api/src/app.ts` with 22 route modules.
- **Test Baseline:** `services/api` passes `tsc --noEmit` and `vitest run` (29 test files, 171 tests passing).

### CI/CD (`.github/workflows/ci.yml`)
- **Mobile job:** `flutter pub get`, `dart format .`, `flutter analyze`, `flutter test`, `flutter create --platforms=android`, `apply_branding.sh`, `flutter build apk --debug`.
- **Desktop job:** Linux (`ubuntu-latest`) and Windows (`windows-latest`) release builds via `flutter create --platforms=linux,windows` and `apply_branding.sh`.
- **API job:** PostgreSQL 16 service, `db:validate`, `db:generate`, `db:migrate:deploy`, `typecheck`, `test`, `build`.
- **Web job:** `typecheck`, `test`, `build`.

---

## 2. Actual Implemented Features (Status Classification)

Legend:
- **Complete and verified**: DB + API + Auth + Flutter UI (Android/Windows/Linux) + tests.
- **Implemented but incomplete**: Works partially across layers, missing key workflows or platform parity.
- **Backend only**: DB + API + API tests exist, no Flutter UI.
- **UI only**: Local/offline UI exists without backend integration.
- **Not implemented**: Missing across DB, API, and Flutter UI.
- **Broken**: Present but fails or blocks intended usage.

| Feature Area | Classification | Actual Findings |
|---|---|---|
| **Authentication & Token Lifecycle** | **Implemented but incomplete** | API (`/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/users`, `/auth/me`) is complete. Flutter `SignInScreen`, `SessionController`, and `PamsHomePage` **hard-reject `ADMIN` and `HOD` roles** (`role != 'TEACHER'`), blocking Admin/HOD from using the Flutter app. |
| **College & Academic Structure Setup** | **Backend only** | API & Prisma have `College`, `Branch`, `AcademicYear`, `Semester`, `Section`, `Student`, `Enrollment`, `Teacher`, `Subject`, `TeachingAssignment`. Zero Flutter screens exist. |
| **Bulk Import & Export (CSV/Excel)** | **Backend only** | API has `POST /imports/students` and `POST /imports/teachers` (`routes/imports.ts`). No export endpoints; zero Flutter UI. |
| **Attendance Management (Teacher)** | **Implemented but incomplete** | Offline-first SQLite drafts, outbox, idempotency (`clientRequestId`), session history cache, foreground recovery, queue review UI, and record correction (`PATCH /attendance-records/:recordId`) work in Flutter + API. Missing: monthly/subject-wise summaries in Flutter, shortage identification, student attendance history view, bulk "mark all present/absent" polish. |
| **Marks Management** | **Implemented but incomplete** | API has assessments, `PUT /assessments/:id/marks` with `clientRequestId` idempotency + concurrent conflict detection, `POST /assessments/:id/finalize` (Admin/HOD), `MarkCorrection` audit table. Flutter `MarksHomeScreen` supports creating assessments, offline drafts, outbox sync, and conflict review. Missing in Flutter: assessment finalization UI, audited mark correction UI, missing-marks filter, student/subject reports, export, configurable calculation formulas. |
| **Offline Academic Calculators** | **Complete and verified** (standalone) | `AcademicCalculatorsScreen` + `AcademicCalculations` provide offline marks percentage/weighted calculation and attendance target/allowance calculation with unit tests. |
| **Timetable Management** | **Backend only** | API & Prisma have `Room`, `ScheduleDay`, `PeriodSlot`, `TimetableRequirement`, `TimetableUnavailability`, `TimetableVersion`, `TimetableEntry`, `TimetableLifecycleEvent`, automatic generator engine, validation, and lifecycle transitions. Zero Flutter UI; no PDF/print export. |
| **Curriculum & Syllabus Hierarchy** | **Backend only** | API & Prisma have `Curriculum`, `CurriculumBatch`, `CurriculumBranch`, `CurriculumSubject`, `CurriculumUnit`, `CurriculumTopic`. Zero Flutter UI. |
| **Shared Academic Resources** | **Backend only** (incomplete storage) | API & Prisma have `AcademicResource` (`GET /resources`, `POST /resources/upload`, `POST /resources/:id/complete`, `GET /resources/:id/download`). Requires external Supabase storage env vars (`SUPABASE_URL`, etc.) with no local/disk fallback; `POST /resources/upload` excludes `HOD` role (`requireRoles('ADMIN', 'TEACHER')`). Zero Flutter UI. |
| **Gemini AI Configuration** | **Backend only** | API & Prisma have `CollegeAiConfiguration` (`/admin/ai-configuration`, encrypted API key storage, connection test). Zero Flutter UI. |
| **Question Paper Generator & Question Bank** | **Not implemented** | No Prisma models, no API routes, no Gemini paper generation service, no Course Outcome (CO) mapping, no paper patterns, no Flutter UI. |
| **Practical & Examination Allocation** | **Not implemented** | No Prisma models, no API routes, no Flutter UI for practical batch allocation or exam room/seating allocation. |
| **Reports & Analytics** | **Implemented but incomplete** (API minimal) | API has only `GET /reports/attendance-summary` (section-level). Missing marks reports, student academic reports, subject-wise/semester reports, faculty workload, timetable reports, exam reports, PDF/Excel export, and all Flutter report screens. |

---

## 3. Partially Implemented Features & Broken Workflows

1. **Multi-role Flutter Access (Broken for Admin & HOD):**
   - `apps/mobile/lib/main.dart` (lines 236, 252, 379) and `apps/mobile/lib/session_controller.dart` (line 107) explicitly reject any user whose `role != 'TEACHER'`.
   - Result: Admin and HOD users cannot log into the Flutter desktop or Android application at all.
2. **Marks Correction & Finalization Workflow (Broken end-to-end):**
   - `MarkCorrection` model exists in `schema.prisma`, and `saveMarks` in `services/api/src/marks/service.ts` supports `reason` for corrections, plus `POST /assessments/:id/finalize` exists.
   - However, Flutter `MarksHomeScreen` has no UI to finalize assessments (for Admin/HOD) or view correction audit history, and teachers cannot see why an assessment is locked.
3. **Resource Storage Dependency:**
   - `services/api/src/resources/service.ts` throws `Resource storage is not configured.` if `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, or `SUPABASE_STORAGE_BUCKET` are unset, making local/self-hosted deployments unable to upload/download resources without an optional local filesystem storage fallback.
4. **Classroom/Lab Equipment & Capacity:**
   - `Room` model has `capacity` and `equipment String[]`, and timetable configuration APIs exist, but there is no Flutter management UI.

---

## 4. Database and API Gaps

- **Missing Prisma Models:**
  - `CourseOutcome` (CO definitions per subject/curriculum subject).
  - `QuestionBankItem` (question text, type: MCQ/SHORT/LONG, marks, unit/topic/CO mapping, subject/curriculum link).
  - `PaperPattern` / `PaperPatternSection` (configurable mark distribution & question counts).
  - `QuestionPaper` / `QuestionPaperVersion` / `QuestionPaperItem` (generated/authored papers, version history, optional HOD approval status, no difficulty selector, no answer key).
  - `PracticalBatch` / `PracticalBatchAllocation` (lab, instructor, student group, capacity/equipment validation).
  - `ExamSchedule` / `ExamRoomAllocation` / `ExamSeatingAssignment` (exam rooms, student seating, conflict checks).
  - `CollegePolicy` / `AttendanceRule` / `MarksFormulaConfig` (configurable shortage threshold, exam types, assessment weightage/pass rules).
  - `AcademicCalendarEvent` (holidays, exam dates, working days).
- **Missing API Endpoints:**
  - Student/Teacher CSV/Excel export endpoints; User listing/role/branch-access management endpoints for Admin.
  - Attendance student-history, subject-wise summary, and shortage endpoints.
  - Marks student-wise/subject-wise report and CSV export endpoints; assessment configuration/deletion.
  - Question bank, CO mapping, paper patterns, Gemini-backed question paper generation, paper versioning/approval, and paper export.
  - Practical batch allocation and exam room/seating allocation endpoints.
  - Comprehensive reports & analytics endpoints (marks, student detail, faculty workload, timetable, exam).
  - Local disk storage fallback for `AcademicResource` when Supabase env vars are not provided.

---

## 5. Offline Synchronization Gaps

- Attendance and Marks each have solid SQLite draft + outbox + idempotency + conflict review implementations (`AttendanceDraftStore`, `MarksDraftStore`).
- **Missing across the rest of the app:**
  - No shared offline cache for Admin/HOD/Teacher reference data (branches, academic years, semesters, sections, subjects, rooms, timetables, resources).
  - No global connectivity/sync status banner or unified sync indicator across screens.
  - Attendance and Marks outboxes only sync on foreground resume or manual button press inside their respective screens; no unified sync coordinator.
  - Question bank / local paper drafts and timetable snapshots are not yet cached in SQLite for airplane-mode use.

---

## 6. UI/UX Gaps

- **No Adaptive Desktop/Mobile Shell:** `main.dart` uses a mobile-only single-column `Scaffold` with `AppBar` `IconButton`s. Windows and Linux desktops have wasted horizontal space and no `NavigationRail` / sidebar navigation.
- **Role-Based Navigation Missing:** No unified workspace shell adapting to `ADMIN`, `HOD`, and `TEACHER` roles.
- **Missing Modules in Flutter:**
  - College Setup & Academic Structure (Branches, Academic Years, Semesters, Sections, Students, Teachers, Subjects, Teaching Assignments, User Provisioning).
  - Bulk Import/Export wizard with column mapping and preview.
  - Timetable Setup, Generator, Viewer, Manual Editor, and PDF/Print Export.
  - Curriculum, Units/Topics, COs, Question Bank, and Question Paper Generator + AI Settings.
  - Shared Academic Resources library (upload, search, filter, preview, download).
  - Practical Batch & Exam Seating Allocation.
  - Reports & Analytics with PDF/CSV export.

---

## 7. Platform-Specific Problems

- **Android:** `apps/mobile/android/` is generated dynamically in CI via `flutter create --platforms=android --org edu.pams .` + `tool/apply_branding.sh`. File picker / export / printing packages must be cross-platform compatible (Android + Windows + Linux).
- **Windows & Linux Desktop:** `sqflite_common_ffi` is initialized in `main.dart`. Any new file I/O (CSV/PDF export, resource upload/download) must avoid Android-only plugins and work cleanly on Linux, Windows, and Android.
- **Local Environment Note:** Flutter SDK is not installed on the current build host; Flutter formatting, static analysis, unit/widget tests, and Android/Windows/Linux builds are verified via GitHub Actions CI.

---

## 8. Security and Authorization Gaps

1. **Flutter Role Lockout:** `SignInScreen` and `SessionController` hard-code `TEACHER`-only check instead of supporting `ADMIN`, `HOD`, and `TEACHER` with role-scoped UI.
2. **Resource Upload Role Gap:** `POST /api/v1/resources/upload` allows `ADMIN` and `TEACHER` but omits `HOD`.
3. **AI Key Protection:** Backend `CollegeAiConfiguration` properly encrypts the Gemini API key server-side and restricts `/admin/ai-configuration` to `ADMIN`. This must be preserved when adding question paper generation endpoints (teachers call generation endpoints without ever receiving the raw key).

---

## 9. Test Coverage Gaps

- **API (`services/api`):** 29 test files (171 tests) pass, covering existing routes. Missing tests for upcoming question paper generator, CO mapping, practical/exam allocation, expanded reports, and local resource storage.
- **Flutter (`apps/mobile`):** 6 test files covering `academic_calculations`, `attendance_draft_store`, `auth_session_store`, `marks_draft_store`, `session_controller`, and basic `widget_test`. Missing widget/integration tests for Admin/HOD auth, navigation shell, college management, timetable, question papers, resources, and reports.

---

## 10. Prioritized Implementation Roadmap

1. **Milestone 1 — Multi-Role Flutter Shell & Complete College Management (Phase A):**
   - Enable `ADMIN`, `HOD`, and `TEACHER` login in `SessionController` and `SignInScreen`.
   - Build responsive adaptive PAMS shell (`NavigationRail` on desktop/wide screens, `NavigationBar`/Drawer on mobile) with role-aware destinations.
   - Add API endpoints for user listing/management, college policy/calendar, and CSV/Excel export.
   - Implement complete Flutter College Management screens (College/Academic Calendar, Branches, Academic Years & Semesters, Sections, Students, Teachers, Subjects, Teaching Assignments, Rooms/Labs, Bulk CSV Import with preview/mapping & Export).
2. **Milestone 2 — Complete Attendance & Marks Workflows (Phases B & C):**
   - Enhance API & Flutter Attendance with student attendance history, subject-wise/monthly summaries, shortage identification, and configurable threshold.
   - Enhance API & Flutter Marks with configurable exam types/formulas, assessment finalization UI (Admin/HOD), audited mark correction UI, missing-marks filter, student/subject reports, and CSV export.
3. **Milestone 3 — Complete Timetable Management (Phase D):**
   - Build full Flutter Timetable module: Working Days & Period Slots, Rooms/Labs, Teacher/Section/Room Unavailability, Teaching Assignment Requirements, Automatic Timetable Generation with constraint failure explanations, Manual Editing, Validation, Version History & Publishing, and PDF/Print export.
4. **Milestone 4 — Question Paper Generator & Shared Academic Resources (Phases E & F):**
   - Add Prisma models + migrations + API + Flutter UI for Curriculum Units/Topics, Course Outcomes (CO), Question Bank, Paper Patterns, Manual Authoring, Google Gemini Online Paper Generation (using Admin-configured server key; no difficulty selector; no answer key), Paper Preview/Edit/Versioning/Optional HOD Approval, and PDF/Print export.
   - Complete Shared Academic Resources (fix HOD upload permission, add local disk storage fallback alongside Supabase, build Flutter Resource Library upload/search/filter/download/preview UI).
5. **Milestone 5 — Practical & Exam Allocation + Reports & Analytics (Phases G & H):**
   - Add Prisma models + migrations + API + Flutter UI for Practical Batch/Lab/Instructor Allocation and Exam Room/Seating Allocation with conflict detection and PDF/CSV export.
   - Build comprehensive Reports & Analytics (Attendance, Marks, Student Academic, Subject-wise, Semester, Faculty Workload, Timetable, Exam) with PDF/CSV export and data reconciliation tests.
