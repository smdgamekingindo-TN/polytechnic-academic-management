# Polytechnic Academic Management System (PAMS)

An offline-first academic management platform for a polytechnic college. The initial client is an Android application built with Flutter and Dart, backed by a server API and a central PostgreSQL database.

> **Status:** Planning / requirements baseline. This repository scaffold documents the agreed direction; it is not a working application yet.

## Product scope

The original college brief defines six core modules:
1. College information setup
2. Automatic weekly timetable generation
3. Question-paper generation with Course Outcome (CO) mapping
4. Student marks entry and calculation
5. Attendance management
6. Reports and analytics

The agreed attendance direction is teacher-operated, continuous classroom camera scanning with multi-face recognition. Recognition results are provisional until the teacher reviews and submits the session. See [Biometric Attendance](docs/security/BIOMETRIC_ATTENDANCE.md).

## Architecture at a glance

- **Mobile:** Flutter + Dart
- **Local persistence:** SQLite (through a typed persistence layer such as Drift)
- **State management:** Riverpod (proposed)
- **Backend:** Node.js + TypeScript + Express (proposed modular monolith)
- **Database:** PostgreSQL + Prisma
- **Sync:** durable outbox/inbox, idempotent operations, conflict detection
- **CI:** GitHub Actions

See [Architecture](docs/architecture/ARCHITECTURE.md) and [Offline Sync](docs/architecture/OFFLINE_SYNC.md).

## Roles

Initial roles from the college brief: Admin, HOD and Teacher. Student login is not part of the initial scope. Principal access, student access and other roles require explicit college approval.

## Repository layout (planned)

```text
apps/mobile/          Flutter application
services/api/         Node.js + TypeScript API
packages/contracts/   Shared API schemas/contracts
docs/                 Product, architecture, security and operating docs
.github/workflows/    CI and Android build workflows
```

## Documentation index

- [Product Requirements Document](docs/product/PRD.md)
- [Project rules and engineering standards](CONTRIBUTING.md)
- [Architecture](docs/architecture/ARCHITECTURE.md)
- [Offline-first synchronization](docs/architecture/OFFLINE_SYNC.md)
- [Biometric attendance](docs/security/BIOMETRIC_ATTENDANCE.md)
- [Security and privacy](docs/security/SECURITY_PRIVACY.md)
- [Roadmap](ROADMAP.md)
- [Phased project to-do checklist](docs/PROJECT_TODO.md)
- [Architecture decision records](docs/architecture/DECISIONS.md)

## Important boundaries

- Do not treat face recognition as proof of full-period presence; it proves only that a matching person was observed during a scan, subject to model error and spoofing risk.
- Do not automatically mark unrecognized students absent. The teacher must review unresolved students.
- Do not deploy biometric collection until the college has approved the purpose, notices, lawful basis/consent process, retention, access controls and an alternative attendance path.
- Never commit secrets, production credentials, biometric images or real student data.

## Getting started

This is a documentation-first scaffold. Create the Flutter and API workspaces in the planned layout after the requirements and architecture are approved. Keep implementation decisions in `docs/architecture/DECISIONS.md`.
