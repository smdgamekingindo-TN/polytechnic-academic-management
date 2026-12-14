# PAMS Project To-Do Checklist

**Project:** Polytechnic Academic Management System  
**Status:** Active execution checklist  
**Sources of truth:** `docs/product/PRD.md`, `docs/architecture/ARCHITECTURE.md`, `CONTRIBUTING.md`

## How we work

- [ ] Complete phases in order; do not skip dependencies.
- [ ] Keep each pull request focused on one task or tightly related set of tasks.
- [ ] Use feature branches; do not commit ordinary feature work directly to `main`.
- [ ] Every behavior change includes tests.
- [ ] Run format, static analysis, tests and relevant builds before asking for review.
- [ ] Update this checklist when a task is completed; link its PR/CI evidence in the PR.
- [ ] Use synthetic data only. Never commit secrets or real student records.
- [ ] Do not guess college rules. Record unanswered policy questions and get approval.
- [ ] A task is complete only after its acceptance checks pass and its PR is merged.

## Phase 0 — Confirm requirements and college policies

- [ ] Review PRD with Admin, HOD and teachers.
- [ ] Confirm roles and permissions (baseline: Admin, HOD, Teacher).
- [ ] Confirm branch, academic year, year, semester and section structure.
- [ ] Confirm required student/teacher fields, import formats and duplicate handling.
- [ ] Confirm timetable constraints: working days, period durations, breaks, teacher availability, room capacity, equipment and consecutive lab periods.
- [ ] Confirm examination types, maximum marks, internal/semester formulas, pass rules and approval/correction process.
- [ ] Confirm attendance session definition, threshold, cancelled-period handling and correction process.
- [ ] Confirm report formats, branding, signatures and export requirements.
- [ ] Confirm hosting budget, deployment region, data residency, backup owner and support owner.
- [ ] Record unresolved decisions in PRD/ADRs with an owner.
- [ ] Confirm offline-first acceptance criteria for calculators and generators.

**Exit gate:** College-approved rules exist for the features being implemented. Unknown rules are not hard-coded.

## Phase 1 — Repository, app and API foundation

### Repository and CI
- [x] Add Flutter CI: format check, analyze and tests (execution pending first PR run).
- [x] Add API CI: TypeScript type-check, tests and build (lint/format checks remain to be added).
- [ ] Add PR template and issue templates.
- [x] Document supported Flutter/Dart and Node.js versions and local setup.
- [ ] Add dependency/secret scanning where practical.

### Flutter app
- [x] Establish feature-first folder structure and navigation.
- [x] Add app theme, typography and reusable UI components.
- [x] Add loading, empty, error and offline states.
- [x] Add environment configuration for dev/staging/production.
- [x] Add unit and widget test conventions.

### API
- [x] Create TypeScript + Express workspace under `services/api`.
- [ ] Enable strict TypeScript, linting, formatting and tests (strict type-check and tests added; lint/format pending).
- [x] Add health/readiness endpoints and a consistent not-found response.
- [ ] Add request validation middleware and structured logging (startup environment validation is in place).
- [x] Validate required environment variables at startup.
- [ ] Define versioned API conventions and standard error responses.

**Exit gate:** A clean checkout runs Flutter and API checks; app launches and API health endpoint responds.

## Phase 2 — Database, domain model and authorization

- [ ] Review ER diagram and data dictionary.
- [ ] Define UUID IDs, foreign keys, uniqueness constraints and indexes.
- [ ] Configure PostgreSQL dev/test environments.
- [ ] Add Prisma schema and initial migrations.
- [x] Model college, branches, academic years, semesters and sections.
- [x] Model students, teachers, users, roles and permissions.
- [x] Model subjects, faculty assignments, rooms, labs and equipment.
- [x] Model timetable versions, exams, questions, marks and attendance.
- [x] Model audit events and sync operations.
- [x] Implement authentication and secure token lifecycle.
- [x] Enforce role/department/class/subject permissions on the server.
- [ ] Test allowed and denied access for every role.
- [ ] Use synthetic seed data only.

**Exit gate:** Migrations work from an empty database; authorization tests prove data isolation.

## Phase 3 — Offline-first platform

