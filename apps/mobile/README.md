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

## Current boundaries

This milestone is online-only. It does not claim durable offline attendance, local database persistence, background synchronization, automatic token refresh, or cached student data. Those require a separately tested secure local store and idempotent sync contract. No attendance percentage or shortage threshold is hardcoded.
