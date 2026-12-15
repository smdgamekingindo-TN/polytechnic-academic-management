# Polytechnic Academic Management System (PAMS)

PAMS is a dual-client academic management system for a polytechnic college. It provides an Android application and a Windows/Linux desktop application built from one shared Flutter codebase, backed by one shared API and central database. There is no web dashboard in the agreed product direction.

> **Status:** Core PAMS modules are implemented across the shared Express/Prisma/PostgreSQL API and the unified multi-role Flutter app (Android, Windows, Linux): Authentication (Admin/HOD/Teacher), College & Academic Structure Management, Bulk CSV Import/Export, Offline-First Attendance & Marks with Outbox/Conflict Review, Timetable Generation & Publishing, Question Paper Generator (Question Bank + CO mapping + server-side Gemini AI), Shared Academic Resources, Practical & Exam Room Allocation, Reports & Analytics with PDF/CSV export, and Offline Academic Calculators. See [Repository Audit](docs/ANTIGRAVITY_REPOSITORY_AUDIT.md).

## Product scope
The core product includes:
1. College information setup
2. Automatic weekly timetable generation
3. Question-paper generation with Course Outcome (CO) mapping
4. Student marks entry and calculation
5. Attendance management
6. Reports and analytics
7. Marks and attendance calculators
8. Offline question-paper and timetable generation
9. Practical/lab and exam-room allocation

Initial roles are Admin, HOD and Teacher. Student login is not part of the initial scope.

## Architecture
- **Android + PC desktop:** Flutter + Dart; the same features and options on Android, Windows and Linux. Local SQLite powers offline-capable academic tools.
- **PC builds:** Flutter Desktop targets Windows and Linux using the same Dart application code.
- **API:** Node.js + TypeScript + Express modular monolith.
- **Database:** PostgreSQL with Prisma.
- **Local storage:** SQLite; `sqflite_common_ffi` provides desktop SQLite support.
- **Synchronization:** durable operations, idempotency, retry and conflict review.
- **Hosting:** public internet hosting selected. Both clients retain supported academic work locally and synchronize later.
- **CI:** GitHub Actions validates the Flutter Android/Windows/Linux apps and the API; successful mobile builds publish a debug APK artifact.

## API quick start
```bash
cd services/api
npm install
npm run dev
```
The API listens on port 4000 by default. Health endpoints are `GET /api/v1/health/live` and `GET /api/v1/health/ready`.

### Timetable configuration
Authenticated users can read timetable configuration. Admin-only writes:
- Rooms/labs: `GET /api/v1/rooms[?branchId=]`, `GET /api/v1/rooms/:roomId`, `POST /api/v1/rooms`, `PATCH /api/v1/rooms/:roomId`, `DELETE /api/v1/rooms/:roomId`.
- Working weekdays: `GET /api/v1/schedule-days`, `POST /api/v1/schedule-days`, `PATCH /api/v1/schedule-days/:dayId`, `DELETE /api/v1/schedule-days/:dayId`.
- Period/break slots: `GET /api/v1/period-slots`, `POST /api/v1/period-slots`, `PATCH /api/v1/period-slots/:slotId`, `DELETE /api/v1/period-slots/:slotId`.

All resources are scoped to the authenticated college. Room branch links are validated against that college. HOD/Teacher room reads include shared rooms and rooms in authorized branches. Weekdays use ISO numbering (Monday=1, Sunday=7). Slot times are minute offsets from midnight; breaks have type `BREAK` and are not lesson periods. Weekly theory/practical period requirements and consecutive practical session lengths are stored per teaching assignment, with an optional preferred laboratory. See [Timetable configuration API](docs/architecture/TIMETABLE_CONFIGURATION_API.md).

## Important boundaries
- Android, Windows, and Linux desktop clients share one Flutter codebase and support offline-first classroom attendance/marks drafts and queued synchronization.
- Offline writes must be durably stored before reporting success.
- Calculators and generators must operate from local data without network requests; synchronization is optional when connectivity returns.
- Face recognition and biometric attendance are out of scope; attendance is teacher-controlled and manual.
- Attendance and marks conflicts must never be silently overwritten.
- Use synthetic data only. Never commit secrets, production credentials or real student records.

## Documentation
- [Product Requirements Document](docs/product/PRD.md)
- [Project rules](CONTRIBUTING.md)
- [Architecture](docs/architecture/ARCHITECTURE.md)
- [Offline synchronization](docs/architecture/OFFLINE_SYNC.md)
- [Google Drive resource storage setup](docs/architecture/GOOGLE_DRIVE_STORAGE.md)
- [Production operations runbook](docs/operations/PRODUCTION_RUNBOOK.md)
- [Offline academic toolkit scope](docs/product/OFFLINE_ACADEMIC_TOOLKIT.md)
- [Security and privacy](docs/security/SECURITY_PRIVACY.md)
- [Roadmap](ROADMAP.md)
- [Project checklist](docs/PROJECT_TODO.md)
- [Architecture decisions](docs/architecture/DECISIONS.md)
- [Gemini server configuration](docs/architecture/GEMINI_CONFIGURATION.md)