- [ ] Select local database implementation (SQLite + Drift proposed).
- [ ] Define local schema and migration strategy.
- [ ] Implement repository layer; UI must not call SQL/API directly.
- [ ] Cache authorized rosters, subjects and timetables.
- [ ] Implement durable local outbox for offline writes.
- [ ] Give every mutation a unique operation ID/idempotency key.
- [ ] Implement sync upload/download endpoints.
- [ ] Implement safe retries and server-side deduplication.
- [ ] Implement conflict detection and review UI.
- [ ] Never silently overwrite conflicting attendance or marks.
- [ ] Show offline, pending, syncing, synced and conflict states.
- [ ] Test airplane mode, app kill/restart, device reboot, expired session, duplicate retry and partial sync.

**Exit gate:** Offline writes survive restart and synchronize without duplicates; conflicts remain visible and recoverable.

## Phase 4 — College information setup

- [x] Branch and branch-code management.
- [x] Academic year, year, semester and section management.
- [x] Student create/view/edit workflows and validation.
- [x] Teacher profiles and department management.
- [x] Subject and subject-code management.
- [x] Theory/practical subject types and faculty assignments.
- [x] Classroom/lab, capacity and equipment management.
- [x] Working days, periods, breaks and academic calendar.
- [x] Bulk import with column mapping, preview, validation and error report.
- [x] Authorized export and duplicate detection.
- [ ] Audit history and offline-safe workflows.

**Exit gate:** Admin/HOD can configure a synthetic college dataset, import it and verify synchronized records.

## Phase 5 — Automatic weekly timetable

- [x] Finalize timetable constraints and scheduling data model.
- [x] Capture teacher, section, room and lab availability.
- [x] Allocate theory periods automatically.
- [x] Allocate lab periods with required consecutive slots.
- [x] Prevent teacher, section, room and lab conflicts.
- [x] Validate capacity, equipment and availability.
- [x] Explain unscheduled periods and constraint failures.
- [x] Allow authorized manual adjustments and regeneration.
- [x] Version, review and publish timetables.
- [x] Show theory and practical sessions together in one weekly timetable.
- [x] Add print/PDF export.
- [ ] Test normal, constrained and impossible scheduling cases.

**Exit gate:** Timetables have no hard conflicts, or the system clearly reports why a valid schedule cannot be produced.

## Phase 6 — Attendance (manual baseline first)

- [x] Create attendance sessions using approved college rules.
- [x] Load roster locally while offline.
- [x] Build manual present/absent marking.
- [x] Add draft, review, submit and authorized correction.
- [x] Record correction actor, timestamp and reason.
- [x] Prevent duplicate student/session records.
- [x] Calculate conducted, attended and percentage using approved rules.
- [x] Identify shortage using configured threshold.
- [x] Build daily, monthly, subject-wise and overall reports.
- [x] Test offline save, restart, sync retry and conflicting edits.
- [x] Keep manual attendance available as fallback.

**Exit gate:** Teacher can record attendance offline, restart the app, sync without duplicates and reconcile totals.

## Phase 7 — Marks management

- [x] Configure examination types and maximum marks from approved rules.
- [x] Create exams and load students by class.
- [ ] Build question-wise marks entry.
- [x] Build total-marks entry where allowed.
- [x] Validate ranges, missing entries and maximum marks.
- [x] Implement only college-approved calculation formulas.
- [x] Add review, finalization and authorized corrections.
- [x] Record actor, timestamp and reason for mark changes.
- [x] Support offline drafts and safe sync.
- [x] Generate student-wise and subject-wise reports.
- [x] Test boundaries, missing marks, corrections and conflicts.

**Exit gate:** Calculations match approved test cases; unauthorized edits fail and changes are auditable.

## Phase 8 — Question papers and CO mapping

- [x] Model syllabus units/topics and Course Outcomes.
- [x] Configure paper patterns and mark distribution.
- [x] Build manual question authoring first.
- [x] Support approved syllabus file uploads.
- [x] Support MCQ, short and long-answer question types.
- [x] Add question bank.
- [x] Add AI-assisted question suggestions after manual workflow is stable.
- [x] Suggest CO mapping based on configured outcomes.
- [x] Require teacher review/edit and approval for every generated paper.
- [x] Add version history and PDF/print export.
- [x] Test missing or unsupported syllabus input; never fabricate source content.

