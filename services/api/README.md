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
