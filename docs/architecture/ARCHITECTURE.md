# System Architecture

**Status:** Proposed baseline; dual-client direction selected, pending college and deployment validation.

## 1. High-level design

PAMS uses two clients with a shared modular monolithic TypeScript API and PostgreSQL as the central system of record:

- Flutter Android application for teacher-focused classroom work and offline-first attendance/marks workflows.
- React + TypeScript web application for Admin/HOD management, bulk operations, timetable administration and reports.
- Shared API for authentication, authorization, validation, business rules, audit and synchronization.

```text
Flutter Android App                         React + TypeScript Web App
  ├── Presentation                            ├── Admin/HOD workspace
  ├── Application/state layer                 ├── Teacher web workflows (as approved)
  ├── Domain/use cases                         ├── API client + typed contracts
  ├── Local SQLite persistence                └── Online-first data access
  ├── Durable sync outbox
  └── Camera/ML adapter (gated)
          │                                          │
          └──────────── HTTPS API + shared contracts┘
                              │
                              ▼
                 Node.js + TypeScript + Express API
                   ├── Authentication/authorization
                   ├── College structure
                   ├── Timetable
                   ├── Question paper/CO
                   ├── Marks
                   ├── Attendance
                   ├── Reports
                   ├── Sync
                   └── Audit
                              │
                              ▼
                  PostgreSQL + approved document storage
```

## 2. Client responsibilities

### 2.1 Android application

- Built with Flutter and Dart.
- Primary workflow: teacher's classroom operations.
- Local persistence using SQLite through a typed persistence layer such as Drift (proposed).
- State management with Riverpod (proposed).
- Cache authorized rosters, assigned timetable and subject data.
- Persist attendance and supported marks drafts locally before confirming save.
- Use a durable outbox, idempotent operations, retry and explicit conflict handling.
- Camera and on-device ML integration remain behind a separate biometric approval gate.
- Must remain usable for approved essential workflows during network outages.

### 2.2 Web application

- Built with React and TypeScript.
- Primary workflow: Admin and HOD management workspace.
- Provide responsive layouts for desktop and tablet; smaller-screen support should be considered.
- Support college configuration, user/role administration, bulk student/teacher imports, timetable generation/review/publication, academic oversight and detailed reports.
- Provide teacher web workflows only where the product requirements and college decisions call for them.
- Online-first for the initial release. Do not implement browser offline mutation or assume it shares the Android sync engine without a separately reviewed design.
- Use the shared API and typed contracts; do not connect directly to PostgreSQL.

## 3. Shared backend

- Node.js + TypeScript + Express as a modular monolith.
- PostgreSQL as the authoritative central database; Prisma is the proposed ORM.
- Shared API contracts/schemas should be versioned and reused by both clients where practical.
- Authenticate users and enforce role/department/class/subject scope on every protected endpoint.
- Validate all mutations and apply authoritative business rules server-side.
- Assign server timestamps and maintain audit records.
- Process Android sync operations idempotently.
- Generate signed, short-lived download URLs for private documents.
- Never trust client-provided role, user identity, attendance confidence or marks calculations without server-side validation.

## 4. Why a modular monolith

A single deployable API with clear domain modules is simpler to operate and test for an initial college deployment. Modules should communicate through service interfaces and database transactions. Split services only when justified by measured load or independent operational requirements.

## 5. Application layers and boundaries

- **Presentation:** UI screens and widgets; no direct SQL or database access.
- **Application/state:** state management and use-case orchestration.
- **Domain:** testable business rules and policies.
- **Data:** repositories and API/local persistence adapters.
- **Sync (Android):** durable operation queue, retry, conflict and reconciliation.
- **Device adapters (Android):** camera, secure storage, notifications and optional ML inference.
- **API:** transport, authentication, authorization, validation and orchestration.
- **Domain services (API):** authoritative business rules.
- **Persistence (API):** transactions, repositories and migrations.

The clients may provide immediate validation for usability, but the server remains authoritative. Do not maintain two independent implementations of critical marks, attendance or timetable rules without shared specifications and parity tests.

## 6. Core domain entities (initial conceptual model)

- College, Department/Branch, AcademicYear, Semester, Section
- Student, Teacher, User, Role, Permission, TeacherSubjectAssignment
- Subject, CourseOutcome, SyllabusUnit, ExamPattern
- Room, Laboratory, Equipment, PeriodSlot, Timetable, TimetableVersion
- Question, QuestionPaper, QuestionPaperItem, QuestionCOMap
- Examination, StudentMark, MarkRevision
- AttendanceSession, AttendanceRecord, AttendanceRevision
- SyncOperation, DeviceRegistration, AuditEvent
- BiometricEnrollment (only if approved and enabled; store protected templates separately from ordinary profile data)

Use UUID primary keys and explicit foreign keys. Exact fields and constraints must be designed in a reviewed database schema before implementation.

## 7. Repository layout (target)

```text
apps/
  mobile/                 Flutter Android application
  web/                    React + TypeScript web application
services/
  api/                    Node.js + TypeScript + Express API
packages/
  contracts/              Shared API schemas/types where appropriate
docs/
  product/
  architecture/
  security/
.github/
  workflows/
```

Do not create every workspace at once. Establish each package with its own scripts, linting, tests and CI checks when its implementation phase begins.

## 8. Deployment topology

Initial production topology may use a managed PostgreSQL service and a separately hosted API service, with the web application deployed as a static/web frontend. The college must approve provider, budget, region/data residency, backup, restore testing, monitoring and operational ownership before production deployment. Local-server or hybrid deployment remains an open option, particularly if the college requires intranet operation during internet outages.

## 9. Environments

- Local development: synthetic data only.
- CI/test: isolated ephemeral database and test credentials.
- Staging: masked/synthetic data; production-like configuration.
- Production: least-privilege access, TLS, managed secrets, backups, monitoring and documented incident response.

## 10. Architecture decisions still required

- Confirm whether the web application must work on a college intranet without public internet.
- Select hosting provider, deployment region and data residency requirements.
- Confirm whether teachers need question-paper authoring and marks review on web, Android or both.
- Finalize API contract generation/sharing approach after the initial workspace is created.
- Finalize offline scope per Android module and define conflict resolution rules before implementing sync.
