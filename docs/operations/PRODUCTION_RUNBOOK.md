# PAMS Production Operations Runbook

## 1. Environment & Secrets
- Never commit `.env` files, database credentials, JWT secrets, or Gemini API keys to source control.
- Configure production environment variables in the hosting provider's secret manager (see `services/api/.env.example`):
  - `DATABASE_URL` (PostgreSQL 16+ with TLS `?sslmode=require`)
  - `AUTH_ACCESS_TOKEN_SECRET` (random secret of at least 32 characters)
  - `AI_SETTINGS_ENCRYPTION_KEY` (base64-encoded 32-byte key used to encrypt college Gemini API keys at rest)
  - `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, `GOOGLE_DRIVE_ROOT_FOLDER_ID`, `RESOURCE_STORAGE_PROVIDER=google_drive` (see [Google Drive Storage Setup](../architecture/GOOGLE_DRIVE_STORAGE.md))
  - Gemini API keys are configured centrally by an Admin in the PAMS UI and stored encrypted with `AI_SETTINGS_ENCRYPTION_KEY` (never in `.env` or Flutter clients).

## 2. Database Migration & Rollback
```bash
cd services/api
npm ci --omit=dev
npx prisma migrate deploy
```
- **Pre-migration rule:** Take a logical backup (`pg_dump -Fc "$DATABASE_URL" > pre_deploy.dump`) before running `prisma migrate deploy` in production.
- **Rollback:** Restore the pre-deploy snapshot (`pg_restore --clean --if-exists -d "$DATABASE_URL" pre_deploy.dump`) and redeploy the previous API container/release.

## 3. Backup & Restore Drill
1. Automated daily `pg_dump` snapshots stored in encrypted off-host storage.
2. Monthly restore drill into a disposable staging PostgreSQL instance:
   ```bash
   cd services/api
   SOURCE_DATABASE_URL="..." TARGET_DATABASE_URL="..." ./scripts/backup-restore-drill.sh
   ```

## 4. API Hosting & Staging Verification
- `render.yaml` at the repository root defines the `pams-api` Render web service (`rootDir: services/api`, build `npm ci && npm run build`, start `npx prisma migrate deploy && npm start`, health check `/api/v1/health/ready`).
- Set `DATABASE_URL` to your PostgreSQL connection string (`?sslmode=require`) and configure `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, `GOOGLE_DRIVE_ROOT_FOLDER_ID`, `RESOURCE_STORAGE_PROVIDER=google_drive`, `AUTH_ACCESS_TOKEN_SECRET`, and `AI_SETTINGS_ENCRYPTION_KEY` in the hosting secret manager.
- Run staging Google Drive integration verification (after configuring Drive + staging DB):
  ```bash
  cd services/api
  npm run test:integration:drive
  ```
- Build the Flutter clients pointing to your API URL:
  - **Android release APK:**
    ```bash
    PAMS_API_URL="https://your-pams-api.onrender.com" ./apps/mobile/tool/build_release_android.sh
    ```
  - **Linux desktop release:**
    ```bash
    cd apps/mobile && flutter build linux --release --dart-define=PAMS_API_URL=https://your-pams-api.onrender.com
    ```
  - **Windows desktop release (on a Windows 10/11 host with Visual Studio C++ Desktop workload + Flutter):**
    ```powershell
    cd apps/mobile
    flutter create --platforms=windows --org edu.pams .
    flutter pub get
    dart format --set-exit-if-changed .
    flutter analyze
    flutter test
    flutter build windows --release --dart-define=PAMS_API_URL=https://your-pams-api.onrender.com
    ```

## 5. Health Checks, Security & CI Activation
- Liveness probe: `GET /api/v1/health/live` -> `200 {"status":"ok"}`
- Readiness probe: `GET /api/v1/health/ready` -> `200 {"status":"ready","dependencies":{"database":"ok"}}`
- Enforce TLS 1.2+ at the reverse proxy/load balancer, keep `helmet()` enabled on Express, and do not add wildcard browser CORS (PAMS serves native Android, Windows, and Linux clients).
- **GitHub Actions CI activation:** If workflows do not run on push (`HTTP 422: Actions has been disabled for this user`), the repository owner must re-enable Actions in GitHub account billing/actions settings and repository **Settings → Actions → General → Allow all actions and reusable workflows**.

## 6. Production Deployment Checklist
1. Verify all API checks pass (`npm run db:validate && npm run db:generate && npm run typecheck && npm test && npm run build`).
2. Take a pre-deploy PostgreSQL backup (`pg_dump -Fc "$DATABASE_URL" > pre_deploy.dump`).
3. Apply migrations (`npx prisma migrate deploy`) and verify `/api/v1/health/ready`.
4. Run `npm run test:integration:drive` in staging with dedicated Google Drive credentials.
5. Verify Android, Linux, and Windows release builds and smoke-test sign-in, offline drafts, and Drive resource upload/download.

## 7. Initial Admin Bootstrap
```bash
cd services/api
npm run auth:bootstrap-admin
```
- Immediately change/rotate bootstrap credentials after first sign-in and provision HOD/Teacher accounts via the College Management workspace.
