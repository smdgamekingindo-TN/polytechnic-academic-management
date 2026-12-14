# Polytechnic Academic Management System (PAMS)

PAMS is a dual-client academic management system for a polytechnic college. It provides an Android application for teacher classroom workflows and a web workspace for Admin/HOD management, backed by one shared API and central database.

> **Status:** Platform foundations are in progress. The repository contains Flutter and React client shells plus an Express API with authentication, PostgreSQL/Prisma persistence, college and academic-structure management, student/teacher/subject management, teaching assignments, and timetable input configuration APIs. Offline synchronization and the core academic modules are still in progress.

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
- **Android:** Flutter + Dart; teacher-focused workflows and offline-first academic tools. Saved calculators and generators must run without internet.
- **Web:** React + TypeScript; Admin/HOD management, timetable administration and reports.
- **API:** Node.js + TypeScript + Express modular monolith.
- **Database:** PostgreSQL with Prisma.
- **Android local storage:** SQLite; Drift is proposed for typed persistence.
- **Synchronization:** durable operations, idempotency, retry and conflict review.
- **Hosting:** public internet hosting selected. The web app requires internet; Android retains approved classroom work offline and syncs later.
- **CI:** GitHub Actions validates the Flutter Android app, API and web client; successful mobile builds publish a debug APK artifact.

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
- The web client is online-first; Android classroom workflows are intended to work offline.
- Offline writes must be durably stored before reporting success.
- Calculators and generators must operate from local data without network requests; synchronization is optional when connectivity returns.
- Face recognition and biometric attendance are out of scope; attendance is teacher-controlled and manual.
- Attendance and marks conflicts must never be silently overwritten.
- Face recognition is not proof of full-period presence; results require teacher review.
- Never automatically mark unrecognized students absent.
- Biometric collection remains disabled until privacy, legal, security, accuracy and fallback approvals are complete.
- Use synthetic data only. Never commit secrets, production credentials or real student records.

## Documentation
- [Product Requirements Document](docs/product/PRD.md)
- [Project rules](CONTRIBUTING.md)
- [Architecture](docs/architecture/ARCHITECTURE.md)
- [Offline synchronization](docs/architecture/OFFLINE_SYNC.md)
- [Offline academic toolkit scope](docs/product/OFFLINE_ACADEMIC_TOOLKIT.md)
- [Biometric attendance](docs/security/BIOMETRIC_ATTENDANCE.md)
- [Security and privacy](docs/security/SECURITY_PRIVACY.md)
- [Roadmap](ROADMAP.md)
- [Project checklist](docs/PROJECT_TODO.md)
- [Architecture decisions](docs/architecture/DECISIONS.md)
