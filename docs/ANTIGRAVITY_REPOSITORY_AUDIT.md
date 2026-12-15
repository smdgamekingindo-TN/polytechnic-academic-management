# PAMS — Antigravity Repository Audit

**Audit Date:** 2026-12-14  
**Repository:** `polytechnic-academic-management` (`main`)  
**Audited By:** Antigravity (Lead Architect / Full-Stack Engineer)

---

## 1. Current Architecture

### Frontend (`apps/mobile`)
- **Framework:** Flutter / Dart (`sdk: >=3.4.0 <4.0.0`), targeting Android, Windows desktop, and Linux desktop from one shared codebase.
- **Adaptive Navigation Shell (`PamsWorkspaceShell`):** Responsive `NavigationRail` on desktop/wide screens (`>= 840px`), `NavigationBar` with automatic "More" overflow sheet on mobile (`< 840px`), global offline sync status banner, and role-aware destinations (`ADMIN`, `HOD`, `TEACHER`).
- **Local Storage:** SQLite via `sqflite` (Android) and `sqflite_common_ffi` (Windows/Linux desktop):
  - `pams_attendance.db` (`AttendanceDraftStore`, v4) — drafts, roster/assignment/session-history caches, durable outbox.
  - `pams_marks.db` (`MarksDraftStore`, v3) — drafts, assessment/roster caches, durable outbox.
  - `pams_cache.db` (`OfflineCacheStore`, v1) — account-scoped offline cache for timetables, curriculum/syllabus, question bank, question papers, and resources.
- **Session Storage:** `flutter_secure_storage` via `AuthSessionStore` + `SessionController` (single-flight refresh token rotation for `ADMIN`, `HOD`, `TEACHER`).
- **Exports:** Pure-Dart PDF 1.4 generator (`PdfExportHelper`) and CSV/file export saving to the user's `Downloads`/`Documents` directory (with `Directory.systemTemp` fallback) across Android, Windows, and Linux.

### Backend (`services/api`)
- **Runtime:** Node.js (`>=22`), Express 5, TypeScript (strict), Zod validation, Helmet, express-rate-limit, Argon2 password hashing, `jose` JWT tokens.
- **Database:** PostgreSQL with Prisma ORM (`^6.19.0`), 20 migrations in `services/api/prisma/migrations/`.
- **API Versioning:** Mounted under `/api/v1` in `services/api/src/app.ts` across 25 route modules.
- **Resource Storage:** Google Drive API v3 (`services/api/src/resources/google-drive.ts`) via server-side OAuth 2.0 refresh token and private root folder (with explicit `RESOURCE_STORAGE_PROVIDER=local` override for local dev/testing only).
- **Test Baseline:** `services/api` passes `tsc --noEmit`, `prisma validate`, `vitest run`, and `tsc` build.

### CI/CD (`.github/workflows/ci.yml`)
- **Mobile job:** `flutter pub get`, `dart format .`, `flutter analyze`, `flutter test`, `flutter create --platforms=android`, `apply_branding.sh`, `flutter build apk --debug`.
- **Desktop job:** Linux (`ubuntu-latest`) and Windows (`windows-latest`) release builds via `flutter create --platforms=linux,windows` and `apply_branding.sh`.
- **API job:** PostgreSQL 16 service, `db:validate`, `db:generate`, `db:migrate:deploy`, `typecheck`, `test`, `build`.

---

## 2. Actual Implemented Features (Status Classification)

Legend:
- **Complete and verified**: DB + API + Auth + Flutter UI (Android/Windows/Linux) + tests.
- **Implemented but incomplete**: Works partially across layers, missing key workflows or platform parity.
- **Backend only**: DB + API + API tests exist, no Flutter UI.
- **Not implemented**: Missing across DB, API, and Flutter UI.

