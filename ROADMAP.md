# Implementation Roadmap

This is a proposed sequence, not a committed schedule.

## Phase 0 — Requirements and governance
- Confirm roles, academic rules, attendance policies and hosting constraints.
- Approve PRD, data dictionary and privacy/security gates.
- Decide whether and how biometric attendance may lawfully be piloted.

## Phase 1 — Foundation
- Create Flutter app and TypeScript API workspaces.
- Set up linting, formatting, tests, CI and environment configuration.
- Implement authentication, roles, audit events and database migrations.

## Phase 2 — Offline platform
- Implement local database and repository pattern.
- Implement durable outbox, idempotent sync API, retry and conflict review.
- Test offline persistence, app restarts and connectivity loss.

## Phase 3 — College setup
- Branches, academic years, semesters, sections, students, teachers, subjects, rooms and labs.
- Import/export and validation workflows.

## Phase 4 — Core academic operations
- Timetable generation and publication.
- Attendance manual workflow first, including offline operation.
- Marks entry, calculation rules, approval and audit history.

## Phase 5 — Question papers and reports
- Syllabus, question bank, paper patterns and teacher-reviewed CO mapping.
- PDF/Excel reports and analytics.

## Phase 6 — Biometric attendance pilot (gated)
- Enrollment governance and secure template handling.
- On-device multi-face detection/matching and liveness evaluation.
- Classroom pilot with manual fallback and measured accuracy.
- Enable only after all release gates in `docs/security/BIOMETRIC_ATTENDANCE.md` pass.

## Phase 7 — Production readiness
- Security testing, load testing, backup restore drill, monitoring and incident runbook.
- Staged rollout, training, support ownership and feedback cycle.

## Phase 8 — Optional enhancements
- Notices, syllabus tracker, assignments, faculty workload/leave, lab inventory and additional roles, prioritized by college feedback.
