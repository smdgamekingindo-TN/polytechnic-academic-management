# Polytechnic Academic Management System (PAMS)

PAMS is a dual-client academic management system for a polytechnic college. It provides an Android application for teacher classroom workflows and a web workspace for Admin/HOD management, backed by one shared API and central database.

> **Status:** Platform foundations are in progress. The repository contains Flutter and React client shells plus an Express API with authentication, PostgreSQL/Prisma persistence, college and academic-structure management, student/teacher/subject management, and teaching assignments. Offline synchronization and the six complete academic modules are still in progress.

## Product scope

The college requirements define six core modules:
1. College information setup
2. Automatic weekly timetable generation
3. Question-paper generation with Course Outcome (CO) mapping
4. Student marks entry and calculation
5. Attendance management
6. Reports and analytics

Initial roles are Admin, HOD and Teacher. Student login is not part of the initial scope.

## Architecture

- **Android:** Flutter + Dart; teacher-focused workflows and offline-first classroom operations.
- **Web:** React + TypeScript; Admin/HOD management, timetable administration and reports.
- **API:** Node.js + TypeScript + Express modular monolith.
- **Database:** PostgreSQL; Prisma is the proposed ORM for the database phase.
- **Android local storage:** SQLite; Drift is proposed for typed persistence.
- **Synchronization:** durable operations, idempotency, retry and conflict review.
- **Hosting:** public internet hosting selected. The web app requires an internet connection; Android must retain approved classroom work offline and sync later.

See [PRD](docs/product/PRD.md), [Architecture](docs/architecture/ARCHITECTURE.md) and [Offline Sync](docs/architecture/OFFLINE_SYNC.md).

## Repository layout

```text
apps/
  mobile/          Flutter Android application
  web/             React + TypeScript web application
services/
  api/             Node.js + TypeScript + Express API
packages/
  contracts/       Shared API schemas/contracts (planned)
docs/              Product, architecture, security and operating docs
.github/workflows/ GitHub Actions CI
```

## Local development

### Requirements
- Flutter SDK on the stable channel (Dart version supported by `apps/mobile/pubspec.yaml`).
- Node.js 22 or later and npm.
- PostgreSQL is not required for the current health-endpoint foundation; it will be introduced with the database phase.

### Android
```bash
cd apps/mobile
flutter pub get
dart format --output=none --set-exit-if-changed .
flutter analyze
flutter test
flutter run
```

### API
```bash
cd services/api
npm install
npm run dev
```

The API listens on port 4000 by default:
- `GET /api/v1/health/live`
- `GET /api/v1/health/ready`
- `GET /api/v1/college` and `PATCH /api/v1/college` (authenticated; updates Admin-only)
- `GET /api/v1/branches` and `GET /api/v1/branches/:branchId` (authenticated and scope-filtered)
- `POST /api/v1/branches`, `PATCH /api/v1/branches/:branchId` and `DELETE /api/v1/branches/:branchId` (Admin-only)
- `GET /api/v1/academic-years` and `GET /api/v1/academic-years/:academicYearId` (authenticated; college-scoped)
- `POST /api/v1/academic-years`, `PATCH /api/v1/academic-years/:academicYearId` and `DELETE /api/v1/academic-years/:academicYearId` (Admin-only)
- `GET /api/v1/academic-years/:academicYearId/semesters` (authenticated; college-scoped)
- `POST /api/v1/academic-years/:academicYearId/semesters`, `PATCH /api/v1/semesters/:semesterId` and `DELETE /api/v1/semesters/:semesterId` (Admin-only)
- `GET /api/v1/branches/:branchId/sections` (authenticated; branch-scoped)
- `GET /api/v1/students` and `GET /api/v1/students/:studentId` (authenticated; college/branch/assigned-class scoped)
- `GET /api/v1/teachers` and `GET /api/v1/teachers/:teacherId` (authenticated; Admin college-wide, HOD authorized-branch, Teacher self-profile scope)
- `GET /api/v1/subjects` and `GET /api/v1/subjects/:subjectId` (authenticated; Admin college-wide, HOD authorized-branch, Teacher assigned-subject scope; optional branch, type and search filters)
- `POST /api/v1/subjects`, `PATCH /api/v1/subjects/:subjectId` and `DELETE /api/v1/subjects/:subjectId` (Admin-only; subject codes are unique per branch; deletion returns `409` when teaching assignments depend on the subject)
- `GET /api/v1/teaching-assignments` and `GET /api/v1/teaching-assignments/:assignmentId` (authenticated; Admin college-wide, HOD authorized-branch, Teacher own assignments; optional branch, section, teacher and subject filters)
- `POST /api/v1/teaching-assignments` and `DELETE /api/v1/teaching-assignments/:assignmentId` (Admin-only; teacher must belong to the college and subject/section must belong to the same branch; duplicate assignments return `409`)
- `POST /api/v1/teachers`, `PATCH /api/v1/teachers/:teacherId` and `DELETE /api/v1/teachers/:teacherId` (Admin-only; deletion returns `409` when accounts or assignments depend on the profile)
- `POST /api/v1/students` and `PATCH /api/v1/students/:studentId` (Admin/HOD; HOD writes are restricted to assigned branches; creation atomically creates the first enrollment)
- `POST /api/v1/branches/:branchId/sections`, `PATCH /api/v1/sections/:sectionId` and `DELETE /api/v1/sections/:sectionId` (Admin-only)
- Academic year, semester and section deletes return `409` when dependent records prevent deletion.

The readiness endpoint explicitly reports that the database is not configured yet.

### Web
```bash
cd apps/web
npm install
npm run dev
```

The Vite development server prints its local URL when it starts.

## CI

GitHub Actions validates:
- Flutter formatting, static analysis and tests.
- API TypeScript type-check, tests and production compilation.
- Web TypeScript type-check, tests and production build.

## Important boundaries

- The web client is online-first. Public hosting does not make it usable without internet.
- Android offline writes must be durably stored before the app reports a successful save.
- Attendance and marks conflicts must never be silently overwritten.
- Face recognition is not proof of full-period presence. Recognition results require teacher review.
- Do not automatically mark unrecognized students absent.
- Biometric collection remains disabled until the required college privacy, legal, security, accuracy and fallback approvals are complete.
- Use synthetic data only. Never commit secrets, production credentials, real student records, face images or biometric templates.

## Documentation

- [Product Requirements Document](docs/product/PRD.md)
- [Project rules and engineering standards](CONTRIBUTING.md)
- [Architecture](docs/architecture/ARCHITECTURE.md)
- [Offline-first synchronization](docs/architecture/OFFLINE_SYNC.md)
- [Biometric attendance](docs/security/BIOMETRIC_ATTENDANCE.md)
- [Security and privacy](docs/security/SECURITY_PRIVACY.md)
- [Roadmap](ROADMAP.md)
- [Phased project checklist](docs/PROJECT_TODO.md)
- [Architecture decisions](docs/architecture/DECISIONS.md)
