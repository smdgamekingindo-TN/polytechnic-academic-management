# PAMS API

Node.js 22+, TypeScript, Express and Prisma.

## Install and run

```bash
npm install
cp .env.example .env
# Set DATABASE_URL to a PostgreSQL database you control.
npm run db:validate
npm run db:generate
npm run dev
```

The API loads local environment variables from `.env` through dotenv. `DATABASE_URL` is required at startup.

## Database commands

- `npm run db:validate` validates the Prisma schema.
- `npm run db:generate` generates the Prisma Client.
- `npm run db:migrate:dev` creates/applies a development migration.
- `npm run db:migrate:deploy` applies committed migrations in deployment.
- `npm run db:studio` opens Prisma Studio.

Do not point development commands at production. Never commit a real `.env` file or database credentials.

## Current schema scope

The initial schema establishes the college academic structure: college, branches, academic years, semesters, sections, students, enrollments, teachers, subjects and teaching assignments. It intentionally does not encode marks formulas, attendance thresholds, timetable constraints or authentication policy; those require college-approved rules and separate implementation work.

## API health

- `GET /api/v1/health/live` checks only whether the HTTP process is alive.
- `GET /api/v1/health/ready` runs a lightweight PostgreSQL query. It returns HTTP 200 when the database is reachable and HTTP 503 when it is unavailable.

The Prisma client is shared within the process and disconnected during graceful SIGINT/SIGTERM shutdown.

## Authentication and authorization

Authentication is email/password based. Passwords are hashed with Argon2id. Access tokens are HS256 JWTs with a 15-minute lifetime; refresh tokens are opaque random values stored only as SHA-256 hashes and rotated on refresh. Login is rate-limited. Disabled accounts cannot authenticate, and every authenticated request reloads the active account and its current role/scope from PostgreSQL.

Set `AUTH_ACCESS_TOKEN_SECRET` to a cryptographically random value of at least 32 characters. Never reuse the example value or commit a real secret.

### First administrator bootstrap

There is no public registration endpoint. For the first deployment, create the initial college and its first administrator from a trusted machine with database access:

```bash
# Set BOOTSTRAP_COLLEGE_NAME, BOOTSTRAP_COLLEGE_CODE (optional),
# BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME and
# BOOTSTRAP_ADMIN_PASSWORD (at least 12 characters) in the environment.
npm run auth:bootstrap-admin
```

The command refuses to run if any user account already exists. Remove the bootstrap variables from the environment after use. The first administrator can provision HOD and Teacher accounts:

- `POST /api/v1/auth/users` — Admin only. Creates an HOD with one or more branch IDs, or a Teacher linked to an existing teacher profile.
- `POST /api/v1/auth/login` — validates credentials and returns access/refresh tokens.
- `POST /api/v1/auth/refresh` — rotates a refresh token; the old token becomes unusable.
- `POST /api/v1/auth/logout` — revokes the supplied refresh token.
- `GET /api/v1/auth/me` — returns the active authenticated account and current scopes.

Send access tokens as `Authorization: Bearer <accessToken>`. Store refresh tokens only in platform-protected storage (Android secure storage; web should use a separately reviewed secure-cookie/BFF design before production). Do not store either token in plain preferences or log them.

Roles are Admin, HOD and Teacher. Admin account provisioning is deliberately bootstrap-only in this first slice; the authenticated endpoint provisions HOD and Teacher accounts within the Admin's college. HOD branch scope is explicit. Teacher accounts must link to a teacher profile; authorization for teacher operations must additionally check the teacher's current teaching assignments. All domain endpoints must use the authenticated college and role/scope rather than trusting client-supplied tenant IDs.

This is an initial authentication foundation, not a complete production identity platform: password reset, MFA, email verification, account lockout policy, audit events for account administration, and a browser secure-cookie/BFF flow remain follow-up work. Do not expose the API publicly for production until those release requirements and deployment secrets are reviewed.


## Shared academic resource library

Resource files use a private Supabase Storage bucket. Configure these server-side environment variables before enabling uploads:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` — server-only secret; never place it in Android/desktop builds or logs.
- `SUPABASE_STORAGE_BUCKET` — name of a private bucket created in Supabase Storage.

The API creates short-lived signed upload URLs. Clients upload directly to storage, then call the completion endpoint. Downloads use short-lived signed URLs. The API currently accepts PDF, Office documents, plain text, PNG and JPEG files up to 25 MB.

Resource endpoints:

- `GET /api/v1/resources` — list resources in the authenticated college/branch scope; supports curriculum, branch, semester, subject, type and search filters.
- `POST /api/v1/resources/upload` — Admin/Teacher: request a signed upload URL and create pending metadata.
- `POST /api/v1/resources/:resourceId/complete` — verify the object exists and publish the resource to authorized users.
- `GET /api/v1/resources/:resourceId/download` — obtain a short-lived download URL.

Teacher uploads are available to authorized users in the associated branch as soon as upload completion succeeds; there is no Admin approval queue. Curriculum, subject, unit and topic links are validated against the college and branch scope. Create the bucket as private; do not enable public object access.
