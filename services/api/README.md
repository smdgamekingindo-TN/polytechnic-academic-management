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

- `GET /api/v1/health/live`
- `GET /api/v1/health/ready`

Database-backed readiness will be enabled after the Prisma client is wired into application lifecycle management.
