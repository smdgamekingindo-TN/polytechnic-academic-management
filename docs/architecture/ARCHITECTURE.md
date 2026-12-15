# System Architecture

**Status:** Active production architecture (Android + Windows + Linux Flutter clients, shared Express/Prisma/PostgreSQL API, Google Drive v3 resource storage, Google Gemini AI).

## 1. High-level design

PAMS uses one shared Flutter/Dart codebase targeting **Android**, **Windows desktop**, and **Linux desktop**, backed by a modular monolithic TypeScript/Express API and PostgreSQL as the central system of record:

- **Flutter Application (`apps/mobile`):** Unified multi-role (`ADMIN`, `HOD`, `TEACHER`) client for Android, Windows, and Linux with adaptive `NavigationRail` / `NavigationBar` layouts, local SQLite persistence (`sqflite` + `sqflite_common_ffi`), and offline-first sync outbox.
- **Shared API (`services/api`):** Node.js + Express + TypeScript + Prisma ORM for authentication, role/branch/college authorization, validation, business rules, audit history, idempotent synchronization, Google Gemini AI paper generation, and Google Drive API v3 document storage.
- **Central Database:** PostgreSQL with Prisma migrations.
- **Document Storage:** Private **Google Drive API v3** folder hierarchy accessed exclusively by the PAMS API via server-side OAuth 2.0 refresh token (never exposed to Flutter clients).

There is **no separate web dashboard** in the agreed product direction.

```text
Flutter App (Android / Windows / Linux)
  ├── Adaptive UI Shell (Admin / HOD / Teacher)
  ├── Domain & Offline Calculators
  ├── Local SQLite (AttendanceDraftStore, MarksDraftStore, OfflineCacheStore)
  ├── Durable Sync Outbox + Conflict Review
  └── Secure Session Storage (flutter_secure_storage)
                  │
                  │  HTTPS + JWT + Idempotency Keys
                  ▼
     Node.js + TypeScript + Express API
       ├── Auth & Token Rotation (Argon2 + JOSE)
       ├── College Structure & Bulk CSV Import/Export
       ├── Timetable Configuration, Generator & Lifecycle
       ├── Curriculum, Question Bank, COs & Gemini Paper Generator
       ├── Marks (Total & Question-wise) & Attendance
       ├── Shared Resources (Google Drive API v3 Proxy)
       ├── Practical & Exam Allocations
       └── Reports & Analytics (CO Attainment, Attendance, Marks, Workload)
                  │
          ┌───────┴────────┐
          ▼                ▼
     PostgreSQL      Google Drive API v3
    (Prisma ORM)    (Private Root Folder)
```

## 2. Client responsibilities (Android, Windows, Linux)

- Built from one shared Flutter/Dart codebase (`apps/mobile`).
- Equal feature parity across Android, Windows, and Linux; layouts adapt to screen width (`NavigationRail` on desktop/wide screens, `NavigationBar` + overflow drawer on mobile).
- Local SQLite persistence via `sqflite` (Android) and `sqflite_common_ffi` (Windows/Linux).
- Persist attendance and marks drafts locally before confirming save; queue submissions in a durable outbox with stable `clientRequestId` UUIDs and explicit conflict review.
- Cache authorized rosters, timetables, curriculum/question bank, resources, allocations, and reports in `OfflineCacheStore` (`pams_cache.db`) scoped by user account.

## 3. Shared backend (`services/api`)

- Node.js + TypeScript + Express modular monolith mounted under `/api/v1`.
- PostgreSQL as the authoritative central database via Prisma ORM.
- Enforce role (`ADMIN`, `HOD`, `TEACHER`), college, branch, and teaching-assignment scope on every protected endpoint.
- Process attendance and marks sync operations idempotently and surface concurrent/stale conflicts without silent overwrites.
- Proxy all shared academic resource uploads and downloads through authenticated API endpoints to private Google Drive storage.
- Store college Gemini API keys encrypted at rest (`AES-256-GCM`) and execute AI paper generation strictly server-side.
