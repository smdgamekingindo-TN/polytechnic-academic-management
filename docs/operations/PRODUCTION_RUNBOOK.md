# PAMS Production Operations Runbook

## 1. Environment & Secrets
- Never commit `.env` files, database credentials, JWT secrets, or Gemini API keys to source control.
- Configure production environment variables in the hosting provider's secret manager (see `services/api/.env.example`):
  - `DATABASE_URL` (PostgreSQL 16+ with TLS `?sslmode=require`)
  - `AUTH_ACCESS_TOKEN_SECRET` (random secret of at least 32 characters)
  - `AI_SETTINGS_ENCRYPTION_KEY` (base64-encoded 32-byte key used to encrypt college Gemini API keys at rest)
  - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` (or `LOCAL_RESOURCE_STORAGE_DIR` on persistent volume)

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
   - Restore latest dump with `pg_restore`.
   - Run `GET /api/v1/health/ready` and verify record counts match production.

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
