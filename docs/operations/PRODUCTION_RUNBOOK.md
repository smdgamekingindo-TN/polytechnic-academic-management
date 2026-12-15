# PAMS Production Operations Runbook

## 1. Environment & Secrets
- Never commit `.env` files, database credentials, JWT secrets, or Gemini API keys to source control.
- Configure production environment variables in the hosting provider's secret manager (see `services/api/.env.example`):
  - `DATABASE_URL` (PostgreSQL 16+ with TLS `?sslmode=require`)
  - `AUTH_ACCESS_TOKEN_SECRET` (random secret of at least 32 characters)
  - `AI_SETTINGS_ENCRYPTION_KEY` (base64-encoded 32-byte key used to encrypt college Gemini API keys at rest)
  - `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, `GOOGLE_DRIVE_ROOT_FOLDER_ID` (see [Google Drive Storage Setup](../architecture/GOOGLE_DRIVE_STORAGE.md))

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

## 4. Render + Supabase Deployment
- `render.yaml` at the repository root defines the `pams-api` Render web service (`rootDir: services/api`, build `npm ci && npm run build`, start `npx prisma migrate deploy && npm start`, health check `/api/v1/health/ready`).
- Set `DATABASE_URL` to your PostgreSQL connection string (`?sslmode=require`) and configure `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, `GOOGLE_DRIVE_ROOT_FOLDER_ID`, `AUTH_ACCESS_TOKEN_SECRET`, and `AI_SETTINGS_ENCRYPTION_KEY` in the Render dashboard.
- Build the Flutter Android release APK pointing to your Render URL:
  ```bash
  PAMS_API_URL="https://your-pams-api.onrender.com" ./apps/mobile/tool/build_release_android.sh
  ```

## 4. Health Checks & Monitoring
- Liveness probe: `GET /api/v1/health/live` -> `200 {"status":"ok"}`
- Readiness probe: `GET /api/v1/health/ready` -> `200 {"status":"ready","dependencies":{"database":"ok"}}`
- Enforce TLS 1.2+ at the reverse proxy/load balancer and keep `helmet()` enabled on Express.

## 5. Initial Admin Bootstrap
```bash
cd services/api
npm run auth:bootstrap-admin
```
- Immediately change/rotate bootstrap credentials after first sign-in and provision HOD/Teacher accounts via the College Management workspace.
