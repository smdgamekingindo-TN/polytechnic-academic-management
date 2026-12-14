# PAMS Flutter Client

Shared Flutter/Dart application for Android, Windows and Linux. Mobile and desktop use the same feature code, local data stores and API contracts; only the platform host and responsive layout differ.

## Prerequisites

- Flutter SDK with Dart 3.4 or newer
- Android SDK and an Android device or emulator
- Reachable PAMS API instance

## Generate platform projects

Generate the native host project for the platform you are building:

```bash
# Android
flutter create --platforms=android --org edu.pams .

# Windows and Linux desktop
flutter create --platforms=windows,linux --org edu.pams .
```

Desktop local databases use SQLite through `sqflite_common_ffi`; Windows/Linux initialization is performed automatically at startup. The default API address is `http://127.0.0.1:4000/api/v1` on desktop and `http://10.0.2.2:4000/api/v1` on the Android emulator. Override it with `--dart-define=PAMS_API_BASE_URL=...`.

## Generate the Android platform project

The repository keeps the Flutter application source independent of generated Android Gradle files. Generate the Android host project using the installed Flutter SDK:

```bash
cd apps/mobile
bash tool/bootstrap_android.sh
```

This creates the standard `android/` project for the local Flutter SDK and applies the official product name **PAMS** to the launcher label. The same generation and branding steps run in GitHub Actions before the Android debug APK build. Re-run them after upgrading Flutter if the generated host project needs to be refreshed. `pams_mobile` remains an internal Dart package identifier only; it is not the product name.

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

## Local attendance drafts and offline roster cache

- `AttendanceDraftStore` persists pending attendance drafts in SQLite.
- Drafts are scoped by authenticated user ID, assignment and attendance date.
- Pending drafts can be updated without creating duplicate rows.
- A register marked synced cannot be overwritten through the draft API; later changes must use the server's audited correction workflow.
- The app caches assignments and class rosters only after they have been returned by the authenticated, scope-enforced API.
- Cached assignments and rosters are isolated by teacher user ID. Roster records are also keyed by assignment ID.
- When the API is unreachable, the app can show a previously cached assignment and roster and restore its matching local attendance draft.
- Cached roster timestamps are shown. The roster may be stale if students were added, removed or moved since the last successful refresh.
- HTTP authorization/client errors do not trigger offline fallback; an expired or rejected session must be resolved by signing in again.
- Saved attendance sessions are not cached. Creating/submitting attendance still requires a working API connection.
- Access and refresh tokens are stored together using the platform secure-storage plugin (Android encrypted storage); they are never written to the local SQLite database.
- A still-valid access token restores the teacher workspace after an app restart. If it has expired, the app rotates the refresh token through `POST /api/v1/auth/refresh` and securely replaces the stored session.
- Sign-out clears the local secure session before attempting server-side refresh-session revocation. A network failure cannot leave the device locally signed in.

Attendance submission uses a durable SQLite outbox. Each queued register keeps a stable request ID across retries, and the API stores that ID uniquely so a timeout followed by a retry returns the original attendance session instead of creating a duplicate. The request key is bound to the submitting teacher, assignment, date and exact student/status payload; reusing it for different content is rejected.

Queued submissions are retried when the teacher workspace loads, when the user refreshes, or when they tap **Sync now**. Network/server failures remain queued. Authorization failures remain queued until the teacher signs in with a valid session. Permanent validation or idempotency conflicts are marked blocked and shown with the server error. A teacher can explicitly retry the exact same payload with its original key, or remove the failed queue entry while retaining the local draft. After reviewing/editing the draft, a new submission receives a fresh request key. Removing a blocked queue entry does not delete the local draft. The app does not run a background sync worker while closed.
