# Product Requirements Document (PRD)

**Product:** Polytechnic Academic Management System (PAMS)  
**Status:** Active product specification  
**Version:** 1.0  
**Clients:** Android mobile + Windows desktop + Linux desktop (one shared Flutter codebase)  
**Operating model:** Shared Express/PostgreSQL backend; offline-first local SQLite workflows with idempotent synchronization; Google Drive v3 private document storage; server-side Google Gemini AI

## 1. Problem statement

The college needs one unified system to maintain academic structure and records, create weekly timetables, prepare question papers with Course Outcome (CO) mapping, record marks and attendance, share academic resources, manage practical/exam allocations, and generate academic reports. All three platforms (Android, Windows, Linux) must provide identical capabilities and remain reliable when classroom internet connectivity is intermittent.

## 2. Product delivery model

PAMS provides one shared Flutter application across **Android**, **Windows**, and **Linux**, backed by one shared Node.js/Express API and one central PostgreSQL database:

- **Flutter Client (`apps/mobile`):** Supports `ADMIN`, `HOD`, and `TEACHER` roles with adaptive desktop and mobile navigation, offline SQLite drafts/caches, durable outbox synchronization, and pure-Dart PDF/CSV exports.
- **Shared Backend (`services/api`):** Authoritative API, role/branch/college authorization, business rules, audit trail, Google Drive v3 storage integration, and encrypted Gemini AI integration.

There is **no separate web dashboard** in the agreed product direction.

## 3. Goals

1. Centralize academic records across branches, academic years, semesters, and sections.
2. Provide equal functionality across Android, Windows, and Linux for Admin, HOD, and Teacher workflows.
3. Allow authorized users to perform supported classroom work (attendance, marks, calculators, cached viewing) offline.
4. Synchronize offline changes idempotently when connectivity returns without silently overwriting conflicts.
5. Generate conflict-free weekly timetables with clear constraint explanations.
6. Support auditable attendance and marks (total and question-wise) with CO attainment reporting.
7. Enable question-paper authoring, bank management, and online-only Gemini-assisted generation (without difficulty selectors or answer keys).
8. Share academic resources securely via private Google Drive storage with automatic sharing across authorized teachers.

## 4. Non-goals

- Separate React web dashboard.
- Student self-service login or student mobile app.
- Fee collection, payroll, or full ERP functionality.
- Face recognition, biometric enrollment, or camera-based attendance.
- Autonomous approval of marks, attendance corrections, or AI-generated question papers.
- Offline AI question-paper generation.

## 5. Users and permissions

| Role | Responsibilities | Client |
|---|---|---|
| Admin | Configure college structure, policy, calendar, users, academic years, subjects, rooms, bulk imports/exports, Gemini API key, and system oversight | Flutter (Android / Windows / Linux) |
| HOD | Manage authorized department records, review/finalize department marks/timetables, optional paper approval, and department reports | Flutter (Android / Windows / Linux) |
| Teacher | View assigned classes/subjects, record attendance and marks (total & question-wise), prepare question papers, upload/download shared resources, view reports | Flutter (Android / Windows / Linux) |

All permissions are enforced server-side on every API request.

## 6. Functional requirements

- **FR-01 College information setup:** Branches, academic years, semesters, sections, students, teachers, subjects, teaching assignments, classrooms/labs (capacity & equipment), calendar events, user provisioning, and bulk CSV import/export with mapping preview and duplicate detection.
- **FR-02 Automatic weekly timetable:** Working days, period/break slots, teacher/room/section unavailability, theory/practical period requirements, consecutive lab slots, automatic generation with constraint explanations, manual editing, validation, versioning, publishing, offline cache, and PDF/CSV export.
- **FR-03 Question paper generation and CO mapping:** Curriculum versions tied to admission batches (`C-23`, `C-26`), units, topics, Course Outcomes, question bank (MCQ/SHORT/LONG), paper patterns, manual authoring, online-only server-side Gemini generation (no difficulty selector, no answer key), teacher review/edit, optional HOD approval, versioning, and PDF/TXT export.
- **FR-04 Marks management:** Assessment creation, total and question-wise marks entry, validation, missing-marks filter, offline drafts/outbox/conflict review, Admin/HOD finalization, audited mark corrections, and CSV export.
- **FR-05 Attendance management:** Manual present/absent marking, bulk all-present/all-absent, offline drafts/outbox/conflict review, session history cache, authorized corrections with reason/audit, shortage identification, and subject/monthly/student analytics.
- **FR-06 Shared academic resources:** Upload, search, filter, preview/download, and delete academic resources stored privately in Google Drive API v3 (authenticated through the PAMS API), automatically shared with authorized teachers without an Admin approval gate.
- **FR-07 Practical & examination allocation:** Practical batch/lab/instructor allocation with capacity and equipment checks, plus optional exam session room/seating allocation with conflict detection and CSV/PDF export.
- **FR-08 Reports & analytics:** Section Attendance, Subject Marks, Student Academic Detail, CO Attainment (only when question-wise marks & CO mappings exist), Faculty Workload, and Semester Summary reports with CSV and PDF export.
