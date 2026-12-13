# System Architecture

**Status:** Proposed baseline; validate with college IT and deployment constraints.

## 1. High-level design

Use an offline-first Flutter client, a modular monolithic TypeScript API and PostgreSQL as the central system of record.

```text
Flutter Android App
  ├── Presentation (screens/widgets)
  ├── Application/state layer (Riverpod proposed)
  ├── Domain rules/use cases
  ├── Local persistence (SQLite/Drift proposed)
  ├── Durable sync outbox
  └── On-device camera/ML adapter (biometric feature gated)
          │ HTTPS API + sync protocol
          ▼
Node.js + TypeScript + Express API
  ├── Authentication and authorization
  ├── College structure module
  ├── Timetable module
  ├── Question paper/CO module
  ├── Marks module
  ├── Attendance module
  ├── Reports module
  ├── Sync module
  └── Audit module
          │
          ▼
PostgreSQL + object storage for approved documents
```

## 2. Why a modular monolith

A single deployable API with clear domain modules is simpler to operate and test for an initial college deployment. Modules should communicate through service interfaces and database transactions. Split services only when justified by measured load or independent operational requirements.

## 3. Mobile application layers

- **Presentation:** Flutter screens; no direct SQL or HTTP logic.
- **State/application:** state management and use-case orchestration.
- **Domain:** validation and business rules that can be shared/tested independently.
- **Data:** repositories combining local storage and remote API.
- **Sync:** durable operation queue, retry, conflict and reconciliation.
- **Device adapters:** camera, secure storage, notifications and optional ML inference.

## 4. Server responsibilities

- Authenticate users and enforce role/department/class/subject scope.
- Validate all mutations and apply authoritative business rules.
- Assign server timestamps and maintain audit records.
- Process idempotent sync operations.
- Generate signed, short-lived download URLs for private documents.
- Never trust client-provided role, user identity, attendance confidence or marks calculations without server-side validation.

## 5. Core domain entities (initial conceptual model)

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

## 6. Deployment topology

Initial production topology may use a managed PostgreSQL service and a separately hosted API service. The college must approve provider, budget, region/data residency, backup, restore testing, monitoring and operational ownership before production deployment. Local-server or hybrid deployment remains an open option.

## 7. Environments

- Local development: synthetic data only.
- CI/test: isolated ephemeral database and test credentials.
- Staging: masked/synthetic data; production-like configuration.
- Production: least-privilege access, TLS, managed secrets, backups, monitoring and documented incident response.
