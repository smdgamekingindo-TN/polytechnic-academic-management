# PAMS Mobile

Flutter/Dart Android client for the Polytechnic Academic Management System.

## Prerequisites

- Flutter SDK with Dart 3.4 or newer
- Android SDK and an Android device or emulator
- Reachable PAMS API instance

## Run locally

From this directory:

```bash
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=PAMS_API_BASE_URL=http://10.0.2.2:4000/api/v1
```

For a physical Android device, set `PAMS_API_BASE_URL` to the API host reachable on the same network. Do not use localhost on a physical device.

## Teacher attendance workflow

- Teacher sign-in uses the existing `POST /api/v1/auth/login` endpoint.
- Only TEACHER role accounts can enter this attendance workspace.
- Assigned subjects/sections, student rosters and saved attendance sessions are loaded from the server's existing scope-enforced endpoints.
- Teachers can mark PRESENT/ABSENT and create a session through `POST /api/v1/attendance-sessions`.
- Saved registers can be reviewed and corrections submitted with a required reason; the server stores the correction audit history.
- Access and refresh tokens are held in app memory only. Signing out revokes the refresh session when the server is reachable.

## Local attendance draft foundation

- `AttendanceDraftStore` provides SQLite persistence for a teacher's draft attendance register.
- Drafts are scoped by authenticated user ID, assignment and attendance date.
- Pending drafts can be updated without creating duplicate rows.
- A register marked synced cannot be overwritten through the draft API; later changes must use the server's audited correction workflow.
- The store never persists access tokens, refresh tokens or passwords.

This is a storage foundation only. The current attendance screen does not yet use the local store. Offline roster/timetable caching, automatic outbox synchronization, retry/idempotency endpoints, conflict review UI and background token refresh remain future work. Do not describe the teacher workflow as fully offline until those pieces are implemented and tested.