**Exit gate:** Teacher can create, review, approve and export a paper; AI never bypasses teacher approval.

## Phase 9 — Reports and analytics

- [x] Add report filters and permission checks.
- [x] Student and academic detail reports.
- [x] Weekly timetable reports.
- [x] Daily, monthly, subject-wise and overall attendance reports.
- [x] Student-wise marks and examination result reports.
- [ ] CO performance reports only when question-wise marks and mappings exist.
- [x] Semester-level summaries.
- [x] PDF export, Excel export and print layouts.
- [x] Verify report totals against source records.

**Exit gate:** Authorized users can export reports whose totals reconcile with the underlying records.

## Phase 10 — Offline academic toolkit

- [ ] Build marks calculator with configurable, college-approved formulas.
- [ ] Build attendance calculator: percentage, shortage, target attendance and allowable absences.
- [ ] Build local question bank with subject, unit, topic, CO, marks and difficulty metadata.
- [ ] Build offline question-paper blueprint and generator with duplicate/coverage validation.
- [ ] Build offline timetable generation from cached teachers, sections, subjects, rooms, slots and constraints.
- [ ] Build practical batch and lab allocator with capacity, equipment and instructor conflict checks.
- [ ] Build exam seating and room allocation with room-wise/student-wise exports.
- [ ] Build faculty workload and syllabus completion calculators.
- [ ] Build academic calendar and exam planner.
- [ ] Ensure each calculator/generator runs in airplane mode with no network requests.
- [ ] Save outputs locally and support reopen, edit, print and file export.
- [ ] Show stale cached-data warnings and explain unscheduled/conflicting allocations.
- [ ] Keep scratch calculations and unapproved generated papers separate from official records.

**Exit gate:** All listed tools work from local data in airplane mode, pass validation tests and can save/export their results.

## Phase 11 — Production readiness and rollout

- [ ] Confirm hosting provider, budget, region and operational owner.
- [ ] Store production secrets outside source control.
- [ ] Enforce TLS and secure headers.
- [ ] Configure backups and perform a restore drill.
- [ ] Agree recovery point/time objectives with the college.
- [ ] Add monitoring, alerting and health checks.
- [ ] Perform authorization, dependency and security testing.
- [ ] Perform load/reliability testing with synthetic data.
- [ ] Prepare migration, rollback and incident runbooks.
- [ ] Prepare staff training and user guides.
- [ ] Complete staging acceptance testing.
- [ ] Pilot with a limited department/section.
- [ ] Review feedback and approve wider rollout.

**Exit gate:** Restore, security, acceptance, support ownership and rollout approvals are complete.

## Phase 12 — Optional enhancements (prioritize after core release)

- [ ] Faculty dashboard and workload view.
- [ ] Notices, circulars and push notifications.
- [ ] Syllabus completion tracker.
- [ ] Assignment management.
- [ ] Internal assessment planner.
- [ ] Lab inventory, damage and maintenance records.
- [ ] Faculty leave and substitution workflows.
- [ ] Backlog and academic progression tracking.
- [ ] Additional roles or student-facing access only if approved.

## Definition of done

For every task:

- [ ] Acceptance criteria are satisfied.
- [ ] Code is formatted and passes static analysis.
- [ ] Unit/integration/widget tests cover normal and failure paths.
- [ ] Offline/retry/conflict behavior is tested where relevant.
- [ ] Authorization and audit behavior are tested where relevant.
- [ ] Documentation and migrations are updated.
- [ ] No secrets or real personal data are committed.
- [ ] CI is green.
- [ ] Pull request is reviewed and merged.

## Current execution pointer

- [x] Repository and requirements/architecture documents exist.
- [x] Initial Flutter app shell exists on the main branch.
- [x] Add Flutter/API/web CI checks (first GitHub Actions run pending).
- [ ] Complete Phase 0 policy confirmations for later policy-dependent modules.
- [ ] Finish Phase 1 foundation tasks and verify all CI jobs pass.