| Feature Area | Classification | Actual Findings |
|---|---|---|
| **Authentication & Token Lifecycle** | **Complete and verified** | API (`/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/users`, `/auth/me`) and Flutter `SignInScreen` / `SessionController` / `AuthSessionStore` support `ADMIN`, `HOD`, and `TEACHER` with single-flight refresh rotation. |
| **College & Academic Structure Setup (Phase A)** | **Complete and verified** | DB + API + Flutter `CollegeManagementScreen`: College policy & academic calendar, Branches, Academic Years, Semesters, Sections, Students, Teachers, Subjects, Teaching Assignments, Rooms/Labs (capacity & equipment), and User provisioning. |
| **Bulk Import & Export (CSV)** | **Complete and verified** | API `POST /imports/students`, `POST /imports/teachers`, `GET /exports/students`, `GET /exports/teachers` + Flutter CSV parser (`CsvHelper`), column mapping preview, duplicate detection, and export. |
| **Attendance Management (Phase B)** | **Complete and verified** | Offline-first SQLite drafts, outbox, `clientRequestId` idempotency, session history cache, foreground recovery, sync queue review UI, record correction with reason, and `AttendanceAnalyticsScreen` (subject-wise/monthly summaries, student history, shortage identification). |
| **Marks Management (Phase C)** | **Complete and verified** | Assessments (total & question-wise marks), `PUT /assessments/:id/marks` with idempotency + concurrent conflict detection, `POST /assessments/:id/finalize` (Admin/HOD), `MarkCorrection` audit history, offline drafts/outbox/conflict review, missing-marks filter, and CSV export. |
| **Timetable Management (Phase D)** | **Complete and verified** | DB + API + Flutter `TimetableScreen`: Working days, period/break slots, rooms/labs, unavailability, requirements, automatic generation with constraint explanations, manual editing, validation, version history, publishing, offline cache, and CSV/PDF export. |
| **Question Paper Generator (Phase E)** | **Complete and verified** | DB + API + Flutter `QuestionPapersScreen`: Curriculum/units/topics authoring, Course Outcomes (CO), Question Bank (MCQ/SHORT/LONG), Paper Patterns, manual authoring, server-side Gemini AI generation (no difficulty selector, no answer key), versioning, optional HOD approval, offline cache, and TXT/PDF export. |
| **Shared Academic Resources (Phase F)** | **Complete and verified** | DB + API (Google Drive API v3 private folder via server-side OAuth 2.0 refresh token, resumable upload, authenticated download proxy, soft delete + audit events; explicit `RESOURCE_STORAGE_PROVIDER=local` dev override) + Flutter `ResourcesScreen` (upload, search, filter, download, retry/delete, offline cache). |
| **Practical & Examination Allocation (Phase G)** | **Complete and verified** | DB + API + Flutter `AllocationsScreen`: Practical batch/lab/instructor allocation with capacity & equipment checks, exam sessions, room seating allocation with conflict detection, and CSV/PDF export. |
| **Reports & Analytics (Phase H)** | **Complete and verified** | DB + API + Flutter `ReportsScreen`: Section Attendance, Subject Marks, Student Academic Detail, CO Attainment (from question-wise marks), Faculty Workload, and Semester Summary reports, each with CSV and PDF export. |
| **Offline Academic Calculators** | **Complete and verified** | `AcademicCalculatorsScreen` + `AcademicCalculations` for offline marks percentage/weighted calculations and attendance target/allowance calculations. |

---

## 3. Remaining Non-Code / Production Rollout Items

- **College Policy Sign-off & Staging Pilot:** Confirm college-specific rules (attendance shortage threshold, exam categories, internal assessment weightages) with institution stakeholders during staging rollout.
- **Production Hosting & Backup Drill:** Configure production PostgreSQL backups, TLS termination, monitoring/alerting, and run a restore drill before go-live (Phase 11 in `docs/PROJECT_TODO.md`).
- **Live E2E Smoke Test:** Execute end-to-end tests against a live PostgreSQL + API instance in staging with synthetic college data.
